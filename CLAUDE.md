# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

```bash
npm run dev            # Start development server (localhost:3000)
npm run build          # Build for production
npm run start          # Start production server
npm run lint           # Run ESLint
npm run studio:dev     # Sanity Studio en localhost:3333 (paquete aparte en studio/)
npm run studio:deploy  # Deploy del Studio a *.sanity.studio
npm run typegen        # Tipos de Sanity (ver Parte C del roadmap)
```

No test framework is configured.

## Architecture

Next.js 14 App Router project (TypeScript + Tailwind CSS) for a DJ/sound equipment rental company in Mendoza, Argentina.
Event content lives in **Sanity**; event videos live in **S3 + CloudFront**, transcoded by a Lambda with ffmpeg.
Full plan and rationale: [roadmaps/sanity_integration_roadmap.md](roadmaps/sanity_integration_roadmap.md).

### Key structure

- **[src/app/](src/app/)** — App Router pages and API routes
  - `page.tsx` — Landing page (server component). Shows 4 featured events (expanding panels): the ones picked
    in the `homePage` singleton ("Página de inicio" in the Studio), filled up to 4 with the first events by Studio
    order (`getHomeFeatured`). Plan: [roadmaps/featured_events_roadmap.md](roadmaps/featured_events_roadmap.md)
  - `eventos/page.tsx` — Paginated list of all events (`?page=N`)
  - `layout.tsx` — Root layout with metadata, fonts, and FloatingWhatsApp
  - `api/contact/` — Contact form handler using Resend for email
  - `api/video-upload/` — Signs direct S3 uploads for the Studio (validates the user's Sanity token)
  - `api/revalidate/` — Sanity webhook → `revalidateTag("event")`
  - `api/events/[slug]/gallery/` — Event gallery on demand (used by the modal)
  - `api/lib/` — CDN URL helpers (logo and combos)
- **[src/sanity/](src/sanity/)** — Sanity client (`server-only`), GROQ queries, cached fetch, image helpers and next/image loader
- **[src/components/sections/](src/components/sections/)** — Page sections (Hero, About, Combos, Events, EventsGrid, Contact)
- **[src/components/layout/](src/components/layout/)** — Navbar, Footer
- **[src/components/modals/](src/components/modals/)** — ComboModal, EventGalleryModal, EventGalleryManager (fetches the gallery on demand)
- **[src/components/ui/](src/components/ui/)** — Shared UI primitives (Button, EventCard, FloatingWhatsApp, SectionLabel)
- **[src/data/index.ts](src/data/index.ts)** — Static content: combos only
- **[studio/](studio/)** — Standalone Sanity Studio (own `package.json`, React 19). Excluded from the root tsconfig/eslint
- **[infra/video-pipeline/](infra/video-pipeline/)** — SAM stack: Lambda `transcode-video` + ffmpeg layer, triggered by EventBridge
- **[scripts/](scripts/)** — One-shot migration to Sanity and orphan-video cleanup

### Design system

Tailwind config defines the brand palette:
- `primary`: turquoise `#25F4D1`
- `secondary`: slate `#1E293B`
- `dark`: navy `#10221F`

Path alias `@/*` maps to `src/*`.

### Media

- **Event photos:** Sanity (`cdn.sanity.io`). Always render them with `loader={sanityImageLoader}`
  (`src/sanity/imageLoader.ts`); without the loader they go through Vercel's optimizer and use its quota.
- **Event videos:** the Studio uploads to `s3://<bucket>/uploads/raw/<uuid>.<ext>`; the Lambda writes
  `eventos/videos/<uuid>/video.mp4` + `poster.jpg` and patches the `s3Video` item in Sanity. Only
  `status == "ready"` videos are shown on the site.
- **Logo and combos:** CloudFront (`NEXT_PUBLIC_CDN_URL`), `unoptimized` via `isCDNAsset`.

### Caching

Sanity reads use `useCdn: false` and Next's data cache with tag `event` and `revalidate: 3600`.
The Sanity webhook calls `/api/revalidate` on publish, with filter
`_type in ["event", "homePage"] && !(_id in path("drafts.**"))` and triggers Create, Update and Delete. Without `SANITY_PROJECT_ID` everything
returns empty results so the build never breaks.

### Environment variables

| Variable | Purpose |
|---|---|
| `RESEND_API_KEY` | Sends contact form emails via Resend |
| `NEXT_PUBLIC_CDN_URL` | CloudFront base URL for media assets |
| `SANITY_PROJECT_ID`, `SANITY_DATASET` | Public read of the Sanity dataset |
| `SANITY_REVALIDATE_SECRET` | Webhook signature secret |
| `AWS_REGION`, `AWS_S3_BUCKET` | Bucket for video uploads |
| `AWS_UPLOADER_ACCESS_KEY_ID`, `AWS_UPLOADER_SECRET_ACCESS_KEY` | IAM user `video-uploader` (PutObject on `uploads/raw/*` only) |
| `STUDIO_ORIGIN` | Comma-separated CORS origins for `/api/video-upload` |
| `SANITY_API_WRITE_TOKEN` | Local only, temporary (migration) |

Studio variables (`studio/.env`): `SANITY_STUDIO_PROJECT_ID`, `SANITY_STUDIO_DATASET`, `SANITY_STUDIO_UPLOAD_API`, `SANITY_STUDIO_HOST`.
