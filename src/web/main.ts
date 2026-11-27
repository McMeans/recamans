import {
  advance,
  arcs,
  decodeSettings,
  encodeSettings,
  extent,
  fitView,
  groupByColor,
  noteFrequency,
  panBy,
  pickArc,
  prefixStats,
  recaman,
  SPEED_RANGE,
  TERMS_RANGE,
  toSvg,
  toWorld,
  visibleArcs,
  zoomAt,
  type Arc,
  type ColorScheme,
  type Stats,
  type View,
  type VisibleArc,
} from "@/core";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const stage = $<HTMLElement>("stage");
const canvas = $<HTMLCanvasElement>("canvas");
const playBtn = $<HTMLButtonElement>("play");
const restartBtn = $<HTMLButtonElement>("restart");
const termsInput = $<HTMLInputElement>("terms");
const speedInput = $<HTMLInputElement>("speed");
const speedOut = $<HTMLOutputElement>("speed-out");
const colorSelect = $<HTMLSelectElement>("color");
const soundBtn = $<HTMLButtonElement>("sound");
const svgBtn = $<HTMLButtonElement>("download");
const pngBtn = $<HTMLButtonElement>("download-png");
const pngSize = $<HTMLSelectElement>("png-size");
const shareBtn = $<HTMLButtonElement>("share");
const shareUrl = $<HTMLInputElement>("share-url");
const fitBtn = $<HTMLButtonElement>("fit");
const hint = $<HTMLElement>("hint");
const tooltip = $<HTMLElement>("tooltip");
const statsBox = $<HTMLDetailsElement>("stats");
const legend = $<HTMLElement>("legend");
const status = $<HTMLOutputElement>("status");
const statEls = {
  backward: $("st-back"),
  forward: $("st-fwd"),
  largest: $("st-largest"),
  smallestMissing: $("st-missing"),
  repeats: $("st-repeats"),
};
const ctx = canvas.getContext("2d")!;

const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const EXPORT_COLOR = "#2563eb";
const dpr = () => window.devicePixelRatio || 1;

// ---- State -------------------------------------------------------------------------------

const initial = decodeSettings(location.search);
let terms = 0;
let list: Arc[] = [];
let stats: Stats[] = [];
let progress = 0;
let playing = false;
let lastTime = 0;
let frame = 0;
/** null = fit the whole drawing; set once the viewer zooms or pans. */
let userView: View | null = null;
let hovered: Arc | undefined;

termsInput.min = String(TERMS_RANGE.min);
termsInput.max = String(TERMS_RANGE.max);
speedInput.min = String(SPEED_RANGE.min);
speedInput.max = String(SPEED_RANGE.max);
speedInput.value = String(initial.speed);
speedOut.value = `${initial.speed} / s`;
colorSelect.value = initial.color;
if (window.innerWidth < 600) statsBox.open = false;

const scheme = () => colorSelect.value as ColorScheme;
/** Theme colours, read once and refreshed when the theme changes (not on every frame). */
let themeColors = { line: EXPORT_COLOR, fg: "#0f172a" };
function readThemeColors(): void {
  const style = getComputedStyle(document.documentElement);
  themeColors = {
    line: style.getPropertyValue("--line").trim() || EXPORT_COLOR,
    fg: style.getPropertyValue("--fg").trim() || "#0f172a",
  };
}
readThemeColors();
function onThemeChange(): void {
  readThemeColors();
  render();
}

function readTerms(): number {
  return decodeSettings(`n=${encodeURIComponent(termsInput.value)}`).terms;
}

function load(n: number): void {
  terms = n;
  termsInput.value = String(n);
  const seq = recaman(n);
  list = arcs(seq);
  stats = prefixStats(seq);
  progress = reducedMotion ? list.length : 0;
  lastNoted = Math.floor(progress);
  userView = null;
  hideTooltip();
  render();
}

// ---- Drawing -----------------------------------------------------------------------------

