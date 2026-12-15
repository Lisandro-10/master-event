# Roadmap v5: Sanity + pipeline de video en AWS

> Rama: `sanity_integration` (mergeada con `develop`, base `6e0ccde`).
> Reemplaza a las versiones v1 a v4. Revisado contra documentación oficial de AWS y Sanity el
> 2026-12-12 (fuentes al final). Los cambios del v5 surgen de una auditoría y están listados en
> "Correcciones respecto del v4".

## ✅ Cerrado (2026-12-15): en producción

**Estado:** Partes A, B y C terminadas. Los 6 eventos están migrados y el sitio en producción lee
de Sanity. La subida de videos desde el Studio desplegado y la revalidación por webhook funcionan.
Los tokens temporales están revocados.

**Mantenimiento posterior** (no bloquea el cierre):
- [ ] **~2027-01-05:** si no hubo problemas, borrar `eventos/evento-1/` a `evento-6/` del bucket
      (rollback). **No tocar `eventos/videos/`.**
- [ ] **~2027-01-13, fin del trial de Sanity Growth:** el proyecto pasa a Free. Repetir el `curl`
      con `dryRun` usando `SANITY_LAMBDA_TOKEN`. Si da 401 o 403, el token perdió el permiso Editor.
- [ ] Correr `scripts/cleanup-orphan-videos.mjs --dry-run` para borrar los videos de prueba que
      quedaron huérfanos. Necesita credenciales con `ListBucket` y `DeleteObject`, no las de
      `video-uploader`.
- [ ] Lifecycle en el bucket `aws-sam-cli-managed-default-samclisourcebucket-…`: borrar las
      versiones no actuales a los 7 días. **No borrar el bucket:** `sam deploy` lo usa.
- [ ] Opcional: borrar las access keys del perfil `default` de la AWS CLI si son de root.
- [ ] Opcional: regenerar el secreto de "Protection Bypass for Automation" (quedó en una captura).

**Datos de la infraestructura (no secretos):**

| Qué | Valor |
|---|---|
| Bucket | `master-event-content` (us-east-2), OAC, distribución CloudFront `E6HQP50Q1RXBX` |
| Stack SAM | `master-event-video` (us-east-2) · función `master-event-video-transcode-video` |
| Logs de la Lambda | `aws logs tail /aws/lambda/master-event-video-transcode-video --follow --region us-east-2` |
| Perfil AWS CLI | `master-event` (usuario IAM `lisandro-admin`, con `aws login`) |
| Usuario de subidas | IAM `video-uploader` (solo `PutObject` en `uploads/raw/*`) |
| Studio | `https://masterevent.sanity.studio` (appId en `studio/sanity.cli.ts`) |
| Studio `.env` por modo | `.env.development` → API `localhost:3000`; `.env.production` → `https://www.masterevent.com.ar` (los dos ignorados por git: si se pierden, el Studio desplegado muestra "Falta configurar SANITY_STUDIO_UPLOAD_API") |
| Webhook Sanity | `https://www.masterevent.com.ar/api/revalidate` (con `www`: el dominio sin `www` responde un 307) |
| Vercel | Plan Pro. Variables cargadas en Production y Preview |

**Cambios respecto del plan original (ya aplicados):**
- `/api/video-upload` valida permisos con una mutación `dryRun=true`, no con
  `/user-permissions/me/check` (devolvía `false` para un Administrator).
- `@sanity/icons` 5 se importa por subpath (`@sanity/icons/Calendar`) y `@sanity/ui` 4 usa
  `gap` en lugar de `space` en `Stack`.
- La AWS CLI se actualizó a ≥ 2.32 para usar `aws login`.
- El dominio canónico es `www.masterevent.com.ar`. El dominio sin `www` responde un 307, y ni el
  preflight de CORS ni el webhook siguen esa redirección, así que las dos URLs llevan `www`.

**Pendientes resueltos:**
- [x] Tipo de plan de la cuenta AWS: es una cuenta anterior al Free plan, con pago por consumo.
- [x] `SANITY_API_WRITE_TOKEN` revocado después de C2.
- [x] Webhook apuntando a producción.

