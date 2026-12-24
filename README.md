# Harish · Portfolio

A personal portfolio for Harish Thangadurai, Site Reliability Engineer at NielsenIQ. Version three. Built with Astro, TypeScript and custom CSS: static pages, local fonts, very little JavaScript, and one live 3D page about the homelab.

[Visit the portfolio](https://harish2k01.xyz) · [First version](https://v1.harish2k01.xyz)

## Run locally

Requires Node.js 24 (Node 22.12+ is supported) and npm.

```sh
npm ci
npm run dev
```

Open the address printed by Astro (normally `http://127.0.0.1:4321`).

```sh
npm run validate  # Astro/TypeScript diagnostics, build, output checks
npm run preview   # preview the production build
```

## What's included

- **Home**: hero, a peek at Olympus with a live node count, four featured projects, the latest three blog articles, about and skills, a career road driven by scrolling, the time machine, and contact.
- **Olympus** (`/olympus/`): the homelab as a 3D rack drawn from live data. Every machine can be selected. A pretend copy of this website shows what a commit, a broken commit and a pulled plug do; those controls never touch the real cluster.
- **Time machine**: pick a year and reach 88 mph with the throttle, the button, or by typing `88`. It leads to earlier versions of this site or a 1985 look. Destinations are in `src/data/destinations.ts`.
- **Projects**: four project stories and an archive.
- Mobile navigation, skip link, focus styles, reduced-motion versions, print styles, metadata, sitemap, robots.txt and a real 404 page.

Fonts are bundled. The only external script is a deferred Umami tracker from `umami.harish2k01.xyz`, limited to `harish2k01.xyz` so previews are not counted.

## Live rack

```
browser -> /api/rack.json on this site -> NGINX in the site's pod -> olympus-rack service (Iris) inside the cluster
```

Iris publishes a small read-only feed on a separate port that has no public route. It contains machine names, roles, sizes, load and pod counts. It has no IP addresses, workload names, namespaces or credentials. NGINX requests one fixed address, forwards nothing from the visitor, and caches the answer for 15 seconds. The internal address is set with `RACK_UPSTREAM`.

For live data in development, forward the feed before `npm run dev`:

```sh
kubectl -n olympus port-forward svc/olympus-rack 8081:8081
```

| Change in the homelab           | What the page does                                                    |
| ------------------------------- | --------------------------------------------------------------------- |
| New worker node                 | Appears with its own character and cable; shelves are added as needed |
| New node running on Proxmox     | Drawn inside its host when the guest's name contains the node's name  |
| Node not ready                  | Goes grey and is marked as down                                       |
| Node removed                    | Disappears                                                            |
| Feed older than five minutes    | Labelled with its age                                                 |
| Feed unreachable                | Shows the last known hardware without readings                        |
| Other Proxmox guest             | Hidden unless listed in `RACK_GUESTS` on Iris                         |
| New machine outside the cluster | Needs a metrics exporter and scrape job first, like the Raspberry Pi  |

Preview these in development with `/olympus/?scenario=` and `newnode`, `newvm`, `many`, `down`, `removed`, `stale` or `offline`.

Set a node's hardware model with an annotation:

```sh
kubectl annotate node <name> rack.harish2k01.xyz/model="Mini PC"
```

The switch is drawn from `src/data/machines.ts`; it does not report live data. Personal notes and characters are in the same file, and unknown machines get a default character.

## Edit the content

| File                            | Purpose                                                      |
| ------------------------------- | ------------------------------------------------------------ |
| `src/data/profile.ts`           | Identity, social links, career milestones, education, skills |
| `src/data/projects.ts`          | Featured project stories and archive                         |
| `src/data/machines.ts`          | Notes and characters for machines, and the switch            |
| `src/data/destinations.ts`      | Time machine years and links                                 |
| `src/data/blog.json`            | Article snapshot, generated from RSS                         |
| `src/data/activity.json`        | Repository snapshot, generated from GitHub                   |
| `src/pages/index.astro`         | Homepage structure and content                               |
| `src/scripts/olympus/`          | The 3D scene and characters                                  |
| `src/lib/rack.ts`, `cluster.ts` | Live feed handling, and the pretend rollout                  |
| `src/styles/global.css`         | Theme and shared styles                                      |

Update career milestones, project descriptions, and social links in the data files above. Layout and styling are separate from the content.

`npm run build` fetches the latest three Tech Bytes articles from RSS. Local builds fall back to the committed snapshot if the feed is unavailable. `npm run blog:refresh` is strict and fails without modifying the snapshot when RSS is invalid or unavailable. CI uses `BLOG_MODE=snapshot` for deterministic validation. The publisher fetches strictly before building, then freezes that snapshot for Docker.

The build also reads each public repository's last change from GitHub, with the same fallback. A public repository with the `portfolio` topic and a description is added to the project archive automatically.

Tech Bytes and Medium profile links remain visible. No feed request runs in the visitor's browser. Publishing a new article requires no portfolio commit.

## Build for your domain

The default canonical origin is `https://harish2k01.xyz`. To change it, set `SITE_URL` in the build process or update `astro.config.mjs`.

```sh
SITE_URL=https://your-domain.example npm run build
```

PowerShell:

```powershell
$env:SITE_URL = 'https://your-domain.example'
npm run build
```

Serve `dist/` with any static web server. Preserve directory routes such as `/projects/homelab-ops/` and configure missing URLs to return HTTP 404 with `404.html`.

## Self-host with Docker

```sh
npm run blog:refresh
docker compose up --build -d
```

Visit `http://localhost:8080`. Compose binds to loopback by default, ready for a reverse proxy on the same host. Change the port binding intentionally if your proxy runs elsewhere. Optional Compose variables: `PORT` and `SITE_URL` (see `.env.example`).

Build/run without Compose:

```sh
npm run blog:refresh
docker build --build-arg SITE_URL=https://harish2k01.xyz -t portfolio-next:local .
docker run -d --name portfolio-next -p 8080:8080 portfolio-next:local
```

The runtime uses unprivileged NGINX on port 8080. `/healthz` is available for health probes. HTML revalidates, content-hashed assets have immutable caching, and unknown routes retain HTTP 404. Terminate TLS at your existing ingress or reverse proxy.

## GitHub Actions and Kubernetes

PRs carry exactly one of `major`, `minor`, or `patch`. After merging to `main`, the workflow creates the next Git tag and GitHub release, then publishes a multi-platform image to `ghcr.io/harish2k01/portfolio-next`.

A daily workflow scheduled for midnight UTC (05:30 IST) checks the latest three articles against the latest stable release's published image. GitHub may delay the actual start. If content is unchanged and publication is complete, it skips rebuilding and registry writes. Changed content builds from the same release commit—or reuses an existing matching image—and updates the version alias without creating a Git tag or release for the article update. Feed failures preserve the existing image. The workflow also retries incomplete publications and processes pending code releases.

See [RELEASING.md](RELEASING.md) for image tags, content refreshes, retry behavior, and rollback.

The reusable `portfolio-next` Helm chart lives in [helm-charts](https://github.com/harish2k01/helm-charts/tree/main/charts/portfolio-next). Argo CD configuration and environment values live in [homelab-ops](https://github.com/harish2k01/homelab-ops). Publishing the latest release updates the deployment's image tag and digest through the existing reusable version-update workflow. Changed digests roll out new pods; unchanged images and values produce no rollout.

The repository's workflows use a dedicated ARC runner and fetch RSS directly from the in-cluster Ghost service. These workflows are configured for this portfolio's infrastructure; a fork needs its own runner, feed access, registry, and deployment configuration. Local Astro and Docker builds can run independently. See [DEPLOYMENT.md](DEPLOYMENT.md) for the hosting architecture and workflow configuration.

## Verification

`npm run validate` checks types, builds all eight HTML pages, checks local route/anchor/asset integrity, verifies essential retained content and sitemap routes, keeps the 3D engine and internal addresses off the other pages, and exercises RSS/release/image decision logic.

CI additionally builds and runs the actual production container. Browser review should cover desktop and narrow mobile widths, the menu, keyboard tab navigation, the rack, the time machine, copy feedback, and project pages.

## Rights

No open-source license has been assigned. The portrait and personal writing remain the owner's content. Bundled font packages retain their own license notices in their package distributions. Model credits and licensing for the DeLorean are documented in [THIRD_PARTY_ASSETS.md](THIRD_PARTY_ASSETS.md).

The npm manifest has `private: true` to prevent accidental npm publication; it does not control GitHub repository visibility.
