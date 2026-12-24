/* Sogatira Sim 1v1 v1.1 — Cuenta atrás PPV con programador manual (fecha + hora peninsular Europe/Madrid · CET/CEST).
   La conversión a UTC es independiente de la zona horaria del navegador (p. ej. Canarias). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.TCountdown = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const TZ = 'Europe/Madrid';
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const partsFmt = new Intl.DateTimeFormat('en-US', {
    timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23'
  });

  function madridWallParts(utcMs) {
    const p = {};
    partsFmt.formatToParts(new Date(utcMs)).forEach((x) => { if (x.type !== 'literal') p[x.type] = +x.value; });
    return p;
  }

  // Convierte fecha (YYYY-MM-DD) y hora (HH:MM) en Europe/Madrid al instante UTC exacto (ms), respetando CET/CEST.
  function madridToUtcTs(dateStr, timeStr) {
    const dm = String(dateStr || '').trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
    const tm = String(timeStr || '').trim().match(/^(\d{2}):(\d{2})(?::(\d{2}))?$/);
    if (!dm || !tm) return null;
    const y = +dm[1], m = +dm[2], d = +dm[3], H = +tm[1], M = +tm[2], S = +(tm[3] || 0);
    if (m < 1 || m > 12 || d < 1 || d > 31 || H > 23 || M > 59) return null;
    const targetWallUtc = Date.UTC(y, m - 1, d, H, M, S);
    let guess = targetWallUtc - 3600000;
    for (let i = 0; i < 3; i++) {
      const p = madridWallParts(guess);
      const wallAtGuess = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
      const delta = targetWallUtc - wallAtGuess;
      if (delta === 0) break;
      guess += delta;
    }
    return guess;
  }

  function madridZoneLabel(utcMs) {
    const p = madridWallParts(utcMs);
    const wallUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
    const offH = Math.round((wallUtc - utcMs) / 3600000);
    return offH === 2 ? 'CEST (UTC+2)' : 'CET (UTC+1)';
  }

  function madridInputValues(utcMs) {
    const p = madridWallParts(utcMs);
    const pad = (n) => String(n).padStart(2, '0');
    return { date: p.year + '-' + pad(p.month) + '-' + pad(p.day), time: pad(p.hour) + ':' + pad(p.minute) };
  }

  function formatMadrid(ts) {
    try {
      return new Intl.DateTimeFormat('es-ES', {
        timeZone: TZ, weekday: 'short', day: '2-digit', month: 'short',
        hour: '2-digit', minute: '2-digit'
      }).format(new Date(ts)) + ' · hora peninsular ' + madridZoneLabel(ts);
    } catch (_) { return new Date(ts).toLocaleString('es-ES'); }
  }

  function defaultState() {
    return {
      title: 'VELADA PPV · GRAN FINAL DE SOGATIRA 1v1',
      subtitle: 'Campeonato Oficial TWIF · Duelo al límite',
      targetTs: null,
      scheduled: false,
      dateStr: '', timeStr: ''
    };
  }

  // Normaliza estados antiguos (v1.0 guardaba siempre un targetTs automático).
  function normalize(cd) {
    const c = Object.assign(defaultState(), cd || {});
    if (c.scheduled === undefined || (cd && cd.scheduled === undefined)) c.scheduled = !!(cd && typeof cd.targetTs === 'number');
    if (typeof c.targetTs !== 'number' || !isFinite(c.targetTs)) { c.targetTs = null; c.scheduled = false; }
    return c;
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

  function phaseOf(cd, nowMs) {
    const c = normalize(cd);
    if (!c.scheduled) return 'none';
    return parts(c.targetTs, nowMs).live ? 'live' : 'counting';
  }

  // Estructura completa (solo se reconstruye si cambia la fase o el texto, nunca cada segundo).
  function renderBoxHTML(cd, nowMs) {
    const c = normalize(cd);
    const phase = phaseOf(c, nowMs);
    const p = parts(c.targetTs, nowMs);
    const nowVals = madridInputValues(nowMs || Date.now());
    const dateVal = c.dateStr || (c.scheduled ? madridInputValues(c.targetTs).date : nowVals.date);
    const timeVal = c.timeStr || (c.scheduled ? madridInputValues(c.targetTs).time : '21:00');
    let body;
    if (phase === 'none') {
      body = '<div class="ppv-digits ppv-none" id="ppv-status">Sin velada programada — elige fecha y hora peninsular</div>';
    } else if (phase === 'live') {
      body = '<div class="ppv-digits live-now" id="ppv-status">🔴 ¡EN DIRECTO! LA CUERDA ESTÁ EN TENSIÓN</div>';
    } else {
      body = '<div class="ppv-digits" id="ppv-status">' +
        '<div class="ppv-cell"><b id="ppv-d">' + p.d + '</b><span>DÍAS</span></div>' +
        '<div class="ppv-cell"><b id="ppv-h">' + p.h + '</b><span>HORAS</span></div>' +
        '<div class="ppv-cell"><b id="ppv-m">' + p.m + '</b><span>MIN</span></div>' +
        '<div class="ppv-cell"><b id="ppv-s">' + p.s + '</b><span>SEG</span></div>' +
        '</div>';
    }
    return '<div class="ppv-box ' + (phase === 'live' ? 'ppv-live' : '') + (phase === 'none' ? ' ppv-unscheduled' : '') + '" data-phase="' + phase + '">' +
      '<div class="ppv-head">' +
      '<div><div class="ppv-tag">📺 EMISIÓN PPV · EUROPE/MADRID</div><div class="ppv-title" id="ppv-title-txt">' + esc(c.title) + '</div>' +
      '<div class="ppv-sub" id="ppv-sub-txt">' + esc(c.subtitle) + (c.scheduled ? ' · ' + esc(formatMadrid(c.targetTs)) : ' · sin fecha') + '</div></div>' +
      '<div class="ppv-actions"><button type="button" class="btn ghost small" id="btn-ppv-fs">⛶ Pantalla completa</button><button type="button" class="btn ghost small" id="btn-ppv-15m">+15 min</button><button type="button" class="btn primary small" id="btn-ppv-now">🔴 Emitir ya</button><button type="button" class="btn ghost small" id="btn-ppv-clear">✖ Quitar / Sin fecha</button></div>' +
      '</div>' +
      body +
      '<div class="ppv-scheduler">' +
        '<div class="ppv-sched-title">📅 Programar velada manualmente</div>' +
        '<label class="ppv-f ppv-f-title">Título de la velada<input type="text" id="ppv-in-title" maxlength="90" value="' + esc(c.title) + '" placeholder="Ej. Gran Final de Sogatira"></label>' +
        '<label class="ppv-f">Fecha<input type="date" id="ppv-in-date" value="' + esc(dateVal) + '"></label>' +
        '<label class="ppv-f">Hora peninsular (Europe/Madrid)<input type="time" id="ppv-in-time" value="' + esc(timeVal) + '"></label>' +
        '<button type="button" class="btn warn" id="btn-ppv-schedule">📅 Programar</button>' +
        '<div class="ppv-sched-msg" id="ppv-sched-msg"></div>' +
      '</div>' +
      '</div>';
  }

  // Actualización por segundo sin reconstruir el DOM (sin parpadeos ni pérdida de foco en los inputs).
  function tick(container, cd, nowMs) {
    if (!container) return false;
    const box = container.querySelector('.ppv-box');
    const phase = phaseOf(cd, nowMs);
    if (!box || box.dataset.phase !== phase) {
      container.innerHTML = renderBoxHTML(cd, nowMs);
      return true;
    }
    if (phase === 'counting') {
      const p = parts(normalize(cd).targetTs, nowMs);
      const set = (id, v) => { const el = container.querySelector(id); if (el && el.textContent !== v) el.textContent = v; };
      set('#ppv-d', p.d); set('#ppv-h', p.h); set('#ppv-m', p.m); set('#ppv-s', p.s);
    }
    return false;
  }

  return { TZ, defaultState, normalize, formatMadrid, parts, phaseOf, renderBoxHTML, tick, madridToUtcTs, madridZoneLabel, madridInputValues };
});