/* Quant page: the same live models as the SignalNorth app, on made-up prices, with no server behind them. */
(function () {
  "use strict";
  var D = window.snQuantData, returns = window.snReturns(D.returns), box = document.getElementById("quant"), tabs = document.querySelectorAll(".q-tabs button"), views = {}, values = {}, now = null, frame = 0;
  function copy(x) { return JSON.parse(JSON.stringify(x)); }
  function draw() { frame = 0; views[now].update(values[now], now === "risk" ? returns : null); }
  function soon() { if (!frame) frame = requestAnimationFrame(draw); }
  function open(key) {
    now = key;
    tabs.forEach(function (t) { t.setAttribute("aria-selected", String(t.dataset.key === key)); });
    if (!views[key]) { values[key] = copy(D.example[key]); views[key] = window.snQuantView({ key: key, fields: D.fields[key], example: D.example[key], onInput: soon }); }
    box.replaceChildren(views[key].node); draw();
  }
  tabs.forEach(function (t) { t.addEventListener("click", function () { open(t.dataset.key); history.replaceState(null, "", "#" + t.dataset.key); }); });
  document.getElementById("reset").addEventListener("click", function () { values[now] = copy(D.example[now]); draw(); });
  open(D.example[location.hash.slice(1)] ? location.hash.slice(1) : "hidden");
})();
