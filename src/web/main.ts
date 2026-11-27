import {
  advance,
  approach,
  arcs,
  contrastRatio,
  decodeSettings,
  encodeSettings,
  explainStep,
  firstVisit,
  fitView,
  formatNumber,
  groupByLook,
  linePoint,
  LOOK_NAMES,
  lookFor,
  narrate,
  narrateLanding,
  orbitCurve,
  orbitPoint,
  panBy,
  pickArc,
  prefixExtents,
  prefixStats,
  pressKind,
  recaman,
  scaledFrequency,
  springStep,
  TAP_HOLD_MS,
  toSvg,
  toWorld,
  visibleArcs,
  zoomAt,
  type Arc,
  type CustomColors,
  type Look,
  type LookName,
  type Scale,
  type Spring,
  type Stats,
  type Theme,
  type View,
  type ViewMode,
  type VisibleArc,
} from "@/core";

// ---- Elements ------------------------------------------------------------------------------

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const app = $("app");
const canvas = $<HTMLCanvasElement>("canvas");
const ctx = canvas.getContext("2d")!;
const goalChip = $<HTMLButtonElement>("goal-chip");
const goalValue = $("goal-value");
const goalCard = $("goal-card");
const goalForm = $<HTMLFormElement>("goal-form");
const goalInput = $<HTMLInputElement>("goal-input");
const goalHint = $("goal-hint");
const goBtn = $<HTMLButtonElement>("go");
const fitBtn = $<HTMLButtonElement>("fit");
const learnBtn = $<HTMLButtonElement>("learn-btn");
const saveBtn = $<HTMLButtonElement>("save-btn");
const shareBtn = $<HTMLButtonElement>("share-btn");
const saveCard = $("save-card");
const preview = $("preview");
const previewCanvas = $<HTMLCanvasElement>("preview-canvas");
const gapCard = $("gap-card");
const gapBtn = $<HTMLButtonElement>("gap-btn");
const sayLines = [$("say-1"), $("say-2"), $("say-3")];
const tune = $("tune");
const tuneBtn = $<HTMLButtonElement>("tune-btn");
const looksEl = $("looks");
const customRow = $("custom-row");
const customFwd = $<HTMLInputElement>("custom-fwd");
const customBack = $<HTMLInputElement>("custom-back");
const contrastWarn = $("contrast");
const speedInput = $<HTMLInputElement>("speed");
const speedOut = $<HTMLOutputElement>("speed-out");
const learnPanel = $("learn");
const playBtn = $<HTMLButtonElement>("play");
const playIcon = $("play-icon");
const prevBtn = $<HTMLButtonElement>("prev-step");
const nextBtn = $<HTMLButtonElement>("next-step");
const countEl = $("count");
const countOf = $("count-of");
const gapEl = $("gap");
const tooltip = $("tooltip");
const toastEl = $("toast");

const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const dpr = () => Math.min(2, window.devicePixelRatio || 1);
const narrow = () => window.innerWidth <= 520;
const fmt = formatNumber;

// ---- State ---------------------------------------------------------------------------------

const settings = decodeSettings(location.search);
let look: LookName = settings.look;
let custom: CustomColors = { ...settings.custom };
let view: ViewMode = settings.view;
let wanderSpeed = settings.speed;
let goal: number | null = null;
let scale: Scale | "off" = "off";

let seq: number[] = [];
let list: Arc[] = [];
let stats: Stats[] = [];
let extents: { width: number; height: number }[] = [];
let progress = 0;
let playing = false;
let holding = false;
let speedNow = wanderSpeed;
let restartAt = 0;
/** Camera size in world units, sprung towards the extent of what is drawn so far. */
let camW: Spring = { value: 6, velocity: 0 };
let camH: Spring = { value: 3, velocity: 0 };
/** 0 = number line, 1 = orbit; animated between the two. */
let morph = view === "orbit" ? 1 : 0;
/** Extra margin (CSS px) the Learn panel takes on the left (desktop) or bottom (phone). */
let panelLeft = 0;
let panelBottom = 0;
/** null = follow the drawing; set once the viewer zooms or pans. */
let userView: View | null = null;
let hovered: Arc | undefined;

let theme: Theme = "light";
let colors = { bg: "#f2f4f6", ink: "#0f1520", mut: "#566170", hl: "#ffe14d" };
function readTheme(): void {
  const s = getComputedStyle(document.documentElement);
  const get = (name: string, fallback: string) => s.getPropertyValue(name).trim() || fallback;
  colors = { bg: get("--bg", colors.bg), ink: get("--ink", colors.ink), mut: get("--mut", colors.mut), hl: get("--hl", colors.hl) };
  const attr = document.documentElement.dataset.theme;
  theme = attr === "dark" || attr === "light" ? attr : window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}
readTheme();
const currentLook = (): Look => lookFor(look, theme, custom);

function load(n: number, from = 0): void {
  seq = recaman(Math.max(2, n + 1));
  list = arcs(seq);
  stats = prefixStats(seq);
  extents = prefixExtents(list);
  progress = reducedMotion ? list.length : from;
  lastNoted = Math.floor(progress);
  camW = { value: Math.max(6, extents[Math.ceil(progress)].width), velocity: 0 };
  camH = { value: Math.max(3, extents[Math.ceil(progress)].height), velocity: 0 };
  userView = null;
  fitBtn.hidden = true;
  restartAt = 0;
  invalidateBake();
  hideTooltip();
}

// ---- Camera --------------------------------------------------------------------------------

/** The drawing area in device pixels, clear of the top bar, the dock and the Learn panel. */
function area(): { l: number; t: number; w: number; h: number } {
  const d = dpr();
  const learning = app.classList.contains("learning");
  const top = (learning ? 16 : 70) * d;
  const bottom = (learning ? 24 : narrow() ? 200 : 206) * d + panelBottom * d;
  const left = (16 + panelLeft) * d;
  const right = 16 * d;
  return { l: left, t: top, w: Math.max(1, canvas.width - left - right), h: Math.max(1, canvas.height - top - bottom) };
}