**Forma de trabajo:** Claude escribe el código y las guías; el usuario corre todos los comandos y
maneja git. Las guías se arman con la documentación oficial vigente al momento de cada paso.


## Premisas

1. **Carga rápida**, aunque crezca la cantidad de eventos, fotos y videos.
2. **Usabilidad cero-técnica:** el dueño sube fotos y videos tal cual salen del celular.
3. **Presupuesto nulo:** solo capas gratuitas.

## Cómo se ejecuta este plan

| Parte | Quién | Qué |
|---|---|---|
| **A. Código** | Claude | Todo el código, la infraestructura como código y los scripts, sin depender de cuentas ni credenciales. Se valida con `lint`, `tsc` y `build` |
| **B. Configuración manual** | Vos | Cuentas, consola de AWS y Sanity, credenciales, deploys |
| **C. Integración y salida** | Ambos | Conectar las piezas, migrar, probar y publicar |

> **Paso a paso oficial:** la Parte B solo enumera las tareas. **Cuando llegue el momento de
> ejecutar cada una, Claude arma la guía paso a paso** (consola y terminal, en orden y con cómo
> verificar cada paso) consultando en ese momento la documentación oficial vigente de AWS, Sanity y
> Vercel. Así no se trabaja con pasos desactualizados.

## Arquitectura

| Qué | Dónde | Por qué |
|---|---|---|
| Datos de eventos | Sanity (dataset `production`, público) | Panel listo, borradores, historial |
| **Fotos** | Sanity Images (`cdn.sanity.io`) | Redimensiona y convierte al vuelo, con hotspot y blur. El dueño sube el original |
| **Videos** | S3 + CloudFront existentes | Lo pesado queda fuera de la cuota de Sanity |
| Transcodificación | Lambda + ffmpeg (layer) | Free tier permanente de Lambda. MediaConvert no tiene capa gratuita |
| Disparador | S3 → **EventBridge** → Lambda | El bucket ya existe y SAM solo conecta eventos de S3 a buckets creados en el mismo template |
| Panel | Sanity Studio standalone (`*.sanity.studio`) | Sanity 7 exige React 19 y el sitio está en Next 14 + React 18 |
| Logo y combos | S3 + CloudFront, sin cambios | Fuera de alcance |

### Flujo de subida de un video

```
Studio                         Next API (Vercel)              AWS
──────                         ─────────────────              ───
1. Arrastra video.mov
2. Crea el item s3Video con
   status "uploading" y
   rawKey = uploads/raw/<uuid>.mov  (ANTES de subir)
3. POST /api/video-upload ───► valida el token Sanity del usuario
   (token del usuario)         firma PUT (5-10 min) ───────►
4. PUT directo a S3 con progreso ─────────────────────────────► uploads/raw/<uuid>.mov
5. status "processing"                                          │ Object Created
                                                                ▼ EventBridge (regla: prefijo uploads/raw/)
                                                         Lambda transcode-video
                                                         · busca en Sanity el item con ese rawKey
                                                           (borrador y publicado)
                                                         · ffmpeg → MP4 720p faststart + poster
                                                         · → eventos/videos/<uuid>/
                                                         · patch: status "ready", src, poster, metadata
                                                         · borra el original
6. El Studio se actualiza solo (tiempo real) → Publicar → webhook → revalidación del sitio
```

La key del objeto es un UUID, así que no hace falta metadata `x-amz-meta-*` en la URL firmada.
Ver la corrección 3.

---

## Correcciones respecto del v4 (auditoría)

9. **El plan Free de Sanity no incluye el rol Editor:** trae solo 2 roles, Administrator y Viewer.
   → El dueño entra como **Administrator**. `/api/video-upload` no compara nombres de rol: verifica
   que el usuario pueda escribir un `event` con una mutación `dryRun=true` (no guarda nada).
   *(C1, 2026-12-14: `/user-permissions/me/check` devolvía `false` para un Administrator, así que se
   reemplazó.)* En B1 se confirma
   que los tokens de robot con permiso Editor sigan disponibles en Free.
