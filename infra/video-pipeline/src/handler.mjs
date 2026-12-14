// ─────────────────────────────────────────────────────────────────────────────
// Lambda transcode-video
//
// Disparador: EventBridge "Object Created" con key bajo uploads/raw/.
// 1. Baja el original a /tmp.
// 2. ffmpeg → MP4 H.264 720p (+faststart) y poster JPG.
// 3. Sube a eventos/videos/<id>/video.mp4 y poster.jpg.
// 4. RECIÉN DESPUÉS busca en Sanity los documentos con un item s3Video cuyo rawKey
//    coincida (borrador y publicado, perspective=raw) y les escribe status "ready",
//    src, poster y metadata.
// 5. Borra el original y limpia /tmp (finally).
//
// Idempotente: el destino depende solo del <id> del original, así que reprocesar
// pisa los mismos archivos y vuelve a escribir los mismos valores.
// Sin dependencias: @aws-sdk/client-s3 viene incluido en el runtime nodejs22.x.
// ─────────────────────────────────────────────────────────────────────────────

import { spawn } from "node:child_process";
import { createReadStream, createWriteStream } from "node:fs";
import { mkdir, rm, stat } from "node:fs/promises";
import { pipeline } from "node:stream/promises";
import path from "node:path";
import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";

const {
  BUCKET_NAME,
  CDN_BASE_URL = "",
  SANITY_PROJECT_ID,
  SANITY_DATASET = "production",
  SANITY_TOKEN,
  FFMPEG_PATH = "/opt/bin/ffmpeg",
  FFPROBE_PATH = "/opt/bin/ffprobe",
} = process.env;

const RAW_PREFIX = "uploads/raw/";
const OUTPUT_PREFIX = "eventos/videos/";
const SANITY_API_VERSION = "2025-02-19";
const TARGET_SHORT_SIDE = 720;
// Margen para cortar ffmpeg antes del timeout de Lambda y poder escribir "error"
const SAFETY_MARGIN_MS = 60_000;

const s3 = new S3Client({});

// ─── Utilidades ──────────────────────────────────────────────────────────────

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Las keys llegan URL-encoded (espacios como "+"). Corrección 2. */
function decodeKey(key) {
  return decodeURIComponent(String(key).replace(/\+/g, " "));
}

function run(cmd, args, { timeoutMs } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (d) => (stdout += d));
    child.stderr.on("data", (d) => {
      stderr += d;
      if (stderr.length > 20_000) stderr = stderr.slice(-10_000);
    });
    let timedOut = false;
    const timer = timeoutMs
      ? setTimeout(() => {
          timedOut = true;
          child.kill("SIGKILL");
        }, timeoutMs)
      : null;
    child.on("error", (err) => {
      if (timer) clearTimeout(timer);
      reject(err);
    });
    child.on("close", (code) => {
      if (timer) clearTimeout(timer);
      if (timedOut) return reject(new Error(`${path.basename(cmd)} superó el tiempo disponible`));
      if (code !== 0) {
        return reject(new Error(`${path.basename(cmd)} terminó con código ${code}: ${stderr.slice(-1500)}`));
      }
      resolve({ stdout, stderr });
    });
  });
}

export async function probe(file) {
  const { stdout } = await run(FFPROBE_PATH, [
    "-v", "error",
    "-print_format", "json",
    "-show_streams",
    "-show_format",
    file,
  ]);
  const data = JSON.parse(stdout);
  const video = (data.streams || []).find((s) => s.codec_type === "video");
  const hasAudio = (data.streams || []).some((s) => s.codec_type === "audio");
  const duration = Number(data.format?.duration ?? video?.duration ?? 0) || 0;
  return {
    width: video?.width ?? 0,
    height: video?.height ?? 0,
    duration,
    hasAudio,
    colorTransfer: video?.color_transfer ?? "",
    hasVideo: Boolean(video),
  };
}

// ─── ffmpeg ──────────────────────────────────────────────────────────────────

// Lado corto a 720 px como máximo, sin agrandar, dimensiones pares.
// iw/ih ya vienen rotados: ffmpeg aplica la rotación automáticamente antes de los filtros.
const SCALE_FILTER =
  `scale=w='if(gte(iw,ih),-2,trunc(min(${TARGET_SHORT_SIDE},iw)/2)*2)'` +
  `:h='if(gte(iw,ih),trunc(min(${TARGET_SHORT_SIDE},ih)/2)*2,-2)'`;

// Tone mapping HDR (HLG / PQ de iPhone) → SDR bt709. Opcional (corrección 13).
const TONEMAP_FILTER =
  "zscale=t=linear:npl=100,format=gbrpf32le,zscale=p=bt709," +
  "tonemap=tonemap=hable:desat=0,zscale=t=bt709:m=bt709:r=tv,format=yuv420p";

