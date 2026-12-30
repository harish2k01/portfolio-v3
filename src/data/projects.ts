import activity from "./activity.json";

export interface Project {
  slug: string;
  name: string;
  group: "infrastructure" | "apps";
  /** Shown on the homepage. */
  featured: boolean;
  description: string;
  tags: string[];
  repo: string;
  /** Somewhere to see or get it, besides the code. */
  link?: { label: string; url: string };
  /** What its drawing shows, for people who can't see it. */
  drawing: string;
  problem: string;
  /** A few bold words to skim by, then the rest. */
  approach: { lead: string; text: string }[];
  takeaway: string;
}

export const projects: Project[] = [
  {
    slug: "homelab-ops",
    name: "Homelab Ops",
    group: "infrastructure",
    featured: true,
    description:
      "Everything my Kubernetes cluster runs, written down in Git and kept in step by Argo CD. More than fifty applications, from networking and storage to this website.",
    tags: ["Kubernetes", "Argo CD", "Helm", "Kustomize", "Talos Linux"],
    repo: "https://github.com/harish2k01/homelab-ops",
    link: { label: "Read the handbook", url: "https://docs.harish2k01.in/" },
    drawing:
      "Changes go from Git to Argo CD to the cluster, and Argo CD keeps checking that they still match.",
    problem:
      "With this many services, a few changes made by hand are enough to lose track of what should be running. I wanted one place that says so, where every change can be read before it happens.",
    approach: [
      {
        lead: "Easy to add, easy to remove.",
        text: "Each application is one small file. Argo CD watches the folder they are in, so adding a file deploys an application and removing it takes the application away.",
      },
      {
        lead: "Merging is the deploy.",
        text: "GitHub never touches the cluster: Argo CD pulls from Git, and puts back anything that was edited by hand.",
      },
      {
        lead: "No surprises.",
        text: "Every pull request shows what it would add, change or remove in the live cluster, with a warning when data would be deleted.",
      },
      {
        lead: "Secrets included.",
        text: "Passwords and keys live in Git too, sealed so that only the cluster can open them.",
      },
      {
        lead: "Two front doors.",
        text: "Public and private traffic come in through separate gateways. An application is only reachable from the internet if it asks to be, and then through a Cloudflare Tunnel.",
      },
      {
        lead: "Built to lose a machine.",
        text: "Longhorn keeps two copies of application data on different machines, CloudNativePG looks after most of the databases, and alerts reach me on Discord.",
      },
      {
        lead: "Written down.",
        text: "The Olympus Handbook explains how it all fits together: networking, storage, secrets and every application, with steps for getting things back when something breaks.",
      },
    ],
    takeaway:
      "This is where I connect the entire operational picture: configuration, delivery, storage, networking, and observability. It gives me a practical environment to explore reliability and recovery.",
  },
  {
    slug: "helm-charts",
    name: "Helm Charts",
    group: "infrastructure",
    featured: true,
    description:
      "More than thirty Helm charts for self-hosted applications, signed, versioned and open to anyone. My own cluster installs from them too.",
    tags: ["Helm", "GitHub Actions", "GHCR", "OCI", "Renovate"],
    repo: "https://github.com/harish2k01/helm-charts",
    link: { label: "Browse the charts", url: "https://charts.harish2k01.in/" },
    drawing:
      "One chart is released to two places: a Helm repository on GitHub Pages, and an OCI image in GHCR.",
    problem:
      "A chart that works only in my cluster is difficult for anyone else to use. Reusable packaging needs configurable values, clear versioning, and distribution that fits established Helm workflows.",
    approach: [
      {
        lead: "Easy to find.",
        text: "A catalog website lists every chart, with search, categories and install commands that are ready to copy.",
      },
      {
        lead: "Signed releases.",
        text: "Each release goes to two places: a regular Helm repository, and GHCR as an OCI image. The packages are signed, so anyone can check where they came from.",
      },
      {
        lead: "Safe to depend on.",
        text: "A published version never changes. A pull request can’t pass until the chart’s version goes up, even when only its readme was edited.",
      },
      {
        lead: "Updates find me.",
        text: "Renovate watches for new versions of the applications and opens the update. Tests render the charts before I merge it.",
      },
      {
        lead: "Nothing of mine inside.",
        text: "My own domains, namespaces and storage stay out of the defaults, and the same chart can be installed more than once with different settings.",
      },
    ],
    takeaway:
      "The useful engineering work is in the boundaries: separating a reusable chart from the assumptions of the environment that runs it.",
  },
  {
    slug: "iris",
    name: "Iris",
    group: "apps",
    featured: true,
    description:
      "An old Android phone beside my servers that answers one question: does anything need me? It shows a clock, and either “All clear” or what’s wrong.",
    tags: ["Kotlin", "Jetpack Compose", "Go", "Kubernetes"],
    repo: "https://github.com/harish2k01/iris",
    drawing:
      "A phone shows the time inside a ring of six arcs, one of them raised to show a problem. It gets its news from the cluster.",
    problem:
      "Dashboards are good once I’m already looking. I wanted something I could read from across the room, that stays quiet when all is well and points me the right way when it isn’t.",
    approach: [
      {
        lead: "A ring, not a list.",
        text: "The ring around the clock has six parts: nodes, apps, workloads, services, storage and certificates. A problem makes its part thicker and adds a shape, so it never depends on colour alone.",
      },
      {
        lead: "One tap to the details.",
        text: "Tapping a problem says what is wrong in plain words, what changed in the two hours before it, and where to look next.",
      },
      {
        lead: "One small service.",
        text: "A small Go service inside the cluster follows Kubernetes, Prometheus and Argo CD, and sends the phone updates over one live connection. The phone never holds a key to the cluster.",
      },
      {
        lead: "Honest when it can’t see.",
        text: "When a source goes quiet, Iris says “Unknown”. Missing news is never shown as good news.",
      },
      {
        lead: "Careful with actions.",
        text: "It can restart a workload or sync an application, but only if I switch that on. It asks first and keeps a record.",
      },
      {
        lead: "It feeds this site too.",
        text: "The same service feeds the live rack on this website, through a separate read-only port that carries nothing sensitive.",
      },
    ],
    takeaway:
      "Saying “I don’t know” is a feature. A status display is only worth trusting if it admits when it can’t see.",
  },
  {
    slug: "grafana-dashboards",
    name: "Grafana Dashboards",
    group: "infrastructure",
    featured: true,
    description:
      "The dashboards I watch my homelab with, kept as code. Each one answers a question, starting with: is anything wrong right now?",
    tags: ["Grafana", "Prometheus", "Loki", "JavaScript"],
    repo: "https://github.com/harish2k01/grafana-dashboards",
    drawing: "Dashboard JSON is reviewed in Git, then shown in Grafana.",
    problem:
      "Dashboards are operational assets too. Keeping them only in a UI makes it easy to lose changes and hard to review or reuse them across environments.",
    approach: [
      {
        lead: "Start with one page.",
        text: "The overview has firing alerts and a line for every machine. From there, each dashboard takes one question: are the disks wearing out, is storage healthy, are my apps up and fast?",
      },
      {
        lead: "Easy to browse.",
        text: "Folders follow the layers of the cluster: hardware, storage, network, applications and monitoring.",
      },
      {
        lead: "All alike.",
        text: "Most of them are written by a script, so every panel names the machines the same way. I change the script, not the JSON.",
      },
      {
        lead: "No clicking around.",
        text: "Grafana follows the repository, so a merged pull request is all it takes to update a dashboard.",
      },
      {
        lead: "Not only numbers.",
        text: "Logs sit beside the numbers, both from the applications and from Talos Linux itself.",
      },
      {
        lead: "Right-sized limits.",
        text: "One dashboard compares the CPU and memory each application reserves with what it really used, and suggests better limits.",
      },
    ],
    takeaway:
      "Putting observability configuration through the same review process as code makes operational knowledge easier to maintain and share.",
  },
  {
    slug: "railwatch",
    name: "RailWatch",
    group: "apps",
    featured: true,
    description:
      "A self-hosted planner for regular train journeys in India. It works out when booking opens, reminds me in time, and keeps the tickets in one place.",
    tags: ["Next.js", "Fastify", "PostgreSQL", "TypeScript"],
    repo: "https://github.com/harish2k01/railwatch",
    drawing:
      "A calendar with a journey every week. The day booking opens is marked, and a line leads from it to the day of travel.",
    problem:
      "Train tickets here open weeks ahead, and popular trains fill quickly. If you travel every week, there’s always a booking date to remember and a ticket to find.",
    approach: [
      {
        lead: "Plans ahead.",
        text: "A routine such as “every Friday” plans its journeys ahead of time, and points out the ones that fall on a holiday or a day off.",
      },
      {
        lead: "Reminds in time.",
        text: "It knows the day and time booking opens, for normal and Tatkal tickets, and reminds me by email, Telegram or a notification.",
      },
      {
        lead: "Tickets handled with care.",
        text: "Tickets are read in the browser, from the PDF, its QR code or a scan. The originals are encrypted before they are stored, and deleted after a set time.",
      },
      {
        lead: "Kept apart.",
        text: "It runs as three parts: a web page, a backend and a PostgreSQL database. The browser only ever talks to the web page, which holds no passwords.",
      },
      {
        lead: "No double reminders.",
        text: "The backend checks what is due every minute. A lock in the database stops two copies from doing the same work, and failed reminders are tried again.",
      },
      {
        lead: "Ships itself.",
        text: "Merging a change gives it a version, builds the image and passes it to Homelab Ops, where Argo CD deploys it.",
      },
    ],
    takeaway:
      "A reminder that never arrives is worse than having none, so the dull parts matter most: retries, locks, and knowing when something failed.",
  },
  {
    slug: "railwatch-app",
    name: "RailWatch for Android",
    group: "apps",
    featured: true,
    description:
      "A private, offline Android app for planning train journeys in India. It knows when booking opens and keeps your tickets, with no account and no server.",
    tags: ["Kotlin", "Jetpack Compose", "Kotlin Multiplatform", "Android"],
    repo: "https://github.com/harish2k01/railwatch-app",
    link: {
      label: "Get the app",
      url: "https://github.com/harish2k01/railwatch-app/releases/latest",
    },
    drawing:
      "A phone counts down to the moment booking opens, with a ticket saved below.",
    problem:
      "Your travel plans say a lot about you. I wanted a planner that does the whole job on the phone, works on a train with no signal, and doesn’t ask anyone to sign up.",
    approach: [
      {
        lead: "Ready at the minute.",
        text: "It works out when booking opens for every trip, reminds you before, and counts down on the lock screen for the last 15 minutes.",
      },
      {
        lead: "Reads tickets.",
        text: "Share a ticket PDF with it, and it reads the train, coach, berth and PNR, then finds the trip it belongs to.",
      },
      {
        lead: "Private by design.",
        text: "Plans and tickets stay on the phone. It only goes online for a PNR check you start yourself, and once a day to see if there’s a new version.",
      },
      {
        lead: "A core of its own.",
        text: "The planning rules are a separate Kotlin core with its own tests, so another app could be built on them later.",
      },
      {
        lead: "Signed releases.",
        text: "A label on each pull request decides the next version. The pipeline then tests, builds and signs the app, and publishes it with a checksum.",
      },
    ],
    takeaway:
      "Leaving out the account and the server left out a lot of problems too: nothing to keep running, and very little to ask people to trust.",
  },
  {
    slug: "k8s-debug-pod",
    name: "Kubernetes Debug Pod",
    group: "infrastructure",
    featured: false,
    description:
      "An Ubuntu-based troubleshooting image with networking, process, database and Kubernetes tools, ready for the place where the problem happens.",
    tags: ["Docker", "Linux", "kubectl", "Multi-arch"],
    repo: "https://github.com/harish2k01/k8s-debug-pod",
    drawing:
      "Inside the cluster, a debug pod with dig, curl and tcpdump investigates an app that is failing.",
    problem:
      "Minimal application containers often do not include the tools needed to investigate a problem. A dedicated debug image keeps the diagnostic toolbox separate from the application.",
    approach: [
      {
        lead: "Network tools.",
        text: "It has the tools for HTTP, TLS, DNS, networks and processes, such as curl, openssl, dig, tcpdump and strace.",
      },
      {
        lead: "Clients.",
        text: "kubectl, Python, jq, yq, and PostgreSQL, MySQL and Redis clients cover the most common investigations.",
      },
      {
        lead: "Any machine.",
        text: "Images for Intel and ARM machines are published to GHCR with every release.",
      },
      {
        lead: "One chart away.",
        text: "There’s a chart for it in Helm Charts, so it can be started like any other application.",
      },
    ],
    takeaway:
      "A predictable diagnostic environment helps me focus on the behavior of a system rather than rebuilding a toolbox during an investigation.",
  },
];