10. **Vercel protege los Preview deploys por defecto (Standard Protection):** el webhook de Sanity
    y el POST del Studio recibirían 401. → La prueba de punta a punta de C1 se hace contra
    `localhost:3000`. Si se prueba el webhook contra un Preview, se usa "Protection Bypass for
    Automation" y la URL fija de la rama (`…-git-sanity-integration-….vercel.app`), no la de
    cada deploy.
11. **Perspectiva por defecto `published`:** desde la API `v2025-02-19`, una query con token no ve
    `drafts.*` salvo que se pida. → La Lambda y `cleanup-orphan-videos.mjs` usan
    `perspective: "raw"` y `useCdn: false`.
12. **Checksums del SDK en URLs prefirmadas:** desde `@aws-sdk/client-s3` 3.729.0, el SDK puede
    agregar `x-amz-checksum-crc32` / `x-amz-sdk-checksum-algorithm` a la URL y el PUT del
    navegador falla. → `S3Client` con `requestChecksumCalculation: "WHEN_REQUIRED"`, y se
    verifica que la URL generada no traiga esos parámetros. Si se firma `ContentType`, el XHR manda
    exactamente el mismo valor.
13. **Videos HDR de iPhone (HEVC 10 bits):** sin forzar el formato de píxel, libx264 genera
    H.264 *High 10*, que los navegadores no reproducen. → `-pix_fmt yuv420p -profile:v high`.
    El tone mapping (`zscale` + `tonemap`) es opcional: sin él los colores se ven algo lavados.
14. **`useCdn: true` junto con la revalidación por webhook:** el webhook llega apenas se publica y
    el API CDN de Sanity puede devolver todavía la versión vieja, que Next guardaría hasta 3600 s.
    → El cliente del frontend usa `useCdn: false`. La caché de datos de Next ya alcanza.
15. **EventBridge es regional:** el stack de SAM se despliega en la **misma región que el bucket**.
16. **Reintentos asíncronos:** EventBridge invoca la Lambda de forma asíncrona y Lambda reintenta
    2 veces por defecto, lo que puede triplicar los GB-s ante un timeout. →
    `EventInvokeConfig.MaximumRetryAttempts: 0`.
17. **Videos trabados en "processing":** si la Lambda muere por timeout o falta de memoria, no
    llega a escribir `error`. → El input del Studio ofrece "reintentar" si un item lleva más de
    20 minutos en `processing`.

---

## Correcciones respecto del v3 (verificadas con documentación oficial)

1. **El trigger de S3 no puede ir en SAM sobre el bucket existente.** La propiedad `Bucket` del
   evento S3 de SAM solo acepta un bucket creado en el mismo template. → Se activan las
   notificaciones a EventBridge en el bucket (una vez, manual) y la Lambda usa un evento
   `EventBridgeRule` de SAM con el patrón `source: aws.s3`, `detail-type: Object Created`,
   el bucket, y `detail.object.key` con prefijo `uploads/raw/`. La sintaxis exacta del operador
   `prefix` se confirma al escribir el template.
2. **Las keys llegan URL-encoded** en los eventos (`red flower.jpg` → `red+flower.jpg`). → Se usan
   keys sin espacios ni caracteres especiales (UUID + extensión) y se decodifica igual en la Lambda.
3. **Metadata en la URL firmada:** todo header `x-amz-*` firmado tiene que mandarse con el mismo
   valor o S3 responde `SignatureDoesNotMatch`. → Se elimina la metadata: la Lambda busca en
   Sanity el item por `rawKey`. Para evitar una carrera entre la subida y el patch, el Studio
   guarda `rawKey` **antes** del PUT.
4. **El timeout máximo de Lambda hoy es 1800 s** (no 900). → Se configura en 900 s, que sobra para
   clips de celular, y se ajusta con mediciones reales.
