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
  lookColor,
  lookFor,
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
const statsCard = $("stats-card");
const statsBtn = $<HTMLButtonElement>("stats-btn");
const whisper = $("whisper");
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
const playLabel = $("play-label");
const prevBtn = $<HTMLButtonElement>("prev-step");
const nextBtn = $<HTMLButtonElement>("next-step");
const countEl = $("count");
const countOf = $("count-of");
const gapEl = $("gap");
const tooltip = $("tooltip");
const toastEl = $("toast");

const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const dpr = () => Math.min(2, window.devicePixelRatio || 1);
const narrow = () => window.innerWidth <= 560;
const fmt = formatNumber;

// ---- State ---------------------------------------------------------------------------------

const settings = decodeSettings(location.search);
let look: LookName = settings.look;
let custom: CustomColors = { ...settings.custom };
let view: ViewMode = settings.view;
let wanderSpeed = settings.speed;
let goal: number | null = null;
let scale: Scale | "off" = "off";
/** True while the Learn guide placard is open. */
let learning = false;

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
/** null = follow the drawing; set once the viewer zooms or pans. */
let userView: View | null = null;
let hovered: Arc | undefined;

let theme: Theme = "light";
let colors = { bg: "#f0f1f3", ink: "#1a2029", mut: "#505968", hl: "#e5b83b" };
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

/** The drawing area in device pixels, clear of the plaque, the dock and the Learn placard. */
function area(): { l: number; t: number; w: number; h: number } {
  const d = dpr();
  const mob = narrow();
  const top = (mob ? 88 : 96) * d;
  const bottom = (learning ? (mob ? 236 : 226) : mob ? 116 : 112) * d;
  const left = (mob ? 12 : 22) * d;
  const right = left;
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
function drawArcs(c: CanvasRenderingContext2D, v: View, items: readonly VisibleArc[], lk: Look, linePx: number, m: number, maxValue: number, alpha = 1): void {
  c.globalAlpha = alpha;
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
  c.globalAlpha = 1;
}

/** Hairline strokes, finer on phones: the gallery look. */
const lineWidthPx = () => Math.max(0.85 * dpr(), (progress < 2000 ? 1.85 : progress < 12000 ? 1.2 : 0.85) * (narrow() ? 0.68 : 1) * 0.78 * dpr());
/** The newest arcs stay at full strength; everything older settles back to a faint trace. */
const TAIL = 10;
const HISTORY_ALPHA = 0.42;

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
  const bakeTo = Math.max(0, whole - TAIL);
  const histPx = lineWidthPx() * 0.9;
  if (!morphing) {
    const same = baked && baked.key === key && baked.view.scale === v.scale && baked.view.tx === v.tx && baked.view.ty === v.ty;
    if ((!same && (!baked || baked.key !== key || whole < 4000 || !playing || now - baked.at > 250)) || (baked && bakeTo < baked.count)) {
      bake.width = canvas.width;
      bake.height = canvas.height;
      bakeCtx.setTransform(1, 0, 0, 1, 0, 0);
      bakeCtx.clearRect(0, 0, bake.width, bake.height);
      drawArcs(bakeCtx, v, list.slice(0, bakeTo).map((arc) => ({ arc, fraction: 1 })), lk, histPx, morph, maxValue, HISTORY_ALPHA);
      baked = { view: v, count: bakeTo, key, at: now };
    } else if (same && baked && bakeTo - baked.count > (whole < 4000 ? 0 : 400)) {
      drawArcs(bakeCtx, v, list.slice(baked.count, bakeTo).map((arc) => ({ arc, fraction: 1 })), lk, histPx, morph, maxValue, HISTORY_ALPHA);
      baked.count = bakeTo;
    }
    if (baked) {
      const k = v.scale / baked.view.scale;
      ctx.setTransform(k, 0, 0, k, v.tx - baked.view.tx * k, v.ty - baked.view.ty * k);
      ctx.drawImage(bake, 0, 0);
      liveFrom = baked.count;
    }
  }
  const live = visibleArcs(list, progress).slice(liveFrom);
  const older = live.filter((a) => a.arc.step <= bakeTo);
  const recent = live.filter((a) => a.arc.step > bakeTo && a.fraction >= 1);
  const growing = live.filter((a) => a.fraction < 1);
  drawArcs(ctx, v, older, lk, histPx, morph, maxValue, HISTORY_ALPHA);
  drawArcs(ctx, v, recent, lk, lineWidthPx() * 1.15, morph, maxValue);
  drawArcs(ctx, v, growing, lk, lineWidthPx() * 1.35, morph, maxValue);
  if (growing.length) drawTip(v, growing[0], lk, maxValue);
  drawOverlays(v);
}

