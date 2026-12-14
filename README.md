# Master Event

Sitio de Master Event (sonido, DJ, luces y pantalla LED para eventos en Mendoza).
Next.js 14 (App Router) + Tailwind, con los eventos administrados desde Sanity.

## Partes del proyecto

| Carpeta | Qué es | Dónde corre |
|---|---|---|
| `/` (`src/`) | Sitio público y API routes | Vercel |
| `studio/` | Panel de Sanity para cargar eventos (paquete aparte, React 19) | `*.sanity.studio` |
| `infra/video-pipeline/` | Lambda con ffmpeg que procesa los videos | AWS (SAM) |
| `scripts/` | Migración a Sanity y limpieza de videos huérfanos | Local |

```
Studio ──(token del usuario)──► /api/video-upload ──► URL firmada
   │                                                      │
   └──────────── PUT directo ─────────────────────────────► S3 uploads/raw/
                                                          │ EventBridge
                                                          ▼
                                          Lambda ffmpeg → eventos/videos/<id>/
                                                          │ patch
Sitio ◄── revalidate (webhook) ◄── Publicar ◄── Sanity ◄──┘
```

El plan completo está en [roadmaps/sanity_integration_roadmap.md](roadmaps/sanity_integration_roadmap.md).

## Desarrollo local

Requisitos: Node 22 (el Studio necesita ≥ 22.12).

```bash
cp .env.example .env.local          # completar valores
cp studio/.env.example studio/.env
npm install
npm --prefix studio install

npm run dev           # sitio en http://localhost:3000
npm run studio:dev    # Studio en http://localhost:3333
```

Sin `SANITY_PROJECT_ID` el sitio funciona igual, con la sección de eventos vacía.

## Verificación

```bash
npm run lint
npx tsc --noEmit
npm run build
npm --prefix studio run build
```

## Deploy

- **Sitio:** Vercel (Node 22.x), variables de entorno según `.env.example`.
- **Studio:** `npm run studio:deploy`.
- **Pipeline de video:** ver [infra/video-pipeline/README.md](infra/video-pipeline/README.md).

## Scripts

```bash
npm run migrate:events -- --dry-run   # migración inicial de los eventos de S3 a Sanity
npm run cleanup:videos -- --dry-run   # borra videos de S3 que ya no usa ningún evento
```

## Guía para el dueño

[docs/guia-dueno.md](docs/guia-dueno.md): cómo cargar un evento con fotos y videos.
