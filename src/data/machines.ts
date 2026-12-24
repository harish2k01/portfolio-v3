// What Kubernetes cannot tell us about a machine. Everything else (which
// machines exist, their size, load, uptime and pods) comes live from Olympus.
// A machine that is not listed here still appears, with a stand-in character.
export type CharacterName =
  | "zeus"
  | "athena"
  | "apollo"
  | "hermes"
  | "iris"
  | "newcomer";
export interface MachineNote {
  character: CharacterName;
  title: string;
  colour: string;
  /** Used until the node carries a rack.harish2k01.xyz/model annotation. */
  model?: string;
  story: string;
}

export const machineNotes: Record<string, MachineNote> = {
  zeus: {
    character: "zeus",
    title: "Zeus",
    colour: "#f7cf52",
    model: "Intel Core i5-6500T",
    story:
      "Runs the control plane. Every decision about what goes where is made here, so it carries as little else as possible.",
  },
  athena: {
    character: "athena",
    title: "Athena",
    colour: "#b79df5",
    model: "Intel Core i5-6500T",
    story:
      "A worker that also stores data. Longhorn keeps copies of each volume on more than one machine.",
  },
  hermes: {
    character: "hermes",
    title: "Hermes",
    colour: "#b9e36a",
    model: "AMD Ryzen 5 2500U",
    story:
      "The longest-serving worker. Runs apps and holds replicas of the storage they depend on.",
  },
  apollo: {
    character: "apollo",
    title: "Apollo",
    colour: "#ff9c6e",
    model: "Virtual machine",
    story:
      "Not a box of its own: a virtual machine living inside the Proxmox host, doing the same job as the other workers.",
  },
  rpi3: {
    character: "iris",
    title: "Raspberry Pi 3",
    colour: "#7cc9ff",
    model: "Raspberry Pi 3",
    story:
      "Outside the cluster on purpose. It answers DNS when the cluster cannot, watched over by Iris, the messenger.",
  },
  pve: {
    character: "newcomer",
    title: "Proxmox host",
    colour: "#8fa3ff",
    model: "AMD Ryzen 5 5600G",
    story:
      "One machine pretending to be several. Everything drawn inside it is virtual.",
  },
  truenas: {
    character: "newcomer",
    title: "TrueNAS",
    colour: "#7cc9ff",
    story: "Network storage for the big files: media, backups and photos.",
  },
  jellyfin: {
    character: "newcomer",
    title: "Jellyfin",
    colour: "#b79df5",
    story:
      "Streams the media library. Lives in a small container beside the cluster.",
  },
};

/** An unmanaged-by-Kubernetes part, so it is drawn from here and never shown as live. */
export const networkSwitch = {
  name: "switch",
  title: "Network switch",
  model: "TP-Link ES208G",
  ports: 8,
  colour: "#ff9c86",
  story:
    "Eight ports, and everything here meets in it. It reports nothing to the cluster, so this one is not live.",
};

const spare = ["#ff9c86", "#7cc9ff", "#f7cf52", "#b79df5", "#b9e36a"];
export function noteFor(name: string): MachineNote {
  const known = machineNotes[name];
  if (known) return known;
  const hash = [...name].reduce((sum, c) => sum + c.charCodeAt(0), 0);
  return {
    character: "newcomer",
    title: name.charAt(0).toUpperCase() + name.slice(1),
    colour: spare[hash % spare.length],
    story:
      "A recent arrival. It joined the cluster and appeared here by itself.",
  };
}
