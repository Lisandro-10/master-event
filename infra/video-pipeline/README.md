# Pipeline de video (Lambda + ffmpeg)

Transcodifica los videos que el Studio sube a `s3://<bucket>/uploads/raw/<uuid>.<ext>` y deja
el resultado en `eventos/videos/<uuid>/video.mp4` y `poster.jpg`, servidos por CloudFront.
Después actualiza el item `s3Video` correspondiente en Sanity (`status: "ready"`, `src`,
`poster`, `width`, `height`, `duration`).

```
S3 (Object Created, uploads/raw/*) → EventBridge (bus default) → Lambda transcode-video
```

## Estructura

| Archivo | Qué es |
|---|---|
| `template.yaml` | Stack SAM: layer de ffmpeg, función, regla de EventBridge, log group (7 días) |
| `src/handler.mjs` | Código de la Lambda (sin dependencias en runtime) |
| `layers/ffmpeg/build.sh` | Descarga ffmpeg/ffprobe estáticos a `layers/ffmpeg/build/bin/` |
| `policies/cors.json` | CORS del bucket para el PUT desde el Studio |
| `policies/lifecycle.json` | Borra `uploads/raw/` a los 2 días |
| `policies/video-uploader-policy.json` | Policy del usuario IAM que firma las subidas |
| `policies/bucket-policy-oac.example.json` | Ejemplo de bucket policy para CloudFront con OAC |
| `events/object-created.json` | Evento de ejemplo para `sam local invoke` |
| `scripts/local-transcode.mjs` | Prueba de ffmpeg en local, sin AWS ni Sanity |

## Requisitos previos (una vez, Parte B)

- Notificaciones del bucket a EventBridge activadas (desde la consola: el comando
  `put-bucket-notification-configuration` **reemplaza** toda la configuración existente).
- Desplegar en la **misma región que el bucket**.
- `put-bucket-cors` y `put-bucket-lifecycle-configuration` también reemplazan la configuración
  existente: revisar antes si el bucket ya tiene reglas y combinarlas.

## Build y deploy

```bash
cd infra/video-pipeline
bash layers/ffmpeg/build.sh          # baja ffmpeg (~80 MB) a layers/ffmpeg/build/
sam validate --lint
sam build
sam deploy --guided                  # la primera vez; después alcanza con `sam deploy`
```

Parámetros que pide `--guided`: `BucketName`, `CdnBaseUrl` (sin barra final),
`SanityProjectId`, `SanityDataset` y `SanityToken` (el `SANITY_LAMBDA_TOKEN`, no se muestra).
`samconfig.toml` está en `.gitignore`.

## Logs

```bash
sam logs --stack-name <stack> --name TranscodeVideo --tail
```

Cada video procesado deja una línea JSON con `processingSeconds` y `approxGbSeconds`, para
proyectar el consumo contra los 400.000 GB-s/mes del free tier.

## Reprocesar un video

El original se conserva en `uploads/raw/` si la Lambda falló (la regla de lifecycle lo borra a
los 2 días). Para reprocesarlo, volver a escribir el objeto genera un nuevo `Object Created`:

```bash
aws s3 cp s3://<bucket>/uploads/raw/<uuid>.mov s3://<bucket>/uploads/raw/<uuid>.mov \
  --metadata-directive REPLACE
```

Si el original ya no existe, desde el Studio: botón **Volver a subir** en el item.

## Prueba local

Solo ffmpeg (sin AWS ni Sanity), con ffmpeg instalado en el sistema:

```bash
cd infra/video-pipeline/src
npm install
FFMPEG_PATH=ffmpeg FFPROBE_PATH=ffprobe node ../scripts/local-transcode.mjs ~/Videos/clip.mov
```

Con Docker, la función completa contra S3 y Sanity reales (editar antes
`events/object-created.json` con el bucket y una key que exista en `uploads/raw/`):

```bash
sam build && sam local invoke TranscodeVideo --event events/object-created.json \
  --parameter-overrides BucketName=... CdnBaseUrl=... SanityProjectId=... SanityToken=...
```

## Decisiones

- **x86_64**: el build estático de ffmpeg es amd64. Si se cambia a arm64, cambiar `build.sh`
  y `Architectures` a la vez.
- **Sin reintentos** (`MaximumRetryAttempts: 0`): un timeout reintentado triplica los GB-s.
- **720p, CRF 26, `-fpsmax 30`, `yuv420p` + perfil High**: compatible con Safari y Chrome,
  liviano para mobile. Los videos HDR de iPhone se pasan a SDR con `zscale` + `tonemap`; si ese
  filtro falla, se reintenta sin tone mapping (colores algo lavados, pero se reproduce).
- **ffmpeg se corta 60 s antes del timeout** para poder escribir `status: "error"` en Sanity.
- **MediaConvert** sería el reemplazo directo si algún día hay presupuesto (no tiene free tier).
