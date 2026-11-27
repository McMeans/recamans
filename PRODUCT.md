# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Primary: curious visitors with no maths background, most likely arriving on a phone from a shared link. They want to play with something beautiful for a minute, understand just enough to feel clever, and send it on.

Secondary (not designed for first): maths learners and teachers who want the rule and the open question; generative-art makers who want an export.

## Product Purpose

An interactive visualization of Recamán's sequence: a(0) = 0, then step back n if that lands on a new positive number, otherwise step forward n. The classic picture joins consecutive terms with semicircles alternating above and below a number line. Success is a portfolio-quality piece: delightful, fast (PageSpeed near 100), accessible and mobile-first.

## Positioning

The site makes the sequence something you can touch and hear (arcs, zoom, hover, sound, export), while pointing at a real unsolved question: does every number eventually appear? A neighbouring generic "sequence plotter" would not carry that story.

## Operating Context

Static site, plain DOM and Canvas 2D, TypeScript + Vite, no framework. Pure logic lives in `src/core` (public API `src/core/index.ts`); the web layer is `index.html` + `src/web/main.ts`. Package manager pnpm. Core behaviour changes ship with black-box tests (`tests/blackbox`), measured by a coverage gate. No `Math.random()` in `src/core`.

## Capabilities and Constraints

Existing: animated arc drawing (play/pause, restart, 2-10,000 terms, 1-200 arcs/s); colour schemes (direction, gradient, mono); zoom/pan/fit; hover/tap arc detail; live stats (backward, forward, largest, smallest not reached, repeats); share link via query string; SVG and PNG export (1200/2400/4800 px); optional piano-note sound (value wraps over 88 keys); light/dark themes; reduced-motion support; 44 px touch targets.

Constraints: stay on the current stack, no heavy framework; any new library must be named with its size; light and dark both supported unless a design deliberately commits to one.

Undecided: which features are cut, tucked away or added (a feature strategy is in progress); visual world.

## Evidence on Hand

Reference site for comparison: https://www.mysimulator.uk/math/recaman-sequence/sim.html. No user testimonials, analytics or traffic data exist; do not invent any.

## Product Principles

1. First ten seconds beat feature count: something beautiful is already moving before the visitor touches anything.
2. Depth on demand: the maths (open question, repeats, smallest missing number) appears when you ask, not as a wall of controls.
3. Every feature earns its bytes; speed and accessibility are part of the craft.
4. Make it shareable: any state you like becomes a link or an image in one tap.

## Accessibility & Inclusion

Keep `prefers-reduced-motion`, 44 px touch targets, keyboard operation and sufficient contrast in light and dark. Sound is opt-in.
