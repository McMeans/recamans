/** Why a step went the way it did. Only forward steps have a reason other than "new". */
export type StepReason = "new" | "not-positive" | "visited";

export interface StepExplanation {
  /** Step n: it moves from a(n-1) to a(n). */
  step: number;
  from: number;
  to: number;
  /** Where stepping back would land: a(n-1) - n. */
  tried: number;
  direction: "back" | "forward";
  /** "new" for a back step; for a forward step, why going back was not allowed. */
  reason: StepReason;
}

/** What happened on step `step` of `sequence`, and why. */
export function explainStep(sequence: readonly number[], step: number): StepExplanation {
  if (!Number.isInteger(step) || step < 1 || step >= sequence.length) {
    throw new RangeError(`step must be an integer from 1 to ${sequence.length - 1}, got ${step}`);
  }
  const from = sequence[step - 1];
  const to = sequence[step];
  const tried = from - step;
  if (to < from) return { step, from, to, tried, direction: "back", reason: "new" };
  return { step, from, to, tried, direction: "forward", reason: tried <= 0 ? "not-positive" : "visited" };
}

/** Thousands separators and a true minus sign, the same on every machine. */
export function formatNumber(n: number): string {
  const s = Math.abs(n).toLocaleString("en-US");
  return n < 0 ? `−${s}` : s;
}

/** Three short lines for the step narrator. `undefined` means nothing has moved yet. */
export function narrate(e: StepExplanation | undefined, paused = false): [string, string, string] {
  const pre = paused ? "Paused · " : "";
  if (!e) return [`${pre}Step 0 · at 0`, "Each step n tries going back n first", "and goes forward n if it can’t"];
  const f = formatNumber;
  const head = `${pre}Step ${f(e.step)} · from ${f(e.from)}`;
  const back = `back: ${f(e.from)} − ${f(e.step)} = ${f(e.tried)}`;
  if (e.direction === "back") return [head, `${back}, new`, "forward not needed"];
  const why = e.reason === "visited" ? "visited" : "not positive";
  return [head, `${back}, ${why}`, `forward: ${f(e.from)} + ${f(e.step)} = ${f(e.to)}`];
}

/**
 * Narrator lines for a run that stopped on `goal` at `step`. `smallestBefore` and `smallestAfter`
 * are the smallest unvisited numbers just before and just after that step.
 */
export function narrateLanding(goal: number, step: number, smallestBefore: number, smallestAfter: number): [string, string, string] {
  const f = formatNumber;
  return [
    `Stopped · step ${f(step)}`,
    `Landed on ${f(goal)} at step ${f(step)}`,
    smallestBefore === goal ? `${f(goal)} was the smallest unvisited number` : `smallest unvisited is now ${f(smallestAfter)}`,
  ];
}
