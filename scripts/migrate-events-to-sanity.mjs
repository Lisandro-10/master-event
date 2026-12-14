// ─────────────────────────────────────────────────────────────────────────────
// Migración one-shot: eventos de S3/CloudFront → Sanity (schema v5)
//
// Por cada evento:
//   1. Descubre fotos (evento-N_i.webp) y videos (evento-N_vi.webm) por CloudFront.
//   2. Sube las fotos como assets de Sanity (Sanity deduplica por contenido).
//   3. Crea el documento `event` con slug, alt, orderRank (lexorank) y _key determinísticas.
//      Los videos entran como items s3Video con su rawKey y status "processing".
//   4. RECIÉN DESPUÉS copia cada video a uploads/raw/<uuid>.webm (bajándolo por CloudFront y
//      subiéndolo con las credenciales de video-uploader), para que la Lambda encuentre el item.
//
// Idempotencia: con createIfNotExists, si el documento ya existe se saltea el evento entero
// (no se vuelven a copiar videos). Con --force se reemplaza el documento y se recopian.
//
// Uso:
//   node --env-file=.env.local scripts/migrate-events-to-sanity.mjs --dry-run
//   node --env-file=.env.local scripts/migrate-events-to-sanity.mjs [--force] [--only=6]
//
// Variables (.env.local):
//   SANITY_PROJECT_ID, SANITY_DATASET, SANITY_API_WRITE_TOKEN (temporal, revocar después)
//   NEXT_PUBLIC_CDN_URL
//   AWS_REGION, AWS_S3_BUCKET, AWS_UPLOADER_ACCESS_KEY_ID, AWS_UPLOADER_SECRET_ACCESS_KEY
// ─────────────────────────────────────────────────────────────────────────────

