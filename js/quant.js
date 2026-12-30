/* The Quant models, worked out in the browser so that a slider moves every chart at once.
   Same formulas as process/model_components/hidden_risks.py, portfolio_risk.py and
   how_sure.py, which stay the reference and write the Excel workbook; tests/test_quant_js.py compares the two number by number.
   No page code here: summary(...) returns the same titles, tables and charts the command reports. */
"use strict";
(function (root) {
  const { log, exp, sqrt, abs, max, min, PI, round, floor, ceil } = Math;
  class Refused extends Error {}

  /* ------------------------------------------------------------------ the bell curve */
  const pdf = (x, m = 0, s = 1) => exp(-(((x - m) / s) ** 2) / 2) / (s * sqrt(2 * PI));
  function cdf(x) {
    const a = abs(x);
    if (a > 38) return x < 0 ? 0 : 1;
    let tail;
    if (a < 3) {                                                  // a series near the middle
      let term = a, sum = a;
      for (let k = 1; k < 200 && term > 1e-18 * sum; k++) { term *= a * a / (2 * k + 1); sum += term; }
      tail = 0.5 - sum * pdf(a);
    } else {                                                      // a continued fraction in the tail
      let f = 0;
      for (let k = 120; k > 0; k--) f = k / (a + f);
      tail = pdf(a) / (a + f);
    }
    return x < 0 ? tail : 1 - tail;
  }
  function ppf(q) {
    let lo = -40, hi = 40, x = 0;
    for (let i = 0; i < 200; i++) {                               // Newton, kept inside a shrinking bracket
      const e = cdf(x) - q;
      if (e > 0) hi = x; else lo = x;
      let y = x - e / pdf(x);
      if (!(y > lo && y < hi)) y = (lo + hi) / 2;
      if (abs(y - x) < 1e-15 * max(1, abs(x))) return y;
      x = y;
    }
    return x;
  }

  const P = (v, d = 0) => (100 * v).toFixed(d) + "%";
  const signed = (v, d) => (v >= 0 ? "+" : "") + P(v, d);
  const F = (v, d) => v.toFixed(d);
  const comma = (v) => { const s = abs(v).toFixed(0).replace(/\B(?=(\d{3})+$)/g, ","); return (v < 0 && s !== "0" ? "-" : "") + s; };
  const r = (xs, d = 5) => Array.from(xs, (x) => +(+x).toFixed(d));
  const range = (n, f = (i) => i) => Array.from({ length: n }, (_, i) => f(i));

  /* ================================================================== hidden risks */
  const optionD1 = (s, k, t, i, v) => (log(s / k) + (i + v * v / 2) * t) / (v * sqrt(t));
  const put = (s, k, t, i, v) => { const d = optionD1(s, k, t, i, v); return k * exp(-i * t) * cdf(-(d - v * sqrt(t))) - s * cdf(-d); };

  function skew(c) {
    const t = c.expiry_days / 365, x1 = log(0.9), x2 = log(1.1), y1 = c.vol_low - c.vol_mid, y2 = c.vol_high - c.vol_mid;
    const q = (y1 / x1 - y2 / x2) / (x1 - x2), b = y1 / x1 - q * x1;
    const vol = (k) => c.vol_mid + b * log(k / c.spot) + q * log(k / c.spot) ** 2, flat = () => c.vol_mid;
    const pr = (k, v) => put(c.spot, k, t, c.rate, v), h = 0.0005 * c.spot, up = exp(c.rate * t), dk = 0.01 * c.spot, k = 0.9 * c.spot;
    const ks = range(41, (i) => c.spot * (0.80 + 0.01 * i));
    const slope = (at, f) => up * (pr(at + h, f(at + h)) - pr(at - h, f(at - h))) / (2 * h);
    const dens = (f) => ks.map((z) => up * (pr(z + dk, f(z + dk)) - 2 * pr(z, f(z)) + pr(z - dk, f(z - dk))) / dk);
    return { put_flat: pr(k, c.vol_mid), put_skew: pr(k, c.vol_low), chance_flat: slope(k, flat), chance_skew: slope(k, vol), edge: slope(ks[0], vol),
      strikes: ks.map((z) => z / c.spot), vols: ks.map(vol), dens_flat: dens(flat), dens_skew: dens(vol) };
  }
  function squeeze(c) {
    const t = c.sq_days / 365, n = c.sq_contracts * 100, adv = c.sq_volume * 1e6;
    const D = (s) => optionD1(s, c.sq_strike, t, c.rate, c.sq_vol), d = (s) => cdf(D(s));
    const gain = (s) => c.sq_impact / adv * n * pdf(D(s)) / (s * c.sq_vol * sqrt(t)) * s;
    const first = c.sq_price * (1 + c.sq_move), path = [first];
    for (let i = 0; i < 25; i++) path.push(first * (1 + c.sq_impact * n * (d(path[i]) - d(c.sq_price)) / adv));
    const end = path[25];
    return { path, move: end / c.sq_price - 1, bought: n * (d(end) - d(c.sq_price)) / adv, gain: gain(first) };
  }
  function futures(c) {
    const one = (y) => { const slope = c.rate + c.storage - y; return { slope, rolled: range(13, (m) => exp(-slope * m / 12)), year: exp(-slope) - 1 }; };
    return { calm: one(0), tight: one(c.scarcity) };
  }
  function carry(c) {
    const d = c.invest_rate - c.fund_rate, v = c.fx_vol, p = c.crash_chance, j = c.crash_size, L = c.carry_leverage, sd = sqrt(v * v + p * (1 - p) * j * j);
    const x = range(121, (i) => -1.5 + i * 0.025), calm = x.map((z) => pdf(z, L * d, L * v));
    return { carry: L * d, wipes: d, sharpe_calm: d / v, sharpe_full: (d - p * j) / sd, half_calm: cdf((-0.5 / L - d) / v),
      half_full: (1 - p) * cdf((-0.5 / L - d) / v) + p * cdf((-0.5 / L - d + j) / v), crash: L * (d - j), x, calm,
      full: x.map((z, i) => (1 - p) * calm[i] + p * pdf(z, L * (d - j), L * v)) };
  }
  function convexity(c) {
    const prepay = (y) => c.prepay_low + (c.prepay_high - c.prepay_low) / (1 + exp(-c.prepay_speed * (c.coupon - y - 0.01)));
    const price = (y, p) => {
      const g = range(31, (t) => (1 + c.coupon) ** t), left = g.map((z, t) => (1 - p) ** t * (g[30] - z) / (g[30] - 1));
      let sum = 0;
      for (let t = 1; t <= 30; t++) sum += (left[t - 1] * (1 + c.coupon) - left[t]) / (1 + y) ** t;
      return 100 * sum;
    };
    const y0 = c.bond_yield, h = 0.005, p0 = prepay(y0), yields = range(13, (i) => y0 - 0.03 + 0.005 * i);
    const one = (f) => {
      const a = f(y0 - h), m = f(y0), b = f(y0 + h);
      return { duration: (a - b) / (2 * m * h), convexity: (a + b - 2 * m) / (m * h * h), down: f(y0 - 0.01) / m - 1, up: f(y0 + 0.01) / m - 1, curve: yields.map(f) };
    };
    return { yields, loan: one((y) => price(y, prepay(y))), fixed: one((y) => price(y, p0)) };
  }
  function leverage(c) {
    const z = ppf(0.99), months = range(37), worst = c.price_shock + c.sale_impact;
    const lev = months.map((m) => min(c.max_leverage, max(1, c.risk_budget / (z * sqrt(c.calm_vol ** 2 + (c.start_vol ** 2 - c.calm_vol ** 2) * c.memory ** (21 * m))))));
    const gain = lev.map((l) => c.sale_impact * (l - 1)), turn = gain.findIndex((g) => g >= 1);
    return { months, leverage: lev, fall: gain.map((g) => (g < 1 ? min(c.price_shock / max(1 - g, 1e-12), worst) : worst)), turn: turn < 0 ? null : turn, limit: 1 + 1 / c.sale_impact };
  }
  function orderFlow(c) {
    const half = (c.ask - c.bid) / 2, n = c.order_shares;
    return { saved: n * c.improvement, broker: n * c.order_payment, maker: n * (half - c.improvement - c.order_payment), cost: n * (half - c.improvement),
      year: n * (half - c.improvement) * c.orders, share: (half - c.improvement) / ((c.ask + c.bid) / 2) };
  }
  function checkHidden(c) {
    if (c.ask <= c.bid) throw new Refused("the ask must be above the bid");
    if (c.improvement + c.order_payment > (c.ask - c.bid) / 2 + 1e-12) throw new Refused("price improvement plus the payment for the order is more than half the spread, so the market maker would lose on every order");
    if (c.calm_vol > c.start_vol) throw new Refused("calm volatility must be at or below the starting volatility");
    if (c.prepay_low > c.prepay_high) throw new Refused("the lowest prepayment share must be at or below the highest");
    const s = skew(c);
    if (min(...s.vols) <= 0 || min(...s.dens_skew) < -1e-9 || s.edge < -1e-9) throw new Refused("the three volatilities cannot all be right: together they give some price a chance below zero. Bring them closer together");
  }

  function hidden(c) {
    checkHidden(c);
    const S = skew(c), Q = squeeze(c), U = futures(c), Y = carry(c), X = convexity(c), L = leverage(c), O = orderFlow(c), cur = (c.currency || "").trim().toUpperCase();
    const pct = (xs) => r(xs.map((x) => 100 * x), 2);
    const xy = (title, x, lines, xlabel, note, fmt, headline) => ({ kind: "xy", title, x, lines, xlabel, fmt, note, headline });
    const last = L.leverage[36];
    return { title: "Hidden risks", subtitle: c.name,
      facts: [["Question", "When does a simple risk number hide the real danger?"], ["Inputs", "Illustrative, unless you typed your own"], ["Money", cur || "As typed"], ["Use", "For learning. No forecasts, not advice"]],
      charts: [
        xy("Volatility skew: what option prices say about the next month", pct(S.strikes), { "One volatility": r(S.dens_flat), "With the skew": r(S.dens_skew) }, "Price at expiry, % of today",
          "The simple number is one volatility. It hides that buyers pay more for protection against a fall, so option prices put more weight on the left. These are chances in prices, not forecasts.", "plain",
          `Chance of a 10% fall in the prices: ${P(S.chance_flat, 1)} with one volatility, ${P(S.chance_skew, 1)} with the skew`),
        xy("Gamma squeeze: dealers' hedging lifts the price", range(13), { "With hedging": r(Q.path.slice(0, 13), 3), "The first move alone": range(13, () => +Q.path[0].toFixed(3)) }, "Round of hedging",
          "The simple number is the first move. Dealers who sold calls must buy as the price rises, and their buying lifts it again.", "num2", `A rise of ${P(c.sq_move)} becomes ${P(Q.move)}`),
        xy("Contango and backwardation: rolling for a year, spot unchanged", range(13), { Contango: r(U.calm.rolled), Backwardation: r(U.tight.rolled) }, "Months",
          "The simple number is the spot price. An investor who holds futures and rolls them earns the curve too, for or against.", "num2", `The spot price never moves, yet a year pays ${signed(U.calm.year, 1)} or ${signed(U.tight.year, 1)}`),
        xy("Carry trade: a year's result on your own money", pct(Y.x), { "Calm years only": r(Y.calm), "With the crash": r(Y.full) }, "Result, %",
          "The simple number is the Sharpe ratio of calm years. It hides the thicker left side: now and then the borrowed currency jumps, and everyone sells at once.", "plain",
          `Sharpe ratio ${F(Y.sharpe_calm, 2)} in calm years, ${F(Y.sharpe_full, 2)} with the crash. A crash year: ${P(Y.crash)}`),
        xy("Negative convexity: price as yields move", pct(X.yields), { "Loans that can be repaid early": r(X.loan.curve, 2), "The same without that choice": r(X.fixed.curve, 2) }, "Yield, %",
          "The simple number is duration. When yields fall, borrowers refinance and the price stops rising. When they rise, nobody does and it falls like a long bond.", "num2",
          `Yields down 1 point: ${signed(X.loan.down, 1)}. Up 1 point: ${signed(X.loan.up, 1)}`),
        xy("Leverage and calm: how far the same shock would push the price", L.months, { "Fall in the price": r(L.fall), "The shock itself": L.months.map(() => c.price_shock) }, "Calm months before the shock",
          "The simple number is measured volatility. Calm lowers it, the rule allows more borrowing, and the market becomes more fragile while it looks safer. Prices change the borrowing and the borrowing changes prices: that is reflexivity. The steep part is the Minsky moment; where the line goes flat, the funds have sold everything.", "pct",
          `Borrowing grows from ${F(L.leverage[0], 1)}x to ${F(last, 1)}x. ${L.turn === null ? "A fall never feeds itself" : `A fall feeds itself after ${L.turn} calm months`}`),
        { kind: "hbars", title: "Payment for order flow: who gets half the spread", fmt: "num2", labels: ["You keep (better price)", "Your broker is paid", "Market maker keeps"], bars: { "Per order": r([O.saved, O.broker, O.maker], 3) },
          note: "The simple number is a commission of zero. The cost is in the price instead. The payment alone does not say whether you got a good price.", headline: `A "free" order costs ${F(O.cost, 2)}` },
      ],
      sections: [
        ["Volatility skew", [["Insurance against a fall of more than 10%: one volatility", S.put_flat, "money"], ["The same with its own volatility", S.put_skew, "money"], ["Chance of that fall in option prices: one volatility", S.chance_flat, "pct"], ["The same with the skew", S.chance_skew, "pct"]]],
        ["Gamma squeeze", [["First move", c.sq_move, "pct"], ["Move after dealers hedge", Q.move, "pct"], ["Shares they buy, in days of trading", Q.bought, "money"], ["Feedback per step (1 = no brake)", Q.gain, "money"]]],
        ["Contango and backwardation", [["Futures curve a year, contango", U.calm.slope, "pct"], ["Rolling for a year, spot unchanged", U.calm.year, "pct"], ["Futures curve a year, backwardation", U.tight.slope, "pct"], ["Rolling for a year, spot unchanged ", U.tight.year, "pct"]]],
        ["Carry trade", [["Earned in a year if the exchange rate stands still", Y.carry, "pct"], ["Rise of the borrowed currency that wipes it out", Y.wipes, "pct"], ["Sharpe ratio, calm years", Y.sharpe_calm, "money"], ["Sharpe ratio with the crash", Y.sharpe_full, "money"],
          ["Result in a crash year", Y.crash, "pct"], ["Chance of losing half in a year: calm years", Y.half_calm, "pct"], ["The same with the crash", Y.half_full, "pct"]]],
        ["Negative convexity", [["Duration", X.loan.duration, "num"], ["Convexity, loans that can be repaid early", X.loan.convexity, "num"], ["Convexity without that choice", X.fixed.convexity, "num"], ["Price if yields fall 1 point", X.loan.down, "pct"], ["Price if yields rise 1 point", X.loan.up, "pct"]]],
        ["Reflexivity and the Minsky moment", [["Borrowing at the start", L.leverage[0], "x"], ["After 36 calm months", last, "x"], ["Borrowing at which a fall feeds itself", L.limit, "x"], ["Calm months until then", L.turn === null ? "not reached" : L.turn, L.turn === null ? "text" : "int"],
          [`A ${P(c.price_shock)} shock at the start becomes`, L.fall[0], "pct"], ["The same shock at the end becomes", L.fall[36], "pct"]]],
        ["Payment for order flow", [["Cost of one order against the middle price", O.cost, "money"], ["Paid to your broker", O.broker, "money"], ["Cost of a year of such orders", O.year, "money"], ["Cost as a share of the order", P(O.share, 3), "text"]]],
      ] };
  }

  /* ================================================================== portfolio risk */
  const YEAR = 252, SURFACE = [0.90, 0.925, 0.95, 0.975, 0.99, 0.995], BANDS = [0.01, 0.05, 0.25, 0.5, 0.75, 0.95, 0.99];
  const EPISODES = [["The 2020 crash, 19 Feb to 23 Mar", "2020-02-19", "2020-03-23"], ["The 2022 fall, 3 Jan to 12 Oct", "2022-01-03", "2022-10-12"]];
  const METHODS = [["hist", (w) => `Last ${w} days`], ["normal", () => "Bell curve"], ["recent", () => "Recent days count most"]];
  const mean = (x) => { let s = 0; for (let i = 0; i < x.length; i++) s += x[i]; return s / x.length; };
  const cov = (x, y) => { const a = mean(x), b = mean(y); let s = 0; for (let i = 0; i < x.length; i++) s += (x[i] - a) * (y[i] - b); return s / (x.length - 1); };
  const sd = (x) => sqrt(cov(x, x));
  const compound = (x) => { let g = 1; for (let i = 0; i < x.length; i++) g *= 1 + x[i]; return g; };
  const quantileSorted = (s, q) => { const at = q * (s.length - 1), i = floor(at), t = at - i, a = s[i], b = s[min(i + 1, s.length - 1)]; return t >= 0.5 ? b - (b - a) * (1 - t) : a + (b - a) * t; };
  const quantile = (x, q) => quantileSorted(Float64Array.from(x).sort(), q);
  const neg = (x) => Float64Array.from(x, (v) => -v);
  function drawdown(x) { let v = 1, top = 1, worst = 0; for (let i = 0; i < x.length; i++) { v *= 1 + x[i]; if (v > top) top = v; worst = max(worst, 1 - v / top); } return worst; }

  function performance(x, B, free) {
    const T = x.length, ex = mean(x) - free, m = mean(B) - free, s = sd(x), beta = cov(x, B) / cov(B, B), sharpe = ex / s * sqrt(YEAR), r2 = cov(x, B) ** 2 / (cov(x, x) * cov(B, B));
    return { days: T, growth: compound(x) ** (YEAR / T) - 1, vol: s * sqrt(YEAR), sharpe, sharpe_se: sqrt((YEAR + sharpe ** 2 / 2) / T), drawdown: drawdown(x), beta, alpha: (ex - beta * m) * YEAR,
      unexplained: 1 - r2, bench_growth: compound(B) ** (YEAR / T) - 1, bench_drawdown: drawdown(B) };
  }
  function forecasts(x, q, w, decay) {
    const n = x.length - w + 1, z = ppf(q), hist = new Float64Array(n), normal = new Float64Array(n), recent = new Float64Array(n);
    let v = 0;
    for (let i = 0; i < w; i++) v += x[i] * x[i] / w;
    for (let i = 0; i < n; i++) {
      const part = neg(x.subarray(i, i + w)).sort();
      if (i) v = decay * v + (1 - decay) * x[w + i - 1] ** 2;
      hist[i] = quantileSorted(part, q); normal[i] = mean(part) + z * sd(part); recent[i] = z * sqrt(v);
    }
    return { hist, normal, recent };
  }
  const ll = (k, n) => (k <= 0 || k >= n ? 0 : k * log(k / n) + (n - k) * log(1 - k / n));
  function tests(hits, q) {
    const n = hits.length, p = 1 - q; let k = 0, n1 = 0, k1 = 0;
    for (let i = 0; i < n; i++) { k += hits[i]; if (i < n - 1) { n1 += hits[i]; k1 += hits[i] * hits[i + 1]; } }
    const both = (lr) => 2 * cdf(-sqrt(max(lr, 0))), n0 = n - 1 - n1, k0 = k - hits[0] - k1;
    const out = { days: n, expected: n * p, hits: k, p_count: both(2 * (ll(k, n) - (k * log(p) + (n - k) * log(1 - p)))), after_calm: k0 / n0, after_hit: null, p_runs: null };
    if (n1) { out.after_hit = k1 / n1; out.p_runs = both(2 * (ll(k0, n0) + ll(k1, n1) - ll(k0 + k1, n0 + n1))); }
    return out;
  }

  /* numpy's own random numbers (PCG64), so that the page and the workbook draw the same futures */
  const M64 = (1n << 64n) - 1n, M128 = (1n << 128n) - 1n, STEP = (2549297995355413924n << 64n) + 4865540595714422341n;
  function wholeNumbers(state, inc, count, high) {
    const out = new Int32Array(count), rng = high - 1, limit = (0xffffffff - rng) % high; let s = BigInt(state), kept = -1; inc = BigInt(inc);
    const next = () => {
      if (kept >= 0) { const v = kept; kept = -1; return v; }
      s = (s * STEP + inc) & M128;
      const x = (s >> 64n) ^ (s & M64), k = s >> 122n, v = ((x >> k) | (x << ((64n - k) & 63n))) & M64;
      kept = Number(v >> 32n); return Number(v & 0xffffffffn);
    };
    for (let i = 0; i < count; i++) { let m; do m = next() * high; while (m % 4294967296 < limit); out[i] = floor(m / 4294967296); }
    return out;
  }
  let drawn = {};
  function draws(p, block) {
    const T = p.B.length, each = ceil(p.horizon / block), key = [p.random.state, T, each, p.paths].join();
    if (drawn.key !== key) drawn = { key, start: wholeNumbers(p.random.state, p.random.inc, p.paths * each, T - block + 1), each };
    return drawn;
  }
  function simulate(p, w, cash, free, block = 10) {
    const N = p.paths, H = p.horizon, n = w.length, { start, each } = draws(p, block), days = range(H, () => new Float64Array(N)), R = p.R, way = new Float64Array(N);
    const cashAt = range(H, (d) => cash * (1 + free) ** (d + 1)), g = new Float64Array(n);
    for (let k = 0; k < N; k++) {
      for (let j = 0; j < n; j++) g[j] = w[j];
      let low = Infinity;
      for (let d = 0; d < H; d++) {
        const row = start[k * each + floor(d / block)] + d % block; let v = 0;
        for (let j = 0; j < n; j++) { g[j] *= 1 + R[j][row]; v += g[j]; }
        v += cashAt[d]; days[d][k] = 1 - v; if (v < low) low = v;
      }
      way[k] = max(1 - low, 0);
    }
    for (const d of days) d.sort();
    way.sort();
    const end = days[H - 1], v = quantileSorted(end, p.confidence);
    const share = (s, at) => { let c = 0; for (let i = N - 1; i >= 0 && s[i] >= at; i--) c++; return c / N; };
    return { end: v, way: quantileSorted(way, p.confidence), chance_end: share(end, v), chance_way: v > 0 ? share(way, v) : null, surface: days.map((s) => SURFACE.map((q) => quantileSorted(s, q))),
      bands: Object.fromEntries(BANDS.map((q) => [String(q), days.map((s) => -quantileSorted(s, 1 - q))])) };
  }

  function valueAfter(held, target, rate) {
    let total = 0; for (const h of held) total += h;
    let w = total;
    for (let i = 0; i < held.length + 2; i++) {
      let cost = 0, slope = 0;
      for (let j = 0; j < held.length; j++) { const gap = target[j] * w - held[j]; cost += rate[j] * abs(gap); slope += rate[j] * Math.sign(gap) * target[j]; }
      const y = w - (w + cost - total) / (1 + slope);
      if (abs(y - w) <= 1e-14 * total) return y;
      w = y;
    }
    return w;
  }
  function rebalancing(p, w, cash, free) {
    const target = [...w, cash], rate = [...w.map(() => p.fee), 0], n = w.length, T = p.B.length;
    const period = { Never: () => "", Yearly: (d) => d.slice(0, 4), Quarterly: (d) => d.slice(0, 4) + floor((+d.slice(5, 7) - 1) / 3), Monthly: (d) => d.slice(0, 7), Daily: (d) => d };
    return Object.entries(period).map(([every, key]) => {
      let held = target.slice(), last = 1; const x = new Float64Array(T), keys = p.dates.map(key);
      for (let t = 0; t < T; t++) {
        for (let j = 0; j < n; j++) held[j] *= 1 + p.R[j][t];
        held[n] *= 1 + free;
        if (t && keys[t] !== keys[t - 1]) { const left = valueAfter(held, target, rate); held = target.map((a) => a * left); }
        let now = 0; for (const h of held) now += h;
        x[t] = now / last - 1; last = now;
      }
      return { every, growth: compound(x) ** (YEAR / T) - 1, vol: sd(x) * sqrt(YEAR), drawdown: drawdown(x) };
    });
  }
  function stress(p, x, beta) {
    const loss = (y) => 1 - compound(y), T = x.length, h = p.horizon; let i = 0; for (let t = 1; t < T; t++) if (x[t] < x[i]) i = t;
    const lg = new Float64Array(T + 1); for (let t = 0; t < T; t++) lg[t + 1] = lg[t] + Math.log1p(x[t]);
    let k = 0; for (let t = 1; t + h <= T; t++) if (lg[t + h] - lg[t] < lg[k + h] - lg[k]) k = t;
    const out = [[`Worst day (${p.dates[i]})`, -x[i], -p.B[i]], [`Worst ${h} days (to ${p.dates[k + h - 1]})`, 1 - exp(lg[k + h] - lg[k]), loss(p.B.slice(k, k + h))]];
    for (const [name, a, b] of EPISODES) if (p.real && p.dates[0] <= a && p.dates[T - 1] >= b) { const m = (_, t) => a < p.dates[t] && p.dates[t] <= b; out.push([name, loss(x.filter(m)), loss(p.B.filter(m))]); }
    out.push([`If the benchmark falls ${P(p.shock)}, by beta alone`, beta * p.shock, p.shock]);
    return out;
  }
  const memo = new Map();                                         // what depends on the prices alone
  function links(p) {
    if (!memo.has(p.R)) {
      const n = p.R.length, c = p.R.map((a) => p.R.map((b) => cov(a, b) / (sd(a) * sd(b)))), d = (e) => sqrt(max(2 * (1 - c[e[0]][e[1]]), 0)), pairs = [];
      for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) pairs.push([i, j]);
      let group = range(n); const tree = [];
      for (const [i, j] of pairs.sort((a, b) => d(a) - d(b))) { const a = group[i], b = group[j]; if (a !== b) { tree.push([i, j]); group = group.map((g) => (g === b ? a : g)); } }
      memo.clear(); memo.set(p.R, { corr: c, tree });
    }
    return memo.get(p.R);
  }
  const thin = (n, most) => { const step = max(1, ceil(n / most)), out = []; for (let i = 0; i < n; i += step) out.push(i); return out; };

  /* p: name, tickers, weights, benchmark, dates, R (one array per holding), B, and the settings */
  function risk(p) {
    const w = p.weights, T = p.B.length, sum = w.reduce((a, b) => a + b, 0);
    if (min(...w) < 0 || sum > 1 + 1e-9 || !(sum > 0)) throw new Refused(`the weights add up to ${P(sum, 1)}; they must add up to 100% or less (the rest is cash)`);
    if (T < p.window + 100) throw new Refused(`only ${T} days have a price for every holding; ${p.window + 100} are needed. Take out the holding with the shortest history, or shorten the window`);
    const cash = max(0, 1 - sum), free = (1 + p.risk_free) ** (1 / YEAR) - 1, x = new Float64Array(T), W = p.window, q = p.confidence, lv = `${+(100 * q).toPrecision(6)}%`;
    for (let t = 0; t < T; t++) { let v = cash * free; for (let j = 0; j < w.length; j++) v += p.R[j][t] * w[j]; x[t] = v; }
    const Z = performance(x, p.B, free), f = forecasts(x, q, W, p.decay), loss = neg(x.subarray(W)), n = loss.length;
    const back = Object.fromEntries(METHODS.map(([k]) => [k, tests(Array.from(loss, (v, i) => (v > f[k][i] ? 1 : 0)), q)]));
    const V = Object.fromEntries(METHODS.map(([k]) => [k, f[k][n]])), beyond = neg(x.subarray(T - W)).filter((v) => v >= V.hist);
    V.tail = mean(beyond);
    const share = p.R.map((c, j) => w[j] * cov(c, x) / cov(x, x)), S = simulate(p, w, cash, free), { corr, tree } = links(p), reb = rebalancing(p, w, cash, free), bad = stress(p, x, Z.beta);
    const order = range(w.length).sort((a, b) => share[b] - share[a]), run = (y) => { let g = 1; return Float64Array.from(y, (v) => (g *= 1 + v)); }, wealth = run(x), bench = run(p.B), days = p.dates.slice(W);
    const k1 = thin(T, 420); if (k1[k1.length - 1] !== T - 1) k1.push(T - 1);
    const passed = range(n).filter((i) => loss[i] > f.hist[i]), k2 = [...new Set([...thin(n, 760), ...passed])].sort((a, b) => a - b), place = new Map(k2.map((v, i) => [v, i]));
    const at = (a, k) => r(k.map((i) => a[i])), top = order[0], money = p.currency ? `${p.currency} ` : "", b = back.hist;
    const charts = [
      { kind: "lines", title: "Growth of 1, with today's weights", fmt: "x", x: k1.map((i) => p.dates[i]), lines: { Portfolio: at(wealth, k1), [p.benchmark]: at(bench, k1) },
        headline: `${P(Z.growth, 1)} a year with a largest fall of ${P(Z.drawdown, 1)}` },
      { kind: "hbars", title: "Share of the money, share of the risk", fmt: "pct", labels: order.map((i) => p.tickers[i]), bars: { Money: r(order.map((i) => w[i])), Risk: r(order.map((i) => share[i])) },
        headline: `${p.tickers[top]} is ${P(w[top])} of the money and ${P(share[top])} of the risk` },
      { kind: "backtest", title: `Daily losses against the ${lv} value at risk`, fmt: "pct", x: k2.map((i) => days[i]), loss: at(loss, k2),
        lines: { [`Last ${W} days`]: at(f.hist, k2), "Recent days count most": at(f.recent, k2) }, hits: passed.map((i) => place.get(i)), headline: `${b.hits} bad days, ${F(b.expected, 0)} promised` },
      { kind: "surface", title: "Loss by days ahead and by level", fmt: "pct", x: range(p.horizon, (i) => i + 1), y: SURFACE.map((v) => `${+(100 * v).toPrecision(6)}%`), z: S.surface.map((v) => r(v)), xlabel: "Days ahead", ylabel: "Level",
        headline: `${P(S.end, 1)} at the end of ${p.horizon} days, ${P(S.way, 1)} at the worst close on the way` },
      { kind: "fan", title: `The next ${p.horizon} days, simulated`, fmt: "pct", x: range(p.horizon + 1), bands: Object.fromEntries(Object.entries(S.bands).map(([k, v]) => [k, [0, ...r(v)]])),
        headline: `1 in 100 is worse than ${P(S.bands["0.01"][p.horizon - 1], 1)}` },
    ];
    if (w.length > 1) {
      charts.splice(3, 0, { kind: "heat", title: "Correlation of daily returns", fmt: "num2", labels: p.tickers, z: corr.map((v) => r(v, 3)) });
      charts.push({ kind: "tree", title: "Who moves with whom", labels: p.tickers, links: tree.map(([i, j]) => [i, j, +corr[i][j].toFixed(2)]), places: p.places });
    }
    const hides = [[`${p.horizon}-day loss at the end, ${lv} level`, S.end, "pct"], ["The same level, at the worst close on the way", S.way, "pct"]];
    if (S.chance_way !== null) hides.push(["That loss is passed on the way, against at the end", S.chance_way / S.chance_end, "x"]);
    hides.push(["Risk that beta leaves out (share of variance)", Z.unexplained, "pct"], ["Chance of a bad day after a calm day", b.after_calm, "pct"],
      ["Chance of a bad day right after a bad day", b.after_hit === null ? "no bad days yet" : b.after_hit, b.after_hit === null ? "text" : "pct"]);
    const verdict = (t) => (t.p_count >= 0.05 ? "about as many bad days as promised" : t.hits > t.expected ? "too many bad days" : "fewer bad days than promised") + (t.p_runs !== null && t.p_runs < 0.05 ? "; they come in runs" : "");
    return { title: "Portfolio risk", subtitle: p.name,
      facts: [["Prices", p.source], ["Period", `${p.dates[0]} to ${p.dates[T - 1]}`], ["Benchmark", p.benchmark], ["Value", `${money}${comma(p.value)}`], ...(p.notes || []).map((v) => ["Note", v])], charts,
      sections: [
        ["Return and risk, a year", [["Return, compounded (past, not a forecast)", Z.growth, "pct"], [`${p.benchmark}, the same`, Z.bench_growth, "pct"], ["Volatility", Z.vol, "pct"], ["Largest fall from a high", Z.drawdown, "pct"], [`${p.benchmark}, the same`, Z.bench_drawdown, "pct"],
          ["Sharpe ratio", `${F(Z.sharpe, 2)}, give or take ${F(2 * Z.sharpe_se, 2)}`, "text"], ["Beta", Z.beta, "money"]]],
        [`Value at risk tomorrow, ${lv} level`, [...METHODS.map(([k, name]) => [name(W), `${P(V[k], 2)} · ${money}${comma(V[k] * p.value)}`, "text"]), ["Average loss beyond the first", `${P(V.tail, 2)} · ${money}${comma(V.tail * p.value)}`, "text"]]],
        ["Did it keep its promise?", METHODS.map(([k, name]) => [name(W), `${back[k].hits} bad days, ${F(back[k].expected, 0)} promised: ${verdict(back[k])}`, "text"])],
        ["What the simple number hides", hides],
        ["Bad periods, with today's weights (portfolio / benchmark)", bad.map(([t, a, c]) => [t, `${P(a, 1)} / ${P(c, 1)}`, "text"])],
        [`Trading back to the weights, fee ${P(p.fee, 2)} (return / volatility / largest fall)`, reb.map((v) => [v.every, `${P(v.growth, 1)} / ${P(v.vol, 1)} / ${P(v.drawdown, 1)}`, "text"])],
      ] };
  }

  /* ================================================================== how sure? */
  const PARK = 2147483647, CONE = [60, 80, 100, 150, 200, 250, 350, 500, 750, 1000, 1500, 2000], R2 = sqrt(2);
  const bellShape = { ppf, cdf, pdf: (z) => pdf(z), beyond: (q) => pdf(ppf(q)) / (1 - q) };
  const fatShape = {                                                // Student's t, 4 degrees of freedom, volatility 1
    ppf: (p) => { const a = min(1, 4 * p * (1 - p)); return Math.sign(p - 0.5) * R2 * sqrt(max(Math.cos(Math.acos(sqrt(a)) / 3) / sqrt(a) - 1, 0)); },
    cdf: (z) => { const u = 1 + z * z / 2; return 0.5 + 0.375 * z * R2 / sqrt(u) * (1 - z * z / (6 * u)); },
    pdf: (z) => R2 * 0.375 * (1 + z * z / 2) ** -2.5,
    beyond: (q) => { const z = fatShape.ppf(q); return fatShape.pdf(z) * (2 + z * z) / 3 / (1 - q); },
  };
  const LF = [0, 0]; const lfact = (n) => { for (let i = LF.length; i <= n; i++) LF.push(LF[i - 1] + log(i)); return LF[n]; };
  const binom = (k, n, p) => (k < 0 || k > n ? 0 : p <= 0 ? +(k === 0) : p >= 1 ? +(k === n) : exp(lfact(n) - lfact(k) - lfact(n - k) + k * log(p) + (n - k) * Math.log1p(-p)));
  const binomTo = (k, n, p) => { let s = 0; for (let i = 0; i <= min(k, n); i++) s += binom(i, n, p); return min(1, s); };
  const bisect = (f, lo, hi) => { for (let i = 0; i < 100; i++) { const m = (lo + hi) / 2; if (m === lo || m === hi) break; if (f(m) > 0) hi = m; else lo = m; } return (lo + hi) / 2; };
  const critBinom = (n, p, a) => { let s = 0, k = 0; for (; k <= n; k++) { s += binom(k, n, p); if (s >= a - 1e-13) break; } return k; };
  /* the k-th largest of n: 1 - F of it is below t when at least k losses are */
  const betaTop = (p, n, k) => 1 - bisect((t) => 1 - binomTo(k - 1, n, t) - (1 - p), 0, 1);
  const chi2Even = (p, half) => { const more = (x) => { let s = 0; for (let i = 0; i < half; i++) s += exp(-x / 2 + i * log(x / 2) - lfact(i)); return s; }; let hi = 10; while (more(hi) > 1 - p) hi *= 2; return bisect((x) => (1 - p) - more(x), 1e-300, hi); };
  const rankOf = (n, q) => floor(n * (1 - q) + 1e-9) + 1;
  const counts = {};
  function accepted(n, q) {
    const key = n + "|" + q; if (counts[key]) return counts[key];
    const p = 1 - q, z2 = ppf(0.975) ** 2; let lo = null, hi = null;
    for (let k = 0; k <= n; k++) {
      if (2 * (ll(k, n) - (k * log(p) + (n - k) * log(1 - p))) <= z2) { if (lo === null) lo = k; hi = k; } else if (lo !== null) break;
    }
    return (counts[key] = [lo, hi]);
  }

  function sure(c) {
    if (c.defaults_seen > c.loan_years) throw new Refused("more defaults than loan-years: a loan-year is one loan watched for one year");
    const S = c.truth === "Fat tails" ? fatShape : bellShape, q = c.confidence, n = c.days, m = -c.mean / YEAR, v = c.vol / sqrt(YEAR), Z = ppf(0.975), zq = S.ppf(q), lv = `${+(100 * q).toPrecision(6)}%`;
    const truth = m + v * zq, es = m + v * S.beyond(q), bellVar = m + v * ppf(q), bellEs = m + v * bellShape.beyond(q), t = range(101, (i) => -5 + 0.1 * i);
    // one history
    const x = new Float64Array(n); let s = (c.seed * 1234567 + 89) % PARK;
    for (let i = 0; i < n; i++) { s = s * 48271 % PARK; x[i] = m + v * S.ppf(s / PARK); }
    const down = Float64Array.from(x).sort().reverse(), k = rankOf(n, q), est = down[k - 1], tail = mean(down.subarray(0, k)), a = critBinom(n, 1 - q, 0.025), b = critBinom(n, 1 - q, 0.975);
    const low = b < n ? down[b] : null, high = a ? down[a - 1] : null, mu = mean(x), sd1 = sd(x), sd0 = sd1 * sqrt((n - 1) / n), power = (e) => { let u = 0; for (const y of x) u += (y - mu) ** e; return u / n; };
    const skewed = power(3) / sd0 ** 3, kurt = power(4) / sd0 ** 4, jbp = exp(-n / 6 * (skewed ** 2 + (kurt - 3) ** 2 / 4) / 2);
    // the range of the estimate
    const limits = (d) => { const r = rankOf(d, q); return [0.025, 0.975].map((p) => S.ppf(betaTop(p, d, r))); };
    const se = sqrt(q * (1 - q) / n) / S.pdf(zq), [lo, hi] = limits(n), wide = limits(4 * n), cone = CONE.map(limits), g = range(97, (i) => zq + se * (-4 + 0.125 * i));
    const width = v * (hi - lo), width4 = v * (wide[1] - wide[0]);
    // the worst day
    const N = c.period, atWorst = (p) => m + v * S.ppf(p ** (1 / N)), one = 1 - q ** N, days = range(51, (i) => N * i / 25);
    // fitting
    let A = mu, B = sd0 / R2; const tq = fatShape.ppf(q) * R2;
    for (let i = 0; i < 30; i++) {
      let w0 = 0, w1 = 0, w2 = 0; for (const y of x) { const w = 5 / (4 + ((y - A) / B) ** 2); w0 += w; w1 += w * y; }
      const A1 = w1 / w0; for (const y of x) w2 += 5 / (4 + ((y - A) / B) ** 2) * (y - A1) ** 2;
      A = A1; B = sqrt(w2 / w0);
    }
    let far = 0; for (const y of x) far += log(1 + ((y - A) / B) ** 2 / 4);
    const fitBell = mu + sd0 * ppf(q), fitMoments = mu + sd0 / R2 * tq, fitLikely = A + B * tq, likeBell = -n / 2 * (log(2 * PI * sd0 * sd0) + 1), likeFat = n * log(0.375 / B) - 2.5 * far;
    // the backtest
    const [from, to] = accepted(n, q), caught = (p) => 1 - (binomTo(to, n, p) - (from ? binomTo(from - 1, n, p) : 0)), rates = range(41, (i) => 5 * (1 - q) * i / 40), size = caught(1 - q), real = 1 - S.cdf((bellVar - m) / v), noticed = caught(real);
    // correlation, first default, bond
    const f0 = Math.atanh(c.corr), h = Z / sqrt(n - 3), r0 = Math.tanh(f0 - h), r1 = Math.tanh(f0 + h), left = (w, j) => sqrt(max(1 / j + (1 - 1 / j) * w, 0)), J = c.holdings;
    const d = c.defaults_seen, T = c.loan_years, L = c.loans, rate = d / T, rl = d ? chi2Even(0.025, d) / (2 * T) : 0, rh = chi2Even(0.975, d + 1) / (2 * T), byThen = (w, y) => 1 - exp(-L * w * y), yrs = range(41, (i) => c.years * i / 40);
    const wait = (w) => (w > 0 ? 1 / (L * w) : null), D = c.bond_years * c.rate_vol, bx = range(61, (i) => D * (-3.5 + 7 * i / 60)), bondVar = 1 - exp(-D * ppf(q));
    const p2 = (y) => (y === null ? "no limit" : P(y, 2)), text = (label, y) => [label, p2(y), "text"], pct = (xs, dp = 2) => r(xs.map((y) => 100 * y), dp), w1 = (y) => (y === null ? "no limit" : `${F(y, 2)} years`);
    const xy = (title, xs, lines, xlabel, note, fmt, headline) => ({ kind: "xy", title, x: xs, lines, xlabel, fmt, note, headline });
    return { title: "How sure is the risk number?", subtitle: c.name,
      facts: [["Question", "How far off can a value at risk be?"], ["The truth", `${c.truth}, volatility ${P(c.vol, 1)} a year`], ["History", `${comma(n)} days, number ${c.seed}`], ["Use", "For learning. Made-up losses, no forecasts, not advice"]],
      charts: [
        xy("The loss distribution, one day", pct(t.map((y) => m + v * y)), { "The truth": r(t.map((y) => S.pdf(y) / v / 100)), "Bell curve, same volatility": r(t.map((y) => pdf(y) / v / 100)) }, "Loss, % of the portfolio",
          "Value at risk is a point on this curve: the loss that F reaches at the level. The average beyond it says how bad the bad days are.", "plain", `${P(1 - q, 1)} of days lose more than ${p2(truth)}. On such days the average loss is ${p2(es)}`),
        xy("One history: its worst 20 days", range(20, (i) => i + 1), { "This history": r(down.subarray(0, 20)), "What the truth leads you to expect": r(range(20, (i) => m + v * S.ppf(1 - (i + 0.5) / n))) }, "Rank, 1 is the worst",
          "Each loss is F reached backwards at a random number. The estimate is one of these points, so a few unlucky days decide it. Move the history number to draw again.", "pct", `This history says ${p2(est)}. The truth is ${p2(truth)}`),
        xy("Where the estimate falls, over many histories", pct(g.map((y) => m + v * y)), { Exact: r(g.map((y) => binom(k - 1, n - 1, 1 - S.cdf(y)) * n * S.pdf(y) / v / 100)), "Central limit theorem": r(g.map((y) => pdf(y, zq, se) / v / 100)) }, "Value at risk that the history gives, %",
          "Exact: the k-th largest of n losses. The central limit theorem gives a neat bell curve, but the real one leans to the right when the days are few.", "plain", `95 of 100 histories say between ${p2(m + v * lo)} and ${p2(m + v * hi)}`),
        xy("More days help, slowly", CONE, { "95 of 100 estimates are below": r(cone.map((y) => m + v * y[1])), "and above": r(cone.map((y) => m + v * y[0])), "The truth": r(CONE.map(() => truth)) }, "Days of history",
          "Four times the days only about halves the range. And old days may come from a different world.", "pct", `The range is ${F(100 * width, 2)} points wide; with four times the days, ${F(100 * width4, 2)}`),
        xy("Chance of a day beyond value at risk", r(days, 1), { "At least one": r(days.map((y) => 1 - q ** y)) }, "Days",
          "One minus the level to the power n. A loss beyond value at risk is not a surprise over a year; it is what the number promises.", "pct", `Over ${comma(N)} days: ${P(one)}. The worst day is around ${p2(atWorst(0.5))}`),
        { kind: "hbars", title: "The same history, read four ways", fmt: "pct", labels: ["The truth", "History: k-th largest", "Bell curve", "Fat tails, moments", "Fat tails, likelihood"], bars: { "Value at risk": r([truth, est, fitBell, fitMoments, fitLikely]) },
          note: "Maximum likelihood picks the values that make this history most likely, and gives far-out days less say. Every way depends on a shape that somebody chose.", headline: `Bell curve ${p2(fitBell)}, fat tails ${p2(fitLikely)}. The truth: ${p2(truth)}` },
        xy("How often a wrong model is noticed", pct(rates), { Noticed: r(rates.map(caught)), "Rejected though right": r(rates.map(() => size)) }, "Real share of bad days, %",
          "A likelihood-ratio test on the count of bad days. Passing it says little when the days are few.", "pct",
          c.truth === "Fat tails" ? `A bell curve would be passed on ${P(real, 1)} of days, not ${P(1 - q, 1)}. ${comma(n)} days notice that ${P(noticed)} of the time` : `Twice the promised bad days are noticed ${P(caught(2 * (1 - q)))} of the time`),
        xy("Diversification, with a correlation that is itself an estimate", range(40, (i) => i + 1), { "Correlation at the high end": r(range(40, (i) => left(r1, i + 1))), "At the low end": r(range(40, (i) => left(r0, i + 1))), "As measured": r(range(40, (i) => left(c.corr, i + 1))) }, "Holdings",
          "Volatility of equal weights as a share of one holding's. What is left after many holdings is the square root of the correlation, so the error in it stays.", "pct", `${J} holdings leave ${P(left(c.corr, J))} of the volatility, or anything from ${P(left(r0, J))} to ${P(left(r1, J))}`),
        xy("When does the first loan default?", r(yrs, 4), { "Rate at the high end": r(yrs.map((y) => byThen(rh, y))), "At the low end": r(yrs.map((y) => byThen(rl, y))), "As measured": r(yrs.map((y) => byThen(rate, y))) }, "Years",
          "The first of n loans fails n times as fast as one. This takes the loans as unrelated; in a bad year they are not, so the first tends to bring others.", "pct", `Within ${+c.years.toPrecision(6)} years: ${P(byThen(rate, c.years))}, or anything from ${P(byThen(rl, c.years))} to ${P(byThen(rh, c.years))}`),
        xy("From a change in rates to a loss on a bond", pct(bx, 1), { Exact: r(bx.map((l) => (l < 1 ? pdf(-log(1 - l) / D) / (D * (1 - l)) / 100 : 0))), "By duration alone": r(bx.map((l) => pdf(l / D) / D / 100)) }, "Loss over a year, %",
          "The change in the yield follows a bell curve; the loss does not. The Jacobian of the price bends it: losses are a little smaller and gains larger than duration says.", "plain", `${lv} value at risk: ${P(bondVar, 1)}. Duration alone says ${P(D * ppf(q), 1)}`),
      ],
      sections: [
        [`The loss distribution, ${lv} level`, [text("Value at risk, the truth", truth), text("Average loss beyond it", es), text("Value at risk if it were a bell curve", bellVar), text("Average loss beyond that", bellEs)]],
        ["What this history says, with 95% limits", [text("Value at risk", est), ["  limits from ranks alone", `${p2(low)} to ${p2(high)}`, "text"], text("Average loss from there on", tail),
          ["Average loss a day", `${P(mu, 3)}, from ${P(mu - Z * sd1 / sqrt(n), 3)} to ${P(mu + Z * sd1 / sqrt(n), 3)}`, "text"], ["Volatility a day", `${P(sd1, 2)}, from ${P(sd1 * (1 - Z / sqrt(2 * n)), 2)} to ${P(sd1 * (1 + Z / sqrt(2 * n)), 2)}`, "text"],
          ["Is it a bell curve? Jarque-Bera test", `p = ${F(jbp, 3)}: ${jbp >= 0.05 ? "no sign against it" : "no"}`, "text"]]],
        ["How far off the estimate can be", [["95 of 100 histories say", `${p2(m + v * lo)} to ${p2(m + v * hi)}`, "text"], text("Standard error, central limit theorem", se * v), text("Width of the range", width), text("Width with four times the days", width4)]],
        [`The worst of ${comma(N)} days`, [["Chance of at least one day beyond value at risk", one, "pct"], ["Such days to expect", N * (1 - q), "num"], ["Days until one is as likely as not", log(0.5) / log(q), "int"], text("Worst day, middle case", atWorst(0.5)), text("Worst day, 1 time in 20 larger than", atWorst(0.95))]],
        ["Fitting a shape", [["Log-likelihood: bell curve", likeBell, "num"], ["Log-likelihood: fat tails", likeFat, "num"], ["Describes this history better", likeFat > likeBell ? "fat tails" : "bell curve", "text"]]],
        ["The backtest", [["Bad days the test lets pass", `${from} to ${to} of ${comma(n)}`, "text"], ["Rejects a model that is right", size, "pct"], text("Bad days if a bell curve is used here", real), ["Chance that is noticed", noticed, "pct"], ["Chance twice the promised days are noticed", caught(2 * (1 - q)), "pct"]]],
        ["Diversification", [["Correlation, 95% limits", `${F(r0, 2)} to ${F(r1, 2)}`, "text"], [`Volatility left with ${J} holdings`, left(c.corr, J), "pct"], ["  limits", `${P(left(r0, J), 1)} to ${P(left(r1, J), 1)}`, "text"]]],
        ["The first default", [["Default rate a year", `${P(rate, 2)}, from ${P(rl, 2)} to ${P(rh, 2)}`, "text"], [`Chance of one among ${comma(L)} loans in ${+c.years.toPrecision(6)} years`, byThen(rate, c.years), "pct"], ["  limits", `${P(byThen(rl, c.years), 1)} to ${P(byThen(rh, c.years), 1)}`, "text"],
          ["Average wait for the first", w1(wait(rate)), "text"], ["  limits", `${w1(wait(rh))} to ${w1(wait(rl))}`, "text"]]],
        ["The bond", [["Value at risk over a year, exact", bondVar, "pct"], ["By duration alone", D * ppf(q), "pct"], text("Average loss (below zero is a gain)", 1 - exp(D * D / 2))]],
      ] };
  }

  /* ------------------------------------------------------------------ sliders, in the form's own units */
  const SLIDERS = {
    hidden: { charts: [
      [["vol_low", 14, 24, 0.5], ["vol_mid", 16.5, 22, 0.5], ["vol_high", 10, 17, 0.5], ["expiry_days", 5, 180, 1]],
      [["sq_move", 1, 30, 0.5], ["sq_contracts", 0, 400000, 5000], ["sq_impact", 0, 40, 1], ["sq_days", 1, 45, 1]],
      [["storage", 0, 20, 0.5], ["scarcity", 0, 50, 1], ["rate", 0, 10, 0.25]],
      [["carry_leverage", 1, 15, 0.5], ["crash_chance", 0, 30, 1], ["crash_size", 0, 40, 1], ["fx_vol", 3, 20, 0.5]],
      [["bond_yield", 3.5, 9, 0.1], ["coupon", 3, 9, 0.1], ["prepay_high", 5, 90, 1], ["prepay_speed", 0, 400, 10]],
      [["risk_budget", 2, 25, 0.5], ["calm_vol", 0.1, 1.4, 0.05], ["sale_impact", 1, 60, 1], ["price_shock", 0.5, 15, 0.5]],
      [["order_shares", 100, 5000, 100], ["improvement", 0, 0.028, 0.001], ["order_payment", 0, 0.02, 0.001]]], sections: {} },
    sure: { charts: [
      [["confidence", 90, 99.5, 0.5], ["vol", 2, 60, 1]], [["seed", 1, 60, 1], ["days", 60, 2000, 10]], [["days", 60, 2000, 10], ["confidence", 90, 99.5, 0.5]], [], [["period", 5, 1000, 5]], [["seed", 1, 60, 1]],
      [["days", 60, 2000, 10]], [["corr", -0.2, 0.9, 0.05], ["holdings", 2, 60, 1]], [["loans", 1, 200, 1], ["defaults_seen", 0, 20, 1], ["loan_years", 20, 1000, 10], ["years", 0.5, 10, 0.5]], [["bond_years", 1, 30, 1], ["rate_vol", 0.1, 3, 0.1]]], sections: {} },
    risk: { charts: { hbars: "weights", backtest: [["confidence", 90, 99.5, 0.5], ["window", 60, 500, 10], ["decay", 0.8, 0.99, 0.01]], surface: [["horizon", 2, 60, 1]] },
      sections: { 4: [["shock", 1, 60, 1]], 5: [["fee", 0, 2, 0.05]] } },
  };

  const api = { hidden, risk, sure, Refused, SLIDERS, _: { cdf, ppf, wholeNumbers } };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.snQuant = api;
})(typeof window !== "undefined" ? window : globalThis);
