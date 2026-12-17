# cadence

**cadence** — *Turn static visuals into 3D motion.*

Cadence transforms flat artwork into reactive 3D scenes right in your browser. Choose a spatial formation, load your frames, customize the stage appearance, and export clean loops—or drive scenes programmatically through the Model Context Protocol (MCP).

---

## Highlights

- **WebGL Story & Scene Engine (`StoryScene.client.vue`)** — Custom Three.js scene pipeline (`createStoryEngine.ts`, `cardsRenderer.ts`, `phonesRenderer.ts`) with dedicated `maskPass`, `postPass`, and `wakePass` rendering passes.
- **Physics-Driven Scroll Choreography** — Second-order spring scroll smoothing (`spring.ts`), GSAP `ScrollTrigger` timeline evaluation (`timeline.ts`), and Lenis smooth scrolling synchronized across sections.
- **Interactive Showcase Modules**:
  - **Hero & Library** (`Hero.vue`, `Library.vue`) — Kinetic typography and scene wall reveal.
  - **Spatial Formations (`Categories.vue`)** — Interactive 3D card formations, depth sorting, and paper/air motion physics (`categories.ts`, `paper.ts`, `sort.ts`).
  - **Customization & Distortion (`Customization.vue`, `Distortion.vue`)** — Stage looks (`looks.ts`), real-time distortion controls, and background Web Worker processing (`maker.worker.ts`).
  - **AI Agent Bridge / MCP (`Agents.vue`)** — Showcases Model Context Protocol integration with Claude, ChatGPT, and Cursor for inserting and sequencing 3D scenes via natural language.
  - **Multi-Device Handoff (`Devices.vue`)** — 3D iPhone GLB preview (`public/devices/iphone.glb`) and cross-device layout framing.
  - **Export Pipeline (`Export.vue`)** — Interactive controls for aspect ratios (`3:4`, `4:5`, `9:16`, `1:1`, `4:3`, `16:9`), output resolutions (`720p`, `1080p`, `2K`, `4K`), frame rates (`24`, `25`, `30`, `60` FPS), and MP4/WebM output.
  - **Pricing & Plans (`Pricing.vue`)** — Sandbox (free, browser-local), Starter (free synced workspace), and Studio Pro ($15/month or $120/year with 4K, unlimited renders, and MCP bridge).
- **Prerendered Legal Suite (`/legal/[slug]`)** — Markdown-backed legal documents (`terms`, `privacy`, `cookies`, `acceptable-use`, `refunds`, `license`) prerendered via Nitro.
- **UI Craft & SEO** — Fine-pointer interactive scroll ruler (`ScrollRuler.client.vue`), consent management (`AppConsent.client.vue`), custom 404 film experience (`NotFoundFilm.vue`), and structured JSON-LD metadata (`useSeo.ts`).

---

## Tech Stack

| Layer | Technologies |
| --- | --- |
| **Framework** | Nuxt 4 (`4.4.2`), Vue 3 (`3.5.47`), TypeScript (`5.8.2`) |
| **3D & Rendering** | Three.js (`0.187.0`), custom WebGL render passes, Web Workers |
| **Animation & Scroll** | GSAP (`3.15.1`), Lenis (`1.3.30`), `@vueuse/core` |
| **Deployment** | Vercel (`vercel.json` targeting `nuxtjs`) with Nitro static prerendering |

---

## Project Structure

```text
cadenceorg/
├── app/
│   ├── assets/css/                 # Global styles and theme tokens
│   ├── components/                 # Story sections, WebGL canvas, nav, ruler, pricing, legal blocks
│   ├── composables/                # useStory, useSeo, useConsent, useAnalytics, useLoader, useRuler, etc.
│   ├── data/
│   │   ├── legal.ts                # Legal document sources (Terms, Privacy, Cookies, Acceptable Use, Refunds, License)
│   │   └── pricing.ts              # Sandbox, Starter, and Studio Pro plan definitions
│   ├── pages/
│   │   ├── index.vue               # Main scroll-choreographed landing experience
│   │   ├── legal/[slug].vue        # Dynamic prerendered legal pages
│   │   └── [...missing].vue        # Catch-all 404 page
│   ├── plugins/                    # Client boot, loader, consent, hash, and analytics plugins
│   ├── utils/
│   │   ├── scene/                  # Three.js engine, card/phone renderers, mask/post/wake passes
│   │   └── story/                  # Timeline, spring/air physics, depth sort, looks, export ring math
│   └── workers/
│       └── maker.worker.ts         # Background worker for asset/geometry processing
├── public/
│   ├── devices/iphone.glb          # 3D device model
│   ├── fonts/                      # InterTight variable font
│   ├── robots.txt
│   ├── site.webmanifest
│   └── sitemap.xml
├── server/plugins/
│   └── loader.ts                   # Server-side initial loader injection
├── nuxt.config.ts
├── package.json
├── tsconfig.json
└── vercel.json
```

---

## Getting Started

### 1. Install Dependencies

```bash
npm install
```

*(Runs `nuxt prepare` automatically via `postinstall`.)*

### 2. Start Development Server

```bash
npm run dev
```

### 3. Build, Generate, or Preview

```bash
# Production build (Vercel / Nitro)
npm run build

# Static site generation
npm run generate

# Local preview of production build
npm run preview
```

---

## Prerendered Routes

- `/`
- `/legal/terms`
- `/legal/privacy`
- `/legal/cookies`
- `/legal/acceptable-use`
- `/legal/refunds`
- `/legal/license`