function fittedView(w: number, h: number): View {
  return fitView(extent(list), w, h, 16 * dpr());
}

function currentView(): View {
  return userView ?? fittedView(canvas.width, canvas.height);
}

/** Stroke `items` in `view`, one path per colour. `linePx` is the stroke width in device pixels. */
function drawArcs(
  c: CanvasRenderingContext2D,
  view: View,
  items: readonly VisibleArc[],
  colors: ColorScheme,
  mono: string,
  linePx: number,
): void {
  c.setTransform(view.scale, 0, 0, view.scale, view.tx, view.ty);
  c.lineWidth = linePx / view.scale;
  c.lineCap = "round";
  for (const [color, group] of groupByColor(items, list.length, colors, mono)) {
    c.strokeStyle = color;
    c.beginPath();
    for (const { arc, fraction } of group) traceArc(c, arc, fraction);
    c.stroke();
  }
}

function traceArc(c: CanvasRenderingContext2D, arc: Arc, fraction: number): void {
  // Canvas angles: π is the left end, 0 the right; y points down, so "above" runs π → 2π.
  const forward = arc.from < arc.to;
  const start = forward ? Math.PI : 0;
  const sweep = Math.PI * fraction;
  const clockwise = arc.above === forward;
  c.moveTo(arc.from, 0);
  c.arc(arc.center, 0, arc.radius, start, clockwise ? start + sweep : start - sweep, !clockwise);
}

function render(): void {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  const view = currentView();
  drawArcs(ctx, view, visibleArcs(list, progress), scheme(), themeColors.line, Math.max(1, dpr()));
  if (hovered) {
    ctx.strokeStyle = themeColors.fg;
    ctx.lineWidth = (3 * dpr()) / view.scale;
    ctx.beginPath();
    traceArc(ctx, hovered, 1);
    ctx.stroke();
  }
  updateStats();
}

let shownStat = -1;
function updateStats(): void {
  const done = Math.floor(progress);
  status.value = `${done} / ${list.length}`;
  if (done === shownStat) return;
  shownStat = done;
  const s = stats[Math.min(done, stats.length - 1)];
  for (const key of Object.keys(statEls) as (keyof typeof statEls)[]) {
    statEls[key].textContent = s[key].toLocaleString();
  }
}

let lastDpr = dpr();
function resize(): void {
  const oldW = canvas.width;
  const oldH = canvas.height;
  const oldDpr = lastDpr;
  const { width, height } = canvas.getBoundingClientRect();
  lastDpr = dpr();
  canvas.width = Math.max(1, Math.round(width * lastDpr));
  canvas.height = Math.max(1, Math.round(height * lastDpr));
  if (userView) {
    // Keep what was at the centre of the canvas at the centre (window resize, phone rotation),
    // and keep the same on-screen size if the pixel ratio changed (moving between displays).
    const centre = toWorld(userView, oldW / 2, oldH / 2);
    const scale = userView.scale * (lastDpr / oldDpr);
    userView = { scale, tx: canvas.width / 2 - centre.x * scale, ty: canvas.height / 2 - centre.y * scale };
    hovered = undefined;
    tooltip.hidden = true;
  }
  render();
}

// ---- Playback and sound ------------------------------------------------------------------

let audio: AudioContext | null = null;
let soundOn = false;
let lastNoted = 0;
let lastNoteAt = 0;
/** Cap on notes per second, so fast playback stays musical instead of a buzz. */
const MIN_NOTE_GAP_MS = 60;

function playNote(value: number): void {
  if (!audio || audio.state !== "running") return;
  const t = audio.currentTime;
  const osc = audio.createOscillator();
  const gain = audio.createGain();
  osc.type = "triangle";
  osc.frequency.value = noteFrequency(value);
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.exponentialRampToValueAtTime(0.18, t + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.35);
  osc.connect(gain).connect(audio.destination);
  osc.start(t);
  osc.stop(t + 0.4);
}

