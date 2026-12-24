import v1 from "../assets/portfolio-v1.png";
import v2 from "../assets/portfolio-v2.jpg";
// Where the DeLorean can go. When v3 takes over harish2k01.xyz, give v2 its own
// address here first, the way v1 has one.
export const destinations = [
  {
    id: "v1",
    year: "2023",
    title: "The first one",
    text: "My original portfolio, still running.",
    href: "https://v1.harish2k01.xyz/",
    preview: v1,
  },
  {
    id: "v2",
    year: "2026",
    title: "The blue one",
    text: "The site before this one.",
    href: "https://harish2k01.xyz/",
    preview: v2,
  },
  {
    id: "1985",
    year: "1985",
    title: "Where it all began",
    text: "This site, if it had been built back then.",
    href: null,
    preview: null,
  },
];
