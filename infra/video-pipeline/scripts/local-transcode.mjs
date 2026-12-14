// Prueba local del pipeline de ffmpeg, sin S3 ni Sanity.
//
// Uso (desde infra/video-pipeline/src, después de `npm install`):
//   FFMPEG_PATH=ffmpeg FFPROBE_PATH=ffprobe node ../scripts/local-transcode.mjs /ruta/al/video.mov
//
// Deja video.mp4 y poster.jpg en infra/video-pipeline/local-output/ e imprime la metadata y el tiempo.
// Con el binario del layer: FFMPEG_PATH=../layers/ffmpeg/build/bin/ffmpeg FFPROBE_PATH=../layers/ffmpeg/build/bin/ffprobe

import { mkdir } from "node:fs/promises";
import path from "node:path";
import { makePoster, probe, transcode } from "../src/handler.mjs";

const input = process.argv[2];
if (!input) {
  console.error("Uso: node ../scripts/local-transcode.mjs <video>");
  process.exit(1);
}

// Fuera de src/ para que no termine dentro del paquete de la Lambda
const outDir = path.resolve(import.meta.dirname, "..", "local-output");
await mkdir(outDir, { recursive: true });
const output = path.join(outDir, "video.mp4");
const poster = path.join(outDir, "poster.jpg");

const t0 = Date.now();
const info = await probe(input);
console.log("Entrada:", info);

const { tonemapped } = await transcode(input, output, info, 15 * 60 * 1000);
const out = await probe(output);
await makePoster(output, poster, out.duration);

const seconds = (Date.now() - t0) / 1000;
console.log("Salida:", { ...out, tonemapped });
console.log(`Tiempo: ${seconds.toFixed(1)} s (en Lambda con 3008 MB ≈ ${Math.round(seconds * 2.9375)} GB-s si la velocidad fuera similar)`);
console.log(`Archivos en ${outDir}`);