function transcodeArgs(input, output, { tonemap }) {
  const vf = tonemap ? `${SCALE_FILTER},${TONEMAP_FILTER}` : `${SCALE_FILTER},format=yuv420p`;
  return [
    "-hide_banner", "-nostdin", "-y",
    "-i", input,
    "-map", "0:v:0",
    "-map", "0:a:0?", // audio opcional
    "-map_metadata", "-1",
    "-vf", vf,
    "-fpsmax", "30",
    "-c:v", "libx264",
    "-preset", "veryfast",
    "-crf", "26",
    "-profile:v", "high", // sin esto, una entrada de 10 bits da High 10 (corrección 13)
    "-pix_fmt", "yuv420p",
    ...(tonemap ? ["-color_primaries", "bt709", "-color_trc", "bt709", "-colorspace", "bt709"] : []),
    "-c:a", "aac",
    "-b:a", "128k",
    "-ac", "2",
    "-movflags", "+faststart",
    output,
  ];
}

export async function transcode(input, output, info, timeoutMs) {
  const isHdr = ["smpte2084", "arib-std-b67"].includes(info.colorTransfer);
  if (isHdr) {
    try {
      await run(FFMPEG_PATH, transcodeArgs(input, output, { tonemap: true }), { timeoutMs });
      return { tonemapped: true };
    } catch (err) {
      if (/superó el tiempo/.test(err.message)) throw err;
      console.warn("Tone mapping falló, se reintenta sin tone mapping:", err.message.slice(0, 500));
    }
  }
  await run(FFMPEG_PATH, transcodeArgs(input, output, { tonemap: false }), { timeoutMs });
  return { tonemapped: false };
}

export async function makePoster(video, poster, duration) {
  const at = duration > 2 ? 1 : Math.max(0, duration / 2);
  await run(FFMPEG_PATH, [
    "-hide_banner", "-nostdin", "-y",
    "-ss", at.toFixed(2),
    "-i", video,
    "-frames:v", "1",
    "-q:v", "3",
    poster,
  ]);
}

// ─── S3 ──────────────────────────────────────────────────────────────────────

async function download(bucket, key, file) {
  const res = await s3.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
  await pipeline(res.Body, createWriteStream(file));
}

async function upload(bucket, key, file, contentType) {
  const { size } = await stat(file);
  await s3.send(
    new PutObjectCommand({
      Bucket: bucket,
      Key: key,
      Body: createReadStream(file),
      ContentLength: size,
      ContentType: contentType,
      CacheControl: "public, max-age=31536000, immutable",
    }),
  );
}

// ─── Sanity (HTTP API, sin CDN) ──────────────────────────────────────────────

const sanityBase = () => `https://${SANITY_PROJECT_ID}.api.sanity.io/v${SANITY_API_VERSION}`;

async function sanityQuery(query, params = {}) {
  const url = new URL(`${sanityBase()}/data/query/${SANITY_DATASET}`);
  url.searchParams.set("query", query);
  // perspective raw: ve borradores y publicados (corrección 11)
  url.searchParams.set("perspective", "raw");
  for (const [k, v] of Object.entries(params)) url.searchParams.set(`$${k}`, JSON.stringify(v));
  const res = await fetch(url, { headers: { Authorization: `Bearer ${SANITY_TOKEN}` } });
  if (!res.ok) throw new Error(`Sanity query ${res.status}: ${(await res.text()).slice(0, 300)}`);
  return (await res.json()).result;
}

async function sanityMutate(mutations) {
  if (mutations.length === 0) return;
  const res = await fetch(`${sanityBase()}/data/mutate/${SANITY_DATASET}?returnIds=false&visibility=sync`, {
    method: "POST",
    headers: { Authorization: `Bearer ${SANITY_TOKEN}`, "Content-Type": "application/json" },
    body: JSON.stringify({ mutations }),
  });
  if (!res.ok) throw new Error(`Sanity mutate ${res.status}: ${(await res.text()).slice(0, 300)}`);
}

const FIND_ITEMS = `*[_type == "event" && count(gallery[_type == "s3Video" && rawKey == $rawKey]) > 0]{
  _id,
  "items": gallery[_type == "s3Video" && rawKey == $rawKey]{ _key, status, src }
}`;

/** Busca los documentos (borrador y publicado) que tienen el item. Reintenta por si el patch del Studio llega tarde. */
async function findItems(rawKey, attempts = 3) {
  for (let i = 1; i <= attempts; i++) {
    const docs = await sanityQuery(FIND_ITEMS, { rawKey });
    if (docs?.length) return docs;
    if (i < attempts) await sleep(5_000 * i);
  }
  return [];
}