function fittedView(): View {
  const a = area();
  const width = Math.max(4, camW.value);
  const box = morph > 0.5 ? { width, height: width } : { width, height: Math.max(2, camH.value) };
  const v = fitView(box, a.w, a.h, 0);
  return { scale: v.scale, tx: v.tx + a.l, ty: v.ty + a.t };
}

const currentView = (): View => userView ?? fittedView();

// ---- Drawing -------------------------------------------------------------------------------

function traceLineArc(c: CanvasRenderingContext2D, arc: Arc, fraction: number): void {
  // Canvas angles: π is the left end, 0 the right; y points down, so "above" runs π → 2π.
  const forward = arc.from < arc.to;
  const start = forward ? Math.PI : 0;
  const sweep = Math.PI * fraction;
  const clockwise = arc.above === forward;
  c.moveTo(arc.from, 0);
  c.arc(arc.center, 0, arc.radius, start, clockwise ? start + sweep : start - sweep, !clockwise);
}

function traceArc(c: CanvasRenderingContext2D, arc: Arc, fraction: number, m: number, maxValue: number, samples: number): void {
  if (m <= 0) return traceLineArc(c, arc, fraction);
  if (m >= 1 && fraction >= 1) {
    const { start, control, end } = orbitCurve(arc, maxValue);
    c.moveTo(start.x, start.y);
    c.quadraticCurveTo(control.x, control.y, end.x, end.y);
    return;
  }
  const n = Math.max(2, Math.ceil(samples * fraction));
  for (let i = 0; i <= n; i++) {
    const u = (fraction * i) / n;
    const p = linePoint(arc, u);
    const q = orbitPoint(arc, u, maxValue);
    const x = p.x + (q.x - p.x) * m;
    const y = p.y + (q.y - p.y) * m;
    if (i === 0) c.moveTo(x, y);
    else c.lineTo(x, y);
  }
}

/** Stroke `items` in `v`, one path per colour. `linePx` is the stroke width in device pixels. */
function drawArcs(c: CanvasRenderingContext2D, v: View, items: readonly VisibleArc[], lk: Look, linePx: number, m: number, maxValue: number): void {
  c.setTransform(v.scale, 0, 0, v.scale, v.tx, v.ty);
  c.lineWidth = linePx / v.scale;
  c.lineCap = "round";
  c.lineJoin = "round";
  const samples = items.length > 5000 ? 4 : 14;
  for (const [color, group] of groupByLook(items, list.length, lk)) {
    c.strokeStyle = color;
    c.beginPath();
    for (const { arc, fraction } of group) traceArc(c, arc, fraction, m, maxValue, samples);
    c.stroke();
  }
}

const lineWidthPx = () => Math.max(1, (progress < 2000 ? 1.8 : progress < 12000 ? 1.2 : 0.8) * dpr());

/**
 * Finished arcs are cached in an offscreen bitmap so long runs (up to 100,000 arcs) don't
 * redraw everything each frame. While the camera moves the cache is stretched, then redrawn
 * at most every quarter second; when it settles the cache is exact again.
 */
const bake = document.createElement("canvas");
const bakeCtx = bake.getContext("2d")!;
let baked: { view: View; count: number; key: string; at: number } | null = null;
function invalidateBake(): void {
  baked = null;
}

function drawFrame(): void {
  const v = currentView();
  const whole = Math.floor(progress);
  const lk = currentLook();
  const maxValue = Math.max(4, camW.value);
  const key = `${look}|${theme}|${custom.forward}|${custom.backward}|${morph}|${lineWidthPx()}|${canvas.width}x${canvas.height}|${morph > 0 ? maxValue : ""}`;
  const now = performance.now();

  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  let liveFrom = 0;
  const morphing = morph > 0 && morph < 1;
  if (!morphing) {
    const same = baked && baked.key === key && baked.view.scale === v.scale && baked.view.tx === v.tx && baked.view.ty === v.ty;
    if (!same && (!baked || baked.key !== key || whole < 4000 || !playing || now - baked.at > 250)) {
      bake.width = canvas.width;
      bake.height = canvas.height;
      bakeCtx.setTransform(1, 0, 0, 1, 0, 0);
      bakeCtx.clearRect(0, 0, bake.width, bake.height);
      drawArcs(bakeCtx, v, list.slice(0, whole).map((arc) => ({ arc, fraction: 1 })), lk, lineWidthPx(), morph, maxValue);
      baked = { view: v, count: whole, key, at: now };
    } else if (same && baked && whole - baked.count > 400) {
      drawArcs(bakeCtx, v, list.slice(baked.count, whole).map((arc) => ({ arc, fraction: 1 })), lk, lineWidthPx(), morph, maxValue);
      baked.count = whole;
    }
    if (baked) {
      const k = v.scale / baked.view.scale;
      ctx.setTransform(k, 0, 0, k, v.tx - baked.view.tx * k, v.ty - baked.view.ty * k);
      ctx.drawImage(bake, 0, 0);
      liveFrom = baked.count;
    }
  }
  const live = visibleArcs(list, progress).slice(liveFrom);
  drawArcs(ctx, v, live, lk, lineWidthPx(), morph, maxValue);
  drawOverlays(v);
}