function tick(now: number): void {
  // A rAF timestamp is the frame's start, so it can precede the performance.now() taken on Play.
  // Cap large gaps (background tab) so playback doesn't leap ahead.
  const elapsed = Math.min(100, Math.max(0, now - lastTime));
  progress = advance(progress, elapsed, Number(speedInput.value), list.length);
  lastTime = now;
  const done = Math.floor(progress);
  if (done > lastNoted) {
    // Several arcs can finish in one frame at high speed: sound only the newest.
    if (soundOn && now - lastNoteAt >= MIN_NOTE_GAP_MS) {
      playNote(list[done - 1].to);
      lastNoteAt = now;
    }
    lastNoted = done;
  }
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
    if (progress >= list.length) {
      progress = 0;
      lastNoted = 0;
    }
    lastTime = performance.now();
    frame = requestAnimationFrame(tick);
  }
}

function toggleSound(): void {
  soundOn = !soundOn;
  soundBtn.textContent = soundOn ? "Sound on" : "Sound off";
  soundBtn.setAttribute("aria-pressed", String(soundOn));
  if (soundOn) {
    // Browsers only start audio from a user gesture, which this click is.
    audio ??= new AudioContext();
    void audio.resume();
  } else {
    void audio?.suspend();
  }
}

// ---- Zoom, pan and hover -----------------------------------------------------------------

const pointers = new Map<number, { x: number; y: number }>();
let dragged = false;

function localPx(e: { clientX: number; clientY: number }): { x: number; y: number } {
  const r = canvas.getBoundingClientRect();
  return { x: (e.clientX - r.left) * dpr(), y: (e.clientY - r.top) * dpr() };
}

function setView(v: View): void {
  const fit = fittedView(canvas.width, canvas.height);
  // Allow zooming out to half the fitted size and in until one unit spans 200 CSS px.
  const min = fit.scale / 2;
  const max = Math.max(fit.scale * 8, 200 * dpr());
  userView = zoomAt(v, 1, 0, 0, min, max);
  hint.hidden = true;
  // The arc under the pointer has moved; drop the stale highlight (render below redraws).
  hovered = undefined;
  tooltip.hidden = true;
  render();
}

function zoomBy(factor: number, px: number, py: number): void {
  const fit = fittedView(canvas.width, canvas.height);
  setView(zoomAt(currentView(), factor, px, py, fit.scale / 2, Math.max(fit.scale * 8, 200 * dpr())));
}

function fit(): void {
  userView = null;
  render();
}

canvas.addEventListener(
  "wheel",
  (e) => {
    e.preventDefault();
    const p = localPx(e);
    const delta = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
    // Clamp so a pathological delta can't underflow to 0 or overflow to Infinity.
    zoomBy(Math.min(5, Math.max(0.2, Math.exp(-delta * 0.0015))), p.x, p.y);
  },
  { passive: false },
);

canvas.addEventListener("pointerdown", (e) => {
  // Only the primary mouse button pans; right-click keeps its context menu.
  if (e.pointerType === "mouse" && e.button !== 0) return;
  canvas.setPointerCapture(e.pointerId);
  pointers.set(e.pointerId, localPx(e));
  dragged = false;
});

canvas.addEventListener("pointermove", (e) => {
  const p = localPx(e);
  const prev = pointers.get(e.pointerId);
  if (!prev) {
    if (e.pointerType === "mouse") hover(e);
    return;
  }
  if (pointers.size === 1) {
    if (!dragged && Math.hypot(p.x - prev.x, p.y - prev.y) < 4 * dpr()) return;
    dragged = true;
    canvas.classList.add("dragging");
    hideTooltip();
    setView(panBy(currentView(), p.x - prev.x, p.y - prev.y));
    pointers.set(e.pointerId, p);
  } else if (pointers.size === 2) {
    // Pinch: zoom by the change in finger spread, about their midpoint, and follow the midpoint.
    const [a, b] = [...pointers.entries()].map(([id, q]) => (id === e.pointerId ? p : q));
    const [pa, pb] = [...pointers.values()];
    const factor = Math.hypot(a.x - b.x, a.y - b.y) / Math.max(1, Math.hypot(pa.x - pb.x, pa.y - pb.y));
    const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    const prevMid = { x: (pa.x + pb.x) / 2, y: (pa.y + pb.y) / 2 };
    dragged = true;
    // Two fingers on the same pixel give a factor of 0: skip the zoom, keep the pan.
    if (factor > 0) zoomBy(factor, mid.x, mid.y);
    setView(panBy(currentView(), mid.x - prevMid.x, mid.y - prevMid.y));
    pointers.set(e.pointerId, p);
  }
});

