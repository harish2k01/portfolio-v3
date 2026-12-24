/** The Raspberry Pi reports as rpi3; at home it is called iris. */
export const shownName = (name: string) => (name === "rpi3" ? "iris" : name);
