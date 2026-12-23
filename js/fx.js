/* fx.js — screen "juice": floating score text, center banners, color flash, shake.
 *
 * These are pure DOM overlays (not 3D), so they read clearly on a phone over the
 * AR camera feed. Each effect appends a short-lived element driven by a CSS
 * animation and removes itself on animationend — no per-frame JS bookkeeping.
 */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  function onEnd(el, cb) { el.addEventListener('animationend', cb, { once: true }); }

  var FX = {
    // Floating combat text that rises and fades near screen centre (e.g. "+1 ⭐").
    popup: function (text, color) {
      var box = $('popups'); if (!box) return;
      var el = document.createElement('div'); el.className = 'pop';
      el.textContent = text; if (color) el.style.color = color;
      el.style.setProperty('--dx', (Math.random() * 80 - 40).toFixed(0) + 'px');
      box.appendChild(el); onEnd(el, function () { el.remove(); });
    },
    // Big centre announcement with optional subtitle (e.g. "SON TUR!", "VURULDUN!").
    banner: function (text, sub, color) {
      var b = $('banner'); if (!b) return;
      b.innerHTML = '<div class="bg"' + (color ? ' style="color:' + color + '"' : '') + '>' + text + '</div>' +
        (sub ? '<div class="bs">' + sub + '</div>' : '');
      b.classList.remove('show'); void b.offsetWidth; b.classList.add('show');
    },
    // Full-screen colour wash, quick fade (red = hurt, blue = boost).
    flash: function (color) {
      var f = $('fxflash'); if (!f) return;
      f.style.background = color || 'rgba(255,60,60,0.35)';
      f.classList.remove('on'); void f.offsetWidth; f.classList.add('on');
    },
    // Brief camera shake by nudging the a-scene canvas.
    shake: function (power) {
      var s = document.querySelector('a-scene'); if (!s) return;
      s.style.setProperty('--sh', (power || 6) + 'px');
      s.classList.remove('shake'); void s.offsetWidth; s.classList.add('shake');
      clearTimeout(FX._sht); FX._sht = setTimeout(function () { s.classList.remove('shake'); }, 400);
    }
  };
  window.FX = FX;
})();