import { randomUUID } from "node:crypto";
import { createClient } from "@sanity/client";
import { PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { LexoRank } from "lexorank";

// ─── Eventos actuales (antes en src/data/index.ts) ───────────────────────────
// `cover` = índice de la imagen que se usaba como portada. Orden = orden en la home.
const EVENTS = [
  { number: 1, id: "neon-fest", title: "Evento en Agrelo", cover: 1 },
  { number: 2, id: "skyline", title: "Cumpleaños en Guaymallén", cover: 1 },
  { number: 3, id: "techno", title: "Evento en café - bar Coordenadas en Potrerillos", cover: 1 },
  { number: 4, id: "savana", title: "Savana Community", cover: 2 },
  { number: 5, id: "lulunta", title: "Evento Lulunta", cover: 2 },
  { number: 6, id: "jean-bousquet", title: "Bodega Jean Bousquet", cover: 3 },
];

const MAX_FILES = 10;
const API_VERSION = "2025-02-19";

// ─── Argumentos y entorno ────────────────────────────────────────────────────
const args = process.argv.slice(2);
const DRY_RUN = args.includes("--dry-run");
const FORCE = args.includes("--force");
const ONLY = args.find((a) => a.startsWith("--only="))?.split("=")[1];

const env = process.env;
const required = ["SANITY_PROJECT_ID", "SANITY_DATASET", "NEXT_PUBLIC_CDN_URL"];
if (!DRY_RUN) {
  required.push(
    "SANITY_API_WRITE_TOKEN",
    "AWS_REGION",
    "AWS_S3_BUCKET",
    "AWS_UPLOADER_ACCESS_KEY_ID",
    "AWS_UPLOADER_SECRET_ACCESS_KEY",
  );
}
const missing = required.filter((name) => !env[name]);
if (missing.length) {
  console.error(`✖ Faltan variables de entorno: ${missing.join(", ")}`);
  process.exit(1);
}

const sanity = createClient({
  projectId: env.SANITY_PROJECT_ID,
  dataset: env.SANITY_DATASET,
  apiVersion: API_VERSION,
  token: env.SANITY_API_WRITE_TOKEN,
  useCdn: false,
});

const s3 = DRY_RUN
  ? null
  : new S3Client({
      region: env.AWS_REGION,
      credentials: {
        accessKeyId: env.AWS_UPLOADER_ACCESS_KEY_ID,
        secretAccessKey: env.AWS_UPLOADER_SECRET_ACCESS_KEY,
      },
      requestChecksumCalculation: "WHEN_REQUIRED",
    });

const cdnUrl = (p) => `${env.NEXT_PUBLIC_CDN_URL.replace(/\/+$/, "")}/${p.replace(/^\/+/, "")}`;

// ─── Helpers ─────────────────────────────────────────────────────────────────

function slugify(text) {
  return text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

async function exists(url) {
  try {
    const res = await fetch(url, { method: "HEAD" });
    return res.ok;
  } catch {
    return false;
  }
}

async function discover(buildUrl) {
  const found = [];
  for (let i = 1; i <= MAX_FILES; i++) {
    const url = buildUrl(i);
    if (!(await exists(url))) break;
    found.push({ index: i, url });
  }
  return found;
}

async function download(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`No se pudo descargar ${url} (${res.status})`);
  return Buffer.from(await res.arrayBuffer());
}

// Rangos lexorank en el mismo formato que @sanity/orderable-document-list
function buildRanks(count) {
  const ranks = [];
  let rank = LexoRank.min();
  for (let i = 0; i < count; i++) {
    rank = rank.genNext().genNext();
    ranks.push(rank.toString());
  }
  return ranks;
}

// ─── Migración de un evento ──────────────────────────────────────────────────

async function migrateEvent(evt, orderRank) {
  const docId = `event-${evt.id}`;
  const base = `eventos/evento-${evt.number}`;
  const prefix = `evento-${evt.number}`;
  console.log(`\n▶ Evento ${evt.number}: "${evt.title}" (${docId})`);

  if (!FORCE && !DRY_RUN) {
    const existing = await sanity.getDocument(docId);
    if (existing) {
      console.log("   ↷ Ya existe en Sanity; se saltea (usá --force para reemplazarlo).");
      return "skipped";
    }
  }

  const images = await discover((i) => cdnUrl(`${base}/${prefix}_${i}.webp`));
  const videos = await discover((i) => cdnUrl(`${base}/${prefix}_v${i}.webm`));
  console.log(`   fotos: ${images.length} · videos: ${videos.length}`);

  if (images.length === 0) {
    console.warn("   ⚠ Sin fotos: se omite (la portada es obligatoria).");
    return "failed";
  }

  // 1. Fotos → assets de Sanity
  const gallery = [];
  let coverAssetId = null;
  for (const { index, url } of images) {
    const filename = `${prefix}_${index}.webp`;
    let assetId = `dry-run-${filename}`;
    if (DRY_RUN) {
      console.log(`   · [dry-run] subiría foto ${filename}`);
    } else {
      const asset = await sanity.assets.upload("image", await download(url), { filename });
      assetId = asset._id;
      console.log(`   · foto ${filename} → ${assetId}`);
    }
    gallery.push({
      _type: "image",
      _key: `img${index}`,
      asset: { _type: "reference", _ref: assetId },
      alt: `${evt.title}, foto ${index}`,
    });
    if (index === evt.cover) coverAssetId = assetId;
  }
  coverAssetId ??= gallery[0].asset._ref;

  // 2. Videos → items s3Video (el archivo se copia después de crear el documento)
  const now = new Date().toISOString();
  const videoCopies = videos.map(({ index, url }) => {
    const rawKey = `uploads/raw/${randomUUID()}.webm`;
    gallery.push({
      _type: "s3Video",
      _key: `vid${index}`,
      originalFilename: `${prefix}_v${index}.webm`,
      rawKey,
      status: "processing",
      statusChangedAt: now,
    });
    return { url, rawKey };
  });

  const doc = {
    _id: docId,
    _type: "event",
    title: evt.title,
    slug: { _type: "slug", current: slugify(evt.title) },
    orderRank,
    coverImage: {
      _type: "image",
      asset: { _type: "reference", _ref: coverAssetId },
      alt: evt.title,
    },
    gallery,
  };

  if (DRY_RUN) {
    console.log(`   [dry-run] ${FORCE ? "createOrReplace" : "createIfNotExists"} ${docId}`);
    console.log(`   [dry-run] slug=${doc.slug.current} orderRank=${orderRank}`);
    for (const v of videoCopies) console.log(`   [dry-run] copiaría ${v.url} → ${v.rawKey}`);
    return "ok";
  }

  // 3. Documento primero (la Lambda busca el item por rawKey)
  if (FORCE) await sanity.createOrReplace(doc);
  else await sanity.createIfNotExists(doc);
  console.log(`   ✔ Documento ${docId} creado`);

  // 4. Después, los videos a uploads/raw/
  for (const { url, rawKey } of videoCopies) {
    const body = await download(url);
    await s3.send(
      new PutObjectCommand({
        Bucket: env.AWS_S3_BUCKET,
        Key: rawKey,
        Body: body,
        ContentType: "video/webm",
      }),
    );
    console.log(`   ✔ Video copiado → ${rawKey} (${Math.round(body.length / 1024 ** 2)} MB)`);
  }
  return "ok";
}

// ─── Main ────────────────────────────────────────────────────────────────────

console.log(
  `Migración eventos → Sanity (project=${env.SANITY_PROJECT_ID}, dataset=${env.SANITY_DATASET})` +
    (DRY_RUN ? " [DRY-RUN: no escribe nada]" : "") +
    (FORCE ? " [FORCE]" : ""),
);

const ranks = buildRanks(EVENTS.length);
const results = { ok: 0, skipped: 0, failed: 0 };

for (let i = 0; i < EVENTS.length; i++) {
  if (ONLY && String(EVENTS[i].number) !== ONLY) continue;
  try {
    results[await migrateEvent(EVENTS[i], ranks[i])]++;
  } catch (err) {
    results.failed++;
    console.error(`   ✖ Error en el evento ${EVENTS[i].number}:`, err.message);
  }
}

console.log(`\nListo. ok=${results.ok} salteados=${results.skipped} con error=${results.failed}`);
if (!DRY_RUN && results.ok > 0) {
  console.log("Los videos se procesan en la Lambda: revisá en el Studio que lleguen a «Listo».");
}
process.exitCode = results.failed > 0 ? 1 : 0;
