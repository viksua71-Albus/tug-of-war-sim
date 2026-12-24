/* Sogatira Sim 1v1 v1.0 — Comparador Radar de 6 ejes y Laboratorio de 100 duelos. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./engine.js'));
  else root.TCompare = factory(root.TEngine);
})(typeof self !== 'undefined' ? self : this, function (ENG) {
  'use strict';

  const AXES = [
    { key: 'grip',   label: 'Agarre',      norm: (p, a) => Math.min(100, (a.gripKg / 120) * 100) },
    { key: 'quads',  label: 'Piernas',     norm: (p, a) => Math.min(100, (a.quadForceKg / 220) * 100) },
    { key: 'back',   label: 'Lumbar',      norm: (p, a) => Math.min(100, (a.lumbarTorque / 185) * 100) },
    { key: 'anchor', label: 'Anclaje/Masa',norm: (p, a) => Math.min(100, (a.anchorMass / 135) * 100) },
    { key: 'stam',   label: 'Resistencia', norm: (p, a) => Math.min(100, (a.staminaCap / 115) * 100) },
    { key: 'exp',    label: 'Experiencia', norm: (p, a) => Math.min(100, p.exp * 10) }
  ];

  function renderRadarSVG(profA, profB) {
    const aA = ENG.anthro(profA), aB = ENG.anthro(profB);
    const cx = 175, cy = 155, R = 104;
    const pt = (idx, pct) => {
      const ang = -Math.PI / 2 + (idx * Math.PI * 2) / AXES.length;
      const r = (Math.max(10, pct) / 100) * R;
      return { x: cx + Math.cos(ang) * r, y: cy + Math.sin(ang) * r };
    };
    let grid = '';
    [25, 50, 75, 100].forEach((lvl) => {
      const pts = AXES.map((_, i) => { const q = pt(i, lvl); return q.x.toFixed(1) + ',' + q.y.toFixed(1); }).join(' ');
      grid += '<polygon points="' + pts + '" fill="none" stroke="#253045" stroke-width="1"/>';
    });
    let spokes = '';
    AXES.forEach((ax, i) => {
      const q = pt(i, 100), lbl = pt(i, 120);
      spokes += '<line x1="' + cx + '" y1="' + cy + '" x2="' + q.x.toFixed(1) + '" y2="' + q.y.toFixed(1) + '" stroke="#253045"/>' +
        '<text x="' + lbl.x.toFixed(1) + '" y="' + (lbl.y + 4).toFixed(1) + '" text-anchor="middle" fill="#cbd5e1" font-size="11" font-weight="700">' + ax.label + '</text>';
    });
    const polyA = AXES.map((ax, i) => { const q = pt(i, ax.norm(profA, aA)); return q.x.toFixed(1) + ',' + q.y.toFixed(1); }).join(' ');
    const polyB = AXES.map((ax, i) => { const q = pt(i, ax.norm(profB, aB)); return q.x.toFixed(1) + ',' + q.y.toFixed(1); }).join(' ');

    return '<svg viewBox="0 0 350 310" class="radar-svg">' + grid + spokes +
      '<polygon points="' + polyA + '" fill="rgba(239,68,68,0.28)" stroke="#ef4444" stroke-width="2.2"/>' +
      '<polygon points="' + polyB + '" fill="rgba(56,189,248,0.28)" stroke="#38bdf8" stroke-width="2.2"/>' +
      '</svg>';
  }

  return { AXES, renderRadarSVG };
});