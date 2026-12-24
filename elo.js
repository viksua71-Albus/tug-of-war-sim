/* Sogatira Sim 1v1 v1.0 — Ranking ELO permanente, cabezas de serie y gráfica SVG de evolución. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.TElo = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const START = 1000, K = 32, SWEEP_MULT = 1.2;
  const normName = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

  function ensure(map, name) {
    if (!map || typeof map !== 'object') return null;
    const nm = String(name || '').trim(), key = normName(nm);
    if (!key) return null;
    if (!map[key]) map[key] = { name: nm, rating: START, peak: START, wins: 0, losses: 0, history: [{ r: START, ts: Date.now() }] };
    else if (nm) map[key].name = nm;
    return map[key];
  }

  function getRating(map, name) {
    const e = map && map[normName(name)];
    return e ? Math.round(e.rating) : START;
  }

  function recordMatch(map, nameA, nameB, winnerIdx, sweep) {
    const a = ensure(map, nameA), b = ensure(map, nameB);
    if (!a || !b) return { deltaA: 0, deltaB: 0 };
    const expA = 1 / (1 + Math.pow(10, (b.rating - a.rating) / 400));
    const expB = 1 - expA;
    const sA = winnerIdx === 0 ? 1 : 0, sB = 1 - sA;
    const k = K * (sweep ? SWEEP_MULT : 1);
    const dA = Math.round(k * (sA - expA));
    const dB = Math.round(k * (sB - expB));
    a.rating = Math.max(600, Math.round(a.rating + dA));
    b.rating = Math.max(600, Math.round(b.rating + dB));
    if (a.rating > a.peak) a.peak = a.rating;
    if (b.rating > b.peak) b.peak = b.rating;
    if (winnerIdx === 0) { a.wins++; b.losses++; } else { b.wins++; a.losses++; }
    const now = Date.now();
    a.history.push({ r: a.rating, ts: now }); if (a.history.length > 40) a.history.shift();
    b.history.push({ r: b.rating, ts: now }); if (b.history.length > 40) b.history.shift();
    return { deltaA: dA, deltaB: dB };
  }

  function sorted(map) {
    return Object.values(map || {}).sort((a, b) => (b.rating - a.rating) || (b.wins - a.wins));
  }

  function renderChartSVG(entry) {
    const h = entry && Array.isArray(entry.history) && entry.history.length ? entry.history : [{ r: START }];
    const W = 340, H = 96;
    const vals = h.map((p) => p.r);
    const minR = Math.min(950, ...vals) - 20;
    const maxR = Math.max(1050, ...vals) + 20;
    const xOf = (i) => 28 + (h.length > 1 ? (i / (h.length - 1)) * (W - 42) : (W - 42) / 2);
    const yOf = (r) => 12 + (1 - (r - minR) / Math.max(1, maxR - minR)) * (H - 26);
    const path = h.map((p, i) => (i === 0 ? 'M' : 'L') + xOf(i).toFixed(1) + ',' + yOf(p.r).toFixed(1)).join(' ');
    return '<svg viewBox="0 0 ' + W + ' ' + H + '" class="elo-svg">' +
      '<rect width="' + W + '" height="' + H + '" rx="8" fill="#0f1522" stroke="#253045"/>' +
      '<line x1="28" y1="' + yOf(START).toFixed(1) + '" x2="' + (W - 14) + '" y2="' + yOf(START).toFixed(1) + '" stroke="#334155" stroke-dasharray="4 4"/>' +
      '<path d="' + path + '" fill="none" stroke="#eab308" stroke-width="2.2"/>' +
      '<text x="6" y="16" fill="#94a3b8" font-size="9">' + Math.round(maxR) + '</text>' +
      '<text x="6" y="' + (H - 10) + '" fill="#94a3b8" font-size="9">' + Math.round(minR) + '</text>' +
      '</svg>';
  }

  return { START, normName, ensure, getRating, recordMatch, sorted, renderChartSVG };
});