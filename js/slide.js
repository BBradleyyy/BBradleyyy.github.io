/* One long candle chart joins the site: each page, and each section of the home page, is a gold candle.
   Following a link, the view shrinks
   into its candle, glides along the chart to the next one and opens it. The prices are simulated.
   With reduced motion, or without this file, links simply work as links. */
(function () {
  "use strict";
  // colours come from tokens.css, by name
  var styles = getComputedStyle(document.documentElement), named = {}; function C(name) { return named[name] || (named[name] = styles.getPropertyValue("--" + name).trim() || "#888"); }
  window.bkColour = C;
  var UP = C("up"), DOWN = C("down"), GOLD = C("gold"), BACK = C("screen"), TEXT = C("screen-text"), QUIET = C("screen-quiet"), LINE = C("screen-line"), KEY = "bk-slide";
  // every place on the chart: page, section, candle, label. Sections of the home page have their own candles.
  var PAGES = [["", "", 60, "Home"], ["", "about", 77, "About"], ["", "experience", 94, "Experience"], ["", "model", 111, "The model"], ["", "projects", 128, "Projects"], ["", "research", 145, "Research"], ["", "desk", 162, "Play"], ["", "contact", 179, "Contact"], ["signalnorth.html", "", 196, "SignalNorth"], ["quant.html", "", 213, "Quant"], ["case/", "", 230, "The case"]];
  function maker(seed) { return function () { seed = (seed * 48271) % 2147483647; return seed / 2147483647; }; }
  // daily bars that behave like a market: calm and wild spells, trends that turn, small gaps at the open
  function series(n, seed) {
    var r = maker(seed), v = 0, out = [], i, k, vol = 0.9, drift = 0.1; function z() { return (r() + r() + r() + r() + r() + r() - 3) * 1.414; }
    for (i = 0; i < n; i++) {
      if (r() < 0.045) drift = (r() - 0.42) * 0.55; var gap = z() * vol * 0.16, o = v + gap, h = o, l = o, c = o, m = 14;
      for (k = 0; k < m; k++) { c += drift / m + z() * vol / Math.sqrt(m); if (c > h) h = c; if (c < l) l = c; }
      vol = Math.min(2.2, Math.max(0.55, 0.12 + 0.76 * vol + 0.14 * Math.abs(c - v))); out.push([o, h, l, c]); v = c;
    }
    return out;
  }
  var chart = series(300, 77317);
  // a place's own candle is always a strong day, so that its body is big enough to open
  PAGES.forEach(function (p) { var c = chart[p[2]], up = 2.6 - (c[3] - c[0]), i; if (up <= 0) return; c[3] += up; c[1] = Math.max(c[1] + up * 0.4, c[3] + 0.35); for (i = p[2] + 1; i < chart.length; i++) chart[i] = chart[i].map(function (v) { return v + up; }); });
  function average(n) { var sum = 0; return chart.map(function (c, i) { sum += c[3]; if (i >= n) sum -= chart[i - n][3]; return sum / Math.min(n, i + 1); }); }
  var AVERAGES = [[average(20), TEXT], [average(50), QUIET]], price = function (v) { return 100 * Math.exp(v * 0.012); };
  window.bkCandles = { series: series, UP: UP, DOWN: DOWN };

  function page(url) { return url.pathname.replace(/index\.html$/, "").replace(/^\//, ""); }
  function which(url) { var p = page(url), h = url.hash.slice(1), i, first = -1; for (i = 0; i < PAGES.length; i++) if (PAGES[i][0] === p) { if (PAGES[i][1] === h) return i; if (first < 0) first = i; } return h && p === "" && h !== "more" ? -1 : first; }
  function section(k) { return PAGES[k][1] && document.getElementById(PAGES[k][1]); }
  // where the reader is now: on the home page, the last section whose top has passed the middle of the screen
  function current() { var k = home, i, el; for (i = 0; i < PAGES.length; i++) if (PAGES[i][0] === PAGES[home][0] && (el = section(i)) && el.getBoundingClientRect().top < innerHeight * 0.5) k = i; return k; }
  var home = which({ pathname: location.pathname, hash: "" }), calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (home < 0 || calm) return;
  var cv = null, zone = null, zoneCtx = null, g, W, H, busy = false;
  function cover() {
    if (zone) zone.style.display = "none";
    cv = document.createElement("canvas"); cv.setAttribute("aria-hidden", "true");
    cv.style.cssText = "position:fixed;left:0;top:0;width:100vw;height:100vh;z-index:9999;pointer-events:auto";
    var d = Math.min(2, devicePixelRatio || 1); W = innerWidth; H = innerHeight; cv.width = Math.round(W * d); cv.height = Math.round(H * d);
    g = cv.getContext("2d"); g.setTransform(d, 0, 0, d, 0, 0); document.documentElement.appendChild(cv);
  }
  function done() { if (cv) cv.remove(); cv = null; busy = false; if (ask) ask(); }
  var ask = null;
  function ease(t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }
  function mix(a, b, t) { return a + (b - a) * t; }
  function mid(k) { var c = chart[PAGES[k][2]]; return { x: PAGES[k][2], y: (c[0] + c[3]) / 2, h: Math.abs(c[3] - c[0]) }; }

  // cam: centre in chart units; sx, sy pixels per unit. hole: which candle shows the page, and how clearly.
  function draw(cam, hole, clear, words) {
    var X = function (x) { return W / 2 + (x - cam.x) * cam.sx; }, Y = function (y) { return H / 2 - (y - cam.y) * cam.sy; }, i, w = cam.sx * 0.62;
    g.globalAlpha = 1; g.fillStyle = BACK; g.fillRect(0, 0, W, H); g.lineWidth = 1; g.font = "500 12px Inter, sans-serif"; g.textBaseline = "middle"; g.textAlign = "left";
    var a0 = Math.max(0, Math.floor(cam.x - W / 2 / cam.sx) - 1), a1 = Math.min(chart.length - 1, Math.ceil(cam.x + W / 2 / cam.sx) + 1), hiP = price(cam.y + H / 2 / cam.sy), loP = price(cam.y - H / 2 / cam.sy), gap = [0.5, 1, 2, 5, 10, 20].filter(function (v) { return (hiP - loP) / v < 11; })[0] || 50, P, edge = W - 64;
    for (P = Math.ceil(loP / gap) * gap; P < hiP; P += gap) { var y = Math.round(Y(Math.log(P / 100) / 0.012)) + 0.5; g.strokeStyle = LINE; g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); }
    for (i = Math.ceil(a0 / 21) * 21; i <= a1; i += 21) { var vx = Math.round(X(i)) + 0.5; g.strokeStyle = LINE; g.beginPath(); g.moveTo(vx, 0); g.lineTo(vx, H); g.stroke(); }
    if (words > 0) { g.globalAlpha = 0.36 * words; for (i = a0; i <= a1; i++) { var q = chart[i], bh = (0.3 + (q[1] - q[2]) * 0.2 + (i * 37 % 10) * 0.03) * H * 0.085; g.fillStyle = q[3] >= q[0] ? UP : DOWN; g.fillRect(X(i) - w / 2, H - 26 - bh, w, bh); } g.globalAlpha = 1; }
    for (i = a0; i <= a1; i++) {
      var c = chart[i], x = X(i), page = -1, k;
      for (k = 0; k < PAGES.length; k++) if (PAGES[k][2] === i) page = k;
      g.fillStyle = g.strokeStyle = page >= 0 ? GOLD : c[3] >= c[0] ? UP : DOWN; g.lineWidth = Math.max(1.2, Math.min(8, cam.sx * 0.06));
      g.beginPath(); g.moveTo(x, Y(c[1])); g.lineTo(x, Y(Math.max(c[0], c[3]))); g.moveTo(x, Y(Math.min(c[0], c[3]))); g.lineTo(x, Y(c[2])); g.stroke();
      var t = Y(Math.max(c[0], c[3])), h = Math.max(2, Y(Math.min(c[0], c[3])) - t);
      if (page === hole && clear > 0) { g.save(); g.globalCompositeOperation = "destination-out"; g.globalAlpha = 1; g.fillRect(x - w / 2, t, w, h); g.restore(); g.globalAlpha = 1 - clear; g.fillRect(x - w / 2, t, w, h); g.globalAlpha = 1; }
      else g.fillRect(x - w / 2, t, w, h);
    }
    if (words <= 0) return; g.globalAlpha = words * 0.85; g.lineWidth = 1.5;
    AVERAGES.forEach(function (m) { g.strokeStyle = m[1]; g.beginPath(); for (var i = a0; i <= a1; i++) g[i === a0 ? "moveTo" : "lineTo"](X(i), Y(m[0][i])); g.stroke(); });
    g.globalAlpha = words; g.fillStyle = BACK; g.fillRect(edge, 0, 64, H); g.fillRect(0, H - 26, W, 26); g.strokeStyle = LINE; g.lineWidth = 1; g.beginPath(); g.moveTo(edge + 0.5, 0); g.lineTo(edge + 0.5, H - 26); g.moveTo(0, H - 25.5); g.lineTo(W, H - 25.5); g.stroke();
    g.font = "500 12px Inter, sans-serif"; g.textBaseline = "middle"; g.textAlign = "left"; g.fillStyle = QUIET; for (P = Math.ceil(loP / gap) * gap; P < hiP; P += gap) { y = Y(Math.log(P / 100) / 0.012); if (y > 12 && y < H - 40) g.fillText(P.toFixed(2), edge + 8, y); }
    g.textAlign = "center"; for (i = Math.ceil(a0 / 21) * 21; i <= a1; i += 21) if (X(i) < edge - 14) g.fillText("Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ")[i / 21 % 12], X(i), H - 12);
    // names sit in the clear, under the lowest candle nearby
    g.font = "700 21px 'Source Serif 4', Georgia, serif"; g.textAlign = "center"; g.textBaseline = "alphabetic"; g.lineJoin = "round";
    // the candle under the camera is the one being read
    var n = Math.max(0, Math.min(chart.length - 1, Math.round(cam.x))), now = chart[n], up = now[3] >= now[0], col = up ? UP : DOWN, py = Math.round(Y(now[3])) + 0.5; g.strokeStyle = col; g.lineWidth = 1; g.setLineDash([3, 3]); g.beginPath(); g.moveTo(0, py); g.lineTo(edge, py); g.stroke(); g.setLineDash([]);
    PAGES.forEach(function (p) { var wide = g.measureText(p[3]).width / 2; if (X(p[2]) - wide < 8 || X(p[2]) + wide > edge - 8) return; var half = Math.ceil(wide / cam.sx) + 1, low = 1e9, i; for (i = p[2] - half; i <= p[2] + half; i++) low = Math.min(low, chart[i][2], AVERAGES[0][0][i], AVERAGES[1][0][i]); var ly = Math.min(H - 120, Y(low) + 34); g.strokeStyle = GOLD; g.lineWidth = 1; g.beginPath(); g.moveTo(Math.round(X(p[2])) + 0.5, Y(chart[p[2]][2]) + 3); g.lineTo(Math.round(X(p[2])) + 0.5, ly - 20); g.stroke(); g.strokeStyle = BACK; g.lineWidth = 6; g.strokeText(p[3], X(p[2]), ly); g.fillStyle = GOLD; g.fillText(p[3], X(p[2]), ly); });
    g.fillStyle = col; g.fillRect(edge + 1, py - 9, 63, 18); g.fillStyle = BACK; g.textAlign = "left"; g.font = "600 12px Inter, sans-serif"; g.fillText(price(now[3]).toFixed(2), edge + 8, py + 1);
    g.font = "500 12.5px Inter, sans-serif"; g.fillStyle = QUIET; g.fillText("Simulated, daily", 16, 20); g.fillStyle = col; g.fillText((W < 700 ? ["C " + price(now[3]).toFixed(2)] : ["O " + price(now[0]).toFixed(2), "H " + price(now[1]).toFixed(2), "L " + price(now[2]).toFixed(2), "C " + price(now[3]).toFixed(2)]).join("   "), 122, 20); g.globalAlpha = 1;
  }
  function open(k) { var m = mid(k); return { x: m.x, y: m.y, sx: W / 0.62 * 1.04, sy: H / m.h * 1.04 }; }     // the candle fills the screen
  function rest(k) { var m = mid(k); return { x: m.x, y: m.y, sx: Math.max(W / 92, 9), sy: Math.max(15, Math.min(H * 0.027, 24)) }; }
  function zoom(a, b, t) { return { x: mix(a.x, b.x, t), y: mix(a.y, b.y, t), sx: a.sx * Math.pow(b.sx / a.sx, t), sy: a.sy * Math.pow(b.sy / a.sy, t) }; }
  function run(ms, step, end) { var t0 = 0; requestAnimationFrame(function f(now) { if (!cv) return; t0 = t0 || now; var t = Math.min(1, (now - t0) / ms); step(t); if (t < 1) requestAnimationFrame(f); else end(); }); }

  function leave(to, url) {
    if (busy) return; var here = current(), same = PAGES[to][0] === PAGES[home][0]; busy = true; cover(); var a = open(here), b = rest(here), c = rest(to), far = Math.abs(to - here);
    draw(a, here, 1, 0);
    run(430, function (t) { var e = ease(t); draw(zoom(a, b, e), here, 1 - Math.max(0, (e - 0.35) / 0.65), Math.max(0, t * 3 - 2)); }, function () {
      run(420 + Math.min(620, 110 * far), function (t) { var e = ease(t), m = zoom(b, c, e); m.y = mix(b.y, c.y, e); draw(m, -1, 0, t < 0.75 ? 1 : (1 - t) * 4); }, function () {
        if (same) { history.pushState(null, "", url.hash || url.pathname); land(to); setTimeout(function () { reveal(to); }, 40); return; }
        try { sessionStorage.setItem(KEY, JSON.stringify({ to: to, at: Date.now() })); } catch (x) {}
        location.href = url.href; setTimeout(done, 6000);
      });
    });
  }
  function land(k) { var el = section(k); if (el) { el.scrollIntoView({ behavior: "instant", block: "start" }); el.setAttribute("tabindex", "-1"); el.focus({ preventScroll: true }); } else scrollTo({ top: 0, behavior: "instant" }); }
  function hold(e) { e.preventDefault(); }
  function reveal(k) { var a = rest(k), b = open(k); addEventListener("wheel", hold, { passive: false }); setTimeout(function () { removeEventListener("wheel", hold); }, 650); run(480, function (t) { var e = ease(t); draw(zoom(a, b, e), k, Math.min(1, e / 0.55), 0); }, done); }
  function arrive() {
    var s = null; try { s = JSON.parse(sessionStorage.getItem(KEY)); sessionStorage.removeItem(KEY); } catch (x) {}
    if (!s || !PAGES[s.to] || PAGES[s.to][0] !== PAGES[home][0] || Date.now() - s.at > 9000) return;
    window.bkArriving = true; cover(); busy = true; draw(rest(s.to), -1, 0, 0);
    function go() { if (section(s.to)) land(s.to); setTimeout(function () { reveal(s.to); }, 60); }
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", go); else go();
    setTimeout(done, 5000);
  }

  // ---- scrolling: between two places there is a stretch of page where the same slide follows the wheel or finger
  var bridges = [], ORDER = [["", "signalnorth.html"], ["signalnorth.html", "quant.html"], ["quant.html", "case/"]];
  function build() {
    if (innerHeight < 420) return; document.documentElement.classList.add("bridged");
    var from = home, i, el, b; function gap(cls) { var d = document.createElement("div"); d.className = "bridge " + cls; d.setAttribute("aria-hidden", "true"); return d; }
    for (i = 0; i < PAGES.length; i++) if (PAGES[i][0] === PAGES[home][0] && (el = section(i))) { b = gap("within"); el.parentNode === document.body ? document.querySelector("main").appendChild(b) : el.parentNode.insertBefore(b, el); bridges.push({ el: b, from: from, to: i, target: el }); from = i; }
    ORDER.forEach(function (o) { if (o[0] !== PAGES[home][0]) return; b = gap("onward"); document.body.appendChild(b); bridges.push({ el: b, from: from, to: which({ pathname: "/" + o[1], hash: "" }), url: "/" + o[1] }); });
    zone = document.createElement("canvas"); zone.setAttribute("aria-hidden", "true"); zone.style.cssText = "position:fixed;left:0;top:0;width:100vw;height:100vh;height:100lvh;z-index:9998;pointer-events:none;display:none"; document.documentElement.appendChild(zone); zoneCtx = zone.getContext("2d");
    var last = -1, lastP = 0, way = 1, idle = 0, auto = 0, touching = false, queued = 0, ended = 0, wasY = scrollY;
    function span(b) { var y = b.el.getBoundingClientRect().top + scrollY, h = b.el.offsetHeight, a = y - innerHeight, z = b.url ? a + h : b.target.getBoundingClientRect().top + scrollY - (parseFloat(getComputedStyle(b.target).scrollMarginTop) || 0); var t = section(b.from), start = t ? t.getBoundingClientRect().top + scrollY - (parseFloat(getComputedStyle(t).scrollMarginTop) || 0) : 0; return [Math.max(0, a, start), z]; }
    function show(b, p) {
      var d = Math.min(2, devicePixelRatio || 1); W = innerWidth; H = zone.clientHeight || innerHeight; if (zone.style.display === "none") { zone.style.display = "block"; H = zone.clientHeight; }
      if (zone.width !== Math.round(W * d) || zone.height !== Math.round(H * d)) { zone.width = Math.round(W * d); zone.height = Math.round(H * d); } g = zoneCtx; g.setTransform(d, 0, 0, d, 0, 0);
      var A = 0.32, Z = b.url ? 1 : 0.68, e, a = rest(b.from), c = rest(b.to), m;
      if (p < A) { e = ease(p / A); draw(zoom(open(b.from), a, e), b.from, 1 - Math.max(0, (e - 0.35) / 0.65), Math.max(0, p / A * 3 - 2)); }
      else if (p <= Z) { e = ease((p - A) / (Z - A)); m = zoom(a, c, e); m.y = mix(a.y, c.y, e); draw(m, -1, 0, b.url && p > 0.85 ? Math.max(0, (1 - p) / 0.15) : 1); }
      else { e = ease((p - Z) / (1 - Z)); draw(zoom(c, open(b.to), e), b.to, Math.min(1, e / 0.55), Math.max(0, 1 - (p - Z) / (1 - Z) * 3)); }
    }
    // Each page has a wall at its edges. The scroll that reaches it stops there, so the page can be read; the next one goes on.
    var push = 0, spent = -1, pushAt = 0, pushFrom = 0, force = 0, wall = null, through = -1, input = 0, hint = document.createElement("div");
    hint.className = "again-hint"; hint.setAttribute("aria-hidden", "true"); document.body.appendChild(hint);
    function fresh() { push++; pushFrom = Date.now(); }
    function may(i, dir) {      // true for the second push against the same wall
      var key = i + (dir > 0 ? "+" : "-"), now = Date.now(); if (wall && wall.key === key) { if (wall.push !== push && now - wall.at > 300) { rest0(); return true; } return false; }
      wall = { key: key, push: push, at: now, y: scrollY }; hint.textContent = (touching ? "Swipe" : "Scroll") + " again: " + PAGES[dir > 0 ? bridges[i].to : bridges[i].from][3]; hint.classList.toggle("up", dir < 0); hint.classList.add("on"); return false;
    }
    function rest0() { wall = null; hint.classList.remove("on"); }
    function onWheel(e) {
      if (e.ctrlKey || !e.deltaY) return; var now = Date.now(), dy = e.deltaY * (e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? innerHeight : 1), dir = dy > 0 ? 1 : -1, size = Math.abs(dy);
      if (now - pushAt > 170 || (size > force * 1.8 + 24 && now - pushFrom > 400) || (wall && (wall.key.slice(-1) === "+") !== (dir > 0))) fresh(); pushAt = input = now; force = size;
      if (busy) { e.preventDefault(); return; }
      if (auto) { if ((dir > 0) === (way > 0)) { e.preventDefault(); spent = push; return; } take(); return; }
      if (push === spent) { e.preventDefault(); return; }
      if (last >= 0) return;
      for (var i = 0, s, y = scrollY; i < bridges.length; i++) {
        if (dir < 0 && bridges[i].url) continue; s = span(bridges[i]); var at = dir > 0 ? s[0] : s[1];
        if (dir > 0 ? (y <= at + 3 && y + dy > at) : (y >= at - 3 && y + dy < at)) {
          e.preventDefault(); if (Math.abs(y - at) > 1) { scrollTo({ top: at, behavior: "instant" }); wasY = at; }
          if (may(i, dir)) { through = last = i; way = dir; lastP = dir > 0 ? 1 : 0; spent = push; finish(bridges[i], s); } return;
        }
      }
    }
    function look() {
      queued = 0; if (busy) return; var y = scrollY, i, s, p, on = -1; if (y !== wasY) way = y > wasY ? 1 : -1; var jump = Math.abs(y - wasY); wasY = y;
      for (i = 0; i < bridges.length; i++) { s = span(bridges[i]); p = (y - s[0]) / (s[1] - s[0]); if (p > 0.002 && p < (bridges[i].url ? 1.5 : 0.998)) { on = i; break; } }
      if (wall && Math.abs(y - wall.y) > 60 && on < 0) rest0();
      if (on < 0) { if (last >= 0) { zone.style.display = "none"; last = through = -1; } return; }
      var b = bridges[on]; p = Math.min(1, p);
      if (last < 0 && !auto && through !== on && Date.now() - input < 1500 && Date.now() - ended > 2500) { if (!may(on, way)) { y = way > 0 ? s[0] : s[1]; scrollTo({ top: y, behavior: "instant" }); wasY = y; wall.y = y; return; } through = on; }
      // jumping to the very end (the End key, a restored position) must not change the page
      if (b.url && Date.now() - ended < 2500) { scrollTo({ top: s[0], behavior: "instant" }); wasY = s[0]; zone.style.display = "none"; last = -1; return; }
      if (b.url && last !== on && p > 0.6 && jump > (s[1] - s[0]) * 0.6) { scrollTo({ top: s[0], behavior: "instant" }); wasY = s[0]; return; }
      last = on; lastP = p; show(b, p);
      if (b.url && p > 0.985) { onward(b, s[0]); return; }
      clearTimeout(idle); if (!auto && !touching) idle = setTimeout(function () { finish(b, s); }, 90);
    }
    // a small push is enough: when the wheel or finger stops, the slide finishes by itself
    function finish(b, s) {
      if (busy || last < 0) return; var ahead = way > 0 ? lastP > (b.url ? 0.16 : 0.03) : lastP > 0.97, y0 = scrollY, y1 = ahead ? s[1] : s[0], t0 = 0, ms = 260 + 1150 * Math.abs(y1 - y0) / (s[1] - s[0]);
      auto = requestAnimationFrame(function f(now) { if (!auto) return; t0 = t0 || now; var t = Math.min(1, (now - t0) / ms), e = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; scrollTo({ top: t < 1 ? y0 + (y1 - y0) * e : y1, behavior: "instant" }); if (t < 1) auto = requestAnimationFrame(f); else { auto = 0; spent = push; ask(); } });
    }
    function onward(b, y) {
      busy = true; auto = 0; clearTimeout(idle); show(b, 1); try { sessionStorage.setItem(KEY, JSON.stringify({ to: b.to, at: Date.now() })); } catch (x) {}
      scrollTo({ top: y, behavior: "instant" }); wasY = y; location.href = b.url; setTimeout(function () { busy = false; zone.style.display = "none"; }, 6000);
    }
    ask = function () { if (!queued) queued = requestAnimationFrame(look); };
    function take() { if (auto) { cancelAnimationFrame(auto); auto = 0; } }
    addEventListener("scroll", ask, { passive: true }); addEventListener("resize", ask);
    if (window.bkArriving) { spent = 1; push = 1; pushAt = pushFrom = Date.now() + 700; }      // what is left of the push that opened this page
    addEventListener("wheel", onWheel, { passive: false });
    addEventListener("touchmove", function () { input = Date.now(); }, { passive: true });
    addEventListener("touchstart", function () { touching = true; fresh(); input = Date.now(); take(); }, { passive: true }); ["touchend", "touchcancel"].forEach(function (n) { addEventListener(n, function () { touching = false; ask(); }, { passive: true }); });
    addEventListener("keydown", function (e) { take(); if (!e.repeat) fresh(); input = Date.now(); if (e.key === "End") ended = Date.now(); }); addEventListener("pageshow", function (e) { if (e.persisted) { busy = false; zone.style.display = "none"; last = -1; wasY = scrollY; } });
    if (!window.bkArriving && location.hash) { var k = which(location); if (k >= 0 && section(k)) { var to = function () { if (Math.abs(scrollY - moved) < 3 || moved < 0) { land(k); moved = wasY = scrollY; } }, moved = -1; setTimeout(to, 0); addEventListener("load", function () { setTimeout(to, 60); }); } }
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", build); else build();
  arrive();

  function target(e) {
    var a = e.target.closest && e.target.closest("a[href]"); if (!a || a.target === "_blank" || a.hasAttribute("download")) return null;
    var u = new URL(a.href); if (u.origin !== location.origin) return null; var k = which(u); if (a.className === "skip" || k < 0 || (k === current() && PAGES[k][1] !== "contact")) return null; return { k: k, u: u };
  }
  document.addEventListener("click", function (e) { if (e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return; var t = target(e); if (t) { e.preventDefault(); leave(t.k, t.u); } });
  var got = {};
  function ahead(e) { var t = target(e); if (!t || got[t.k] || PAGES[t.k][0] === PAGES[home][0]) return; got[t.k] = 1; var l = document.createElement("link"); l.rel = "prefetch"; l.href = t.u.pathname; document.head.appendChild(l); }
  document.addEventListener("pointerover", ahead); document.addEventListener("focusin", ahead);
  addEventListener("pageshow", function (e) { if (e.persisted) done(); });
})();
