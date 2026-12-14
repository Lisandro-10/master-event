// ─────────────────────────────────────────────────────────────────────────────
// Borra de s3://<bucket>/eventos/videos/<id>/ los videos que ningún documento referencia.
//
// Consulta Sanity con perspective "raw" (corrección 11): incluye borradores, así que no se
// borra un video que todavía solo está en un borrador. Por seguridad también se conservan:
//   - los <id> de items que siguen en uploading/processing (la Lambda puede estar escribiendo),
//   - las carpetas modificadas hace menos de 24 h.
//
// Uso:
//   node --env-file=.env.local scripts/cleanup-orphan-videos.mjs --dry-run
//   node --env-file=.env.local scripts/cleanup-orphan-videos.mjs
//
// Credenciales de AWS: las de tu perfil (AWS_PROFILE), NO las de video-uploader, que solo
// puede hacer PutObject. Hace falta s3:ListBucket y s3:DeleteObject sobre eventos/videos/*.
//
// Variables: SANITY_PROJECT_ID, SANITY_DATASET, SANITY_API_READ_TOKEN (o
// SANITY_API_WRITE_TOKEN), AWS_REGION, AWS_S3_BUCKET.
// ─────────────────────────────────────────────────────────────────────────────

import { createClient } from "@sanity/client";
import { DeleteObjectsCommand, ListObjectsV2Command, S3Client } from "@aws-sdk/client-s3";

const PREFIX = "eventos/videos/";
const MIN_AGE_MS = 24 * 60 * 60 * 1000;
const DRY_RUN = process.argv.includes("--dry-run");

const env = process.env;
const token = env.SANITY_API_READ_TOKEN || env.SANITY_API_WRITE_TOKEN;
const missing = ["SANITY_PROJECT_ID", "SANITY_DATASET", "AWS_REGION", "AWS_S3_BUCKET"].filter((n) => !env[n]);
if (!token) missing.push("SANITY_API_READ_TOKEN (o SANITY_API_WRITE_TOKEN)");
if (missing.length) {
  console.error(`✖ Faltan variables de entorno: ${missing.join(", ")}`);
  process.exit(1);
}

const sanity = createClient({
  projectId: env.SANITY_PROJECT_ID,
  dataset: env.SANITY_DATASET,
  apiVersion: "2025-02-19",
  token,
  useCdn: false,
  perspective: "raw",
});

// Sin credenciales explícitas: usa la cadena por defecto (AWS_PROFILE, ~/.aws, etc.)
const s3 = new S3Client({ region: env.AWS_REGION });

// ─── IDs referenciados en Sanity ─────────────────────────────────────────────
const docs = await sanity.fetch(
  `*[_type == "event"]{ "videos": gallery[_type == "s3Video"]{ src, poster, rawKey, status } }`,
);
const items = docs.flatMap((d) => d.videos ?? []);

const referenced = new Set();
const idFromUrl = (url) => url?.match(/eventos\/videos\/([^/]+)\//)?.[1];
const idFromRawKey = (key) => key?.match(/uploads\/raw\/([^/.]+)\./)?.[1];

for (const item of items) {
  for (const id of [idFromUrl(item.src), idFromUrl(item.poster)]) if (id) referenced.add(id);
  if (item.status !== "ready") {
    const id = idFromRawKey(item.rawKey);
    if (id) referenced.add(id);
  }
}
console.log(`Items s3Video en Sanity: ${items.length} · IDs referenciados: ${referenced.size}`);

// ─── Objetos en S3 agrupados por <id> ────────────────────────────────────────
const folders = new Map(); // id → { keys: [], lastModified }
let ContinuationToken;
do {
  const page = await s3.send(
    new ListObjectsV2Command({ Bucket: env.AWS_S3_BUCKET, Prefix: PREFIX, ContinuationToken }),
  );
  for (const obj of page.Contents ?? []) {
    const id = obj.Key.slice(PREFIX.length).split("/")[0];
    if (!id) continue;
    const folder = folders.get(id) ?? { keys: [], lastModified: 0 };
    folder.keys.push(obj.Key);
    folder.lastModified = Math.max(folder.lastModified, obj.LastModified?.getTime() ?? Date.now());
    folders.set(id, folder);
  }
  ContinuationToken = page.IsTruncated ? page.NextContinuationToken : undefined;
} while (ContinuationToken);

const now = Date.now();
const orphans = [...folders.entries()].filter(
  ([id, f]) => !referenced.has(id) && now - f.lastModified > MIN_AGE_MS,
);
const recent = [...folders.entries()].filter(
  ([id, f]) => !referenced.has(id) && now - f.lastModified <= MIN_AGE_MS,
);

console.log(`Carpetas en S3: ${folders.size} · huérfanas: ${orphans.length} · huérfanas recientes (se conservan): ${recent.length}`);

if (orphans.length === 0) {
  console.log("Nada para borrar.");
  process.exit(0);
}

for (const [id, f] of orphans) console.log(`  - ${PREFIX}${id}/ (${f.keys.length} archivos)`);

if (DRY_RUN) {
  console.log("Dry-run: no se borró nada.");
  process.exit(0);
}

const keys = orphans.flatMap(([, f]) => f.keys);
for (let i = 0; i < keys.length; i += 1000) {
  const batch = keys.slice(i, i + 1000);
  const res = await s3.send(
    new DeleteObjectsCommand({
      Bucket: env.AWS_S3_BUCKET,
      Delete: { Objects: batch.map((Key) => ({ Key })), Quiet: true },
    }),
  );
  if (res.Errors?.length) console.error("Errores al borrar:", res.Errors);
}
console.log(`✔ Borrados ${keys.length} objetos de ${orphans.length} carpetas.`);