/** Number line ticks, the goal marker and the hovered arc: never part of a saved image. */
function drawOverlays(v: View): void {
  const d = dpr();
  const lineMode = morph < 0.02;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  const x = (w: number) => w * v.scale + v.tx;
  if (lineMode) {
    const width = Math.max(4, camW.value);
    const raw = width / 7;
    const pow = 10 ** Math.floor(Math.log10(raw));
    const step = [1, 2, 5, 10].map((k) => k * pow).find((s) => s >= raw) ?? raw;
    ctx.globalAlpha = 0.45;
    ctx.strokeStyle = colors.mut;
    ctx.fillStyle = colors.mut;
    ctx.lineWidth = d;
    ctx.font = `${9 * d}px "IBM Plex Mono", monospace`;
    ctx.textAlign = "center";
    ctx.beginPath();
    ctx.moveTo(x(0), v.ty);
    ctx.lineTo(x(width), v.ty);
    for (let t = 0; t <= width; t += step) {
      ctx.moveTo(x(t), v.ty - 3 * d);
      ctx.lineTo(x(t), v.ty + 3 * d);
    }
    ctx.stroke();
    for (let t = 0; t <= width; t += step) ctx.fillText(fmt(t), x(t), v.ty + 14 * d);
    ctx.globalAlpha = 1;
  }
  if (goal !== null && lineMode) {
    const gx = x(goal);
    const r = 7 * d;
    ctx.fillStyle = colors.hl;
    ctx.strokeStyle = colors.ink;
    ctx.lineWidth = 1.5 * d;
    ctx.beginPath();
    ctx.moveTo(gx, v.ty - r);
    ctx.lineTo(gx + r, v.ty);
    ctx.lineTo(gx, v.ty + r);
    ctx.lineTo(gx - r, v.ty);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = colors.ink;
    ctx.font = `600 ${10.5 * d}px "IBM Plex Mono", monospace`;
    ctx.textAlign = "center";
    ctx.fillText(`goal ${fmt(goal)}`, Math.min(Math.max(gx, 40 * d), canvas.width - 40 * d), v.ty - 13 * d);
  }
  if (hovered && lineMode) {
    ctx.setTransform(v.scale, 0, 0, v.scale, v.tx, v.ty);
    ctx.strokeStyle = theme === "dark" ? colors.hl : colors.ink;
    ctx.lineWidth = (3 * d) / v.scale;
    ctx.beginPath();
    traceLineArc(ctx, hovered, 1);
    ctx.stroke();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const above = hovered.above;
    const ly = v.ty + (above ? 18 : -10) * d;
    const near = Math.abs(x(hovered.from) - x(hovered.to)) < 64 * d;
    ctx.fillStyle = theme === "dark" ? colors.hl : colors.ink;
    for (const w of [hovered.from, hovered.to]) {
      ctx.beginPath();
      ctx.arc(x(w), v.ty, 4.5 * d, 0, 2 * Math.PI);
      ctx.fill();
    }
    ctx.font = `600 ${10.5 * d}px "IBM Plex Mono", monospace`;
    ctx.textAlign = "center";
    ctx.lineWidth = 3.5 * d;
    ctx.strokeStyle = colors.bg;
    ctx.lineJoin = "round";
    const label = (t: string, px: number, py: number) => {
      const cx = Math.min(Math.max(px, 30 * d), canvas.width - 30 * d);
      ctx.strokeText(t, cx, py);
      ctx.fillStyle = colors.ink;
      ctx.fillText(t, cx, py);
    };
    label(`from ${fmt(hovered.from)}`, x(hovered.from), ly);
    label(`to ${fmt(hovered.to)}`, x(hovered.to), near ? ly + (above ? 13 : -13) * d : ly);
  }
}

// ---- Text ----------------------------------------------------------------------------------

let saidKey = "";
let saidAt = 0;
function updateText(force = false): void {
  const whole = Math.floor(progress);
  const done = progress >= list.length;
  countEl.textContent = fmt(whole);
  countOf.textContent = goal !== null ? `of ${fmt(list.length)}` : "steps";
  gapEl.textContent = fmt(stats[Math.min(whole, stats.length - 1)].smallestMissing);
  goalChip.style.setProperty("--pct", goal !== null ? `${((100 * progress) / list.length).toFixed(1)}%` : "0%");
  updateTransport();

  const key = `${whole}|${playing}|${done}|${scale}`;
  const now = performance.now();
  if (!force && (key === saidKey || (playing && now - saidAt < 120))) return;
  saidKey = key;
  saidAt = now;
  let lines: [string, string, string];
  if (goal !== null && done && !learning) {
    lines = narrateLanding(goal, list.length, stats[list.length - 1].smallestMissing, stats[list.length].smallestMissing);
  } else {
    lines = narrate(whole > 0 ? explainStep(seq, whole) : undefined, !playing && whole > 0 && !done);
  }
  sayLines.forEach((el, i) => (el.textContent = lines[i]));
  if (learning && !race) {
    $("learn-step").textContent = fmt(whole);
    $("learn-gap").textContent = fmt(stats[Math.min(whole, stats.length - 1)].smallestMissing);
    paintStrip(progress);
  }
}

const ICONS = {
  play: '<path d="M7 4.5v15l12.5-7.5z" fill="currentColor"/>',
  pause: '<rect x="6" y="4.5" width="4" height="15" rx="1" fill="currentColor"/><rect x="14" y="4.5" width="4" height="15" rx="1" fill="currentColor"/>',
  ff: '<path d="M3 5.5v13L11.5 12zM12 5.5v13L20.5 12z" fill="currentColor"/>',
  replay: '<path d="M4 12a8 8 0 1 0 2.4-5.7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="M4 4v4.5h4.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
};
let shownIcon = "";
function updateTransport(): void {
  const done = progress >= list.length;
  const icon = holding ? "ff" : done ? "replay" : playing ? "pause" : "play";
  if (icon !== shownIcon) {
    shownIcon = icon;
    playIcon.innerHTML = `<svg viewBox="0 0 24 24" width="28" height="28" aria-hidden="true">${ICONS[icon]}</svg>`;
  }
  playBtn.setAttribute("aria-label", `${done ? "Replay" : playing ? "Pause" : "Play"}. Hold to fast-forward.`);
  prevBtn.disabled = progress <= 0;
  nextBtn.disabled = done;
}

