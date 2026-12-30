/* The live Quant page: a card per chart with its own sliders. Moving one works everything out again in
   the browser (quant.js) and redraws. It only shows and collects; the numbers all come from quant.js. */
"use strict";
(() => {
  const h = (tag, cls, ...kids) => { const n = document.createElement(tag); if (cls) n.className = cls; n.append(...kids.filter((k) => k !== null && k !== undefined)); return n; };
  const short = (f) => { const t = f.label.replace(/^[A-Z][a-z ]+: /, ""); return t[0].toUpperCase() + t.slice(1) + (f.unit && !f.percent ? ` (${f.unit})` : ""); };
  const tidy = (v) => (Math.abs(v) >= 10000 ? Math.round(v).toLocaleString("en-US") : String(+(+v).toPrecision(6)));
  const say = { pct: (v) => (v < 0 ? `(${(-100 * v).toFixed(1)}%)` : `${(100 * v).toFixed(1)}%`), x: (v) => v.toFixed(2) + "x", num: (v) => (v < 0 ? `(${(-v).toFixed(1)})` : v.toFixed(1)), int: (v) => String(Math.round(v)),
    money: (v) => { const t = Math.abs(v).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }); return v < 0 ? `(${t})` : t; }, text: String };

  /* the form's values (percentages) as the engine takes them, refusing what the command would refuse */
  function inputs(fields, values, example) {
    const out = {};
    for (const f of fields) {
      let v = values[f.name];
      if (v === null || v === undefined || v === "") v = (example || {})[f.name] ?? f.default;
      if (f.kind === "number" || f.kind === "int") {
        if (typeof v !== "number" || !isFinite(v)) throw new snQuant.Refused(`${f.label}: type a number`);
        const low = f.minimum, high = f.maximum;
        if ((low !== null && low !== undefined && v < low - 1e-9) || (high !== null && high !== undefined && v > high + 1e-9)) throw new snQuant.Refused(`${f.label}: ${tidy(v)} is outside what is allowed (${low ?? "any"} to ${high ?? "any"})`);
        if (f.kind === "int" && v !== Math.round(v)) throw new snQuant.Refused(`${f.label}: type a whole number`);
        v = f.percent ? v / 100 : v;
      }
      out[f.name] = v;
    }
    return out;
  }
  function portfolio(fields, values, example, data) {
    const c = inputs(fields, values, example), rows = values.holdings || [];
    const weights = rows.map((x) => { const w = x.weight === null || x.weight === undefined || x.weight === "" ? NaN : +x.weight; if (!(w >= 0)) throw new snQuant.Refused(`${x.ticker || "A row"}: type a weight of zero or more`); return w / 100; });
    if (weights.length !== data.R.length) throw new snQuant.Refused("every row needs a ticker and a weight");
    return { ...c, ...data, weights, currency: (c.currency || "").trim().toUpperCase() };
  }

  window.snQuantView = ({ key, fields, example, onInput }) => {
    const by = Object.fromEntries(fields.map((f) => [f.name, f])), spec = snQuant.SLIDERS[key], alert = h("div", "alert"), facts = h("div", "facts"), charts = h("div", "charts live"), tables = h("div");
    const node = h("div", "quant-live", alert, facts, charts, tables); alert.hidden = true;
    let cards = [], secs = [], built = "", rows = null, dragging = false, values = null, data = null;

    function slider(label, name, lo, hi, step, read, write) {
      const range = h("input"), shown = h("output"), box = h("label", "sl", h("span", "", label), shown, range);
      range.type = "range"; range.min = lo; range.max = hi; range.step = step; range.setAttribute("aria-label", label);
      const sync = () => { const v = read(); if (v === null) return; if (document.activeElement !== range || +range.value !== v) range.value = v; shown.textContent = tidy(v) + (by[name] && !by[name].percent ? "" : "%"); };
      range.addEventListener("input", () => { dragging = true; write(+range.value); sync(); });
      range.addEventListener("change", () => { dragging = false; onInput(); });
      return { box, sync };
    }
    const settings = (list) => (list || []).map(([name, lo, hi, step]) => slider(short(by[name]), name, lo, hi, step,
      () => { const v = values[name] ?? example[name] ?? by[name].default; return typeof v === "number" ? v : null; }, (v) => { values[name] = v; onInput(name); }));
    const weights = () => values.holdings.map((row, i) => slider(data.tickers[i], null, 0, 100, 1, () => (isFinite(row.weight) ? +row.weight : null), (v) => {
      const others = values.holdings.reduce((s, x, j) => s + (j === i ? 0 : +x.weight || 0), 0);
      row.weight = Math.max(0, Math.min(v, +(100 - others).toFixed(6))); onInput("holdings");
    }));

    function build(s) {
      const own = (c, i) => (Array.isArray(spec.charts) ? spec.charts[i] : spec.charts[c.kind]);
      cards = s.charts.map((c, i) => {
        const list = own(c, i), sliders = list === "weights" ? weights() : settings(list);
        const card = { title: h("figcaption"), head: h("p", "ch-head"), body: h("div", "ch-body"), sliders, note: h("p", "ch-note"), hold: {} };
        if (list === "weights") card.cash = h("p", "ch-cash");
        card.node = h("figure", "chart", card.title, card.head, card.body, sliders.length ? h("div", "sliders", ...sliders.map((x) => x.box), card.cash) : null, card.note);
        return card;
      });
      charts.replaceChildren(...cards.map((c) => c.node));
      secs = s.sections.map((_, i) => {
        const sec = { title: h("div", "table-title"), body: h("tbody"), sliders: settings(spec.sections[i]) }, table = h("table", "grid", sec.body);
        sec.node = h("div", "table-box", sec.title, Object.assign(h("div", "table-scroll", table), { tabIndex: 0 }), sec.sliders.length ? h("div", "sliders", ...sec.sliders.map((x) => x.box)) : null);
        return sec;
      });
      tables.replaceChildren(...secs.map((x) => x.node));
    }

    return { node, get dragging() { return dragging; },
      /* values: the form's own store, read and written in place. data: daily returns, for portfolio risk */
      update(v, d) {
        values = v; data = d;
        let s;
        try { s = key === "risk" ? snQuant.risk(portfolio(fields, v, example, d)) : snQuant[key](inputs(fields, v, example)); }
        catch (e) {
          if (!(e instanceof snQuant.Refused)) throw e;
          alert.replaceChildren(h("div", "", h("strong", "", "Check the inputs"), h("p", "", e.message))); alert.hidden = false; node.classList.add("stale");
          [...cards, ...secs].forEach((c) => c.sliders.forEach((x) => x.sync()));
          return null;
        }
        alert.hidden = true; node.classList.remove("stale");
        const now = [s.charts.map((c) => c.kind).join(), key === "risk" ? d.tickers.join() : ""].join("|");
        const own = key === "risk" ? v.holdings : null;            // the table of holdings, replaced on a reset
        if (now !== built || rows !== own) { build(s); built = now; rows = own; }
        facts.replaceChildren(...s.facts.map(([k, x]) => h("div", "", h("p", "k", k), h("p", "v", x))));
        s.charts.forEach((c, i) => {
          const card = cards[i];
          if (!dragging) card.hold = {};                          // the axes stand still while a slider moves
          c.hold = card.hold;
          card.title.textContent = c.title; card.head.textContent = c.headline || ""; card.head.hidden = !c.headline; card.note.textContent = c.note || ""; card.note.hidden = !c.note;
          card.body.replaceChildren(...window.snChart(c)); card.sliders.forEach((x) => x.sync());
          if (card.cash) card.cash.textContent = `Cash: ${tidy(Math.max(0, 100 - v.holdings.reduce((t, x) => t + (+x.weight || 0), 0)))}%`;
        });
        s.sections.forEach(([title, rows], i) => {
          secs[i].title.textContent = title; secs[i].sliders.forEach((x) => x.sync());
          secs[i].body.replaceChildren(...rows.map(([label, x, f]) => h("tr", "", h("td", "", label), h("td", f === "text" ? "t" : "n", typeof x === "string" ? x : say[f](x)))));
        });
        return s;
      },
      rebuild() { built = ""; } };
  };
  window.snReturns = (d) => ({ ...d, R: d.R.map((x) => Float64Array.from(x)), B: Float64Array.from(d.B) });
})();
