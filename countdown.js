/* Sogatira Sim 1v1 v1.0 — Cuenta atrás PPV épica en hora peninsular española (Europe/Madrid) con pantalla completa. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.TCountdown = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  function formatMadrid(ts) {
    try {
      return new Intl.DateTimeFormat('es-ES', {
        timeZone: 'Europe/Madrid', weekday: 'short', day: '2-digit', month: 'short',
        hour: '2-digit', minute: '2-digit'
      }).format(new Date(ts)) + ' (hora peninsular)';
    } catch (_) { return new Date(ts).toLocaleString('es-ES'); }
  }

  function defaultState() {
    return {
      title: 'VELADA PPV · GRAN FINAL DE SOGATIRA 1v1',
      subtitle: 'Campeonato Oficial TWIF · Duelo al límite',
      targetTs: Date.now() + 3600 * 1000 * 2,
      active: false
    };
  }

  function parts(targetTs, nowMs) {
    const rem = Math.max(0, (targetTs || 0) - (nowMs || Date.now()));
    const d = Math.floor(rem / 86400000);
    const h = Math.floor((rem % 86400000) / 3600000);
    const m = Math.floor((rem % 3600000) / 60000);
    const s = Math.floor((rem % 60000) / 1000);
    const pad = (n) => String(n).padStart(2, '0');
    return { rem, d: pad(d), h: pad(h), m: pad(m), s: pad(s), live: rem <= 0 };
  }

  function renderBoxHTML(cd, nowMs) {
    const c = Object.assign(defaultState(), cd || {});
    const p = parts(c.targetTs, nowMs);
    return '<div class="ppv-box ' + (p.live ? 'ppv-live' : '') + '">' +
      '<div class="ppv-head">' +
      '<div><div class="ppv-tag">📺 EMISIÓN PPV · EUROPE/MADRID</div><div class="ppv-title">' + String(c.title).replace(/</g, '&lt;') + '</div><div class="ppv-sub">' + String(c.subtitle).replace(/</g, '&lt;') + ' · ' + formatMadrid(c.targetTs) + '</div></div>' +
      '<div class="ppv-actions"><button type="button" class="btn ghost small" id="btn-ppv-fs">⛶ Pantalla completa</button><button type="button" class="btn ghost small" id="btn-ppv-15m">+15 min</button><button type="button" class="btn primary small" id="btn-ppv-now">🔴 Emitir ya</button></div>' +
      '</div>' +
      (p.live
        ? '<div class="ppv-digits live-now">🔴 ¡EN DIRECTO! LA CUERDA ESTÁ EN TENSIÓN</div>'
        : '<div class="ppv-digits">' +
            '<div class="ppv-cell"><b>' + p.d + '</b><span>DÍAS</span></div>' +
            '<div class="ppv-cell"><b>' + p.h + '</b><span>HORAS</span></div>' +
            '<div class="ppv-cell"><b>' + p.m + '</b><span>MIN</span></div>' +
            '<div class="ppv-cell"><b>' + p.s + '</b><span>SEG</span></div>' +
          '</div>') +
      '</div>';
  }

  return { defaultState, formatMadrid, parts, renderBoxHTML };
});