let toastTimer = 0;
function toast(message: string): void {
  toastEl.textContent = message;
  toastEl.classList.add("on");
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toastEl.classList.remove("on"), 2200);
}

// ---- Loop ----------------------------------------------------------------------------------

let audio: AudioContext | null = null;
let lastNoted = 0;
let lastNoteAt = 0;
/** Cap on notes per second, so fast playback stays musical instead of a buzz. */
const MIN_NOTE_GAP_MS = 60;

function playNote(value: number): void {
  if (scale === "off" || !audio || audio.state !== "running") return;
  const t = audio.currentTime;
  const osc = audio.createOscillator();
  const gain = audio.createGain();
  osc.type = "triangle";
  osc.frequency.value = scaledFrequency(value, scale);
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.exponentialRampToValueAtTime(0.16, t + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.45);
  osc.connect(gain).connect(audio.destination);
  osc.start(t);
  osc.stop(t + 0.5);
}

let last = performance.now();
let lastSig = "";
function frame(now: number): void {
  const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
  last = now;

  const target = learning ? chapterSpeed : holding ? Math.max(160, list.length / 6) : goal !== null ? Math.max(wanderSpeed, list.length / 9) : wanderSpeed;
  speedNow = approach(speedNow, target, dt, holding ? 2 : 1.6);
  if (playing) {
    progress = advance(progress, dt * 1000, speedNow, list.length);
    const whole = Math.floor(progress);
    if (whole > lastNoted) {
      // Several arcs can finish in one frame at high speed: sound only the newest.
      if (now - lastNoteAt >= MIN_NOTE_GAP_MS) {
        playNote(seq[whole]);
        lastNoteAt = now;
      }
      lastNoted = whole;
    }
    if (progress >= list.length) {
      playing = false;
      if (goal === null && !learning) restartAt = now + 4000;
    }
  } else if (restartAt && now >= restartAt) {
    restartAt = 0;
    restart();
  }

  const k = Math.min(list.length, Math.ceil(progress));
  const tw = Math.max(6, extents[k].width);
  const th = Math.max(3, extents[k].height);
  if (reducedMotion) {
    camW = { value: tw, velocity: 0 };
    camH = { value: th, velocity: 0 };
  } else {
    camW = springStep(camW, tw, dt);
    camH = springStep(camH, th, dt);
    // Settle exactly once close enough, so a resting drawing stops redrawing.
    if (Math.abs(camW.value - tw) < tw * 1e-4 && Math.abs(camW.velocity) < tw * 1e-3) camW = { value: tw, velocity: 0 };
    if (Math.abs(camH.value - th) < th * 1e-4 && Math.abs(camH.velocity) < th * 1e-3) camH = { value: th, velocity: 0 };
  }
  const mTarget = view === "orbit" ? 1 : 0;
  morph = reducedMotion || Math.abs(morph - mTarget) < 0.002 ? mTarget : approach(morph, mTarget, dt, 5);
  const pl = learning && !narrow() ? Math.min(380, window.innerWidth * 0.4) + 12 : 0;
  const pb = learning && narrow() ? window.innerHeight * 0.56 - 24 : 0;
  panelLeft = reducedMotion ? pl : approach(panelLeft, pl, dt, 6);
  panelBottom = reducedMotion ? pb : approach(panelBottom, pb, dt, 6);
  if (race) runRace(dt);

  // Redraw only when something visible changed: an idle page costs almost nothing.
  const v = currentView();
  const sig = `${progress}|${v.scale}|${v.tx}|${v.ty}|${morph}|${hovered?.step}|${baked ? "b" : "-"}|${goal}|${look}|${theme}`;
  if (sig !== lastSig) {
    lastSig = sig;
    drawFrame();
  }
  updateText();
  if (!saveCard.hidden && playing) drawPreview();
  requestAnimationFrame(frame);
}

function restart(): void {
  progress = 0;
  lastNoted = 0;
  speedNow = goal !== null ? Math.max(wanderSpeed, list.length / 9) * 0.2 : wanderSpeed;
  hideTooltip();
  invalidateBake();
  playing = true;
}

// ---- Transport: tap to play or pause, hold to fast-forward, step one move ------------------

let pressedAt = 0;
let holdTimer = 0;
function pressDown(): void {
  if (pressedAt) return;
  pressedAt = performance.now();
  holdTimer = window.setTimeout(() => {
    holding = true;
    if (progress < list.length) playing = true;
    restartAt = 0;
    playBtn.classList.add("down");
  }, TAP_HOLD_MS);
}
function pressUp(): void {
  if (!pressedAt) return;
  const kind = pressKind(performance.now() - pressedAt);
  pressedAt = 0;
  clearTimeout(holdTimer);
  if (kind === "tap" && !holding) {
    if (progress >= list.length) restart();
    else playing = !playing;
    restartAt = 0;
  }
  holding = false;
  playBtn.classList.remove("down");
  updateText(true);
}
playBtn.addEventListener("pointerdown", (e) => {
  playBtn.setPointerCapture(e.pointerId);
  pressDown();
});
playBtn.addEventListener("pointerup", pressUp);
playBtn.addEventListener("pointercancel", pressUp);
playBtn.addEventListener("lostpointercapture", pressUp);
playBtn.addEventListener("keydown", (e) => {
  if ((e.key === " " || e.key === "Enter") && !e.repeat) {
    e.preventDefault();
    pressDown();
  }
});
playBtn.addEventListener("keyup", (e) => {
  if (e.key === " " || e.key === "Enter") {
    e.preventDefault();
    pressUp();
  }
});