/** A small dot at the pen's tip while an arc is being drawn. */
function drawTip(v: View, { arc, fraction }: VisibleArc, lk: Look, maxValue: number): void {
  const p = linePoint(arc, fraction);
  const q = morph > 0 ? orbitPoint(arc, fraction, maxValue) : p;
  const wx = p.x + (q.x - p.x) * morph;
  const wy = p.y + (q.y - p.y) * morph;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = lookColor(arc, list.length, lk);
  ctx.beginPath();
  ctx.arc(wx * v.scale + v.tx, wy * v.scale + v.ty, 2.6 * dpr(), 0, 2 * Math.PI);
  ctx.fill();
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
    ctx.globalAlpha = 0.35;
    ctx.strokeStyle = colors.mut;
    ctx.fillStyle = theme === "dark" ? colors.ink : colors.mut;
    ctx.lineWidth = d;
    ctx.font = `${10 * d}px "Spline Sans Mono", "IBM Plex Mono", monospace`;
    ctx.textAlign = "center";
    ctx.beginPath();
    ctx.moveTo(x(0), v.ty);
    ctx.lineTo(x(width), v.ty);
    for (let t = 0; t <= width; t += step) {
      ctx.moveTo(x(t), v.ty - 3 * d);
      ctx.lineTo(x(t), v.ty + 3 * d);
    }
    ctx.stroke();
    ctx.globalAlpha = 0.65;
    for (let t = 0; t <= width; t += step) ctx.fillText(fmt(t), x(t), v.ty + 15 * d);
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
    ctx.font = `600 ${10.5 * d}px "Spline Sans Mono", "IBM Plex Mono", monospace`;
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
    ctx.font = `600 ${10.5 * d}px "Spline Sans Mono", "IBM Plex Mono", monospace`;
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
/** Replace `el`'s content with text runs; `[text]` pairs become bold. */
function setRuns(el: HTMLElement, runs: readonly (string | [string])[]): void {
  el.replaceChildren(
    ...runs.map((run) => {
      if (typeof run === "string") return document.createTextNode(run);
      const b = document.createElement("b");
      b.textContent = run[0];
      return b;
    }),
  );
}

/** One quiet line under the drawing: what the last step did, and why. */
function updateWhisper(whole: number, done: boolean): void {
  const sep = document.createElement("span");
  sep.className = "sep";
  sep.setAttribute("aria-hidden", "true");
  const line = document.createElement("span");
  let head: string;
  if (goal !== null && done && !learning) {
    const [, landed, after] = narrateLanding(goal, list.length, stats[list.length - 1].smallestMissing, stats[list.length].smallestMissing);
    head = `Step ${fmt(list.length)}`;
    setRuns(line, [`${landed} · ${after}`]);
  } else if (whole === 0) {
    head = "Step 0";
    setRuns(line, ["starting at 0. Jump back if open, otherwise forward"]);
  } else {
    const e = explainStep(seq, whole);
    head = `${!playing && !done ? "Paused · " : ""}Step ${fmt(e.step)}`;
    if (e.direction === "back") setRuns(line, [`jumped back ${fmt(e.step)} from ${fmt(e.from)} to `, [fmt(e.to)]]);
    else {
      const why = e.reason === "visited" ? `${fmt(e.tried)} is already taken` : "can’t go below 1";
      setRuns(line, [`${why}, so forward ${fmt(e.step)} from ${fmt(e.from)} to `, [fmt(e.to)]]);
    }
  }
  const b = document.createElement("b");
  b.textContent = head;
  whisper.replaceChildren(b, sep, line);
}

function updateText(force = false): void {
  const whole = Math.floor(progress);
  const done = progress >= list.length;
  const st = stats[Math.min(whole, stats.length - 1)];
  countEl.textContent = fmt(whole);
  countOf.textContent = goal !== null ? ` of ${fmt(list.length)}` : "";
  gapEl.textContent = fmt(st.smallestMissing);
  if (!statsCard.hidden) {
    $("st-step").textContent = fmt(whole);
    $("st-max").textContent = fmt(st.largest);
    $("st-gap").textContent = fmt(st.smallestMissing);
  }
  updateTransport();

  const key = `${whole}|${playing}|${done}|${scale}`;
  const now = performance.now();
  if (!force && (key === saidKey || (playing && now - saidAt < 120))) return;
  saidKey = key;
  saidAt = now;
  updateWhisper(whole, done);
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
    playIcon.innerHTML = `<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">${ICONS[icon]}</svg>`;
  }
  const label = holding ? "Fast" : done ? "Replay" : playing ? "Pause" : "Play";
  playLabel.textContent = label;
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

  const target = learning ? beatSpeed : holding ? Math.max(160, list.length / 6) : goal !== null ? Math.max(wanderSpeed, list.length / 9) : wanderSpeed;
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

  // Redraw only when something visible changed: an idle page costs almost nothing.
  const v = currentView();
  const sig = `${learning}|${progress}|${v.scale}|${v.tx}|${v.ty}|${morph}|${hovered?.step}|${baked ? "b" : "-"}|${goal}|${look}|${theme}`;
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
  [statsCard, statsBtn],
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
statsBtn.addEventListener("click", () => {
  toggle(statsCard);
  updateText(true);
});
for (const b of document.querySelectorAll(".close-pop")) b.addEventListener("click", () => toggle(null));
$("watch-19").addEventListener("click", () => startGoal(19, firstVisit(19) ?? 99_734));
$("restart-btn").addEventListener("click", () => {
  restart();
  toggle(null);
});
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
  goalValue.hidden = false;
  goalChip.setAttribute("aria-label", `Stop at a number, now ${fmt(value)}`);
  load(Math.max(1, step));
  restart();
  toggle(null);
  updateText(true);
}

