// Webhook de Sanity: al publicar/borrar un evento o la "Página de inicio" invalida la caché de
// Next (tag "event", que comparten /eventos y los destacados de la home).
//
// Configuración del webhook en Sanity:
//   - Filtro: _type in ["event", "homePage"] && !(_id in path("drafts.**"))   ← excluir borradores
//   - Triggers: Create, Update y Delete (sin Delete, borrar un evento destacado no actualiza la home
//     hasta la revalidación de respaldo)
//   - Método POST, secreto = SANITY_REVALIDATE_SECRET
// La firma (HMAC-SHA256, header sanity-webhook-signature) se valida sobre el body crudo.

import { revalidateTag } from "next/cache";
import { NextResponse, type NextRequest } from "next/server";
import { isValidSignature, SIGNATURE_HEADER_NAME } from "@sanity/webhook";
import { EVENT_TAG } from "@/sanity/env";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const secret = process.env.SANITY_REVALIDATE_SECRET;
  if (!secret) {
    console.error("[revalidate] Falta SANITY_REVALIDATE_SECRET");
    return NextResponse.json({ error: "No configurado" }, { status: 500 });
  }

  const signature = req.headers.get(SIGNATURE_HEADER_NAME);
  const body = await req.text(); // crudo: re-serializar el JSON rompería la firma

  if (!signature || !(await isValidSignature(body, signature, secret))) {
    return NextResponse.json({ error: "Firma inválida" }, { status: 401 });
  }

  let payload: { _type?: string; _id?: string } = {};
  try {
    payload = JSON.parse(body);
  } catch {
    // body vacío o no JSON: igual se revalida
  }

  if (payload._id?.startsWith("drafts.")) {
    return NextResponse.json({ revalidated: false, reason: "borrador" });
  }

  revalidateTag(EVENT_TAG);
  console.log(`[revalidate] tag "${EVENT_TAG}" (${payload._type ?? "?"} ${payload._id ?? ""})`);
  return NextResponse.json({ revalidated: true, now: Date.now() });
}