5. **`users/me` exige un token de usuario, no de robot.** → `/api/video-upload` valida el token del
   usuario con `users/me` y verifica permisos con `/user-permissions/me/check`. El plugin
   comunitario `sanity-plugin-remote-files` usa el mismo esquema
   (`loginMethod: "token"` + enviar el token del usuario), lo que confirma que es un enfoque
   válido. El plugin se descartó porque pasa los archivos por un servidor propio (100 MB por
   defecto), algo inviable en Vercel con videos grandes.
6. **Webhook de revalidación:** excluir los borradores en el filtro y usar el body crudo para
   verificar la firma (HMAC-SHA256 en el header `sanity-webhook-signature`).
7. **CloudFront con OAC:** si la distribución usa Origin Access Control, la bucket policy otorga
   `s3:GetObject` al principal `cloudfront.amazonaws.com`, condicionado al ARN de la
   distribución. → Revisar que la policy actual cubra `eventos/videos/*`. Si es `bucket/*`, no hay
   que tocar nada. `uploads/raw/*` **no** tiene que ser accesible por CloudFront.
8. **CORS del bucket:** `PUT` en `AllowedMethods`, origen **exacto** del Studio, y
   `AllowedHeaders: *` para el preflight.

### Confirmado sin cambios
- Lambda: memoria hasta 10.240 MB (1.769 MB equivalen a 1 vCPU), `/tmp` hasta 10.240 MB, layers
  dentro de los 250 MB descomprimidos (ffmpeg estático entra).
- Free tier de Lambda: 1M de requests y 400.000 GB-s por mes, permanente.
- MediaConvert: sin capa gratuita, cobra por minuto de salida.
- Sanity: `auth.loginMethod` acepta `"dual" | "cookie" | "token"`. Desde la v5.8.1, el modo
  token ya no recurre a cookies.

### Pendiente de confirmar al ejecutar (Parte B)
- Si los eventos de S3 hacia EventBridge tienen costo. La página de precios actual dice que los
  eventos de S3 en el bus por defecto "se cobran en el origen". Con este volumen el monto es
  despreciable, pero se confirma en la factura.
- Tipo de cuenta de AWS: las cuentas creadas desde julio de 2025 pueden estar en el "Free plan"
  de 6 meses. Confirmar que la cuenta no quede cerrada o limitada al vencer.
- Que los tokens de robot con permiso Editor estén disponibles en el plan Free de Sanity.
- Cuotas vigentes del plan Free de Sanity (fuentes contradictorias) y costo actual de S3 y CloudFront.
- Si hay notificaciones de S3 ya configuradas en el bucket (para no pisarlas).
- Términos del plan Hobby de Vercel para uso comercial.

---

# PARTE A: Código (Claude)

Al terminar la Parte A, la rama compila y pasa `lint`, `tsc` y `build`. Lo que depende de
credenciales queda listo para conectar en la Parte C.

### A1. Estructura y aislamiento
- [x] `tsconfig.json` → `exclude: ["node_modules", "studio", "infra", "scripts"]`
- [x] `.eslintrc.json` → `ignorePatterns: ["studio/", "infra/", "scripts/"]`
- [x] `.gitignore` → `studio/node_modules`, `studio/dist`, `studio/.sanity`, `infra/**/.aws-sam`
- [x] `package.json` del root → dependencias del sitio, `engines.node: "22.x"` y scripts
      `studio:dev`, `studio:deploy`, `typegen` (que delegan en `npm --prefix studio`).
- [x] `studio/package.json` propio, con las dependencias de Sanity y `engines.node >=22.12`
      (el requisito es de Sanity, no de Next 14).
- [x] `.env.example` y `studio/.env.example`.

### A2. Studio (`studio/`)
- [x] Proyecto Sanity 7 + TypeScript **escrito a mano** (sin el scaffold interactivo, que pide login),
      con `projectId` y `dataset` desde env.
- [x] `sanity.config.ts`: `structureTool` con estructura ordenable, `visionTool` solo en dev y
      `auth: { loginMethod: "token" }`.