function stepBy(delta: number): void {
  playing = false;
  restartAt = 0;
  const whole = delta > 0 ? Math.floor(progress) + 1 : Math.ceil(progress) - 1;
  progress = Math.min(list.length, Math.max(0, whole));
  lastNoted = progress;
  if (delta > 0 && progress > 0 && scale !== "off") playNote(seq[progress]);
  updateText(true);
}
prevBtn.addEventListener("click", () => stepBy(-1));
nextBtn.addEventListener("click", () => stepBy(1));

// ---- Popovers ------------------------------------------------------------------------------

const popovers: [HTMLElement, HTMLButtonElement][] = [
  [goalCard, goalChip],
  [saveCard, saveBtn],
  [tune, tuneBtn],
  [gapCard, gapBtn],
];
function toggle(el: HTMLElement | null): void {
  for (const [p, b] of popovers) {
    const open = p === el && p.hidden;
    p.hidden = !open;
    b.setAttribute("aria-expanded", String(open));
  }
}
goalChip.addEventListener("click", () => {
  toggle(goalCard);
  if (!goalCard.hidden) goalInput.focus();
});
tuneBtn.addEventListener("click", () => toggle(tune));
gapBtn.addEventListener("click", () => toggle(gapCard));
saveBtn.addEventListener("click", () => {
  toggle(saveCard);
  if (saveCard.hidden) return;
  // Start from what is on screen; changes here only affect the saved file.
  saveLook = look;
  if (saveBg === "none") saveBgColor = colors.bg;
  requestAnimationFrame(syncSaveCard);
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    if (learning) closeLearn();
    else toggle(null);
  }
});

// ---- Goal ----------------------------------------------------------------------------------

function checkGoal(): { value: number; step: number } | null {
  const v = Number(goalInput.value);
  goalHint.classList.remove("warn");
  goBtn.disabled = false;
  if (!Number.isInteger(v) || v < 1) {
    goalHint.classList.add("warn");
    goalHint.textContent = "Enter a whole number, 1 or more.";
    goBtn.disabled = true;
    return null;
  }
  const step = v <= 100_000 ? firstVisit(v) : undefined;
  if (step === undefined) {
    goalHint.classList.add("warn");
    goalHint.textContent = `${fmt(v)} is not reached in the first 100,000 steps. Try a smaller number.`;
    goBtn.disabled = true;
    return null;
  }
  goalHint.innerHTML = "";
  const b = document.createElement("b");
  b.textContent = fmt(step);
  goalHint.append("First reached at step ", b, step > 5000 ? ". It will run fast." : ".");
  return { value: v, step };
}

function startGoal(value: number, step: number): void {
  goal = value;
  goalValue.textContent = fmt(value);
  load(Math.max(1, step));
  restart();
  toggle(null);
  updateText(true);
}

function wander(): void {
  goal = null;
  goalValue.textContent = "—";
  load(settings.terms);
  restart();
  toggle(null);
  updateText(true);
}

goalInput.addEventListener("input", () => void checkGoal());
goalForm.addEventListener("submit", (e) => {
  e.preventDefault();
  const r = checkGoal();
  if (r) startGoal(r.value, r.step);
});
$("wander").addEventListener("click", wander);

// ---- Tune: view, look, custom colours, speed, sound ----------------------------------------

function setPressed(group: HTMLElement, value: string): void {
  for (const b of group.querySelectorAll<HTMLButtonElement>("button")) b.setAttribute("aria-pressed", String(b.dataset.v === value));
}

$("view-opts").addEventListener("click", (e) => {
  const b = (e.target as Element).closest<HTMLButtonElement>("button");
  if (!b) return;
  view = b.dataset.v === "orbit" ? "orbit" : "line";
  setPressed($("view-opts"), view);
  hideTooltip();
  if (view === "orbit") {
    userView = null;
    fitBtn.hidden = true;
  }
});

const LOOK_LABELS: Record<LookName, string> = { classic: "Classic", spectrum: "Spectrum", ink: "Ink", ember: "Ember", tide: "Tide", custom: "Custom" };
function lookButton(name: LookName, onPick: () => void): HTMLButtonElement {
  const b = document.createElement("button");
  b.type = "button";
  b.setAttribute("role", "radio");
  b.dataset.look = name;
  b.title = LOOK_LABELS[name];
  b.setAttribute("aria-label", LOOK_LABELS[name]);
  b.addEventListener("click", onPick);
  return b;
}
/** Fill each look swatch in `group` with that look's colours for `t`, and mark `selected`. */
function paintLookButtons(group: HTMLElement, selected: LookName, t: Theme): void {
  for (const b of group.querySelectorAll<HTMLButtonElement>("button")) {
    const name = b.dataset.look as LookName;
    b.setAttribute("aria-checked", String(name === selected));
    const lk = lookFor(name, t, custom);
    b.style.background =
      name === "custom"
        ? "conic-gradient(#ff3d3d, #ffd23d, #3ddc84, #3db8ff, #8a5cff, #ff3da8, #ff3d3d)"
        : lk.kind === "direction"
          ? `linear-gradient(135deg, ${lk.forward} 50%, ${lk.backward} 50%)`
          : lk.kind === "gradient"
            ? `linear-gradient(135deg, ${lk.stops.join(", ")})`
            : lk.color;
  }
}
for (const name of LOOK_NAMES) looksEl.append(lookButton(name, () => setLook(name)));
function paintLooks(): void {
  paintLookButtons(looksEl, look, theme);
  customRow.hidden = look !== "custom";
  setPick(customFwd, custom.forward);
  setPick(customBack, custom.backward);
  contrastWarn.hidden = !isLowContrast([custom.forward, custom.backward], colors.bg);
}
/** Below 3:1 (WCAG's floor for graphics) a line is hard to pick out from its background. */
const isLowContrast = (inks: readonly string[], bg: string) => inks.some((c) => contrastRatio(c, bg) < 3);
/** Show a picker's colour in its swatch and keep the input in step. */
function setPick(input: HTMLInputElement, color: string): void {
  input.value = color;
  input.parentElement?.style.setProperty("--c", color);
}
function setLook(name: LookName): void {
  look = name;
  paintLooks();
  invalidateBake();
  drawPreview();
}
customFwd.value = custom.forward;
customBack.value = custom.backward;
for (const [input, keyName] of [[customFwd, "forward"], [customBack, "backward"]] as const) {
  input.addEventListener("input", () => {
    custom = { ...custom, [keyName]: input.value.toLowerCase() };
    paintLooks();
    invalidateBake();
    drawPreview();
  });
}

