# Harish · Portfolio

A personal portfolio for Harish Thangadurai, Site Reliability Engineer at NielsenIQ. Version three. Built with Astro, TypeScript and custom CSS: static pages, local fonts, and three.js for a live 3D model of the homelab.

[Visit the portfolio](https://harish2k01.xyz) · [First version](https://v1.harish2k01.xyz) · [Second version](https://v2.harish2k01.xyz)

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

- **Home**: photo, name and intro, the live 3D rack with a word on the cluster behind it, six projects with diagrams, a two-sided experience line, about, skills, the latest three blog articles, and a contact form.
- **Homelab** (`/rack/`): the homelab in 3D, drawn from live data. Every machine comes out of the rack, can be turned around, and shows its readings. The Raspberry Pi and the phone share a shelf, which slides out first. A machine that is down loses its lights, also at its port on the switch. Below it: a short animation of an update, what the homelab is for, and a link to the Olympus Handbook (`docs.harish2k01.in`).
- **GitOps** (`/deploy/`): how the cluster is updated, as a simulation. A release, a broken one, more copies, a change by hand, a deleted pod or a pulled plug travels from Git through Argo CD to the machines. It runs in the browser and never touches the real cluster. A link such as `/deploy/#broken` starts an action.
- **DeLorean**: turns in the corner of every page, or at the end of it on phones and tablets, and drives to an older version of this site. The drive is a short film, fetched only when the menu opens. Destinations are in `src/data/versions.ts`.
- **Projects**: seven project stories with diagrams, and an archive.
- Mobile navigation, skip link, focus styles, reduced-motion versions, print styles, a link preview picture for every page (`npm run asset:og` after a build), structured data, sitemap, robots.txt and a real 404 page.

Fonts are bundled. The only external script is a deferred Umami tracker from `umami.harish2k01.xyz`, limited to `harish2k01.xyz` and `www` so previews are not counted. It also reports web vitals, JavaScript errors and clicks on links to other sites, and ignores a few known crawlers.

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
| New worker node                 | Takes a free slot in the rack as a mini PC; there is room for four    |
| New node running on Proxmox     | Listed inside its host when the guest's name contains the node's name |
| Node not ready                  | Its lights go out and it is marked down                               |
| Node removed                    | Disappears                                                            |
| Feed older than five minutes    | Labelled with its age                                                 |
| Feed unreachable                | Shows the last known hardware without readings                        |
| Other Proxmox guest             | Hidden unless listed in `RACK_GUESTS` on Iris                         |
| New machine outside the cluster | Needs a metrics exporter and scrape job first, like the Raspberry Pi  |

Preview these in development with `/rack/?scenario=` and `newnode`, `newvm`, `many`, `down`, `removed`, `stale` or `offline`.

Set a node's hardware model with an annotation:

```sh
kubectl annotate node <name> rack.harish2k01.xyz/model="Mini PC"
```

The switch and the phone do not report live data. Personal notes for every machine are in `src/data/machines.ts`, and unknown machines get a default note.

## Contact form

```
browser -> /api/contact on this site -> NGINX in the site's pod -> contact sender inside the cluster -> mail server
```

`contact/` is a small Go program without dependencies. It is built into the same image, but runs as its own deployment, so the public web server never holds the mail password. It writes to one address, set when it starts; nothing a visitor sends can change that. Messages are not stored or logged.

- It sends as a mail account, and always encrypted: port 465 starts with TLS, any other port must switch to it (STARTTLS) before signing in. The visitor's address is only used as "Reply-To".
- Against spam: a hidden trap field, a signed ticket with the time the form was opened, and no more than 5 messages an hour from one visitor and 20 from everyone. Only pages of this site can use it.
- The form is hidden until the sender says it is ready. Without a password, or when the sender is down, the page shows the email address alone.

| Setting                 | Purpose                                                          |
| ----------------------- | ---------------------------------------------------------------- |
| `CONTACT_FROM`          | Sender: `Name <address>`, or an address alone                    |
| `CONTACT_TO`            | Where messages arrive                                            |
| `CONTACT_PASSWORD_FILE` | File with the password, read each time (`/run/contact/password`) |
| `SMTP_ADDR`             | Mail server and port (`smtp.mail.me.com:587`)                    |
| `SMTP_USER`             | Account it signs in with, when that is not the sender's address  |
| `CONTACT_UPSTREAM`      | Where NGINX finds the sender (set in the image for the homelab)  |

Its tests run with every image build, or with `go test ./...` in `contact/`. In development, `npm run dev` passes `/api/contact` on to `127.0.0.1:8082`.

## How the 3D works

Everything is modelled in code, without downloaded models.

- **Rack** (`src/scripts/rack/`): while it moves, each frame is drawn once. When it is still, `develop.ts` averages a few hundred frames lit from different directions, which gives soft shadows and dark corners close to an offline render. The shadow on the floor is averaged separately, from above, so it looks the same moving and still.
- **Machines** (`models/`): each machine is built by a Blender script and saved to `src/assets/models/`. After changing one, run `BLENDER=<path to blender> node models/build.mjs [name]`. Blender is not needed to build the site.
- **DeLorean film** (`models/fire.py`, `flames.py`, `film.py`): simulates the fire, films it, then renders the drive. `encode.py` joins the frames. The finished films are in `src/assets/film/`.
- **DeLorean** (`src/scripts/car/`): never stands still, so its shading is worked out ahead of time and stored in `shade.bin`. After changing the model, run `bake.ts` as described at the top of that file, or the shading will not line up.
- While the 3D version loads, a line drawing (`src/lib/outline.ts`) is shown from the same viewpoint; then the machines arrive one by one. If the camera or the cabinet changes, change the drawing too.
- **Phones and tablets** get the same model with a plainer way of drawing it. Every frame is drawn once, straight to the screen; only large parts throw a shadow, and only when something moved; the door is folded back; and what everything reflects comes ready made from a `.room` file (`src/scripts/room.ts`), because some phones draw the usual calculation as plain black. It starts as sharp as the screen allows and gives up some of that if the device cannot keep up. The same version takes over when a browser takes the graphics memory back. Without WebGL 2 there is a single picture and the list.
- **To see how a phone copes**, open the page with `?fps` at the end. A small box shows the frames a second, the size of the picture and any errors.
- **After changing the cabinet or the surroundings**, prepare those files again: `npm run dev` in one terminal and `npm run asset:rooms` in another. It needs Chrome and a graphics card, and takes under a minute.
- With reduced motion, nothing moves by itself.

## Edit the content

| File                           | Purpose                                                           |
| ------------------------------ | ----------------------------------------------------------------- |
| `src/data/profile.ts`          | Identity, social links, career milestones, education, skills      |
| `src/data/projects.ts`         | Project stories and archive; `featured` ones are on the home page |
| `src/data/machines.ts`         | Notes for machines, the switch and the phone                      |
| `src/data/versions.ts`         | Where the DeLorean goes                                           |
| `src/data/blog.json`           | Article snapshot, generated from RSS                              |
| `src/data/activity.json`       | Repository snapshot, generated from GitHub                        |
| `src/pages/index.astro`        | Homepage structure and content                                    |
| `src/scripts/rack/`, `car/`    | The 3D rack and the DeLorean                                      |
| `src/lib/rack.ts`, `gitops.ts` | Live feed handling, and the GitOps simulation                     |
| `src/styles/global.css`        | Theme and shared styles                                           |

Update career milestones, project descriptions, and social links in the data files above. Layout and styling are separate from the content.

`npm run build` fetches the latest three Tech Bytes articles from RSS, with a small copy of each cover in `src/data/covers/`. Local builds fall back to the committed snapshot if the feed is unavailable. `npm run blog:refresh` is strict and fails without modifying the snapshot when RSS is invalid or unavailable. CI uses `BLOG_MODE=snapshot` for deterministic validation. The publisher fetches strictly before building, then freezes that snapshot for Docker.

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
docker build --build-arg SITE_URL=https://harish2k01.xyz -t portfolio-v3:local .
docker run -d --name portfolio-v3 -p 8080:8080 portfolio-v3:local
```

The runtime uses unprivileged NGINX on port 8080. `/healthz` is available for health probes. HTML revalidates, content-hashed assets have immutable caching, and unknown routes retain HTTP 404. Terminate TLS at your existing ingress or reverse proxy.

## GitHub Actions and Kubernetes

PRs carry exactly one of `major`, `minor`, or `patch`. After merging to `main`, the workflow creates the next Git tag and GitHub release, then publishes a multi-platform image to `ghcr.io/harish2k01/portfolio-v3`.

A daily workflow scheduled for midnight UTC (05:30 IST) checks the latest three articles against the latest stable release's published image. GitHub may delay the actual start. If content is unchanged and publication is complete, it skips rebuilding and registry writes. Changed content builds from the same release commit—or reuses an existing matching image—and updates the version alias without creating a Git tag or release for the article update. Feed failures preserve the existing image. The workflow also retries incomplete publications and processes pending code releases.

See [RELEASING.md](RELEASING.md) for image tags, content refreshes, retry behavior, and rollback.

The Helm chart, its values and the Argo CD application live in [homelab-ops](https://github.com/harish2k01/homelab-ops/tree/main/charts/portfolio-v3). Publishing the latest release updates the deployment's image tag and digest through the existing reusable version-update workflow. Changed digests roll out new pods; unchanged images and values produce no rollout.

Most jobs run on GitHub-hosted runners; a small runner in the cluster fetches RSS directly from the Ghost service there. These workflows are configured for this portfolio's infrastructure; a fork needs its own runner, feed access, registry, and deployment configuration. Local Astro and Docker builds can run independently. See [DEPLOYMENT.md](DEPLOYMENT.md) for the hosting architecture and workflow configuration.

## Verification

`npm run validate` checks types, builds all nine HTML pages, checks local route/anchor/asset integrity, verifies essential retained content and sitemap routes, keeps the 3D engine and internal addresses off the other pages, and exercises RSS/release/image decision logic.

CI additionally builds and runs the actual production container. Browser review should cover desktop and narrow mobile widths, the menu, keyboard tab navigation, the rack, the time machine, copy feedback, and project pages.

## Rights

No open-source license has been assigned. The portrait and personal writing remain the owner's content. Bundled font packages retain their own license notices in their package distributions. Third-party notes are in [THIRD_PARTY_ASSETS.md](THIRD_PARTY_ASSETS.md).

The npm manifest has `private: true` to prevent accidental npm publication; it does not control GitHub repository visibility.
