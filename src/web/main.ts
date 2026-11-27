import { advance, arcs, extent, recaman, toSvg, visibleArcs, type Arc } from "@/core";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const canvas = $<HTMLCanvasElement>("canvas");
const playBtn = $<HTMLButtonElement>("play");
const restartBtn = $<HTMLButtonElement>("restart");
const downloadBtn = $<HTMLButtonElement>("download");
const termsInput = $<HTMLInputElement>("terms");
const speedInput = $<HTMLInputElement>("speed");
const speedOut = $<HTMLOutputElement>("speed-out");
const status = $<HTMLOutputElement>("status");
const ctx = canvas.getContext("2d")!;

const MIN_TERMS = 2;
const MAX_TERMS = 10_000;
const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

let terms = 0;
let list: Arc[] = [];
let progress = 0;
let playing = false;
let lastTime = 0;
let frame = 0;

function readTerms(): number {
  const n = Math.round(Number(termsInput.value));
  return Number.isFinite(n) ? Math.min(MAX_TERMS, Math.max(MIN_TERMS, n)) : 120;
}

function load(n: number): void {
  terms = n;
  termsInput.value = String(n);
  list = arcs(recaman(n));
  progress = reducedMotion ? list.length : 0;
  render();
}

function resize(): void {
  const dpr = window.devicePixelRatio || 1;
  const { width, height } = canvas.getBoundingClientRect();
  canvas.width = Math.max(1, Math.round(width * dpr));
  canvas.height = Math.max(1, Math.round(height * dpr));
  render();
}

function render(): void {
  const style = getComputedStyle(document.documentElement);
  const w = canvas.width;
  const h = canvas.height;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, w, h);

  // Fit the whole sequence, not just the visible part, so the view doesn't jump.
  const box = extent(list);
  const pad = 16 * (window.devicePixelRatio || 1);
  const scale = Math.min((w - 2 * pad) / Math.max(box.width, 1), (h - 2 * pad) / Math.max(box.height, 1));
  ctx.translate((w - box.width * scale) / 2, h / 2);
  ctx.scale(scale, scale);

  ctx.strokeStyle = style.getPropertyValue("--line").trim() || "#2563eb";
  ctx.lineWidth = Math.max(1, window.devicePixelRatio || 1) / scale;
  ctx.lineCap = "round";
  ctx.beginPath();
  for (const { arc, fraction } of visibleArcs(list, progress)) {
    // Canvas angles: π is the left end, 0 the right; y points down, so "above" runs π → 2π.
    const forward = arc.from < arc.to;
    const start = forward ? Math.PI : 0;
    const sweep = Math.PI * fraction;
    const clockwise = arc.above === forward;
    ctx.moveTo(arc.from, 0);
    ctx.arc(arc.center, 0, arc.radius, start, clockwise ? start + sweep : start - sweep, !clockwise);
  }
  ctx.stroke();

  status.value = `${Math.floor(progress)} / ${list.length}`;
}

function tick(now: number): void {
  // A rAF timestamp is the frame's start, so it can precede the performance.now() taken on Play.
  // Cap large gaps (background tab) so playback doesn't leap ahead.
  const elapsed = Math.min(100, Math.max(0, now - lastTime));
  progress = advance(progress, elapsed, Number(speedInput.value), list.length);
  lastTime = now;
  render();
  if (progress >= list.length) setPlaying(false);
  else frame = requestAnimationFrame(tick);
}

function setPlaying(on: boolean): void {
  playing = on;
  playBtn.textContent = on ? "Pause" : "Play";
  playBtn.setAttribute("aria-pressed", String(on));
  cancelAnimationFrame(frame);
  if (on) {
    if (progress >= list.length) progress = 0;
    lastTime = performance.now();
    frame = requestAnimationFrame(tick);
  }
}

// Inside a sandboxed host (the claude.ai artifact viewer) plain download links are inert;
// the host offers a save API instead. Elsewhere `claude` is absent and we use a blob link.
interface HostSaver {
  save(req: { filename: string; data: string }): Promise<unknown>;
}
let hostSaver: HostSaver | null = null;
const host = (window as unknown as { claude?: { use?: (name: string) => Promise<unknown> } }).claude;
host?.use?.("downloads").then(
  (d) => (hostSaver = (d as HostSaver | null) ?? null),
  () => {},
);

function download(): void {
  const filename = `recaman-${terms}.svg`;
  const svg = toSvg(terms, { stroke: "#2563eb", background: "#ffffff" });
  if (hostSaver) {
    hostSaver.save({ filename, data: svg }).catch((err: { code?: string }) => {
      if (err?.code !== "declined") downloadBtn.textContent = "Download unavailable here";
    });
    return;
  }
  const blob = new Blob([svg], { type: "image/svg+xml" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

playBtn.addEventListener("click", () => setPlaying(!playing));
restartBtn.addEventListener("click", () => {
  progress = 0;
  render();
  setPlaying(true);
});
termsInput.addEventListener("change", () => {
  setPlaying(false);
  load(readTerms());
});
speedInput.addEventListener("input", () => (speedOut.value = `${speedInput.value} / s`));
downloadBtn.addEventListener("click", download);
document.addEventListener("keydown", (e) => {
  if (e.code === "Space" && !(e.target instanceof HTMLInputElement || e.target instanceof HTMLButtonElement)) {
    e.preventDefault();
    setPlaying(!playing);
  }
});
window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", render);
new MutationObserver(render).observe(document.documentElement, { attributeFilter: ["data-theme"] });
new ResizeObserver(resize).observe(canvas);

load(readTerms());
if (!reducedMotion) setPlaying(true);