function endPointer(e: PointerEvent): void {
  const wasTap = pointers.size === 1 && !dragged;
  pointers.delete(e.pointerId);
  if (pointers.size === 0) canvas.classList.remove("dragging");
  // On touch there is no hover, so a tap shows the arc under the finger.
  if (wasTap && e.pointerType !== "mouse") hover(e);
}
canvas.addEventListener("pointerup", endPointer);
canvas.addEventListener("pointercancel", endPointer);
canvas.addEventListener("pointerleave", (e) => {
  if (e.pointerType === "mouse" && pointers.size === 0) hideTooltip();
});
canvas.addEventListener("dblclick", fit);

function hover(e: PointerEvent): void {
  const p = localPx(e);
  const view = currentView();
  const w = toWorld(view, p.x, p.y);
  // Only arcs fully drawn so far can be picked; pass a count instead of copying the list.
  const arc = pickArc(list, w.x, w.y, (8 * dpr()) / view.scale, Math.floor(progress));
  if (arc === hovered) {
    if (arc) placeTooltip(e);
    return;
  }
  hovered = arc;
  if (!arc) {
    hideTooltip();
    return;
  }
  const back = arc.to < arc.from;
  tooltip.textContent = "";
  const line1 = document.createElement("div");
  line1.textContent = `a(${arc.step}) = ${arc.to.toLocaleString()}`;
  const line2 = document.createElement("div");
  line2.textContent = `${arc.from.toLocaleString()} → ${arc.to.toLocaleString()}: ${back ? "back" : "forward"} ${arc.step}`;
  tooltip.append(line1, line2);
  tooltip.hidden = false;
  placeTooltip(e);
  render();
}

function placeTooltip(e: { clientX: number; clientY: number }): void {
  const r = stage.getBoundingClientRect();
  const x = Math.min(e.clientX - r.left + 12, r.width - tooltip.offsetWidth - 8);
  const y = e.clientY - r.top - tooltip.offsetHeight - 12;
  tooltip.style.left = `${Math.max(8, x)}px`;
  tooltip.style.top = `${y < 8 ? e.clientY - r.top + 16 : y}px`;
}

function hideTooltip(): void {
  tooltip.hidden = true;
  if (hovered) {
    hovered = undefined;
    render();
  }
}

// ---- Exports and sharing -----------------------------------------------------------------

// Inside a sandboxed host (the claude.ai artifact viewer) plain download links are inert;
// the host offers a save API instead. Elsewhere `claude` is absent and we use a blob link.
interface HostSaver {
  save(req: { filename: string; data: string | Blob }): Promise<unknown>;
}
let hostSaver: HostSaver | null = null;
const host = (window as unknown as { claude?: { use?: (name: string) => Promise<unknown> } }).claude;
host?.use?.("downloads").then(
  (d) => (hostSaver = (d as HostSaver | null) ?? null),
  () => {},
);

