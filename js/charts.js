/* Charts for the Quant pages, drawn as SVG from the numbers the run returned. Nothing is computed here
   beyond placing points on the page. Each chart has a hover readout; the surface can be turned by dragging. */
"use strict";
(() => {
  const NS = "http://www.w3.org/2000/svg";
  const INK = "var(--ink)", MUTED = "var(--quiet)", GRID = "var(--line)", COLORS = ["var(--blue)", "var(--copper)", "var(--quiet)"];
  const RAMP = [[244, 248, 253], [182, 213, 248], [106, 171, 241], [37, 125, 224], [23, 87, 172], [10, 42, 87]];
  const s = (tag, attrs = {}, ...kids) => {
    const n = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) if (v !== null && v !== undefined) n.setAttribute(k, v);
    for (const k of kids) n.append(k instanceof Node ? k : document.createTextNode(String(k)));
    return n;
  };
  const h = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; };
  const ramp = (t) => {
    const x = Math.max(0, Math.min(1, t)) * (RAMP.length - 1), i = Math.min(RAMP.length - 2, Math.floor(x));
    return `rgb(${RAMP[i].map((a, k) => Math.round(a + (RAMP[i + 1][k] - a) * (x - i))).join(",")})`;
  };
  const FMT = {
    pct: (v, d) => (100 * v).toFixed(d ?? (Math.abs(v) < 0.1 ? 1 : 0)) + "%", num2: (v) => v.toFixed(2), x: (v) => v.toFixed(2), plain: (v) => v.toPrecision(2),
  };
  const fmt = (c) => FMT[c.fmt] || ((v) => String(Math.round(v * 100) / 100));

  function ticks(lo, hi, n = 5) {
    if (!(hi > lo)) return [lo];
    const raw = (hi - lo) / n, p = 10 ** Math.floor(Math.log10(raw)), step = [1, 2, 2.5, 5, 10].map((m) => m * p).find((x) => x >= raw);
    const out = [];
    for (let v = Math.ceil(lo / step - 1e-9) * step; v <= hi + step * 1e-6; v += step) out.push(Math.abs(v) < step * 1e-6 ? 0 : v);
    return out;
  }
  function legend(names) {
    const box = h("div", "ch-legend");
    names.forEach(([name, color, dash]) => { const i = h("i"); i.style.background = color; if (dash) i.className = dash; const e = h("span"); e.append(i, name); box.append(e); });
    return box;
  }

  /* Lines over a shared axis. x is numbers or dates; extra(draw) can add marks behind the lines. */
  function plot(c, lines, opt = {}) {
    const W = 560, H = 270, L = 56, R = 12, T = 10, B = opt.xlabel ? 40 : 26, n = c.x.length;
    const dated = typeof c.x[0] === "string", num = dated ? c.x.map((_, i) => i) : c.x;
    const all = [...lines.flatMap((l) => l.y), ...(opt.also || [])];
    let lo = opt.min ?? Math.min(...all), hi = Math.max(...all);
    if (opt.zero) lo = Math.min(0, lo);
    const pad = (hi - lo) * 0.06 || 1; hi += pad; if (lo !== 0) lo -= pad;
    if (c.hold) { lo = c.hold.lo = Math.min(lo, c.hold.lo ?? lo); hi = c.hold.hi = Math.max(hi, c.hold.hi ?? hi); }
    const X = (v) => L + (v - num[0]) / (num[n - 1] - num[0]) * (W - L - R), Y = (v) => H - B - (v - lo) / (hi - lo) * (H - T - B);
    const g = s("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": c.title });
    const f = fmt(c);
    for (const v of ticks(lo, hi)) {
      g.append(s("line", { x1: L, x2: W - R, y1: Y(v), y2: Y(v), stroke: v === 0 ? "var(--screen-quiet)" : GRID }), s("text", { x: L - 7, y: Y(v) + 4, "text-anchor": "end", class: "ch-t" }, f(v)));
    }
    if (dated) {
      const every = Math.ceil(new Set(c.x.map((d) => d.slice(0, 4))).size / 9);
      c.x.forEach((d, i) => { if (i && d.slice(0, 4) !== c.x[i - 1].slice(0, 4) && (+d.slice(0, 4)) % every === 0) g.append(s("text", { x: X(i), y: H - B + 17, "text-anchor": "middle", class: "ch-t" }, d.slice(0, 4))); });
    } else for (const v of ticks(num[0], num[n - 1], 7)) g.append(s("text", { x: X(v), y: H - B + 17, "text-anchor": "middle", class: "ch-t" }, String(Math.round(v * 100) / 100)));
    if (opt.xlabel) g.append(s("text", { x: (L + W - R) / 2, y: H - 5, "text-anchor": "middle", class: "ch-t" }, opt.xlabel));
    if (opt.extra) opt.extra(g, X, Y, num);
    for (const l of lines) g.append(s("path", { d: l.y.map((v, i) => `${i ? "L" : "M"}${X(num[i]).toFixed(1)},${Y(v).toFixed(1)}`).join(""), fill: "none", stroke: l.color, "stroke-width": l.width || 2, "stroke-dasharray": l.dash || null, "stroke-linejoin": "round" }));
    const rule = s("line", { y1: T, y2: H - B, stroke: "var(--screen-quiet)", visibility: "hidden" });
    const area = s("rect", { x: L, y: T, width: W - L - R, height: H - T - B, fill: "transparent" });
    g.append(rule, area);
    const tip = h("div", "ch-tip"); tip.hidden = true;
    const box = h("div", "ch-plot"); box.append(g, tip);
    const show = (e) => {
      const b = g.getBoundingClientRect(), at = (e.clientX - b.left) / b.width * W, v = num[0] + (at - L) / (W - L - R) * (num[n - 1] - num[0]);
      let k = 0; for (let i = 1; i < n; i++) if (Math.abs(num[i] - v) < Math.abs(num[k] - v)) k = i;
      rule.setAttribute("x1", X(num[k])); rule.setAttribute("x2", X(num[k])); rule.setAttribute("visibility", "visible");
      tip.replaceChildren(h("b", "", dated ? c.x[k] : `${opt.xlabel ? opt.xlabel + ": " : ""}${c.x[k]}`));
      for (const [name, y] of [...(opt.tips || []), ...lines.map((l) => [l.name, l.y])]) if (name) tip.append(h("span", "", `${name}: ${c.fmt === "pct" ? FMT.pct(y[k], 2) : f(y[k])}`));
      tip.hidden = false;
      const px = X(num[k]) / W * b.width;
      tip.style.left = `${Math.min(Math.max(0, px + 10), b.width - tip.offsetWidth)}px`;
      if (px + 10 + tip.offsetWidth > b.width) tip.style.left = `${Math.max(0, px - tip.offsetWidth - 10)}px`;
    };
    area.addEventListener("pointermove", show); area.addEventListener("pointerdown", show);
    area.addEventListener("pointerleave", () => { tip.hidden = true; rule.setAttribute("visibility", "hidden"); });
    return box;
  }

  const turned = { a: -0.72, b: 0.45 };
  const KINDS = {
    lines(c) {
      const ls = Object.entries(c.lines).map(([name, y], i) => ({ name, y, color: COLORS[i ? 2 : 0], width: i ? 1.5 : 2 }));
      return [legend(ls.map((l) => [l.name, l.color])), plot(c, ls)];
    },
    xy(c) {
      const ls = Object.entries(c.lines).map(([name, y], i) => ({ name, y, color: COLORS[i] }));
      return [legend(ls.map((l) => [l.name, l.color])), plot(c, ls, { xlabel: c.xlabel, zero: c.fmt === "plain" || c.fmt === "pct" })];
    },
    backtest(c) {
      const hit = new Set(c.hits), ls = Object.entries(c.lines).map(([name, y], i) => ({ name, y, color: COLORS[i], width: 1.7 }));
      const extra = (g, X, Y, num) => {
        let d = ""; c.loss.forEach((v, i) => { if (v > 0) d += `M${X(num[i]).toFixed(1)},${Y(0).toFixed(1)}V${Y(v).toFixed(1)}`; });
        g.append(s("path", { d, stroke: "var(--line)", "stroke-width": 1, fill: "none" }));
        c.hits.forEach((i) => g.append(s("circle", { cx: X(num[i]), cy: Y(c.loss[i]), r: 3, fill: INK })));
      };
      return [legend([...ls.map((l) => [l.name, l.color]), ["Loss that day", "var(--line)"], [`Passed it (${hit.size} days)`, INK, "dot"]]),
        plot(c, ls, { min: 0, also: c.loss, extra, tips: [["Loss", c.loss]] })];
    },
    fan(c) {
      const q = c.bands, up = (a) => a.map((v) => v), mid = [{ name: "Middle", y: up(q["0.5"]), color: "var(--ink)" }];
      const extra = (g, X, Y, num) => [["0.01", "0.99", "var(--mist)"], ["0.05", "0.95", "var(--blue-soft)"], ["0.25", "0.75", "var(--blue-soft)"]].forEach(([a, b, fill]) =>
        g.append(s("path", { d: q[a].map((v, i) => `${i ? "L" : "M"}${X(num[i])},${Y(v)}`).join("") + [...q[b].keys()].reverse().map((i) => `L${X(num[i])},${Y(q[b][i])}`).join("") + "Z", fill })));
      return [legend([["Half of the futures", "var(--blue-soft)"], ["90%", "var(--blue-soft)"], ["98%", "var(--mist)"]]),
        plot(c, mid, { also: [...q["0.01"], ...q["0.99"]], extra, xlabel: "Days ahead", tips: [["1 in 100 worse", q["0.01"]], ["1 in 100 better", q["0.99"]]] })];
    },
    hbars(c) {
      const names = Object.keys(c.bars), two = names.length > 1, bh = two ? 11 : 18, rowH = two ? 34 : 38, W = 560, L = 168, H = c.labels.length * rowH + 8;
      const max = Math.max(...names.flatMap((n) => c.bars[n]), 1e-9), min = Math.min(0, ...names.flatMap((n) => c.bars[n])), f = fmt(c);
      const X = (v) => L + (v - min) / (max - min) * (W - L - 60);
      const g = s("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": c.title });
      c.labels.forEach((t, i) => {
        g.append(s("text", { x: L - 10, y: i * rowH + rowH / 2 + 3, "text-anchor": "end", class: "ch-l" }, t));
        names.forEach((n, k) => {
          const v = c.bars[n][i], y = i * rowH + (rowH - names.length * bh - (two ? 2 : 0)) / 2 + k * (bh + 2);
          g.append(s("rect", { x: Math.min(X(0), X(v)), y, width: Math.max(1, Math.abs(X(v) - X(0))), height: bh, rx: 2, fill: two && k === 0 ? "var(--blue-soft)" : COLORS[0] }),
            s("text", { x: Math.max(X(v), X(0)) + 6, y: y + bh - 1.5, class: "ch-t" }, f(v)));
        });
      });
      return [two ? legend([[names[0], "var(--blue-soft)"], [names[1], COLORS[0]]]) : h("div"), g];
    },
    heat(c) {
      const n = c.labels.length, L = 86, cell = Math.min(62, (560 - L) / n), hgt = Math.min(cell, 36), W = L + n * cell, H = n * hgt + 26, f = fmt(c);
      const g = s("svg", { viewBox: `0 0 ${Math.max(W, 320)} ${H}`, role: "img", "aria-label": c.title });
      c.z.forEach((row, i) => {
        g.append(s("text", { x: L - 8, y: i * hgt + hgt / 2 + 4, "text-anchor": "end", class: "ch-l" }, c.labels[i]),
          s("text", { x: L + (i + 0.5) * cell, y: n * hgt + 17, "text-anchor": "middle", class: "ch-t" }, c.labels[i].replace("Made-up ", "").slice(0, Math.max(3, Math.floor(cell / 7)))));
        row.forEach((v, j) => {
          const q = s("rect", { x: L + j * cell + 1, y: i * hgt + 1, width: cell - 2, height: hgt - 2, rx: 2, fill: v < 0 ? `rgba(194,87,26,${Math.min(1, 0.15 - v)})` : ramp(v * 0.85) });
          q.append(s("title", {}, `${c.labels[i]} and ${c.labels[j]}: ${f(v)}`));
          g.append(q, s("text", { x: L + (j + 0.5) * cell, y: i * hgt + hgt / 2 + 4, "text-anchor": "middle", class: "ch-t", style: `fill:${v > 0.5 ? "#fff" : INK};pointer-events:none` }, f(v)));
        });
      });
      return [g];
    },
    tree(c) {
      const W = 560, H = 300, P = c.places, xs = P.map((p) => p[0]), ys = P.map((p) => p[1]);
      const k = Math.min((W - 130) / Math.max(1e-6, Math.max(...xs) - Math.min(...xs)), (H - 70) / Math.max(1e-6, Math.max(...ys) - Math.min(...ys)));
      const mx = (Math.max(...xs) + Math.min(...xs)) / 2, my = (Math.max(...ys) + Math.min(...ys)) / 2, X = (p) => W / 2 + (p[0] - mx) * k, Y = (p) => H / 2 + (p[1] - my) * k;
      const g = s("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": c.title });
      for (const [a, b, r] of c.links) g.append(s("line", { x1: X(P[a]), y1: Y(P[a]), x2: X(P[b]), y2: Y(P[b]), stroke: ramp(0.3 + 0.6 * Math.max(0, r)), "stroke-width": 1.5 + 4 * Math.max(0, r) }));
      for (const [a, b, r] of c.links) g.append(s("text", { x: (X(P[a]) + X(P[b])) / 2, y: (Y(P[a]) + Y(P[b])) / 2 - 5, "text-anchor": "middle", class: "ch-t halo" }, r.toFixed(2)));
      P.forEach((p, i) => g.append(s("circle", { cx: X(p), cy: Y(p), r: 7, fill: "var(--ink)", stroke: "#fff", "stroke-width": 2 }), s("text", { x: X(p), y: Y(p) + (p[1] >= my ? 22 : -13), "text-anchor": "middle", class: "ch-l halo" }, c.labels[i])));
      return [g];
    },
    surface(c) {
      const W = 560, H = 350, nx = c.x.length, ny = c.y.length, top = Math.max(...c.z.flat()), low = Math.min(0, ...c.z.flat()), span = top - low || 1, f = (v) => FMT.pct(v, 1);
      const g = s("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": c.title, class: "ch-3d" });
      let { a, b } = turned;                                                // stays as the reader left it
      const P = (i, j, v, out = 0) => {                                     // out: push a label away from the middle
        const x = (i / (nx - 1) - 0.5) * (1 + out), y = (j / (ny - 1) - 0.5) * (1 + out), z = (v - low) / span - 0.5;
        const u = x * Math.cos(a) - y * Math.sin(a), d = x * Math.sin(a) + y * Math.cos(a);
        return [W / 2 + u * 280, H / 2 - 8 + d * 280 * Math.sin(b) - z * 170 * Math.cos(b), d];
      };
      const draw = () => {
        g.replaceChildren();
        const line = (p, q) => g.append(s("line", { x1: p[0], y1: p[1], x2: q[0], y2: q[1], stroke: "var(--line)" }));
        const word = (p, t, bold) => g.append(s("text", { x: p[0], y: p[1] + 4, "text-anchor": "middle", class: bold ? "ch-l" : "ch-t" }, t));
        const base = [[0, 0], [nx - 1, 0], [nx - 1, ny - 1], [0, ny - 1]];
        base.forEach((p, k) => line(P(...p, low), P(...base[(k + 1) % 4], low)));
        const back = base.reduce((m, p) => (P(...p, low)[2] < P(...m, low)[2] ? p : m));
        line(P(...back, low), P(...back, top));
        for (const v of ticks(low, top, 3)) { const p = P(...back, v); g.append(s("text", { x: p[0] + 6, y: p[1] + 4, class: "ch-t" }, f(v))); }
        const quads = [];
        for (let i = 0; i < nx - 1; i++) for (let j = 0; j < ny - 1; j++) {
          const v = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]].map(([m, k]) => [m, k, c.z[m][k]]), p = v.map((q) => P(...q));
          quads.push([p.reduce((t, q) => t + q[2], 0), p, v]);
        }
        quads.sort((p, q) => p[0] - q[0]);
        for (const [, p, v] of quads) {
          const m = v.reduce((t, q) => t + q[2], 0) / 4;
          const e = s("polygon", { points: p.map((q) => `${q[0].toFixed(1)},${q[1].toFixed(1)}`).join(" "), fill: ramp(0.12 + 0.88 * (m - low) / span), stroke: "#fff", "stroke-width": 0.7 });
          e.append(s("title", {}, `${c.x[v[2][0]]} days, ${c.y[v[2][1]]} level: ${f(v[2][2])}`));
          g.append(e);
        }
        // the two edges nearest the reader carry the labels
        const jf = Math.cos(a) >= 0 ? ny - 1 : 0, iF = Math.sin(a) >= 0 ? nx - 1 : 0, half = (n) => Math.floor((n - 1) / 2);
        for (const i of [0, half(nx), nx - 1]) word(P(i, jf, low, 0.13), c.x[i]);
        for (const j of [0, half(ny), ny - 1]) word(P(iF, j, low, 0.17), c.y[j]);
        word(P((nx - 1) * 0.74, jf, low, 0.24), c.xlabel, true); word(P(iF, (ny - 1) * 0.74, low, 0.34), c.ylabel, true);
      };
      let grab = null;
      g.addEventListener("pointerdown", (e) => { grab = [e.clientX, e.clientY, a, b]; g.setPointerCapture(e.pointerId); });
      g.addEventListener("pointermove", (e) => { if (!grab) return; a = grab[2] + (e.clientX - grab[0]) / 140; b = Math.max(0.12, Math.min(1.25, grab[3] + (e.clientY - grab[1]) / 160)); turned.a = a; turned.b = b; draw(); });
      g.addEventListener("pointerup", () => { grab = null; }); g.addEventListener("pointercancel", () => { grab = null; });
      draw();
      return [h("div", "ch-legend", "Drag to turn it. Darker is a larger loss."), g];
    },
  };

  window.snChart = (c) => KINDS[c.kind](c);
  window.snCharts = (list) => {
    const wrap = h("div", "charts");
    for (const c of list) {
      if (!KINDS[c.kind]) continue;
      const card = h("figure", "chart");
      card.append(h("figcaption", "", c.title), ...KINDS[c.kind](c));
      if (c.note) card.append(h("p", "ch-note", c.note));
      wrap.append(card);
    }
    return wrap;
  };
})();
