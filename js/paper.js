// marks the section being read in the contents list
(function () {
  // what scrolls sideways can also be reached with the keyboard
  function reach() { [].forEach.call(document.querySelectorAll('.tex .disp, .tex pre'), function (e) { if (e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 2) e.tabIndex = 0; }); }
  addEventListener('load', reach);
  var links = [].slice.call(document.querySelectorAll('.contents a[href^="#"]'));
  var heads = links.map(function (a) { return document.getElementById(a.getAttribute('href').slice(1)); });
  var now = -1, box = document.querySelector('.contents'), waiting = false;
  function mark() {
    waiting = false;
    var k = -1;
    heads.forEach(function (h, i) { if (h && h.getBoundingClientRect().top < innerHeight * 0.3) k = i; });
    if (k === now) return;
    if (links[now]) links[now].removeAttribute('aria-current');
    now = k;
    if (!links[k]) return;
    links[k].setAttribute('aria-current', 'true');
    if (box.scrollHeight > box.clientHeight) box.scrollTop = links[k].offsetTop - box.clientHeight / 2;
  }
  addEventListener('scroll', function () { if (!waiting) { waiting = true; requestAnimationFrame(mark); } }, { passive: true });
  if (matchMedia('(max-width: 1000px)').matches) document.querySelector('.contents details').open = false;
  mark();
})();