- [x] `sanity.cli.ts` con `studioHost`.
- [x] Schemas `event` y `s3Video` (campos del v3, más `rawKey` como fuente de verdad del item).
- [x] `@sanity/orderable-document-list` (`orderRankField` + item de estructura).
- [x] `components/S3VideoInput.tsx`: arrastrar y soltar, crea el item con `rawKey` antes de subir,
      pide la URL firmada con el token del usuario, PUT con XHR y progreso (mandando el mismo
      `Content-Type` que se firmó), estados uploading / processing / ready / error, botón
      reintentar (también si un item lleva más de 20 min en `processing`, corrección 17), aviso
      `beforeunload`.
- [x] Previews y textos de ayuda en español.

### A3. Pipeline de video (`infra/video-pipeline/`)
- [x] `template.yaml` (SAM):
  - Función `TranscodeVideo`: Node 22, 3008 MB, timeout 900 s, `EphemeralStorage` 4096 MB y
    layer de ffmpeg.
  - Evento `EventBridgeRule` con el patrón de la corrección 1.
  - `EventInvokeConfig.MaximumRetryAttempts: 0` (corrección 16).
  - `Architectures` fijada y coincidente con el binario de ffmpeg del layer (x86_64 o arm64).
  - Políticas mínimas: Get/Delete en `uploads/raw/*`, Put en `eventos/videos/*`.
  - Log group con retención de 7 días.
  - Parámetros: `BucketName`, `CdnBaseUrl`, `SanityProjectId`, `SanityDataset` y
    `SanityToken` (`NoEcho`).
- [x] `src/handler.mjs`: decodificar la key, correr ffmpeg (720p, H.264 CRF 26,
      `-pix_fmt yuv420p -profile:v high`, AAC con audio opcional `-map 0:a?`, `+faststart`,
      rotación automática y poster), subir, y **recién después** buscar los documentos por
      `rawKey` (borrador y publicado) con `perspective: "raw"` y `useCdn: false`, con 2 o 3
      reintentos si todavía no aparece. Hacer el patch, borrar el original y limpiar `/tmp` en un
      `finally`. Idempotente, con `status: "error"` ante fallas.
- [x] `layers/ffmpeg/`: script para descargar y empaquetar el binario estático (el binario no se
      commitea).
- [x] `policies/`: JSON de referencia para la parte manual (CORS del bucket, policy del usuario
      `video-uploader`, ejemplo de bucket policy para OAC).
- [x] `README.md` con build, deploy, logs y cómo reprocesar.

### A4. Capa de datos del frontend (`src/sanity/`)
- [x] `env.ts` (validación + `apiVersion` fijo), `client.ts` (`server-only`, `useCdn: false`
      por la corrección 14, `perspective: "published"`).
- [x] `queries.ts`: `EVENTS_LIST` paginada sin galería, y `EVENT_GALLERY` por slug con solo los
      videos `ready`.
- [x] `fetch.ts` (tags + `revalidate: 3600`, y `[]` ante error), `image.ts`, `imageLoader.ts`.
- [x] `types.ts`: escritos a mano ahora. Typegen se activa en la Parte C, cuando haya proyecto.
- [x] `next.config.mjs`: agregar `cdn.sanity.io` como red de seguridad. Todas las imágenes de
      Sanity tienen que usar el loader propio: sin loader pasan por el optimizador de Vercel y
      gastan su cuota.

### A5. API routes
- [x] `api/video-upload/route.ts`: handler `OPTIONS` y CORS solo para los orígenes de
      `STUDIO_ORIGIN` (lista separada por comas: Studio desplegado y `http://localhost:3333`),
      validación del token (correcciones 5 y 9: permiso `update` sobre `event`, no el nombre del
      rol) con caché corta, tipo y tamaño (≤ 2 GB) y presign de un PUT sin metadata, con
      `requestChecksumCalculation: "WHEN_REQUIRED"` (corrección 12).
- [x] `api/revalidate/route.ts`: body crudo, `isValidSignature` y `revalidateTag("event")`.
- [x] `api/events/[slug]/gallery/route.ts`: galería bajo demanda, cacheada con el tag `event`.

