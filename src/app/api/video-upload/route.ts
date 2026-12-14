// Firma la subida directa de un video desde el Studio a s3://<bucket>/uploads/raw/<uuid>.<ext>.
//
// Autenticación: el Studio manda el token del usuario de Sanity (loginMethod "token").
// 1. users/me confirma que es un usuario real (no un robot) y que el token es válido.
// 2. Una mutación de prueba con dryRun=true (no guarda nada) confirma que el usuario puede
//    escribir documentos `event` en el dataset. No se compara el nombre del rol: el plan Free
//    no tiene "Editor" (corrección 9). Se descartó /access/.../user-permissions/me/check
//    porque solo evalúa el par (recurso, acción) y devolvió false para un Administrator.
// La URL firmada no lleva metadata ni checksums (correcciones 3 y 12).

import { createHash, randomUUID } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { dataset, projectId } from "@/sanity/env";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BYTES = 2 * 1024 ** 3; // 2 GB
const URL_TTL_SECONDS = 600; // 10 min
const AUTH_CACHE_MS = 60_000;
const SANITY_API = "v2025-02-19";

const CONTENT_TYPES: Record<string, string> = {
  mp4: "video/mp4",
  m4v: "video/x-m4v",
  mov: "video/quicktime",
  webm: "video/webm",
  mkv: "video/x-matroska",
  avi: "video/x-msvideo",
  "3gp": "video/3gpp",
  mts: "video/mp2t",
};

// ─── CORS ────────────────────────────────────────────────────────────────────

function allowedOrigins(): string[] {
  return (process.env.STUDIO_ORIGIN || "")
    .split(",")
    .map((o) => o.trim().replace(/\/+$/, ""))
    .filter(Boolean);
}

function corsHeaders(origin: string | null): Record<string, string> {
  const headers: Record<string, string> = { Vary: "Origin" };
  if (origin && allowedOrigins().includes(origin)) {
    headers["Access-Control-Allow-Origin"] = origin;
    headers["Access-Control-Allow-Methods"] = "POST, OPTIONS";
    headers["Access-Control-Allow-Headers"] = "Authorization, Content-Type";
    headers["Access-Control-Max-Age"] = "600";
  }
  return headers;
}

function json(body: unknown, status: number, origin: string | null) {
  return NextResponse.json(body, { status, headers: corsHeaders(origin) });
}

export function OPTIONS(req: NextRequest) {
  const origin = req.headers.get("origin");
  const allowed = origin !== null && allowedOrigins().includes(origin);
  return new NextResponse(null, { status: allowed ? 204 : 403, headers: corsHeaders(origin) });
}

// ─── Validación del token de Sanity ──────────────────────────────────────────

type AuthResult = { ok: true; userId: string } | { ok: false; status: number; error: string };

// Caché corta en memoria (por instancia), indexada por el hash del token
const authCache = new Map<string, { result: AuthResult; expires: number }>();

async function checkSanityUser(token: string): Promise<AuthResult> {
  const cacheKey = createHash("sha256").update(token).digest("hex");
  const cached = authCache.get(cacheKey);
  if (cached && cached.expires > Date.now()) return cached.result;

  const headers = { Authorization: `Bearer ${token}` };
  let result: AuthResult;

  try {
    const base = `https://${projectId}.api.sanity.io/${SANITY_API}`;
    const meRes = await fetch(`${base}/users/me`, { headers, cache: "no-store" });
    const me = (await meRes.json().catch(() => null)) as { id?: string } | null;

    if (!meRes.ok || !me?.id) {
      console.warn(`[video-upload] users/me rechazó el token (HTTP ${meRes.status})`);
      result = { ok: false, status: 401, error: "Sesión de Sanity inválida o vencida. Volvé a iniciar sesión." };
    } else {
      // Escritura de prueba sobre un borrador de evento: con dryRun no se guarda nada
      const writeRes = await fetch(`${base}/data/mutate/${dataset}?dryRun=true&returnIds=false`, {
        method: "POST",
        headers: { ...headers, "Content-Type": "application/json" },
        cache: "no-store",
        body: JSON.stringify({
          mutations: [
            { createOrReplace: { _id: "drafts.video-upload-permission-check", _type: "event", title: "check" } },
          ],
        }),
      });

      if (writeRes.ok) {
        result = { ok: true, userId: me.id };
      } else {
        const detail = (await writeRes.text().catch(() => "")).slice(0, 300);
        console.warn(`[video-upload] ${me.id} sin permiso de escritura (HTTP ${writeRes.status}): ${detail}`);
        result = { ok: false, status: 403, error: "Tu usuario no tiene permiso para editar eventos." };
      }
    }
  } catch (err) {
    console.error("[video-upload] Error validando el token:", err);
    // Sin caché: es un error transitorio
    return { ok: false, status: 502, error: "No se pudo validar la sesión con Sanity. Probá de nuevo." };
  }

  authCache.set(cacheKey, { result, expires: Date.now() + AUTH_CACHE_MS });
  if (authCache.size > 500) authCache.clear();
  return result;
}

