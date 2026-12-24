// What the live feed cannot tell us about a machine. Which machines exist, and
// their size, load, uptime and pods, come live from Olympus.
export interface MachineNote {
  title: string;
  model?: string;
  story: string;
}

export const machineNotes: Record<string, MachineNote> = {
  zeus: {
    title: "zeus",
    model: "HP mini PC, Intel Core i5-6500T",
    story:
      "The control plane. Every decision about what runs where is made here, so it carries as little else as possible.",
  },
  athena: {
    title: "athena",
    model: "HP mini PC, Intel Core i5-6500T",
    story:
      "Runs my apps, and keeps copies of their data so another machine can fail without losing any.",
  },
  hermes: {
    title: "hermes",
    model: "HP laptop, AMD Ryzen 5 2500U",
    story: "A retired laptop, and my longest-serving worker. It still opens.",
  },
  apollo: {
    title: "apollo",
    model: "Virtual machine",
    story:
      "Not a box of its own. It’s a virtual machine inside pve, doing the same job as the other workers.",
  },
  iris: {
    title: "iris",
    model: "Raspberry Pi 3",
    story:
      "Outside the cluster on purpose. It answers DNS when the cluster can’t.",
  },
  pve: {
    title: "pve",
    model: "AMD Ryzen 5 5600G",
    story:
      "One machine pretending to be three. It runs Proxmox, and everything on it is virtual.",
  },
  truenas: {
    title: "TrueNAS",
    model: "Virtual machine",
    story: "Network storage for the big files: media, backups and photos.",
  },
  jellyfin: {
    title: "Jellyfin",
    model: "Container",
    story: "Streams my films and shows around the house.",
  },
  switch: {
    title: "Switch",
    model: "Network",
    story: "Every cable in the rack ends up here.",
  },
  phone: {
    title: "Redmi Note 7",
    model: "my old phone",
    story:
      "It runs the app I built to check on the cluster at a glance. If the ring is green, I can go back to bed.",
  },
};
/** Parts of the rack that report nothing, so they are not in the live feed. */
export const fixtures = ["phone", "switch"];

export const noteFor = (name: string): MachineNote =>
  machineNotes[name] ?? {
    title: name,
    story:
      "A recent arrival. It joined the cluster and took a free slot by itself.",
  };
export const roleFor = (role: string, name: string) =>
  name === "phone"
    ? "Cluster status"
    : name === "switch"
      ? "Network"
      : name === "truenas"
        ? "Storage"
        : name === "jellyfin"
          ? "Films and shows"
          : role === "Virtual machine host"
            ? "Virtual machines"
            : role;