speedInput.value = String(Math.min(60, Math.max(2, wanderSpeed)));
speedOut.value = `${speedInput.value}/s`;
speedInput.addEventListener("input", () => {
  wanderSpeed = Number(speedInput.value);
  speedOut.value = `${wanderSpeed}/s`;
});

$("sound-opts").addEventListener("click", (e) => {
  const b = (e.target as Element).closest<HTMLButtonElement>("button");
  if (!b) return;
  const v = b.dataset.v as Scale | "off";
  if (v !== "off") {
    // Browsers only start audio from a user gesture, which this click is.
    audio ??= new AudioContext();
    void audio.resume();
  } else {
    void audio?.suspend();
  }
  scale = v;
  setPressed($("sound-opts"), v);
  updateText(true);
});

// ---- Save and share ------------------------------------------------------------------------

/** What the saved image looks like; starts from what is on screen each time Save opens. */
let saveLook: LookName = look;
let saveWeight: keyof typeof WEIGHTS = "regular";
let saveBg: "none" | "solid" = "none";
let saveBgColor = colors.bg;
let saveSize = 2400;
const WEIGHTS = { thin: 0.6, regular: 1, bold: 1.8 } as const;
const saveLooks = $("save-looks");
const saveFwd = $<HTMLInputElement>("save-fwd");
const saveBack = $<HTMLInputElement>("save-back");
const bgColor = $<HTMLInputElement>("bg-color");
const saveContrast = $("save-contrast");
const bgHex = $("bg-hex");

/** Palette variant for the saved image: follows a solid background's lightness, else the page theme. */
function saveTheme(): Theme {
  if (saveBg === "none") return theme;
  return contrastRatio(saveBgColor, "#000000") >= contrastRatio(saveBgColor, "#ffffff") ? "light" : "dark";
}
const saveLookDef = (): Look => lookFor(saveLook, saveTheme(), custom);

function syncSaveCard(): void {
  paintLookButtons(saveLooks, saveLook, saveTheme());
  $("save-custom-row").hidden = saveLook !== "custom";
  setPick(saveFwd, custom.forward);
  setPick(saveBack, custom.backward);
  $("bg-color-row").hidden = saveBg !== "solid";
  setPick(bgColor, saveBgColor);
  bgHex.textContent = saveBgColor.toUpperCase();
  preview.className = `preview ${saveBg}`;
  preview.style.setProperty("--save-bg", saveBgColor);
  const lk = saveLookDef();
  const inks = lk.kind === "direction" ? [lk.forward, lk.backward] : lk.kind === "mono" ? [lk.color] : lk.stops;
  saveContrast.hidden = saveBg !== "solid" || !isLowContrast(inks, saveBgColor);
  drawPreview();
}

for (const name of LOOK_NAMES) saveLooks.append(lookButton(name, () => {
  saveLook = name;
  syncSaveCard();
}));
$("weight-opts").addEventListener("click", (e) => {
  const b = (e.target as Element).closest<HTMLButtonElement>("button");
  if (!b) return;
  saveWeight = (b.dataset.v as keyof typeof WEIGHTS) ?? "regular";
  setPressed($("weight-opts"), saveWeight);
  drawPreview();
});
$("bg-opts").addEventListener("click", (e) => {
  const b = (e.target as Element).closest<HTMLButtonElement>("button");
  if (!b) return;
  saveBg = b.dataset.v === "solid" ? "solid" : "none";
  setPressed($("bg-opts"), saveBg);
  syncSaveCard();
});
bgColor.addEventListener("input", () => {
  saveBgColor = bgColor.value.toLowerCase();
  syncSaveCard();
});
for (const [input, keyName] of [[saveFwd, "forward"], [saveBack, "backward"]] as const) {
  input.addEventListener("input", () => {
    custom = { ...custom, [keyName]: input.value.toLowerCase() };
    paintLooks();
    invalidateBake();
    syncSaveCard();
  });
}
$("size-opts").addEventListener("click", (e) => {
  const b = (e.target as Element).closest<HTMLButtonElement>("button");
  if (!b) return;
  saveSize = Number(b.dataset.v);
  setPressed($("size-opts"), b.dataset.v ?? "");
});

/** The finished arcs only, fitted to `w`×`h` device pixels: no grid, axis, labels or highlight. */
function drawClean(c: CanvasRenderingContext2D, w: number, h: number, linePx: number, background?: string): void {
  const whole = Math.max(1, Math.floor(progress));
  const box = extents[whole];
  const maxValue = Math.max(1, box.width);
  const orbit = view === "orbit";
  const pad = Math.round(Math.min(w, h) * 0.05);
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.clearRect(0, 0, w, h);
  if (background) {
    c.fillStyle = background;
    c.fillRect(0, 0, w, h);
  }
  const v = fitView(orbit ? { width: maxValue, height: maxValue } : box, w, h, pad);
  drawArcs(c, v, list.slice(0, whole).map((arc) => ({ arc, fraction: 1 })), saveLookDef(), linePx * WEIGHTS[saveWeight], orbit ? 1 : 0, maxValue);
}

function drawPreview(): void {
  if (saveCard.hidden) return;
  const r = previewCanvas.getBoundingClientRect();
  if (!r.width) return;
  const d = dpr();
  previewCanvas.width = Math.round(r.width * d);
  previewCanvas.height = Math.round(r.height * d);
  drawClean(previewCanvas.getContext("2d")!, previewCanvas.width, previewCanvas.height, Math.max(1, d));
}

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