// ─── S3 ──────────────────────────────────────────────────────────────────────

let s3: S3Client | null = null;
function getS3(): S3Client {
  if (!s3) {
    s3 = new S3Client({
      region: process.env.AWS_REGION,
      credentials: {
        accessKeyId: process.env.AWS_UPLOADER_ACCESS_KEY_ID!,
        secretAccessKey: process.env.AWS_UPLOADER_SECRET_ACCESS_KEY!,
      },
      // Sin esto, el SDK (>= 3.729.0) agrega checksums a la URL y el PUT del navegador falla
      requestChecksumCalculation: "WHEN_REQUIRED",
    });
  }
  return s3;
}

function missingConfig(): string[] {
  const required = [
    "AWS_REGION",
    "AWS_S3_BUCKET",
    "AWS_UPLOADER_ACCESS_KEY_ID",
    "AWS_UPLOADER_SECRET_ACCESS_KEY",
    "STUDIO_ORIGIN",
  ];
  const missing = required.filter((name) => !process.env[name]);
  if (!projectId) missing.push("SANITY_PROJECT_ID");
  return missing;
}

// ─── POST ────────────────────────────────────────────────────────────────────

interface UploadRequest {
  filename?: unknown;
  contentType?: unknown;
  size?: unknown;
}

export async function POST(req: NextRequest) {
  const origin = req.headers.get("origin");

  // Solo desde el Studio (el navegador siempre manda Origin en un POST cross-origin)
  if (!origin || !allowedOrigins().includes(origin)) {
    return json({ error: "Origen no permitido." }, 403, origin);
  }

  const missing = missingConfig();
  if (missing.length > 0) {
    console.error("[video-upload] Faltan variables de entorno:", missing.join(", "));
    return json({ error: "El servidor no está configurado para subir videos." }, 500, origin);
  }

  const token = req.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!token) return json({ error: "Falta el token de Sanity." }, 401, origin);

  const auth = await checkSanityUser(token);
  if (!auth.ok) return json({ error: auth.error }, auth.status, origin);

  let body: UploadRequest;
  try {
    body = (await req.json()) as UploadRequest;
  } catch {
    return json({ error: "Body inválido." }, 400, origin);
  }

  const filename = typeof body.filename === "string" ? body.filename : "";
  const size = typeof body.size === "number" ? body.size : NaN;
  const declaredType = typeof body.contentType === "string" ? body.contentType.toLowerCase() : "";
  const ext = filename.includes(".") ? filename.split(".").pop()!.toLowerCase() : "";

  if (!Number.isFinite(size) || size <= 0) return json({ error: "Tamaño inválido." }, 400, origin);
  if (size > MAX_BYTES) return json({ error: "El video supera los 2 GB." }, 413, origin);

  const knownExt = ext in CONTENT_TYPES;
  if (!knownExt && !declaredType.startsWith("video/")) {
    return json({ error: "El archivo no es un video." }, 415, origin);
  }

  // El Content-Type firmado se devuelve al Studio para que el PUT mande exactamente el mismo
  const contentType = declaredType.startsWith("video/") ? declaredType : CONTENT_TYPES[ext];
  // Key sin espacios ni caracteres especiales (corrección 2)
  const key = `uploads/raw/${randomUUID()}.${knownExt ? ext : "bin"}`;

  try {
    const uploadUrl = await getSignedUrl(
      getS3(),
      new PutObjectCommand({ Bucket: process.env.AWS_S3_BUCKET, Key: key, ContentType: contentType }),
      { expiresIn: URL_TTL_SECONDS },
    );

    // Corrección 12: verificar que la URL no traiga checksums que el navegador no va a mandar
    const paramNames = Array.from(new URL(uploadUrl).searchParams.keys());
    if (paramNames.some((k) => /^x-amz-(checksum-|sdk-checksum-algorithm)/i.test(k))) {
      console.error("[video-upload] La URL firmada trae parámetros de checksum:", paramNames);
      return json({ error: "Error interno al firmar la subida." }, 500, origin);
    }

    console.log(`[video-upload] ${auth.userId} → ${key} (${Math.round(size / 1024 ** 2)} MB, ${contentType})`);
    return json({ uploadUrl, key, contentType }, 200, origin);
  } catch (err) {
    console.error("[video-upload] Error firmando la URL:", err);
    return json({ error: "No se pudo preparar la subida." }, 500, origin);
  }
}