### A6. Componentes y escalabilidad
- [x] `page.tsx`: fetch server-side de los últimos 6 y botón "Ver todos".
- [x] `src/app/eventos/page.tsx`: grilla paginada y metadata SEO.
- [x] `EventsSection.tsx`: eventos por props, `next/image` con loader de Sanity, blur y hotspot,
      fallback con gradiente.
- [x] `EventGalleryModal.tsx`: fetch de la galería al abrir y videos con `preload="none"` + poster.
- [x] Limpieza: eliminar `useEventMedia.ts`, los `events` y `EventItem` de `src/data`, y los
      helpers `getEvent*` y `/eventos/` de `isCDNAsset` en `cdn.ts`.

### A7. Scripts
- [x] `scripts/migrate-events-to-sanity.mjs`: evento 6, schema nuevo, `slug`, `alt`, `orderRank`
      (lexorank), `_key` determinísticas, `createIfNotExists` / `--force`, `--dry-run`. Primero
      crea el documento con el `rawKey` de cada video y **después** copia el video a
      `uploads/raw/`, para que la Lambda lo encuentre. La copia se hace bajando el video por
      CloudFront y subiéndolo con PUT, usando las credenciales de `video-uploader`
      (`CopyObject` necesitaría además `GetObject` sobre el origen). Variables alineadas con la
      tabla (`SANITY_PROJECT_ID`, no `NEXT_PUBLIC_SANITY_*`).
- [x] `scripts/cleanup-orphan-videos.mjs`: borra de `eventos/videos/*` lo que no esté referenciado,
      consultando con `perspective: "raw"` (corrección 11) para no borrar videos que solo están en
      un borrador. Con `--dry-run`.

### A8. Documentación
- [x] `CLAUDE.md` y `README.md` actualizados.
- [x] Guía de una página para el dueño.

### A9. Verificación del código
- [x] `npm run lint`, `npx tsc --noEmit` y `npm run build` en el root. El build tiene que andar
      **sin** variables de Sanity: la sección de eventos queda vacía, sin romper.
- [x] `npm --prefix studio run build`.
- [x] ~~`sam validate` del template~~ Reemplazado por el `sam deploy` real.
- [x] ~~Prueba local de la Lambda con `sam local invoke`~~ Reemplazada por la prueba de punta a
      punta de C1, contra la Lambda real.

---

# PARTE B: Configuración manual (vos)

> Cada tarea se ejecuta con una **guía paso a paso que arma Claude en ese momento**, a partir de la
> documentación oficial vigente.

### B1. Sanity
- [x] Crear el proyecto y el dataset `production` (público).
- [x] Invitar al dueño con el rol **Administrator** (Free no tiene Editor, corrección 9).
- [x] Tokens: `SANITY_LAMBDA_TOKEN` (Editor, para la Lambda) y `SANITY_API_WRITE_TOKEN` (temporal,
      para la migración). Confirmar que Free permite tokens con permiso Editor.
- [x] Deploy del Studio (`npm run studio:deploy`) y login de prueba del dueño.
- [x] Webhook de revalidación (se configura en C, cuando exista la URL del preview).

### B2. AWS
- [x] Revisar el estado actual: tipo de cuenta (legacy o "Free plan" de 6 meses), región, bucket,
      distribución CloudFront (OAC u OAI, bucket policy) y notificaciones existentes del bucket.
      Activar EventBridge desde la consola: `put-bucket-notification-configuration` reemplaza
      toda la configuración existente.
- [x] Instalar AWS CLI y SAM CLI, y crear credenciales de deploy con permisos acotados.
- [x] Activar las notificaciones a EventBridge en el bucket.
- [x] Aplicar la configuración CORS del bucket (`infra/video-pipeline/policies/cors.json`), con el
      origen del Studio desplegado y `http://localhost:3333`.
- [x] Regla de lifecycle: borrar `uploads/raw/` a los 2 días.
- [x] Crear el usuario IAM `video-uploader` (solo `PutObject` en `uploads/raw/*`) y sus claves.
- [x] Construir el layer de ffmpeg y hacer `sam deploy --guided` **en la región del bucket**
      (corrección 15).
