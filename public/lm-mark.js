/* global HTMLElement, document, matchMedia, performance, requestAnimationFrame, customElements */
// <lm-mark>: Luke McMeans's lm signature (flat-cap geometry from lukemcmeans.com).
// Hover or keyboard focus redraws the three strokes (729ms, off under reduced motion); click opens the portfolio.
// Colour comes from the element: set `color` (rest) and style `lm-mark a:hover` for hover.
const LM_PATHS = [
  'M 1 11 A 30.5 30.5 0 0 1 31.5 41.5 L 31.5 102.5 A 30.5 30.5 0 0 0 62 133 L 75 133',
  'M 93 133 A 30 30 0 0 0 123 103 L 123 40.5 A 29.5 29.5 0 0 1 182 40.5 L 182 144',
  'M 182 40.5 A 29.75 29.75 0 0 1 241.5 40.5 L 241.5 103 A 30 30 0 0 0 271.5 133 L 273 133',
];
const LM_SEG = [[0, 293], [260, 400], [396, 333]]; // [start ms, duration ms]

class LmMark extends HTMLElement {
  connectedCallback() {
    if (this.firstElementChild) return;
    const ns = 'http://www.w3.org/2000/svg';
    const a = document.createElement('a');
    a.href = 'https://lukemcmeans.com';
    a.target = '_blank';
    a.rel = 'noopener';
    a.setAttribute('aria-label', 'Made by Luke McMeans');
    a.title = 'Made by Luke McMeans';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '-12 -6 298 160');
    svg.setAttribute('aria-hidden', 'true');
    for (const d of LM_PATHS) {
      const p = document.createElementNS(ns, 'path');
      p.setAttribute('d', d);
      svg.appendChild(p);
    }
    a.appendChild(svg);
    this.appendChild(a);
    a.addEventListener('mouseenter', () => this.draw());
    a.addEventListener('focus', () => this.draw());
  }

  draw() {
    if (this.busy || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    this.busy = true;
    const ps = [...this.querySelectorAll('path')].map((p, i) => ({ p, len: p.getTotalLength(), s: LM_SEG[i][0], d: LM_SEG[i][1] }));
    ps.forEach((o) => { o.p.style.strokeDasharray = String(o.len); o.p.style.strokeDashoffset = String(o.len); });
    const t0 = performance.now();
    const step = (now) => {
      const t = now - t0;
      ps.forEach((o) => {
        const k = Math.max(0, Math.min(1, (t - o.s) / o.d));
        o.p.style.strokeDashoffset = String(o.len * Math.pow(1 - k, 2.35));
      });
      if (t < 729) requestAnimationFrame(step);
      else { ps.forEach((o) => { o.p.style.strokeDasharray = ''; o.p.style.strokeDashoffset = ''; }); this.busy = false; }
    };
    requestAnimationFrame(step);
  }
}
if (!customElements.get('lm-mark')) customElements.define('lm-mark', LmMark);