export const otherProjects = [
  {
    name: "Tech Bytes Playground",
    description:
      "An original, colorful Ghost theme for my technology blog, with light and dark modes, article contents, reading progress, and focus mode. It integrates native Ghost search, membership, and comments, with installable ZIPs published through automated semantic releases.",
    tags: ["Ghost", "Handlebars", "JavaScript", "CSS", "GitHub Actions"],
    repo: "https://github.com/harish2k01/tech-bytes-playground",
  },
  {
    name: "Portfolio Website - v3",
    description:
      "This site, built with Astro and three.js. The rack is a live 3D view of the homelab that hosts it, and every merged change is versioned, built and rolled out by Argo CD.",
    tags: ["Astro", "TypeScript", "three.js", "Helm", "Argo CD"],
    repo: "https://github.com/harish2k01/portfolio-v3",
  },
  {
    name: "Portfolio Website - v2",
    description:
      "The second version of this portfolio, built with Astro and deployed to Kubernetes through Helm and Argo CD. Tagged releases publish multi-platform images to GHCR; daily article checks rebuild only when content changes and roll out the new image by digest.",
    tags: ["Astro", "GitHub Actions", "GHCR", "Helm", "Argo CD"],
    repo: "https://github.com/harish2k01/portfolio-next",
  },
  {
    name: "Portfolio Website - v1",
    description:
      "My original Astro portfolio, with Docker builds, SonarQube checks, semantic releases, and GitOps deployment updates.",
    tags: ["Astro", "Docker", "GitHub Actions"],
    repo: "https://github.com/harish2k01/Portfolio",
  },
];

/** Public repositories tagged "portfolio" on GitHub that are not listed above. */
export const taggedProjects = (activity.tagged as Tagged[]).filter(
  (item) =>
    ![...projects, ...otherProjects].some(
      (known) => known.repo.toLowerCase() === item.repo.toLowerCase(),
    ),
);
interface Tagged {
  name: string;
  description: string;
  repo: string;
  tags: string[];
}