function wander(): void {
  goal = null;
  goalValue.hidden = true;
  goalChip.setAttribute("aria-label", "Stop at a number");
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
  b.append(document.createElement("i"));
  b.addEventListener("click", onPick);
  return b;
}
/** Fill each look swatch in `group` with that look's colours for `t`, and mark `selected`. */
function paintLookButtons(group: HTMLElement, selected: LookName, t: Theme): void {
  for (const b of group.querySelectorAll<HTMLButtonElement>("button")) {
    const name = b.dataset.look as LookName;
    b.setAttribute("aria-checked", String(name === selected));
    const lk = lookFor(name, t, custom);
    b.style.setProperty(
      "--swatch",
      name === "custom"
        ? "conic-gradient(#ff3d3d, #ffd23d, #3ddc84, #3db8ff, #8a5cff, #ff3da8, #ff3d3d)"
        : lk.kind === "direction"
          ? `linear-gradient(135deg, ${lk.forward} 50%, ${lk.backward} 50%)`
          : lk.kind === "gradient"
            ? `linear-gradient(135deg, ${lk.stops.join(", ")})`
            : lk.color,
    );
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

const BEATS: { n: number; speed: number; goal?: number; end?: boolean; title: string; text: string }[] = [
  { n: 12, speed: 2, title: "One simple rule", text: "Start at 0. On step n, try jumping back n. If that lands on a positive number not yet visited, take it. Otherwise jump forward n." },
  { n: 160, speed: 20, title: "Loops appear on their own", text: "Nothing in the rule asks for spirals or symmetry, yet the alternating half circles nest into repeating eyes." },
  { n: 320, speed: 36, goal: 19, title: "The number that hides", text: "Does every positive number eventually appear? Nobody has proved it. Even 19 stays unvisited until step 99,734." },
  { n: 65, speed: 8, end: true, title: "Explore at your own pace", text: "Hover or tap any arc to inspect it, drag or scroll to zoom, or pick a target number and watch the walk race toward it." },
];
$("learn-total").textContent = String(BEATS.length);

let beat = 0;
let beatSpeed = 6;
let beforeLearn: { goal: number | null } = { goal: null };

function showBeat(i: number): void {
  beat = Math.min(BEATS.length - 1, Math.max(0, i));
  const b = BEATS[beat];
  $("learn-index").textContent = String(beat + 1);
  $("learn-title").textContent = b.title;
  $("learn-text").textContent = b.text;
  $<HTMLButtonElement>("learn-prev").disabled = beat === 0;
  $("learn-next").textContent = b.end ? "Pick a target" : "Next";
  goal = b.goal ?? null;
  beatSpeed = b.speed;
  speedNow = b.speed;
  load(b.n);
  playing = !reducedMotion;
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
  goalChip.disabled = true;
  showBeat(0);
  $("learn-close").focus();
}

function closeLearn(toGoal = false): void {
  learning = false;
  app.classList.remove("learning");
  learnPanel.hidden = true;
  learnBtn.setAttribute("aria-expanded", "false");
  saveBtn.disabled = false;
  shareBtn.disabled = false;
  goalChip.disabled = false;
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
$("learn-prev").addEventListener("click", () => showBeat(beat - 1));
$("learn-next").addEventListener("click", () => (BEATS[beat].end ? closeLearn(true) : showBeat(beat + 1)));
$("learn-replay").addEventListener("click", () => showBeat(beat));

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
