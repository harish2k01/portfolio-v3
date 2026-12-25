// What the old phone in the rack shows: the cluster at a glance.
export interface FaceStatus {
  up: number;
  total: number;
  pods: number;
  live: boolean;
  healthy: boolean;
}
// Made once: this is asked for on every frame, and making one is slow.
const format = new Intl.DateTimeFormat("en-GB", {
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Asia/Kolkata",
});
export const clock = () => format.format(Date.now());
export function drawFace(
  canvas: HTMLCanvasElement,
  status: FaceStatus,
  minute: string,
) {
  canvas.width = 1200;
  canvas.height = 560;
  const g = canvas.getContext("2d")!;
  const good = status.live && status.healthy && status.up === status.total;
  const tone = !status.live ? "#7f8892" : good ? "#37d98a" : "#ffb02e";
  g.fillStyle = "#000";
  g.fillRect(0, 0, 1200, 560);
  g.fillStyle = "#0b0e12";
  g.beginPath();
  g.roundRect(4, 4, 1168, 552, 62);
  g.fill();
  g.fillStyle = "#000";
  g.beginPath();
  g.arc(6, 280, 30, 0, 7);
  g.fill();
  const parts = Math.max(1, status.total);
  g.lineWidth = 18;
  for (let i = 0; i < parts; i++) {
    const gap = parts > 1 ? 0.07 : 0,
      a = (i * Math.PI * 2) / parts - Math.PI / 2;
    g.strokeStyle = status.live && i >= status.up ? "#ffb02e" : tone;
    g.beginPath();
    g.arc(310, 280, 200, a + gap, a + (Math.PI * 2) / parts - gap);
    g.stroke();
  }
  g.fillStyle = "#f3f5f7";
  g.textAlign = "center";
  g.font = '600 120px "Geist Variable"';
  g.fillText(minute, 310, 322);
  g.textAlign = "left";
  g.font = '600 76px "Geist Variable"';
  g.fillText(
    !status.live ? "No signal" : good ? "All good" : "Needs a look",
    600,
    250,
  );
  g.fillStyle = "#a3acb6";
  g.font = '500 46px "Geist Variable"';
  if (status.live) {
    g.fillText(`${status.up} of ${status.total} nodes ready`, 600, 330);
    g.fillText(`${status.pods} pods running`, 600, 396);
  } else g.fillText("No live readings", 600, 330);
}