function save(filename: string, data: string | Blob, type: string, button: HTMLButtonElement): void {
  if (hostSaver) {
    hostSaver.save({ filename, data }).catch((err: { code?: string }) => {
      if (err?.code === "declined") return;
      const label = button.dataset.label ?? (button.dataset.label = button.textContent ?? "");
      button.textContent = "Download unavailable here";
      setTimeout(() => (button.textContent = label), 3000);
    });
    return;
  }
  const url = URL.createObjectURL(typeof data === "string" ? new Blob([data], { type }) : data);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

function downloadSvg(): void {
  const svg = toSvg(terms, { color: scheme(), stroke: EXPORT_COLOR, background: "#ffffff" });
  save(`recaman-${terms}.svg`, svg, "image/svg+xml", svgBtn);
}

function downloadPng(): void {
  const width = Number(pngSize.value);
  const box = extent(list);
  const pad = Math.round(width * 0.02);
  const height = Math.max(1, Math.round(((width - 2 * pad) * Math.max(box.height, 1)) / Math.max(box.width, 1) + 2 * pad));
  const off = document.createElement("canvas");
  off.width = width;
  off.height = height;
  const c = off.getContext("2d")!;
  c.fillStyle = "#ffffff";
  c.fillRect(0, 0, width, height);
  const all = list.map((arc) => ({ arc, fraction: 1 }));
  drawArcs(c, fitView(box, width, height, pad), all, scheme(), EXPORT_COLOR, Math.max(1, width / 1600));
  off.toBlob((blob) => {
    if (blob) save(`recaman-${terms}-${width}px.png`, blob, "image/png", pngBtn);
  }, "image/png");
}

function shareLink(): string {
  const query = encodeSettings({ terms, speed: Number(speedInput.value), color: scheme() });
  return `${location.origin}${location.pathname}?${query}`;
}

function copyShareLink(): void {
  const url = shareLink();
  const showFallback = () => {
    shareUrl.value = url;
    shareUrl.hidden = false;
    shareUrl.select();
    shareBtn.textContent = "Copy this link";
  };
  try {
    navigator.clipboard.writeText(url).then(() => {
      shareUrl.hidden = true;
      shareBtn.textContent = "Link copied";
      setTimeout(() => (shareBtn.textContent = "Copy share link"), 2000);
    }, showFallback);
  } catch {
    showFallback();
  }
}

// ---- Wiring ------------------------------------------------------------------------------

playBtn.addEventListener("click", () => setPlaying(!playing));
restartBtn.addEventListener("click", () => {
  progress = 0;
  lastNoted = 0;
  // The hovered arc is no longer drawn; hideTooltip clears it (render below redraws).
  hideTooltip();
  render();
  setPlaying(true);
});
termsInput.addEventListener("change", () => {
  setPlaying(false);
  load(readTerms());
});
speedInput.addEventListener("input", () => (speedOut.value = `${speedInput.value} / s`));
colorSelect.addEventListener("change", () => {
  legend.hidden = scheme() !== "direction";
  render();
});
soundBtn.addEventListener("click", toggleSound);
svgBtn.addEventListener("click", downloadSvg);
pngBtn.addEventListener("click", downloadPng);
shareBtn.addEventListener("click", copyShareLink);
fitBtn.addEventListener("click", fit);

document.addEventListener("keydown", (e) => {
  // Leave browser shortcuts (Ctrl/Cmd +, -, 0 zoom the page) and focused controls alone.
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const t = e.target;
  if (t instanceof Element && t.closest("input, select, button, textarea, summary, a")) return;
  const cx = canvas.width / 2;
  const cy = canvas.height / 2;
  if (e.code === "Space") {
    e.preventDefault();
    setPlaying(!playing);
  } else if (e.key === "+" || e.key === "=") zoomBy(1.25, cx, cy);
  else if (e.key === "-") zoomBy(0.8, cx, cy);
  else if (e.key === "0") fit();
});

window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", onThemeChange);
new MutationObserver(onThemeChange).observe(document.documentElement, { attributeFilter: ["data-theme"] });
new ResizeObserver(resize).observe(canvas);

legend.hidden = scheme() !== "direction";
load(initial.terms);
if (!reducedMotion) setPlaying(true);