function save(filename: string, data: string | Blob, type: string): void {
  if (hostSaver) {
    hostSaver.save({ filename, data }).catch((err: { code?: string }) => {
      if (err?.code !== "declined") toast("Saving isn't available here");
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

const fileBase = () => `recaman-${goal !== null ? `to-${goal}` : Math.floor(progress)}-${look}${view === "orbit" ? "-orbit" : ""}`;

$("save-png").addEventListener("click", () => {
  const whole = Math.max(1, Math.floor(progress));
  const box = extents[whole];
  const ratio = view === "orbit" ? 1 : Math.max(box.height, 1) / Math.max(box.width, 1);
  const width = saveSize;
  const height = Math.max(1, Math.round(width * 0.9 * ratio + width * 0.1));
  const off = document.createElement("canvas");
  off.width = width;
  off.height = height;
  drawClean(off.getContext("2d")!, width, height, Math.max(1, width / 1200), saveBg === "solid" ? saveBgColor : undefined);
  off.toBlob((blob) => {
    if (blob) save(`${fileBase()}.png`, blob, "image/png");
  }, "image/png");
});

$("save-svg").addEventListener("click", () => {
  const whole = Math.max(1, Math.floor(progress));
  const svg = toSvg(whole + 1, { look: saveLookDef(), layout: view, background: saveBg === "solid" ? saveBgColor : undefined, strokeWidth: 1.2 * WEIGHTS[saveWeight] });
  save(`${fileBase()}.svg`, svg, "image/svg+xml");
});

function shareLink(): string {
  const query = encodeSettings({ terms: settings.terms, speed: wanderSpeed, look, view, stop: goal, custom });
  return `${location.origin}${location.pathname}?${query}`;
}
shareBtn.addEventListener("click", () => {
  const url = shareLink();
  history.replaceState(null, "", url);
  try {
    navigator.clipboard.writeText(url).then(
      () => toast("Link copied"),
      () => toast("Couldn't copy. The link is in the address bar."),
    );
  } catch {
    toast("Couldn't copy. The link is in the address bar.");
  }
});

// ---- Learn ---------------------------------------------------------------------------------

const CHAPTERS = [
  { n: 18, speed: 2.2, title: "A walker with one rule", text: "Start at 0. On step n, try to step back n. Step 1 would land on −1, which is not positive, so it goes forward to 1. Each hop is a half circle, alternating above and below the line." },
  { n: 60, speed: 6, title: "Back if you can", text: "A backward step must land on a positive number the walk has not visited. If it cannot, the walker steps forward instead. Tap an arc to see which case it was." },
  { n: 400, speed: 40, title: "The eye", text: "Around 300 steps, loops start nesting inside each other. The rule never mentions them." },
  { n: 2000, speed: 260, title: "The crowd", text: "By 2,000 steps the walker has reached 7,038, yet it keeps turning back to fill gaps near the start." },
  { n: 1000, speed: 0, race: true, title: "The number that hides", text: "Nobody has proved that every positive number appears. Watch the strip: 19 stays dark long after its neighbours light up. It first appears at step 99,734." },
  { n: 60, speed: 6, end: true, title: "Your turn", text: "Pick any number and the walk runs until it lands there. Small numbers are quick. Try 19 if you have ten seconds." },
];
$("learn-total").textContent = String(CHAPTERS.length);

let learning = false;
let chapter = 0;
let chapterSpeed = 9;
let race: { t: number; target: number } | null = null;
let beforeLearn: { goal: number | null } = { goal: null };

const strip = $("strip");
for (let v = 1; v <= 40; v++) {
  const cell = document.createElement("i");
  cell.textContent = String(v);
  strip.append(cell);
}
const cells = [...strip.children] as HTMLElement[];
/** Smallest positive number not visited by step `t`, using the first-visit table. */
function gapAt(t: number): number {
  let m = 1;
  for (;;) {
    const s = m <= 100_000 ? firstVisit(m) : undefined;
    if (s === undefined || s > t) return m;
    m++;
  }
}
let paintedAt = -1;
function paintStrip(t: number): void {
  const key = Math.floor(t);
  if (key === paintedAt) return;
  paintedAt = key;
  const hole = gapAt(t);
  cells.forEach((c, i) => {
    if (c.classList.contains("found")) return;
    const s = firstVisit(i + 1);
    const lit = s !== undefined && s <= t;
    c.classList.toggle("lit", lit);
    c.classList.toggle("hole", !lit && i + 1 === hole);
  });
}

function runRace(dt: number): void {
  if (!race) return;
  race.t += dt;
  const u = Math.min(1, race.t / 3.2);
  const e = u < 0.5 ? 4 * u * u * u : 1 - (-2 * u + 2) ** 3 / 2;
  const v = Math.round(race.target * e);
  $("learn-step").textContent = fmt(v);
  $("learn-gap").textContent = fmt(gapAt(v));
  paintStrip(v);
  if (u >= 1) {
    cells[18].classList.remove("hole", "lit");
    cells[18].classList.add("found");
    $("learn-text").textContent = `a(${fmt(race.target)}) = 19. Found. Whether every number turns up eventually is still open.`;
    race = null;
  }
}

function showChapter(i: number): void {
  chapter = Math.min(CHAPTERS.length - 1, Math.max(0, i));
  const c = CHAPTERS[chapter];
  $("learn-index").textContent = String(chapter + 1);
  $("learn-title").textContent = c.title;
  $("learn-text").textContent = c.text;
  $<HTMLButtonElement>("learn-prev").disabled = chapter === 0;
  $("learn-next").textContent = c.end ? "Set a goal" : "Next";
  cells[18].classList.remove("found");
  paintedAt = -1;
  race = null;
  goal = c.race ? 19 : null;
  load(c.n);
  if (c.race) {
    progress = list.length;
    playing = false;
    race = { t: 0, target: firstVisit(19) ?? 99734 };
  } else {
    chapterSpeed = c.speed;
    speedNow = c.speed;
    playing = !reducedMotion;
  }
  updateText(true);
}

function openLearn(): void {
  beforeLearn = { goal };
  toggle(null);
  learning = true;
  app.classList.add("learning");
  learnPanel.hidden = false;
  learnBtn.setAttribute("aria-expanded", "true");
  saveBtn.disabled = true;
  shareBtn.disabled = true;
  showChapter(0);
  $("learn-close").focus();
}

function closeLearn(toGoal = false): void {
  learning = false;
  race = null;
  app.classList.remove("learning");
  learnPanel.hidden = true;
  learnBtn.setAttribute("aria-expanded", "false");
  saveBtn.disabled = false;
  shareBtn.disabled = false;
  const g = beforeLearn.goal;
  if (g !== null) startGoal(g, firstVisit(g) ?? 1);
  else wander();
  if (toGoal) {
    toggle(goalCard);
    goalInput.focus();
  } else {
    learnBtn.focus();
  }
}

learnBtn.addEventListener("click", () => (learning ? closeLearn() : openLearn()));
$("learn-close").addEventListener("click", () => closeLearn());
$("learn-prev").addEventListener("click", () => showChapter(chapter - 1));
$("learn-next").addEventListener("click", () => (CHAPTERS[chapter].end ? closeLearn(true) : showChapter(chapter + 1)));

// ---- Zoom, pan and hover -------------------------------------------------------------------

const pointers = new Map<number, { x: number; y: number }>();
let dragged = false;

function localPx(e: { clientX: number; clientY: number }): { x: number; y: number } {
  const r = canvas.getBoundingClientRect();
  return { x: (e.clientX - r.left) * dpr(), y: (e.clientY - r.top) * dpr() };
}

function zoomLimits(): { min: number; max: number } {
  const fit = fittedView();
  // Allow zooming out to half the fitted size and in until one unit spans 200 CSS px.
  return { min: fit.scale / 2, max: Math.max(fit.scale * 8, 200 * dpr()) };
}

function setView(v: View): void {
  const { min, max } = zoomLimits();
  userView = zoomAt(v, 1, 0, 0, min, max);
  fitBtn.hidden = false;
  hideTooltip();
}

function zoomBy(factor: number, px: number, py: number): void {
  const { min, max } = zoomLimits();
  setView(zoomAt(currentView(), factor, px, py, min, max));
}

function fit(): void {
  userView = null;
  fitBtn.hidden = true;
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
  toggle(null);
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
fitBtn.addEventListener("click", fit);

function hover(e: PointerEvent): void {
  if (morph > 0.02) return hideTooltip();
  const p = localPx(e);
  const v = currentView();
  const w = toWorld(v, p.x, p.y);
  // Only arcs fully drawn so far can be picked; pass a count instead of copying the list.
  const arc = pickArc(list, w.x, w.y, (8 * dpr()) / v.scale, Math.floor(progress));
  hovered = arc;
  if (!arc) return hideTooltip();
  tooltip.textContent = `step ${fmt(arc.step)}: ${fmt(arc.from)} to ${fmt(arc.to)} (${arc.to < arc.from ? "back" : "forward"})`;
  tooltip.hidden = false;
  const r = app.getBoundingClientRect();
  const x = Math.min(e.clientX - r.left + 12, r.width - tooltip.offsetWidth - 8);
  const y = e.clientY - r.top - tooltip.offsetHeight - 12;
  tooltip.style.left = `${Math.max(8, x)}px`;
  tooltip.style.top = `${y < 8 ? e.clientY - r.top + 16 : y}px`;
}

function hideTooltip(): void {
  tooltip.hidden = true;
  hovered = undefined;
}

// ---- Keyboard, theme, resize, start --------------------------------------------------------

document.addEventListener("keydown", (e) => {
  // Leave browser shortcuts (Ctrl/Cmd +, -, 0 zoom the page) and focused controls alone.
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const t = e.target;
  if (t instanceof Element && t.closest("input, button, textarea, a, select")) return;
  const cx = canvas.width / 2;
  const cy = canvas.height / 2;
  if (e.code === "Space") {
    e.preventDefault();
    if (progress >= list.length) restart();
    else playing = !playing;
    updateText(true);
  } else if (e.key === "ArrowRight") stepBy(1);
  else if (e.key === "ArrowLeft") stepBy(-1);
  else if (e.key === "+" || e.key === "=") zoomBy(1.25, cx, cy);
  else if (e.key === "-") zoomBy(0.8, cx, cy);
  else if (e.key === "0") fit();
});

function onThemeChange(): void {
  readTheme();
  paintLooks();
  invalidateBake();
  if (!saveCard.hidden) syncSaveCard();
}
window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", onThemeChange);
new MutationObserver(onThemeChange).observe(document.documentElement, { attributeFilter: ["data-theme"] });

let lastDpr = dpr();
new ResizeObserver(() => {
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
    const s = userView.scale * (lastDpr / oldDpr);
    userView = { scale: s, tx: canvas.width / 2 - centre.x * s, ty: canvas.height / 2 - centre.y * s };
  }
  hideTooltip();
  invalidateBake();
}).observe(canvas);

setPressed($("view-opts"), view);
paintLooks();
checkGoal();
if (settings.stop !== null) {
  goalInput.value = String(settings.stop);
  const r = checkGoal();
  if (r) startGoal(r.value, r.step);
  else wander();
} else {
  // First visit: the walk wanders behind the question "where should it stop?".
  load(settings.terms);
  playing = !reducedMotion;
  toggle(goalCard);
}
updateText(true);
requestAnimationFrame(frame);