/** Arma un patch por documento que setea `fields` (y quita `unsetFields`) en cada item encontrado. */
function patchItems(docs, fields, unsetFields = []) {
  return docs.map((doc) => {
    const set = {};
    const unset = [];
    for (const item of doc.items) {
      const base = `gallery[_key=="${item._key}"]`;
      for (const [field, value] of Object.entries(fields)) set[`${base}.${field}`] = value;
      for (const field of unsetFields) unset.push(`${base}.${field}`);
    }
    return { patch: { id: doc._id, set, ...(unset.length ? { unset } : {}) } };
  });
}

// ─── Handler ─────────────────────────────────────────────────────────────────

export async function handler(event, context) {
  const bucket = event?.detail?.bucket?.name ?? BUCKET_NAME;
  const rawKey = decodeKey(event?.detail?.object?.key ?? "");

  if (!rawKey.startsWith(RAW_PREFIX)) {
    console.log("Ignorado (fuera de uploads/raw/):", rawKey);
    return { skipped: true };
  }
  if (bucket !== BUCKET_NAME) {
    console.log("Ignorado (otro bucket):", bucket);
    return { skipped: true };
  }

  const filename = path.basename(rawKey);
  const id = filename.replace(/\.[^.]+$/, "");
  if (!/^[A-Za-z0-9_-]+$/.test(id)) throw new Error(`Key inválida: ${rawKey}`);

  const workDir = path.join("/tmp", id);
  const inputFile = path.join(workDir, `input${path.extname(filename).toLowerCase()}`);
  const outputFile = path.join(workDir, "video.mp4");
  const posterFile = path.join(workDir, "poster.jpg");
  const videoKey = `${OUTPUT_PREFIX}${id}/video.mp4`;
  const posterKey = `${OUTPUT_PREFIX}${id}/poster.jpg`;
  const cdn = CDN_BASE_URL.replace(/\/+$/, "");

  console.log(`Procesando ${rawKey}`);
  const startedAt = Date.now();

  try {
    await rm(workDir, { recursive: true, force: true });
    await mkdir(workDir, { recursive: true });

    await download(bucket, rawKey, inputFile);
    const inputInfo = await probe(inputFile);
    if (!inputInfo.hasVideo) throw new Error("El archivo no tiene una pista de video.");
    console.log("Entrada:", JSON.stringify(inputInfo));

    const timeoutMs = Math.max(30_000, context.getRemainingTimeInMillis() - SAFETY_MARGIN_MS);
    const { tonemapped } = await transcode(inputFile, outputFile, inputInfo, timeoutMs);
    await rm(inputFile, { force: true }); // liberar /tmp antes del poster

    const out = await probe(outputFile);
    await makePoster(outputFile, posterFile, out.duration);

    await upload(bucket, videoKey, outputFile, "video/mp4");
    await upload(bucket, posterKey, posterFile, "image/jpeg");

    const src = `${cdn}/${videoKey}`;
    const poster = `${cdn}/${posterKey}`;

    // Recién ahora se busca el item (corrección 3)
    const docs = await findItems(rawKey);
    if (docs.length === 0) {
      console.warn(`No se encontró ningún item con rawKey=${rawKey}. El video queda huérfano (ver cleanup-orphan-videos).`);
    } else {
      await sanityMutate(
        patchItems(
          docs,
          {
            status: "ready",
            statusChangedAt: new Date().toISOString(),
            src,
            poster,
            width: out.width,
            height: out.height,
            duration: Math.round(out.duration * 10) / 10,
          },
          ["errorMessage"],
        ),
      );
      console.log(`Sanity actualizado: ${docs.map((d) => d._id).join(", ")}`);
    }

    await s3.send(new DeleteObjectCommand({ Bucket: bucket, Key: rawKey }));

    const seconds = (Date.now() - startedAt) / 1000;
    console.log(
      JSON.stringify({
        result: "ready",
        rawKey,
        src,
        tonemapped,
        inputDuration: inputInfo.duration,
        processingSeconds: seconds,
        // Para proyectar contra los 400.000 GB-s/mes del free tier
        approxGbSeconds: Math.round((seconds * Number(context.memoryLimitInMB)) / 1024),
      }),
    );
    return { ok: true, src };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error(`Error procesando ${rawKey}:`, message);
    try {
      const docs = await findItems(rawKey, 1);
      await sanityMutate(
        patchItems(docs, {
          status: "error",
          statusChangedAt: new Date().toISOString(),
          errorMessage: message.slice(0, 300),
        }),
      );
    } catch (patchErr) {
      console.error("Tampoco se pudo marcar el error en Sanity:", patchErr);
    }
    // El original se conserva para poder reprocesarlo (la regla de lifecycle lo borra a los 2 días)
    throw err;
  } finally {
    await rm(workDir, { recursive: true, force: true }).catch(() => {});
  }
}