- [x] Ajustar la bucket policy de CloudFront si no cubre `eventos/videos/*`.
- [x] AWS Budgets: alarma en USD 1.

### B3. Vercel
- [x] Node.js 22.x o 24.x.
- [x] Variables de entorno en Production y Preview (tabla abajo).

### B4. Local
- [x] `.env.local` y `studio/.env` con los valores reales.

---

# PARTE C: Integración, migración y salida a producción

### C1. Conectar y probar
- [x] ~~Typegen real~~ **Descartado:** typegen solo reconoce queries con `defineQuery` y las nuestras
      son dos, armadas con funciones. Se quedan los tipos manuales de `src/sanity/types.ts`.
- [x] Prueba del pipeline de punta a punta: Studio en local (`localhost:3333`) contra la API en
      local (`localhost:3000`), verificar que el video llega a `ready`, y medir el tiempo y los
      GB-s de la Lambda con un clip real (1 min en 4K y en 1080p). Proyectar contra los
      400.000 GB-s/mes. *(Funciona. Falta anotar los GB-s de un clip 4K y uno 1080p.)*
- [x] Webhook de Sanity: si apunta a un Preview, usar la URL fija de la rama y "Protection Bypass
      for Automation" (corrección 10). Prueba de publicar → aparece en segundos.
- [ ] Casos límite: video vertical, `.mov` HEVC HDR de iPhone (que se reproduzca en Safari y
      Chrome), archivo de 500 MB+, archivo que no es video, foto HEIC subida desde desktop,
      fallo de la Lambda, item trabado en `processing`, y publicar antes de que el video esté
      `ready`.

### C2. Migración
- [x] `--dry-run`, ejecutar, verificar los 6 eventos y que los videos lleguen a `ready`.
- [x] Revocar `SANITY_API_WRITE_TOKEN`.

### C3. QA y salida
- [ ] Safari iOS, Chrome Android y desktop. Home con 0, 1, 4, 6 y 7 eventos, `/eventos` y galería.
- [ ] Lighthouse contra `main`.
- [x] PR `sanity_integration` → `develop` → `main`, y webhook apuntando a producción.
- [x] Rollback: no borrar `eventos/evento-N/` de S3 hasta pasadas 2-3 semanas estables (pasó a "Mantenimiento posterior").
- [ ] Entregarle la guía al dueño.

---

## Variables de entorno

| Variable | Dónde | Secreta |
|---|---|---|
| `SANITY_PROJECT_ID`, `SANITY_DATASET` | Vercel, `.env.local` | no |
| `SANITY_REVALIDATE_SECRET` | Vercel, webhook de Sanity | **sí** |
| `AWS_REGION`, `AWS_S3_BUCKET` | Vercel | no |
| `AWS_UPLOADER_ACCESS_KEY_ID`, `AWS_UPLOADER_SECRET_ACCESS_KEY` | Vercel, `.env.local` (API local y migración) | **sí** |
| `STUDIO_ORIGIN` | Vercel y `.env.local` (CORS de `/api/video-upload`; lista separada por comas) | no |
| `SANITY_LAMBDA_TOKEN` | parámetro `NoEcho` de SAM → env var de la Lambda | **sí** |
| `SANITY_API_WRITE_TOKEN` | solo `.env.local`, temporal | **sí** |
| `SANITY_STUDIO_PROJECT_ID`, `SANITY_STUDIO_DATASET`, `SANITY_STUDIO_UPLOAD_API` | `studio/.env` | no |
| `RESEND_API_KEY`, `NEXT_PUBLIC_CDN_URL` | sin cambios | |

## Resumen de archivos

| Acción | Archivo |
|---|---|
| Nuevo | `studio/**` (config, cli, schemaTypes `event` y `s3Video`, `components/S3VideoInput.tsx`) |
| Nuevo | `infra/video-pipeline/` (`template.yaml`, `src/handler.mjs`, `layers/ffmpeg/`, `policies/`, README) |
| Nuevo | `src/sanity/{env,client,queries,fetch,image,imageLoader,types}.ts` |
| Nuevo | `src/app/api/{video-upload,revalidate}/route.ts`, `src/app/api/events/[slug]/gallery/route.ts` |
| Nuevo | `src/app/eventos/page.tsx`, `scripts/cleanup-orphan-videos.mjs`, `.env.example` |
| Modificar | `package.json`, `next.config.mjs`, `tsconfig.json`, `.eslintrc.json`, `.gitignore` |
| Modificar | `src/app/page.tsx`, `EventsSection.tsx`, `EventGalleryModal.tsx` |
| Modificar | `src/data/index.ts`, `src/data/types.ts`, `src/app/api/lib/cdn.ts` |
| Modificar | `scripts/migrate-events-to-sanity.mjs`, `CLAUDE.md`, `README.md` |
| Eliminar | `src/hooks/useEventMedia.ts` |

## Fuentes oficiales consultadas

- AWS SAM, evento S3 (bucket del mismo template): https://docs.aws.amazon.com/serverless-application-model/latest/developerguide/sam-property-function-s3.html
- AWS SAM, evento EventBridgeRule: https://docs.aws.amazon.com/serverless-application-model/latest/developerguide/sam-property-function-eventbridgerule.html
- S3, estructura de eventos en EventBridge: https://docs.aws.amazon.com/AmazonS3/latest/userguide/ev-events.html
- S3, estructura de mensajes de eventos (keys URL-encoded): https://docs.aws.amazon.com/AmazonS3/latest/userguide/notification-content-structure.html
- S3, `PutBucketNotificationConfiguration`: https://docs.aws.amazon.com/AmazonS3/latest/API/API_PutBucketNotificationConfiguration.html
- Lambda, cuotas: https://docs.aws.amazon.com/lambda/latest/dg/gettingstarted-limits.html
- Lambda, almacenamiento efímero: https://docs.aws.amazon.com/lambda/latest/dg/configuration-ephemeral-storage.html
- URLs firmadas y headers `x-amz-*` (SDK Java): https://docs.aws.amazon.com/sdk-for-java/latest/developer-guide/examples-s3-presign.html
- SigV4 con query string: https://docs.aws.amazon.com/AmazonS3/latest/developerguide/sigv4-query-string-auth.html
- S3 CORS: https://docs.aws.amazon.com/AmazonS3/latest/userguide/ManageCorsUsing.html
- S3 CORS, troubleshooting: https://docs.aws.amazon.com/AmazonS3/latest/userguide/cors-troubleshooting.html
- CloudFront OAC: https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/private-content-restricting-access-to-s3.html
- MediaConvert, precios: https://aws.amazon.com/mediaconvert/pricing
- AWS Free Tier: https://aws.amazon.com/free/faqs/
- Sanity, autenticación custom (`loginMethod`): https://www.sanity.io/docs/studio/custom-auth
- Sanity, referencia de `LoginMethod`: https://reference.sanity.io/sanity/index/LoginMethod/
- Sanity, changelog v5.8.1 (auth): https://www.sanity.io/docs/changelog/studio-NS44LjA
- Sanity, API de webhooks: https://www.sanity.io/docs/http-reference/webhooks
- Sanity, buenas prácticas de webhooks: https://www.sanity.io/docs/content-lake/webhook-best-practices
- Sanity, Access API (`users/me`, `user-permissions/me/check`): https://www.sanity.io/docs/content-lake/build-a-custom-role-with-the-access-api
- Sanity, planes: https://www.sanity.io/docs/platform-management/plans-and-payments
- Plugin comunitario de referencia: https://www.sanity.io/plugins/remote-files
- Sanity, precios y roles por plan: https://www.sanity.io/pricing
- Lambda, timeout: https://docs.aws.amazon.com/lambda/latest/dg/configuration-timeout.html
- EventBridge, precios: https://aws.amazon.com/eventbridge/pricing/
- AWS SDK JS v3, checksums de S3: https://docs.aws.amazon.com/sdk-for-javascript/v3/developer-guide/s3-checksums.html
