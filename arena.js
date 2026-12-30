/* Sogatira Sim 1v1 v1.2 — Escenario SVG proporcionado y telemetría en vivo.
   Proporciones humanas reales con cinemática inversa de 2 huesos (húmero/antebrazo) sin estiramientos,
   inclinación dinámica realista, cuerda tensa con bandera central, líneas de victoria (-4 m / +4 m)
   y cartel superior completamente despejado de las cabezas. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.TArena = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const SKINS = ['#fde4cf', '#f3cfa9', '#dda87d', '#b87d52', '#825132', '#52301d'];
  const HAIRS = ['#18181b', '#3f2718', '#78350f', '#b45309', '#52525b', '#d4d4d8'];
  const SURF_STYLE = {
    indoor: { groundTop: '#5c3a21', groundBot: '#3b2413', label: 'TARIMA INDOOR OFICIAL' },
    grass:  { groundTop: '#166534', groundBot: '#14532d', label: 'CÉSPED OFICIAL TWIF' },
    sand:   { groundTop: '#92400e', groundBot: '#78350f', label: 'TIERRA / ARENA COMPACTA' }
  };
  const TACTIC_BADGE = {
    anchor: { icon: '⚓', text: 'Anclaje' },
    surge:  { icon: '⚡', text: 'Tirón explosivo' },
    grind:  { icon: '🔥', text: 'Desgaste' }
  };

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
  function clamp(x, a, b) { return Math.min(b, Math.max(a, x)); }
  function fmtM(v) { return (v > 0 ? '+' : '') + v.toFixed(2).replace('.', ',') + ' m'; }
  function hash(str) {
    let h = 2166136261;
    const s = String(str || '');
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }

  function solveElbow(sx, sy, hx, hy, L1, L2) {
    const dx = hx - sx, dy = hy - sy;
    const d = clamp(Math.hypot(dx, dy), Math.abs(L1 - L2) + 1, L1 + L2 - 0.5);
    const a = (L1 * L1 - L2 * L2 + d * d) / (2 * d);
    const h = Math.sqrt(Math.max(0, L1 * L1 - a * a));
    const mx = sx + (a * dx) / d, my = sy + (a * dy) / d;
    const e1 = { x: mx + (h * -dy) / d, y: my + (h * dx) / d };
    const e2 = { x: mx - (h * -dy) / d, y: my - (h * dx) / d };
    return e1.y >= e2.y ? e1 : e2;
  }

  function drawAthlete(cfg) {
    const prof = cfg.prof, side = cfg.side, hipX = cfg.hipX, ropeY = cfg.ropeY;
    const leanDeg = cfg.leanDeg, isLosing = cfg.isLosing, isWinner = cfg.isWinner;
    const dir = side === 0 ? 1 : -1;
    const jersey = side === 0 ? '#dc2626' : '#0284c7';
    const jerseyDark = side === 0 ? '#991b1b' : '#0369a1';
    const shorts = side === 0 ? '#450a0a' : '#0c4a6e';
    const accent = side === 0 ? '#fca5a5' : '#7dd3fc';
    const skin = SKINS[clamp(prof && prof.skin != null ? prof.skin : 2, 0, 5)];
    const hair = HAIRS[hash(prof && prof.name ? prof.name : 'a') % HAIRS.length];
    const isFemale = prof && prof.sex === 'F';

    const hScale = clamp(((prof && prof.height ? prof.height : 178) - 178) * 0.0025 + 1.0, 0.93, 1.08);
    const wBulk = clamp(((prof && prof.weight ? prof.weight : 82) - 82) * 0.0035 + 1.0, 0.88, 1.18);
    const groundY = 335;
    const hipY = groundY - 82 * hScale;
    const backLeanRad = clamp((side === 0 ? -leanDeg : leanDeg) * Math.PI / 180, -0.22, 0.52);

    const torsoLen = 52 * hScale;
    const shX = hipX - dir * Math.sin(backLeanRad) * torsoLen;
    const shY = hipY - Math.cos(backLeanRad) * torsoLen;
    const neckX = shX - dir * Math.sin(backLeanRad * 0.85) * 9;
    const neckY = shY - Math.cos(backLeanRad * 0.85) * 9;
    const headX = neckX - dir * Math.sin(backLeanRad * 0.6) * 14;
    const headY = neckY - Math.cos(backLeanRad * 0.6) * 14;

    const frontFootX = hipX + dir * (34 + Math.sin(backLeanRad) * 20);
    const backFootX  = hipX - dir * (22 - Math.sin(backLeanRad) * 8);
    const frontKneeX = hipX + dir * 24;
    const frontKneeY = groundY - 40 * hScale;
    const backKneeX  = hipX - dir * 10;
    const backKneeY  = groundY - 38 * hScale;

    const L1 = 33 * hScale, L2 = 29 * hScale;
    const frontHandX = shX + dir * 35;
    const backHandX  = shX + dir * 18;
    const frontElbow = solveElbow(shX, shY + 2, frontHandX, ropeY, L1, L2);
    const backElbow  = solveElbow(shX - dir * 3, shY + 3, backHandX, ropeY, L1, L2);

    const legW = 13 * wBulk, armW = 9.5 * wBulk, torsoW = (isFemale ? 20 : 24) * wBulk;
    const shadowX = (frontFootX + backFootX) / 2;

    const skidSvg = isLosing ? (
      '<g opacity="0.75">' +
      '<line x1="' + (frontFootX - dir * 8) + '" y1="' + (groundY + 2) + '" x2="' + (frontFootX - dir * 36) + '" y2="' + (groundY + 2) + '" stroke="#fde68a" stroke-width="2.5" stroke-dasharray="5 4"/>' +
      '<line x1="' + (backFootX - dir * 6) + '" y1="' + (groundY + 4) + '" x2="' + (backFootX - dir * 28) + '" y2="' + (groundY + 4) + '" stroke="#fde68a" stroke-width="2" stroke-dasharray="4 4"/>' +
      '<circle cx="' + (frontFootX - dir * 16) + '" cy="' + (groundY - 4) + '" r="3" fill="#f59e0b" opacity="0.6"/>' +
      '<circle cx="' + (frontFootX - dir * 26) + '" cy="' + (groundY - 8) + '" r="2.2" fill="#fbbf24" opacity="0.5"/>' +
      '</g>'
    ) : '';

    const hairSvg = isFemale ? (
      '<path d="M ' + (headX - dir * 11) + ' ' + (headY - 8) + ' Q ' + headX + ' ' + (headY - 19) + ' ' + (headX + dir * 11) + ' ' + (headY - 6) + ' Q ' + (headX - dir * 4) + ' ' + (headY - 10) + ' ' + (headX - dir * 13) + ' ' + (headY + 2) + ' Z" fill="' + hair + '"/>' +
      '<path d="M ' + (headX - dir * 12) + ' ' + (headY - 2) + ' Q ' + (headX - dir * 22) + ' ' + (headY + 4) + ' ' + (headX - dir * 18) + ' ' + (headY + 14) + '" fill="none" stroke="' + hair + '" stroke-width="5.5" stroke-linecap="round"/>'
    ) : (
      '<path d="M ' + (headX - dir * 12) + ' ' + (headY - 5) + ' Q ' + (headX - dir * 2) + ' ' + (headY - 18) + ' ' + (headX + dir * 12) + ' ' + (headY - 6) + ' Q ' + (headX + dir * 4) + ' ' + (headY - 11) + ' ' + (headX - dir * 12) + ' ' + (headY - 5) + ' Z" fill="' + hair + '"/>'
    );

    const winAura = isWinner ? '<circle cx="' + headX + '" cy="' + headY + '" r="22" fill="none" stroke="#eab308" stroke-width="2.5" stroke-dasharray="4 3" opacity="0.9"/>' : '';

    const bSleeveX = shX - dir * 3 + (backElbow.x - (shX - dir * 3)) * 0.42;
    const bSleeveY = shY + 3 + (backElbow.y - (shY + 3)) * 0.42;
    const fSleeveX = shX + dir * 2 + (frontElbow.x - (shX + dir * 2)) * 0.42;
    const fSleeveY = shY + 2 + (frontElbow.y - (shY + 2)) * 0.42;
    const sockX = frontKneeX + (frontFootX - frontKneeX) * 0.55;
    const sockY = frontKneeY + (groundY - 7 - frontKneeY) * 0.55;

    return '<g class="athlete athlete-' + (side === 0 ? 'red' : 'blue') + '">' +
      '<ellipse cx="' + shadowX + '" cy="' + (groundY + 3) + '" rx="44" ry="7" fill="rgba(0,0,0,0.45)"/>' +
      skidSvg +
      '<path d="M ' + (hipX - dir * 3) + ' ' + (hipY + 2) + ' L ' + backKneeX + ' ' + backKneeY + ' L ' + backFootX + ' ' + (groundY - 7) + '" fill="none" stroke="' + shorts + '" stroke-width="' + legW + '" stroke-linecap="round" stroke-linejoin="round"/>' +
      '<path d="M ' + backKneeX + ' ' + backKneeY + ' L ' + backFootX + ' ' + (groundY - 7) + '" fill="none" stroke="' + skin + '" stroke-width="' + (legW * 0.78) + '" stroke-linecap="round"/>' +
      '<path d="M ' + (backFootX - dir * 8) + ' ' + (groundY - 10) + ' L ' + (backFootX + dir * 14) + ' ' + (groundY - 4) + ' L ' + (backFootX + dir * 14) + ' ' + groundY + ' L ' + (backFootX - dir * 10) + ' ' + groundY + ' Z" fill="#1e293b" stroke="#94a3b8" stroke-width="1.2"/>' +
      '<path d="M ' + (shX - dir * 3) + ' ' + (shY + 3) + ' L ' + backElbow.x + ' ' + backElbow.y + ' L ' + backHandX + ' ' + ropeY + '" fill="none" stroke="' + skin + '" stroke-width="' + (armW * 0.92) + '" stroke-linecap="round" stroke-linejoin="round" opacity="0.92"/>' +
      '<line x1="' + (shX - dir * 3) + '" y1="' + (shY + 3) + '" x2="' + bSleeveX + '" y2="' + bSleeveY + '" stroke="' + jerseyDark + '" stroke-width="' + (armW * 1.15) + '" stroke-linecap="round"/>' +
      '<path d="M ' + (hipX - dir * (torsoW * 0.45)) + ' ' + (hipY + 4) + ' L ' + (shX - dir * (torsoW * 0.52)) + ' ' + (shY - 2) + ' L ' + (shX + dir * (torsoW * 0.52)) + ' ' + (shY + 2) + ' L ' + (hipX + dir * (torsoW * 0.45)) + ' ' + (hipY + 2) + ' Z" fill="' + jersey + '" stroke="' + jerseyDark + '" stroke-width="2" stroke-linejoin="round"/>' +
      '<line x1="' + hipX + '" y1="' + hipY + '" x2="' + shX + '" y2="' + (shY + 2) + '" stroke="' + accent + '" stroke-width="3.5" opacity="0.65" stroke-linecap="round"/>' +
      '<path d="M ' + (hipX + dir * 3) + ' ' + (hipY + 2) + ' L ' + frontKneeX + ' ' + frontKneeY + '" fill="none" stroke="' + shorts + '" stroke-width="' + (legW * 1.06) + '" stroke-linecap="round"/>' +
      '<path d="M ' + frontKneeX + ' ' + frontKneeY + ' L ' + frontFootX + ' ' + (groundY - 7) + '" fill="none" stroke="' + skin + '" stroke-width="' + (legW * 0.84) + '" stroke-linecap="round"/>' +
      '<line x1="' + sockX + '" y1="' + sockY + '" x2="' + frontFootX + '" y2="' + (groundY - 7) + '" stroke="#f8fafc" stroke-width="' + (legW * 0.86) + '" stroke-linecap="round"/>' +
      '<path d="M ' + (frontFootX - dir * 8) + ' ' + (groundY - 10) + ' L ' + (frontFootX + dir * 16) + ' ' + (groundY - 4) + ' L ' + (frontFootX + dir * 16) + ' ' + groundY + ' L ' + (frontFootX - dir * 10) + ' ' + groundY + ' Z" fill="#0f172a" stroke="' + accent + '" stroke-width="1.5"/>' +
      '<line x1="' + shX + '" y1="' + shY + '" x2="' + neckX + '" y2="' + neckY + '" stroke="' + skin + '" stroke-width="8.5" stroke-linecap="round"/>' +
      winAura +
      '<circle cx="' + headX + '" cy="' + headY + '" r="13.5" fill="' + skin + '" stroke="rgba(15,23,42,0.35)" stroke-width="1.2"/>' +
      hairSvg +
      '<circle cx="' + (headX + dir * 6) + '" cy="' + (headY - 2) + '" r="1.7" fill="#0f172a"/>' +
      '<line x1="' + (headX + dir * 4) + '" y1="' + (headY + 5) + '" x2="' + (headX + dir * 9) + '" y2="' + (headY + 4.5) + '" stroke="#7f1d1d" stroke-width="1.6" stroke-linecap="round"/>' +
      '<line x1="' + (headX - dir * 11) + '" y1="' + (headY - 6) + '" x2="' + (headX + dir * 11) + '" y2="' + (headY - 6) + '" stroke="' + jersey + '" stroke-width="3.2" stroke-linecap="round"/>' +
      '<path d="M ' + (shX + dir * 2) + ' ' + (shY + 2) + ' L ' + frontElbow.x + ' ' + frontElbow.y + ' L ' + frontHandX + ' ' + ropeY + '" fill="none" stroke="' + skin + '" stroke-width="' + armW + '" stroke-linecap="round" stroke-linejoin="round"/>' +
      '<line x1="' + (shX + dir * 2) + '" y1="' + (shY + 2) + '" x2="' + fSleeveX + '" y2="' + fSleeveY + '" stroke="' + jersey + '" stroke-width="' + (armW * 1.22) + '" stroke-linecap="round"/>' +
      '<circle cx="' + (frontHandX - dir * 5) + '" cy="' + (ropeY - 1) + '" r="4.8" fill="' + jersey + '" stroke="#fff" stroke-width="1"/>' +
      '<circle cx="' + backHandX + '" cy="' + ropeY + '" r="5.5" fill="' + skin + '" stroke="#1e293b" stroke-width="1.3"/>' +
      '<circle cx="' + frontHandX + '" cy="' + ropeY + '" r="5.8" fill="' + skin + '" stroke="#1e293b" stroke-width="1.4"/>' +
      '</g>';
  }


  // Paleta y rasgos compartidos por las poses de pie, tropiezo y caída
  function look(prof, side) {
    return {
      dir: side === 0 ? 1 : -1,
      jersey: side === 0 ? '#dc2626' : '#0284c7',
      jerseyDark: side === 0 ? '#991b1b' : '#0369a1',
      shorts: side === 0 ? '#450a0a' : '#0c4a6e',
      accent: side === 0 ? '#fca5a5' : '#7dd3fc',
      skin: SKINS[clamp(prof && prof.skin != null ? prof.skin : 2, 0, 5)],
      hair: HAIRS[hash(prof && prof.name ? prof.name : 'a') % HAIRS.length],
      isFemale: !!(prof && prof.sex === 'F'),
      hScale: clamp(((prof && prof.height ? prof.height : 178) - 178) * 0.0025 + 1.0, 0.93, 1.08),
      wBulk: clamp(((prof && prof.weight ? prof.weight : 82) - 82) * 0.0035 + 1.0, 0.88, 1.18)
    };
  }

  function hairFor(L, hx, hy, tiltBack) {
    // Pelo simple; en poses bajas se desplaza hacia atrás
    const dir = L.dir;
    if (L.isFemale) {
      return '<path d="M ' + (hx - dir * 11) + ' ' + (hy - 8) + ' Q ' + hx + ' ' + (hy - 19) + ' ' + (hx + dir * 11) + ' ' + (hy - 6) + ' Q ' + (hx - dir * 4) + ' ' + (hy - 10) + ' ' + (hx - dir * 13) + ' ' + (hy + 2) + ' Z" fill="' + L.hair + '"/>' +
        '<path d="M ' + (hx - dir * 12) + ' ' + (hy - 2) + ' Q ' + (hx - dir * 22) + ' ' + (hy + 4 + tiltBack * 4) + ' ' + (hx - dir * 18) + ' ' + (hy + 14) + '" fill="none" stroke="' + L.hair + '" stroke-width="5.5" stroke-linecap="round"/>';
    }
    return '<path d="M ' + (hx - dir * 12) + ' ' + (hy - 5) + ' Q ' + (hx - dir * 2) + ' ' + (hy - 18) + ' ' + (hx + dir * 12) + ' ' + (hy - 6) + ' Q ' + (hx + dir * 4) + ' ' + (hy - 11) + ' ' + (hx - dir * 12) + ' ' + (hy - 5) + ' Z" fill="' + L.hair + '"/>';
  }

  function dustCloud(cx, cy, dir, strong) {
    const n = strong ? 7 : 4;
    let out = '<g class="dust" opacity="' + (strong ? 0.85 : 0.7) + '">';
    for (let i = 0; i < n; i++) {
      const x = cx - dir * (8 + i * (strong ? 13 : 9));
      const y = cy - 3 - (i % 3) * (strong ? 6 : 4) - (strong ? i * 1.5 : 0);
      const r = (strong ? 9 : 5) - i * 0.6;
      out += '<circle cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" r="' + Math.max(2, r).toFixed(1) + '" fill="' + (i % 2 ? '#fde68a' : '#fcd34d') + '" opacity="' + (0.62 - i * 0.06).toFixed(2) + '"/>';
    }
    if (strong) {
      out += '<line x1="' + (cx - dir * 4) + '" y1="' + (cy + 3) + '" x2="' + (cx - dir * 96) + '" y2="' + (cy + 3) + '" stroke="#fef3c7" stroke-width="3" stroke-dasharray="9 5" opacity="0.75"/>';
      out += '<line x1="' + (cx - dir * 10) + '" y1="' + (cy + 7) + '" x2="' + (cx - dir * 80) + '" y2="' + (cy + 7) + '" stroke="#fde68a" stroke-width="2" stroke-dasharray="6 5" opacity="0.6"/>';
    }
    return out + '</g>';
  }

  // TROPIEZO: cadera baja, rodilla trasera apoyada casi en el suelo, torso inclinado hacia delante
  function drawStumbling(cfg) {
    const L = look(cfg.prof, cfg.side);
    const dir = L.dir, hs = L.hScale, wb = L.wBulk;
    const groundY = 335, ropeY = cfg.ropeY;
    const hipX = cfg.hipX;
    const hipY = groundY - 50 * hs;
    const fwd = 0.42; // inclinación hacia delante (hacia el rival)
    const torsoLen = 50 * hs;
    const shX = hipX + dir * Math.sin(fwd) * torsoLen;
    const shY = hipY - Math.cos(fwd) * torsoLen;
    const headX = shX + dir * 12;
    const headY = shY - 15;
    // Pierna delantera flexionada, pie plantado adelantado
    const fKneeX = hipX + dir * 30, fKneeY = groundY - 34 * hs;
    const fFootX = hipX + dir * 40;
    // Pierna trasera: rodilla EN el suelo detrás de la cadera, espinilla tumbada hacia atrás
    const bKneeX = hipX - dir * 16, bKneeY = groundY - 6;
    const bFootX = hipX - dir * 50, bFootY = groundY - 9;
    const legW = 13 * wb, armW = 9.5 * wb, torsoW = (L.isFemale ? 20 : 24) * wb;
    const L1 = 33 * hs, L2 = 29 * hs;
    const fhX = shX + dir * 34, bhX = shX + dir * 18;
    const fe = solveElbow(shX, shY + 2, fhX, ropeY, L1, L2);
    const be = solveElbow(shX - dir * 3, shY + 3, bhX, ropeY, L1, L2);
    const side = cfg.side;
    return '<g class="athlete athlete-' + (side === 0 ? 'red' : 'blue') + ' posture-stumbling" data-posture="stumbling">' +
      '<ellipse cx="' + (hipX - dir * 4) + '" cy="' + (groundY + 3) + '" rx="58" ry="7" fill="rgba(0,0,0,0.45)"/>' +
      dustCloud(bKneeX - dir * 4, groundY, -dir, false) +
      dustCloud(fFootX + dir * 2, groundY, -dir, false) +
      // pierna trasera con rodilla apoyada
      '<path d="M ' + hipX + ' ' + hipY + ' L ' + bKneeX + ' ' + bKneeY + ' L ' + bFootX + ' ' + bFootY + '" fill="none" stroke="' + L.shorts + '" stroke-width="' + legW + '" stroke-linecap="round" stroke-linejoin="round"/>' +
      '<path d="M ' + bKneeX + ' ' + bKneeY + ' L ' + bFootX + ' ' + bFootY + '" fill="none" stroke="' + L.skin + '" stroke-width="' + (legW * 0.72) + '" stroke-linecap="round"/>' +
      '<ellipse cx="' + bKneeX + '" cy="' + (groundY - 3) + '" rx="9" ry="4.5" fill="' + L.skin + '" stroke="#7f1d1d" stroke-width="1"/>' +
      '<path d="M ' + (bFootX - dir * 4) + ' ' + (bFootY - 5) + ' L ' + (bFootX - dir * 12) + ' ' + (bFootY + 6) + ' L ' + (bFootX - dir * 2) + ' ' + (bFootY + 8) + ' Z" fill="#1e293b"/>' +
      // brazo trasero
      '<path d="M ' + (shX - dir * 3) + ' ' + (shY + 3) + ' L ' + be.x + ' ' + be.y + ' L ' + bhX + ' ' + ropeY + '" fill="none" stroke="' + L.skin + '" stroke-width="' + (armW * 0.92) + '" stroke-linecap="round" stroke-linejoin="round" opacity="0.92"/>' +
      // torso
      '<path d="M ' + (hipX - dir * torsoW * 0.45) + ' ' + (hipY + 4) + ' L ' + (shX - dir * torsoW * 0.5) + ' ' + (shY - 2) + ' L ' + (shX + dir * torsoW * 0.5) + ' ' + (shY + 3) + ' L ' + (hipX + dir * torsoW * 0.45) + ' ' + (hipY + 2) + ' Z" fill="' + L.jersey + '" stroke="' + L.jerseyDark + '" stroke-width="2" stroke-linejoin="round"/>' +
      // pierna delantera
      '<path d="M ' + (hipX + dir * 3) + ' ' + (hipY + 2) + ' L ' + fKneeX + ' ' + fKneeY + '" fill="none" stroke="' + L.shorts + '" stroke-width="' + (legW * 1.06) + '" stroke-linecap="round"/>' +
      '<path d="M ' + fKneeX + ' ' + fKneeY + ' L ' + fFootX + ' ' + (groundY - 7) + '" fill="none" stroke="' + L.skin + '" stroke-width="' + (legW * 0.84) + '" stroke-linecap="round"/>' +
      '<path d="M ' + (fFootX - dir * 8) + ' ' + (groundY - 10) + ' L ' + (fFootX + dir * 16) + ' ' + (groundY - 4) + ' L ' + (fFootX + dir * 16) + ' ' + groundY + ' L ' + (fFootX - dir * 10) + ' ' + groundY + ' Z" fill="#0f172a" stroke="' + L.accent + '" stroke-width="1.5"/>' +
      // cuello y cabeza
      '<line x1="' + shX + '" y1="' + shY + '" x2="' + (shX + dir * 6) + '" y2="' + (shY - 7) + '" stroke="' + L.skin + '" stroke-width="8.5" stroke-linecap="round"/>' +
      '<circle cx="' + headX + '" cy="' + headY + '" r="13.5" fill="' + L.skin + '" stroke="rgba(15,23,42,0.35)" stroke-width="1.2"/>' +
      hairFor(L, headX, headY, 0) +
      '<circle cx="' + (headX + dir * 6) + '" cy="' + (headY - 1) + '" r="1.9" fill="#0f172a"/>' +
      '<ellipse cx="' + (headX + dir * 6) + '" cy="' + (headY + 6) + '" rx="2.4" ry="2" fill="#7f1d1d"/>' +
      '<line x1="' + (headX - dir * 11) + '" y1="' + (headY - 6) + '" x2="' + (headX + dir * 11) + '" y2="' + (headY - 6) + '" stroke="' + L.jersey + '" stroke-width="3.2" stroke-linecap="round"/>' +
      // brazo delantero
      '<path d="M ' + (shX + dir * 2) + ' ' + (shY + 2) + ' L ' + fe.x + ' ' + fe.y + ' L ' + fhX + ' ' + ropeY + '" fill="none" stroke="' + L.skin + '" stroke-width="' + armW + '" stroke-linecap="round" stroke-linejoin="round"/>' +
      '<circle cx="' + bhX + '" cy="' + ropeY + '" r="5.5" fill="' + L.skin + '" stroke="#1e293b" stroke-width="1.3"/>' +
      '<circle cx="' + fhX + '" cy="' + ropeY + '" r="5.8" fill="' + L.skin + '" stroke="#1e293b" stroke-width="1.4"/>' +
      '</g>';
  }

  // CAÍDO: sentado en el suelo siendo arrastrado hacia el rival; piernas extendidas hacia delante (hacia el rival),
  // torso reclinado hacia atrás, brazos por encima de la cabeza sujetando la cuerda tensa, marcas de arrastre y polvo.
  function drawFallen(cfg) {
    const L = look(cfg.prof, cfg.side);
    const dir = L.dir, hs = L.hScale, wb = L.wBulk;
    const groundY = 335, ropeY = cfg.ropeY;
    const hipX = cfg.hipX - dir * 4;
    const hipY = groundY - 16;
    const back = 0.62; // reclinado hacia atrás
    const torsoLen = 50 * hs;
    const shX = hipX - dir * Math.sin(back) * torsoLen;
    const shY = hipY - Math.cos(back) * torsoLen;
    const headX = shX - dir * 9;
    const headY = shY - 14;
    // Piernas extendidas hacia el rival, casi a ras de suelo
    const fKneeX = hipX + dir * 38, fKneeY = groundY - 17;
    const fFootX = hipX + dir * 78, fFootY = groundY - 9;
    const bKneeX = hipX + dir * 34, bKneeY = groundY - 11;
    const bFootX = hipX + dir * 72, bFootY = groundY - 5;
    const legW = 13 * wb, armW = 9.5 * wb, torsoW = (L.isFemale ? 20 : 24) * wb;
    const L1 = 33 * hs, L2 = 29 * hs;
    // Manos sobre la cuerda, por encima y algo por delante de los hombros (alcance real del brazo)
    const fhX = shX + dir * 40, bhX = shX + dir * 26;
    const fe = solveElbow(shX + dir * 2, shY - 2, fhX, ropeY + 1, L1, L2);
    const be = solveElbow(shX - dir * 2, shY - 1, bhX, ropeY + 1, L1, L2);
    const side = cfg.side;
    // perpendicular al torso para dar grosor
    const px = Math.cos(back) * torsoW * 0.5, py = -Math.sin(back) * torsoW * 0.5 * dir;
    const torso = 'M ' + (hipX - dir * px) + ' ' + (hipY - py) + ' L ' + (shX - dir * px) + ' ' + (shY - py) +
      ' L ' + (shX + dir * px) + ' ' + (shY + py) + ' L ' + (hipX + dir * px) + ' ' + (hipY + py) + ' Z';
    return '<g class="athlete athlete-' + (side === 0 ? 'red' : 'blue') + ' posture-fallen" data-posture="fallen">' +
      '<ellipse cx="' + (hipX + dir * 8) + '" cy="' + (groundY + 3) + '" rx="88" ry="7" fill="rgba(0,0,0,0.42)"/>' +
      dustCloud(hipX - dir * 14, groundY + 1, -dir, true) +
      // pierna trasera
      '<path d="M ' + hipX + ' ' + (hipY + 3) + ' L ' + bKneeX + ' ' + bKneeY + ' L ' + bFootX + ' ' + bFootY + '" fill="none" stroke="' + L.shorts + '" stroke-width="' + legW + '" stroke-linecap="round" stroke-linejoin="round"/>' +
      '<path d="M ' + bKneeX + ' ' + bKneeY + ' L ' + bFootX + ' ' + bFootY + '" fill="none" stroke="' + L.skin + '" stroke-width="' + (legW * 0.76) + '" stroke-linecap="round"/>' +
      '<path d="M ' + (bFootX - dir * 2) + ' ' + (bFootY - 6) + ' L ' + (bFootX + dir * 15) + ' ' + (bFootY - 9) + ' L ' + (bFootX + dir * 16) + ' ' + (bFootY - 1) + ' L ' + (bFootX - dir * 2) + ' ' + (bFootY + 1) + ' Z" fill="#1e293b" stroke="#94a3b8" stroke-width="1"/>' +
      // brazo trasero
      '<path d="M ' + (shX - dir * 2) + ' ' + (shY - 1) + ' L ' + be.x.toFixed(1) + ' ' + be.y.toFixed(1) + ' L ' + bhX + ' ' + (ropeY + 1) + '" fill="none" stroke="' + L.skin + '" stroke-width="' + (armW * 0.92) + '" stroke-linecap="round" stroke-linejoin="round" opacity="0.92"/>' +
      // cadera/glúteo apoyado en el suelo
      '<ellipse cx="' + (hipX - dir * 4) + '" cy="' + (hipY + 4) + '" rx="' + (torsoW * 0.62) + '" ry="12" fill="' + L.shorts + '"/>' +
      // torso reclinado
      '<path d="' + torso + '" fill="' + L.jersey + '" stroke="' + L.jerseyDark + '" stroke-width="2" stroke-linejoin="round"/>' +
      '<line x1="' + hipX + '" y1="' + hipY + '" x2="' + shX + '" y2="' + shY + '" stroke="' + L.accent + '" stroke-width="3.5" opacity="0.65" stroke-linecap="round"/>' +
      // pierna delantera extendida
      '<path d="M ' + (hipX + dir * 2) + ' ' + hipY + ' L ' + fKneeX + ' ' + fKneeY + '" fill="none" stroke="' + L.shorts + '" stroke-width="' + (legW * 1.06) + '" stroke-linecap="round"/>' +
      '<path d="M ' + fKneeX + ' ' + fKneeY + ' L ' + fFootX + ' ' + fFootY + '" fill="none" stroke="' + L.skin + '" stroke-width="' + (legW * 0.84) + '" stroke-linecap="round"/>' +
      '<line x1="' + (fKneeX + (fFootX - fKneeX) * 0.5) + '" y1="' + (fKneeY + (fFootY - fKneeY) * 0.5) + '" x2="' + fFootX + '" y2="' + fFootY + '" stroke="#f8fafc" stroke-width="' + (legW * 0.8) + '" stroke-linecap="round"/>' +
      '<path d="M ' + (fFootX - dir * 2) + ' ' + (fFootY - 7) + ' L ' + (fFootX + dir * 16) + ' ' + (fFootY - 12) + ' L ' + (fFootX + dir * 18) + ' ' + (fFootY - 3) + ' L ' + (fFootX - dir * 2) + ' ' + (fFootY + 1) + ' Z" fill="#0f172a" stroke="' + L.accent + '" stroke-width="1.4"/>' +
      // cuello y cabeza
      '<line x1="' + shX + '" y1="' + shY + '" x2="' + (shX - dir * 4) + '" y2="' + (shY - 8) + '" stroke="' + L.skin + '" stroke-width="8.5" stroke-linecap="round"/>' +
      '<circle cx="' + headX + '" cy="' + headY + '" r="13.5" fill="' + L.skin + '" stroke="rgba(15,23,42,0.35)" stroke-width="1.2"/>' +
      hairFor(L, headX, headY, 1) +
      '<path d="M ' + (headX + dir * 3) + ' ' + (headY - 3) + ' l ' + (dir * 6) + ' 2.5" stroke="#0f172a" stroke-width="1.8" stroke-linecap="round"/>' +
      '<ellipse cx="' + (headX + dir * 7) + '" cy="' + (headY + 4) + '" rx="2.6" ry="2.2" fill="#7f1d1d"/>' +
      '<line x1="' + (headX - dir * 11) + '" y1="' + (headY - 7) + '" x2="' + (headX + dir * 10) + ' " y2="' + (headY - 5) + '" stroke="' + L.jersey + '" stroke-width="3.2" stroke-linecap="round"/>' +
      // brazo delantero hacia la cuerda
      '<path d="M ' + (shX + dir * 2) + ' ' + (shY - 2) + ' L ' + fe.x.toFixed(1) + ' ' + fe.y.toFixed(1) + ' L ' + fhX + ' ' + (ropeY + 1) + '" fill="none" stroke="' + L.skin + '" stroke-width="' + armW + '" stroke-linecap="round" stroke-linejoin="round"/>' +
      '<circle cx="' + (fhX - dir * 6) + '" cy="' + (ropeY + 2) + '" r="4.6" fill="' + L.jersey + '" stroke="#fff" stroke-width="1"/>' +
      '<circle cx="' + bhX + '" cy="' + (ropeY + 1) + '" r="5.5" fill="' + L.skin + '" stroke="#1e293b" stroke-width="1.3"/>' +
      '<circle cx="' + fhX + '" cy="' + (ropeY + 1) + '" r="5.8" fill="' + L.skin + '" stroke="#1e293b" stroke-width="1.4"/>' +
      '</g>';
  }

  function weatherOverlay(weather, groundY) {
    if (weather === 'rain') {
      let drops = '<g class="weather-rain" opacity="0.45">';
      for (let i = 0; i < 36; i++) {
        const x = (i * 29 + 14) % 990;
        const y = 55 + ((i * 53) % (groundY - 70));
        drops += '<line x1="' + x + '" y1="' + y + '" x2="' + (x - 6) + '" y2="' + (y + 18) + '" stroke="#7dd3fc" stroke-width="1.3" stroke-linecap="round"/>';
      }
      drops += '<rect x="0" y="' + groundY + '" width="1000" height="8" fill="rgba(56,189,248,0.22)"/></g>';
      return drops;
    }
    if (weather === 'mud') {
      return '<g class="weather-mud" data-weather="mud">' +
        '<rect x="0" y="' + groundY + '" width="1000" height="75" fill="rgba(69,26,3,0.68)"/>' +
        '<ellipse cx="220" cy="' + (groundY + 12) + '" rx="95" ry="9" fill="#451a03" opacity="0.85"/>' +
        '<ellipse cx="430" cy="' + (groundY + 18) + '" rx="120" ry="11" fill="#3b1502" opacity="0.82"/>' +
        '<ellipse cx="670" cy="' + (groundY + 14) + '" rx="110" ry="10" fill="#451a03" opacity="0.85"/>' +
        '<ellipse cx="860" cy="' + (groundY + 19) + '" rx="80" ry="8" fill="#3b1502" opacity="0.78"/>' +
        '<circle cx="310" cy="' + (groundY - 2) + '" r="3.5" fill="#78350f"/>' +
        '<circle cx="560" cy="' + (groundY - 3) + '" r="4" fill="#78350f"/>' +
        '<circle cx="745" cy="' + (groundY - 2) + '" r="3" fill="#92400e"/>' +
        '</g>';
    }
    return '';
  }

  function ropeSlipFX(active, side, hipX, ropeY) {
    if (!active) return '';
    const dir = side === 0 ? 1 : -1;
    const hx = hipX + dir * 24;
    const cx = clamp(side === 0 ? hipX - 20 : hipX + 20, 108, 892);
    return '<g class="rope-slip-fx" data-rope-slip="' + side + '">' +
      '<ellipse cx="' + hx + '" cy="' + ropeY + '" rx="24" ry="11" fill="rgba(249,115,22,0.42)"/>' +
      '<line x1="' + (hx - 18) + '" y1="' + (ropeY - 12) + '" x2="' + (hx + 18) + '" y2="' + (ropeY - 6) + '" stroke="#fde047" stroke-width="2.2" stroke-linecap="round"/>' +
      '<line x1="' + (hx - 16) + '" y1="' + (ropeY + 12) + '" x2="' + (hx + 16) + '" y2="' + (ropeY + 6) + '" stroke="#fb923c" stroke-width="2.2" stroke-linecap="round"/>' +
      '<circle cx="' + (hx - 12) + '" cy="' + (ropeY - 16) + '" r="3" fill="#fde047"/>' +
      '<circle cx="' + (hx + 14) + '" cy="' + (ropeY - 14) + '" r="2.5" fill="#fb923c"/>' +
      '<rect x="' + (cx - 102) + '" y="114" width="204" height="24" rx="7" fill="rgba(154,52,18,0.96)" stroke="#fb923c" stroke-width="1.6"/>' +
      '<text x="' + cx + '" y="130.5" text-anchor="middle" fill="#fff7ed" font-size="12" font-weight="900">🔥 ¡RESBALÓN DE CUERDA!</text>' +
      '</g>';
  }

  function postureLabel(kind, side, hipX) {
    if (kind !== 'stumbling' && kind !== 'fallen') return '';
    const fallen = kind === 'fallen';
    const text = fallen ? '💥 ¡AL SUELO! ARRASTRADO' : '⚠️ PIERDE APOYO';
    const w = fallen ? 196 : 136;
    // Colocar la etiqueta hacia el lado exterior del competidor para no cruzar la bandera central
    let cx = side === 0 ? hipX - 40 : hipX + 40;
    cx = clamp(cx, w / 2 + 8, 1000 - w / 2 - 8);
    const y = fallen ? 134 : 150;
    const fill = fallen ? 'rgba(127, 29, 29, 0.96)' : 'rgba(120, 53, 15, 0.95)';
    const stroke = fallen ? '#f87171' : '#fbbf24';
    return '<g class="posture-label"><rect x="' + (cx - w / 2) + '" y="' + y + '" width="' + w + '" height="24" rx="7" fill="' + fill + '" stroke="' + stroke + '" stroke-width="1.6"/>' +
      '<text x="' + cx + '" y="' + (y + 16.5) + '" text-anchor="middle" fill="#fff7ed" font-size="12.5" font-weight="900">' + text + '</text></g>';
  }

  function drawGroundRuts(groundRuts, groundY, surfaceId) {
    if (!groundRuts || !groundRuts.length || surfaceId === 'indoor') return '';
    let out = '<g class="ground-ruts" data-ruts="1">';
    for (let i = 0; i < groundRuts.length; i++) {
      const r = groundRuts[i];
      const d = clamp(Number(r.depth) || 0, 0, 100);
      if (d < 10) continue;
      const cx = (r.side === 0 ? 285 : 715) + (Number(r.pos) || 0) * 38;
      const rx = 18 + (d / 100) * 18;
      const ry = 3.5 + (d / 100) * 4.5;
      const op = (0.35 + (d / 100) * 0.50).toFixed(2);
      out += '<ellipse cx="' + cx.toFixed(1) + '" cy="' + (groundY + 5) + '" rx="' + rx.toFixed(1) + '" ry="' + ry.toFixed(1) + '" fill="#1c1108" opacity="' + op + '"/>' +
        '<ellipse cx="' + (cx - 12).toFixed(1) + '" cy="' + (groundY + 2) + '" rx="' + (rx * 0.42).toFixed(1) + '" ry="' + (ry * 0.65).toFixed(1) + '" fill="#3f2712" opacity="' + op + '"/>' +
        '<ellipse cx="' + (cx + 12).toFixed(1) + '" cy="' + (groundY + 2) + '" rx="' + (rx * 0.42).toFixed(1) + '" ry="' + (ry * 0.65).toFixed(1) + '" fill="#3f2712" opacity="' + op + '"/>' +
        '<path d="M ' + (cx - rx * 0.7).toFixed(1) + ' ' + (groundY + 1) + ' Q ' + cx.toFixed(1) + ' ' + (groundY - 3 - (d / 35)).toFixed(1) + ' ' + (cx + rx * 0.7).toFixed(1) + ' ' + (groundY + 1) + '" fill="none" stroke="#78350f" stroke-width="2" opacity="' + op + '"/>';
    }
    return out + '</g>';
  }

  function uprootLabel(uprooted, side, hipX) {
    if (!uprooted) return '';
    const cx = clamp(hipX, 145, 855);
    const y = 166;
    return '<g class="uproot-badge" data-uproot="' + side + '">' +
      '<rect x="' + (cx - 108) + '" y="' + y + '" width="216" height="22" rx="6" fill="rgba(120,53,15,0.94)" stroke="#f59e0b" stroke-width="1.3"/>' +
      '<text x="' + cx + '" y="' + (y + 15) + '" text-anchor="middle" fill="#fef3c7" font-size="11" font-weight="800">🕳️ ARRANCADO DE LA HUELLA</text></g>';
  }

  function drawRopeGraphic(ropeStart, ropeEnd, ropeY, ropeWhip, whipPhase, braid) {
    if (!ropeWhip) {
      return '<rect x="' + ropeStart + '" y="' + (ropeY - 4.5) + '" width="' + (ropeEnd - ropeStart) + '" height="9" rx="4.5" fill="url(#ropeGrad)" stroke="#78350f" stroke-width="1.4"/>' + braid;
    }
    const sign = (whipPhase % 2 === 0) ? 1 : -1;
    const amp = 11 * sign;
    const span = ropeEnd - ropeStart;
    const x1 = ropeStart + span * 0.25, x2 = ropeStart + span * 0.5, x3 = ropeStart + span * 0.75;
    const d = 'M ' + ropeStart.toFixed(1) + ' ' + ropeY +
      ' Q ' + x1.toFixed(1) + ' ' + (ropeY + amp).toFixed(1) + ', ' + x2.toFixed(1) + ' ' + ropeY +
      ' T ' + ropeEnd.toFixed(1) + ' ' + ropeY;
    const dGlow = 'M ' + ropeStart.toFixed(1) + ' ' + (ropeY - 7) +
      ' Q ' + x1.toFixed(1) + ' ' + (ropeY - 7 + amp * 1.15).toFixed(1) + ', ' + x2.toFixed(1) + ' ' + (ropeY - 7) +
      ' T ' + ropeEnd.toFixed(1) + ' ' + (ropeY - 7);
    const dGlow2 = 'M ' + ropeStart.toFixed(1) + ' ' + (ropeY + 7) +
      ' Q ' + x3.toFixed(1) + ' ' + (ropeY + 7 - amp * 1.15).toFixed(1) + ', ' + ropeEnd.toFixed(1) + ' ' + (ropeY + 7);
    return '<g class="rope-whip-fx" data-rope-whip="1">' +
      '<path d="' + dGlow + '" fill="none" stroke="#fde047" stroke-width="2" stroke-dasharray="8 6" opacity="0.75"/>' +
      '<path d="' + dGlow2 + '" fill="none" stroke="#fb923c" stroke-width="1.8" stroke-dasharray="6 6" opacity="0.65"/>' +
      '<path d="' + d + '" fill="none" stroke="#78350f" stroke-width="11" stroke-linecap="round"/>' +
      '<path d="' + d + '" fill="none" stroke="url(#ropeGrad)" stroke-width="8.2" stroke-linecap="round"/>' +
      '<rect x="395" y="114" width="210" height="22" rx="6" fill="rgba(180,83,9,0.95)" stroke="#fde047" stroke-width="1.5"/>' +
      '<text x="500" y="129" text-anchor="middle" fill="#fffbeb" font-size="12" font-weight="900">〰️ LATIGAZO DE CUERDA</text>' +
      '</g>';
  }

  function v14EventBadges(side, hipX, ropeLock, scramble, cramp) {
    const cx = clamp(hipX, 145, 855);
    let out = '';
    let y = 172;
    if (ropeLock) {
      out += '<g class="ropelock-badge" data-rope-lock="' + side + '">' +
        '<rect x="' + (cx - 106) + '" y="' + y + '" width="212" height="22" rx="6" fill="rgba(127,29,29,0.95)" stroke="#facc15" stroke-width="1.4"/>' +
        '<text x="' + cx + '" y="' + (y + 15) + '" text-anchor="middle" fill="#fef08a" font-size="11" font-weight="900">🪢 BLOQUEO DE CUERDA</text></g>';
      y += 26;
    }
    if (scramble === 'ok') {
      out += '<g class="scramble-badge" data-scramble="' + side + '">' +
        '<rect x="' + (cx - 94) + '" y="' + y + '" width="188" height="22" rx="6" fill="rgba(20,83,45,0.95)" stroke="#4ade80" stroke-width="1.4"/>' +
        '<text x="' + cx + '" y="' + (y + 15) + '" text-anchor="middle" fill="#dcfce7" font-size="11" font-weight="900">🔄 ¡REINCORPORACIÓN!</text></g>';
      y += 26;
    }
    if (cramp) {
      const cTxt = cramp === 'quads' ? '⚡ CALAMBRE CUÁDRICEPS' : '⚡ TIRÓN ESPALDA BAJA';
      out += '<g class="cramp-badge" data-cramp="' + side + '">' +
        '<rect x="' + (cx - 108) + '" y="' + y + '" width="216" height="22" rx="6" fill="rgba(153,27,27,0.96)" stroke="#fb923c" stroke-width="1.5"/>' +
        '<text x="' + cx + '" y="' + (y + 15) + '" text-anchor="middle" fill="#fff7ed" font-size="11" font-weight="900">' + cTxt + '</text></g>';
    }
    return out;
  }

  function coachBadge(side, order) {
    if (!order) return '';
    const x = side === 0 ? 18 : 736;
    const good = order.good !== false;
    const bg = good ? (side === 0 ? 'rgba(127,29,29,0.95)' : 'rgba(12,74,110,0.95)') : 'rgba(120,53,15,0.96)';
    const bd = good ? (side === 0 ? '#f87171' : '#38bdf8') : '#fbbf24';
    const lbl = (good ? '' : '⚠️ ') + (order.label || '🗣️ ORDEN');
    return '<g class="coach-badge" data-coach-' + (side === 0 ? 'a' : 'b') + '="' + esc(order.id || 'call') + '">' +
      '<rect x="' + x + '" y="118" width="246" height="24" rx="7" fill="' + bg + '" stroke="' + bd + '" stroke-width="1.3"/>' +
      '<text x="' + (x + 123) + '" y="134" text-anchor="middle" fill="#fefce8" font-size="11" font-weight="800">' + esc(lbl.slice(0, 32)) + '</text></g>';
  }

  function drawTeamLine(members, side, frontX, spacing, scale, ropeY, leanDeg, isLosing, isWinner, tactic, forceKgf) {
    if (!members || !members.length) return '';
    const n = members.length;
    let out = '<g class="team-line" data-team-side="' + side + '" data-team-size="' + n + '">';
    const gripPts = [];
    for (let i = n - 1; i >= 0; i--) {
      const m = members[i];
      const isAnchor = i === n - 1;
      const hx = side === 0 ? clamp(frontX - i * spacing, 38, 465) : clamp(frontX + i * spacing, 535, 962);
      const hCm = m.height || 180;
      const hRel = clamp((hCm - 180) * 0.48, -14, 14);
      const mScale = scale * clamp(1 + (hCm - 180) * 0.0048, 0.88, 1.12);
      const gripY = ropeY - hRel;
      gripPts.push({ x: hx, y: gripY });
      const cfg = {
        prof: { name: m.name, height: hCm, weight: m.weight || 85, skin: m.skin != null ? m.skin : (i % 4), sex: m.sex || 'M' },
        side, hipX: hx, ropeY: gripY,
        leanDeg: m.posture === 'fallen' ? (side === 0 ? -64 : 64) : (m.posture === 'stumbling' ? (side === 0 ? -38 : 38) : leanDeg),
        isLosing, isWinner, tactic, forceKgf: forceKgf / n
      };
      // Escalar limpiamente alrededor de (hx, 335) según altura real para mantener pies en el suelo y reflejar altura de agarre
      out += '<g data-puller-h="' + Math.round(hCm) + '" transform="translate(' + hx.toFixed(1) + ',335) scale(' + mScale.toFixed(3) + ') translate(' + (-hx).toFixed(1) + ',-335)">' +
        pickPose(m.posture || 'standing', cfg) + '</g>';
      // Cuerda por el hombro y distintivo ⚓ para el Ancla oficial TWIF
      if (isAnchor) {
        const ax = side === 0 ? hx - 8 : hx + 8;
        const ay = gripY - 22 * mScale;
        out += '<path d="M ' + (side === 0 ? hx + 10 : hx - 10).toFixed(1) + ' ' + gripY.toFixed(1) + ' Q ' + ax.toFixed(1) + ' ' + (ay + 12).toFixed(1) + ' ' + (side === 0 ? hx - 14 : hx + 14).toFixed(1) + ' ' + (gripY + 6).toFixed(1) + '" fill="none" stroke="#f59e0b" stroke-width="4" stroke-linecap="round" opacity="0.9"/>' +
          '<g class="anchor-tag" data-anchor="' + side + '"><rect x="' + (hx - 14).toFixed(1) + '" y="' + (gripY - 96 * mScale - 18).toFixed(1) + '" width="28" height="17" rx="5" fill="rgba(120,53,15,0.95)" stroke="#facc15" stroke-width="1.2"/>' +
          '<text x="' + hx.toFixed(1) + '" y="' + (gripY - 96 * mScale - 6).toFixed(1) + '" text-anchor="middle" fill="#fef08a" font-size="10.5" font-weight="900">⚓</text></g>';
      }
      // Marcador individual de calambre o caída en el bloque
      if (m.cramp) {
        out += '<text x="' + hx.toFixed(1) + '" y="' + (gripY - 75 * mScale).toFixed(1) + '" text-anchor="middle" fill="#fb923c" font-size="13" font-weight="900">⚡</text>';
      } else if (m.posture === 'fallen') {
        out += '<text x="' + hx.toFixed(1) + '" y="' + (gripY - 30 * mScale).toFixed(1) + '" text-anchor="middle" fill="#f87171" font-size="12" font-weight="900">💥</text>';
      }
    }
    if (gripPts.length >= 2) {
      const poly = gripPts.map((p) => p.x.toFixed(1) + ',' + p.y.toFixed(1)).join(' ');
      out += '<polyline data-rope-align="' + side + '" points="' + poly + '" fill="none" stroke="#fde047" stroke-width="2" stroke-dasharray="4 4" opacity="0.52"/>';
    }
    return out + '</g>';
  }

  function pickPose(posture, cfg) {
    if (posture === 'fallen') return drawFallen(cfg);
    if (posture === 'stumbling') return drawStumbling(cfg);
    return drawAthlete(cfg);
  }

  function renderArenaSVG(state) {
    const s = state || {};
    const profA = s.profA || { name: 'Rojo', height: 180, weight: 85, skin: 2, sex: 'M' };
    const profB = s.profB || { name: 'Azul', height: 180, weight: 85, skin: 2, sex: 'M' };
    const pos = clamp(Number(s.pos) || 0, -4, 4);
    const fA = Number(s.fA) || 0, fB = Number(s.fB) || 0;
    const leanA = s.leanA != null ? Number(s.leanA) : -16;
    const leanB = s.leanB != null ? Number(s.leanB) : 16;
    const tacA = s.tacA || 'anchor', tacB = s.tacB || 'anchor';
    const surface = SURF_STYLE[s.surface] || SURF_STYLE.grass;
    const winner = s.winner != null ? s.winner : null;
    const postureA = s.postureA || 'standing', postureB = s.postureB || 'standing';
    const weather = s.weather || 'dry';
    const startPhase = s.startPhase || null;
    const reviewActive = !!s.reviewActive;
    const reviewReason = s.reviewReason || '';
    const replaySpeed = s.replaySpeed || null;
    const ropeSlipA = !!s.ropeSlipA, ropeSlipB = !!s.ropeSlipB;
    const groundRuts = Array.isArray(s.groundRuts) ? s.groundRuts : [];
    const uprootedA = !!s.uprootedA, uprootedB = !!s.uprootedB;
    const ropeWhip = !!s.ropeWhip, whipPhase = Number(s.whipPhase) || 0;
    const lacticZone = !!s.lacticZone;
    const countdown15 = s.countdown15 != null ? Number(s.countdown15) : null;
    const bodyAngleA = s.bodyAngleA != null ? Math.round(Number(s.bodyAngleA)) : 38;
    const bodyAngleB = s.bodyAngleB != null ? Math.round(Number(s.bodyAngleB)) : 38;
    const cadenceA = s.cadenceA || null, cadenceB = s.cadenceB || null;
    const ropeLockA = !!s.ropeLockA, ropeLockB = !!s.ropeLockB;
    const scrambleA = s.scrambleA || null, scrambleB = s.scrambleB || null;
    const crampA = s.crampA || null, crampB = s.crampB || null;
    const teamMode = !!s.teamMode;
    const membersA = Array.isArray(s.membersA) ? s.membersA : [];
    const membersB = Array.isArray(s.membersB) ? s.membersB : [];
    const syncA = s.syncA != null ? Math.round(Number(s.syncA)) : null;
    const syncB = s.syncB != null ? Math.round(Number(s.syncB)) : null;
    const teamWeightA = s.teamWeightA || null, teamWeightB = s.teamWeightB || null;
    const ropeType = s.ropeType || 'natural';
    const coachOrderA = s.coachOrderA || null, coachOrderB = s.coachOrderB || null;
    const alignmentA = s.alignmentA != null ? Math.round(Number(s.alignmentA)) : null;
    const alignmentB = s.alignmentB != null ? Math.round(Number(s.alignmentB)) : null;

    const groundY = 335, ropeY = 248;
    const flagX = 500 + pos * 80;
    const hipAX = 285 + pos * 38;
    const hipBX = 715 + pos * 38;
    const redGlow = clamp(-pos / 4.0, 0, 1);
    const blueGlow = clamp(pos / 4.0, 0, 1);

    let bannerBg = 'rgba(15, 23, 42, 0.92)', bannerBorder = '#475569';
    let bannerText = '⚖️ CENTRO · CUERDA EQUILIBRADA (' + fmtM(pos) + ')';
    if (reviewActive) {
      bannerBg = 'rgba(120, 53, 15, 0.97)'; bannerBorder = '#facc15';
      bannerText = '📺 REVISIÓN ARBITRAL EN CURSO · SIN VEREDICTO';
    } else if (startPhase === 'grip') {
      bannerBg = 'rgba(30, 41, 59, 0.95)'; bannerBorder = '#eab308';
      bannerText = '✊ PROTOCOLO ARBITRAL · ¡COJAN CUERDA!';
    } else if (startPhase === 'tension') {
      bannerBg = 'rgba(133, 77, 14, 0.95)'; bannerBorder = '#facc15';
      bannerText = '⚡ PROTOCOLO ARBITRAL · ¡TENSEN LA CUERDA!';
    } else if (startPhase === 'false_start') {
      bannerBg = 'rgba(153, 27, 27, 0.96)'; bannerBorder = '#fbbf24';
      bannerText = '🚨 ¡SALIDA EN FALSO! · AVISO TWIF · SE REINICIA';
    } else if (startPhase === 'go') {
      bannerBg = 'rgba(20, 83, 45, 0.95)'; bannerBorder = '#4ade80';
      bannerText = '🟢 ¡TIREN! · SALIDA OFICIAL';
    } else if (winner === 0) {
      bannerBg = 'rgba(153, 27, 27, 0.95)'; bannerBorder = '#f87171';
      bannerText = '🏆 ¡VICTORIA! ' + profA.name.toUpperCase() + ' CRUZA LOS 4,0 m';
    } else if (winner === 1) {
      bannerBg = 'rgba(3, 105, 161, 0.95)'; bannerBorder = '#38bdf8';
      bannerText = '🏆 ¡VICTORIA! ' + profB.name.toUpperCase() + ' CRUZA LOS 4,0 m';
    } else if (pos <= -0.15) {
      const pct = Math.min(99, Math.round((-pos / 4.0) * 100));
      bannerBg = 'rgba(127, 29, 29, 0.92)'; bannerBorder = '#ef4444';
      bannerText = '◀◀ 🔴 ' + profA.name.toUpperCase() + ' ARRASTRA · ' + fmtM(pos) + ' (' + pct + '%)';
    } else if (pos >= 0.15) {
      const pct = Math.min(99, Math.round((pos / 4.0) * 100));
      bannerBg = 'rgba(12, 74, 110, 0.92)'; bannerBorder = '#38bdf8';
      bannerText = '🔵 ' + profB.name.toUpperCase() + ' ARRASTRA · ' + fmtM(pos) + ' (' + pct + '%) ▶▶';
    }

    const tSize = teamMode ? Math.max(membersA.length, membersB.length, 2) : 1;
    const tScale = tSize >= 8 ? 0.64 : (tSize >= 4 ? 0.78 : 0.88);
    const tSpace = tSize >= 8 ? 36 : (tSize >= 4 ? 54 : 68);
    const tFrontA = 350 + pos * 24;
    const tFrontB = 650 + pos * 24;
    const ropeStart = teamMode ? Math.max(20, tFrontA - (tSize - 1) * tSpace - 22) : Math.max(24, hipAX - 60);
    const ropeEnd = teamMode ? Math.min(980, tFrontB + (tSize - 1) * tSpace + 22) : Math.min(976, hipBX + 60);
    let braid = '';
    for (let rx = ropeStart + 8; rx < ropeEnd - 8; rx += 14) {
      braid += '<line x1="' + rx + '" y1="' + (ropeY - 4) + '" x2="' + (rx + 6) + '" y2="' + (ropeY + 4) + '" stroke="#78350f" stroke-width="1.8" opacity="0.72"/>';
    }
    const tension = (fA + fB) > 150 ? (
      '<line x1="' + (flagX - 65) + '" y1="' + (ropeY - 8) + '" x2="' + (flagX + 65) + '" y2="' + (ropeY - 8) + '" stroke="#fde047" stroke-width="1.2" stroke-dasharray="6 8" opacity="0.45"/>' +
      '<line x1="' + (flagX - 65) + '" y1="' + (ropeY + 8) + '" x2="' + (flagX + 65) + '" y2="' + (ropeY + 8) + '" stroke="#fde047" stroke-width="1.2" stroke-dasharray="6 8" opacity="0.45"/>'
    ) : '';

    let ticks = '';
    for (let m = -4; m <= 4; m++) {
      const tx = 500 + m * 80, isWin = Math.abs(m) === 4, isMid = m === 0;
      ticks += '<line x1="' + tx + '" y1="' + groundY + '" x2="' + tx + '" y2="' + (groundY + (isWin || isMid ? 16 : 9)) + '" stroke="' + (isWin ? (m < 0 ? '#ef4444' : '#38bdf8') : '#e2e8f0') + '" stroke-width="' + (isWin || isMid ? 2.5 : 1.4) + '" opacity="' + (isWin || isMid ? 0.95 : 0.55) + '"/>';
      if (!isWin && !isMid) ticks += '<text x="' + tx + '" y="' + (groundY + 24) + '" text-anchor="middle" fill="#cbd5e1" font-size="10" font-weight="600" opacity="0.75">' + (m > 0 ? '+' + m : m) + ' m</text>';
    }

    const tbA = TACTIC_BADGE[tacA] || TACTIC_BADGE.anchor;
    const tbB = TACTIC_BADGE[tacB] || TACTIC_BADGE.anchor;

    return '<svg viewBox="0 0 1000 410" class="arena-svg" role="img" aria-label="Escenario de Sogatira 1v1">' +
      '<defs>' +
      '<linearGradient id="skyGrad" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#0b1120"/><stop offset="70%" stop-color="#111a2e"/><stop offset="100%" stop-color="#172033"/></linearGradient>' +
      '<linearGradient id="groundGrad" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="' + surface.groundTop + '"/><stop offset="100%" stop-color="' + surface.groundBot + '"/></linearGradient>' +
      (ropeType === 'synthetic' ? '<linearGradient id="ropeGrad" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#93c5fd"/><stop offset="50%" stop-color="#64748b"/><stop offset="100%" stop-color="#334155"/></linearGradient>' : '<linearGradient id="ropeGrad" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#f59e0b"/><stop offset="50%" stop-color="#d97706"/><stop offset="100%" stop-color="#92400e"/></linearGradient>') +
      '</defs>' +
      '<rect x="0" y="0" width="1000" height="' + groundY + '" fill="url(#skyGrad)"/>' +
      '<ellipse cx="220" cy="70" rx="180" ry="60" fill="rgba(239,68,68,0.06)"/>' +
      '<ellipse cx="780" cy="70" rx="180" ry="60" fill="rgba(56,189,248,0.06)"/>' +
      ((reviewActive || countdown15 != null) ? '' : '<text x="500" y="76" text-anchor="middle" fill="#94a3b8" font-size="10.5" font-weight="700" letter-spacing="2.0">' + surface.label + (weather === 'mud' ? ' · 🟤 BARRO INTENSO' : (weather === 'rain' ? ' · 🌧️ LLUVIA / MOJADO' : '')) + (ropeType === 'synthetic' ? ' · 🧵 SINTÉTICA' : ' · 🪢 FIBRA NATURAL') + '</text>') +
      '<rect x="0" y="' + groundY + '" width="1000" height="' + (410 - groundY) + '" fill="url(#groundGrad)"/>' +
      weatherOverlay(weather, groundY) +
      drawGroundRuts(groundRuts, groundY, s.surface || 'grass') +
      '<rect x="0" y="' + groundY + '" width="1000" height="4" fill="rgba(255,255,255,0.18)"/>' +
      '<rect x="0" y="' + groundY + '" width="180" height="44" fill="rgba(239,68,68,' + (0.14 + redGlow * 0.45).toFixed(2) + ')"/>' +
      '<rect x="820" y="' + groundY + '" width="180" height="44" fill="rgba(56,189,248,' + (0.14 + blueGlow * 0.45).toFixed(2) + ')"/>' +
      '<line x1="180" y1="88" x2="180" y2="' + (groundY + 34) + '" stroke="#ef4444" stroke-width="' + (2 + redGlow * 3.5) + '" stroke-dasharray="' + (redGlow > 0.85 ? 'none' : '8 6') + '" opacity="' + (0.45 + redGlow * 0.55).toFixed(2) + '"/>' +
      '<line x1="500" y1="88" x2="500" y2="' + (groundY + 34) + '" stroke="#e2e8f0" stroke-width="2" stroke-dasharray="6 6" opacity="0.45"/>' +
      '<line x1="820" y1="88" x2="820" y2="' + (groundY + 34) + '" stroke="#38bdf8" stroke-width="' + (2 + blueGlow * 3.5) + '" stroke-dasharray="' + (blueGlow > 0.85 ? 'none' : '8 6') + '" opacity="' + (0.45 + blueGlow * 0.55).toFixed(2) + '"/>' +
      '<rect x="86" y="88" width="188" height="22" rx="6" fill="rgba(127,29,29,' + (0.65 + redGlow * 0.35).toFixed(2) + ')" stroke="#ef4444" stroke-width="1"/>' +
      '<text x="180" y="103" text-anchor="middle" fill="#fecaca" font-size="11" font-weight="800">-4,0 m · GANA ROJO</text>' +
      '<rect x="444" y="88" width="112" height="22" rx="6" fill="rgba(15,23,42,0.8)" stroke="#475569" stroke-width="1"/>' +
      '<text x="500" y="103" text-anchor="middle" fill="#cbd5e1" font-size="11" font-weight="700">0,0 m · CENTRO</text>' +
      '<rect x="726" y="88" width="188" height="22" rx="6" fill="rgba(12,74,110,' + (0.65 + blueGlow * 0.35).toFixed(2) + ')" stroke="#38bdf8" stroke-width="1"/>' +
      '<text x="820" y="103" text-anchor="middle" fill="#bae6fd" font-size="11" font-weight="800">+4,0 m · GANA AZUL</text>' +
      ticks + tension +
      drawRopeGraphic(ropeStart, ropeEnd, ropeY, ropeWhip, whipPhase, braid) +
      '<g class="center-flag">' +
      '<line x1="' + flagX + '" y1="' + (ropeY - 26) + '" x2="' + flagX + '" y2="' + (ropeY + 38) + '" stroke="#fde047" stroke-width="2" opacity="0.85"/>' +
      '<rect x="' + (flagX - 5) + '" y="' + (ropeY - 6) + '" width="10" height="12" rx="2" fill="#eab308" stroke="#78350f" stroke-width="1.2"/>' +
      '<polygon points="' + flagX + ',' + (ropeY + 6) + ' ' + (flagX - 14) + ',' + (ropeY + 42) + ' ' + flagX + ',' + (ropeY + 33) + ' ' + (flagX + 14) + ',' + (ropeY + 42) + '" fill="#ef4444" stroke="#fde047" stroke-width="2"/>' +
      '<rect x="' + (flagX - 36) + '" y="' + (ropeY - 44) + '" width="72" height="20" rx="6" fill="rgba(15,23,42,0.92)" stroke="#eab308" stroke-width="1.3"/>' +
      '<text x="' + flagX + '" y="' + (ropeY - 30) + '" text-anchor="middle" fill="#fde047" font-size="11.5" font-weight="800">' + fmtM(pos) + '</text>' +
      '</g>' +
      (teamMode
        ? (drawTeamLine(membersA, 0, tFrontA, tSpace, tScale, ropeY, leanA, pos > 0.65 && winner !== 0, winner === 0, tacA, fA) +
           drawTeamLine(membersB, 1, tFrontB, tSpace, tScale, ropeY, leanB, pos < -0.65 && winner !== 1, winner === 1, tacB, fB))
        : (pickPose(postureA, { prof: profA, side: 0, hipX: hipAX, ropeY, leanDeg: leanA, isLosing: pos > 0.65 && winner !== 0, isWinner: winner === 0, tactic: tacA, forceKgf: fA }) +
           pickPose(postureB, { prof: profB, side: 1, hipX: hipBX, ropeY, leanDeg: leanB, isLosing: pos < -0.65 && winner !== 1, isWinner: winner === 1, tactic: tacB, forceKgf: fB }))) +
      postureLabel(postureA, 0, hipAX) + postureLabel(postureB, 1, hipBX) +
      ropeSlipFX(ropeSlipA, 0, hipAX, ropeY) + ropeSlipFX(ropeSlipB, 1, hipBX, ropeY) +
      uprootLabel(uprootedA, 0, hipAX) + uprootLabel(uprootedB, 1, hipBX) +
      v14EventBadges(0, hipAX, ropeLockA, scrambleA, crampA) + v14EventBadges(1, hipBX, ropeLockB, scrambleB, crampB) +
      (teamMode ? (coachBadge(0, coachOrderA) + coachBadge(1, coachOrderB)) : '') +
      (lacticZone ? '<g class="lactic-badge" data-lactic="1"><rect x="822" y="14" width="164" height="32" rx="8" fill="rgba(153,27,27,0.95)" stroke="#fbbf24" stroke-width="1.6"/><text x="904" y="34.5" text-anchor="middle" fill="#fef3c7" font-size="12.5" font-weight="900">🔥 ZONA LÁCTICA</text></g>' : '') +
      (countdown15 != null && !reviewActive ? '<g class="timelimit-cd" data-timelimit-cd="1"><rect x="275" y="54" width="450" height="22" rx="6" fill="rgba(127,29,29,0.94)" stroke="#facc15" stroke-width="1.3"/><text x="500" y="69" text-anchor="middle" fill="#fef08a" font-size="11.5" font-weight="900">⏱️ ÚLTIMOS ' + countdown15 + ' s · DESEMPATE POR METROS</text></g>' : '') +
      (reviewActive ? '<g class="review-overlay" data-review="1"><rect x="' + (flagX - 48) + '" y="' + (ropeY - 56) + '" width="96" height="108" rx="10" fill="none" stroke="#facc15" stroke-width="2.4" stroke-dasharray="7 4"/>' + (reviewReason ? '<rect x="280" y="54" width="440" height="22" rx="6" fill="rgba(15,23,42,0.92)" stroke="#eab308" stroke-width="1"/><text x="500" y="69" text-anchor="middle" fill="#fde047" font-size="11" font-weight="700">' + esc(reviewReason) + '</text>' : '') + '</g>' : '') +
      (replaySpeed ? '<g class="replay-badge" data-replay="' + replaySpeed + '"><rect x="14" y="14" width="160" height="32" rx="8" fill="rgba(185,28,28,0.95)" stroke="#fca5a5" stroke-width="1.6"/><text x="94" y="34.5" text-anchor="middle" fill="#fff" font-size="13" font-weight="900">🔴 REPLAY ' + String(replaySpeed).replace('.', ',') + '×</text></g>' : '') +
      '<rect x="190" y="10" width="620" height="40" rx="10" fill="' + bannerBg + '" stroke="' + bannerBorder + '" stroke-width="1.8"/>' +
      '<text x="500" y="35" text-anchor="middle" fill="#f8fafc" font-size="15.5" font-weight="800" letter-spacing="0.3">' + esc(bannerText) + '</text>' +
      '<rect x="12" y="370" width="430" height="28" rx="7" fill="rgba(15,23,42,0.90)" stroke="#ef4444" stroke-width="1.2"/>' +
      '<text x="22" y="388" fill="#fca5a5" font-size="11.5" font-weight="800">🔴 ' + esc(profA.name.slice(0, 16)) + (teamWeightA ? ' (' + Math.round(teamWeightA) + 'kg)' : '') + '</text>' +
      '<text x="432" y="388" text-anchor="end" fill="#f8fafc" font-size="11.5" font-weight="700" data-lean-a="' + bodyAngleA + '">' + (teamMode && syncA != null ? ('🤝 ' + syncA + '% · ') : '') + tbA.icon + ' ' + tbA.text + (!teamMode && cadenceA ? (cadenceA === 'steps' ? ' · 👣 Pasos' : ' · 💥 Tirones') : '') + ' · 📐 ' + bodyAngleA + '° · ' + fA.toFixed(0) + ' kgf</text>' +
      '<rect x="558" y="370" width="430" height="28" rx="7" fill="rgba(15,23,42,0.90)" stroke="#38bdf8" stroke-width="1.2"/>' +
      '<text x="568" y="388" fill="#7dd3fc" font-size="11.5" font-weight="800">🔵 ' + esc(profB.name.slice(0, 16)) + (teamWeightB ? ' (' + Math.round(teamWeightB) + 'kg)' : '') + '</text>' +
      '<text x="978" y="388" text-anchor="end" fill="#f8fafc" font-size="11.5" font-weight="700" data-lean-b="' + bodyAngleB + '">' + (teamMode && syncB != null ? ('🤝 ' + syncB + '% · ') : '') + tbB.icon + ' ' + tbB.text + (!teamMode && cadenceB ? (cadenceB === 'steps' ? ' · 👣 Pasos' : ' · 💥 Tirones') : '') + ' · 📐 ' + bodyAngleB + '° · ' + fB.toFixed(0) + ' kgf</text>' +
      '</svg>';
  }

  function renderTelemetrySVG(history) {
    const pts = Array.isArray(history) && history.length ? history : [{ t: 0, pos: 0, fA: 0, fB: 0 }];
    const W = 1000, H = 148;
    const maxT = Math.max(8, pts[pts.length - 1].t || 8);
    const maxF = Math.max(120, ...pts.map((p) => Math.max(p.fA || 0, p.fB || 0))) * 1.1;
    const pX = (t) => 48 + (t / maxT) * 432;
    const pY = (pos) => 80 - (clamp(pos, -4, 4) / 4) * 44;
    const fX = (t) => 548 + (t / maxT) * 432;
    const fY = (f) => 124 - (clamp(f, 0, maxF) / maxF) * 88;
    const posLine = pts.map((p, i) => (i === 0 ? 'M' : 'L') + pX(p.t).toFixed(1) + ',' + pY(p.pos).toFixed(1)).join(' ');
    const fALine = pts.map((p, i) => (i === 0 ? 'M' : 'L') + fX(p.t).toFixed(1) + ',' + fY(p.fA).toFixed(1)).join(' ');
    const fBLine = pts.map((p, i) => (i === 0 ? 'M' : 'L') + fX(p.t).toFixed(1) + ',' + fY(p.fB).toFixed(1)).join(' ');
    const last = pts[pts.length - 1];

    return '<svg viewBox="0 0 ' + W + ' ' + H + '" class="telemetry-svg" role="img" aria-label="Telemetría en vivo">' +
      '<rect x="4" y="4" width="488" height="' + (H - 8) + '" rx="8" fill="#0f1522" stroke="#253045"/>' +
      '<text x="16" y="20" fill="#cbd5e1" font-size="11" font-weight="800">POSICIÓN DE LA CUERDA (m) · ' + fmtM(last.pos) + '</text>' +
      '<line x1="48" y1="36" x2="480" y2="36" stroke="#38bdf8" stroke-width="1" stroke-dasharray="4 4" opacity="0.5"/>' +
      '<line x1="48" y1="80" x2="480" y2="80" stroke="#64748b" stroke-width="1" stroke-dasharray="4 4"/>' +
      '<line x1="48" y1="124" x2="480" y2="124" stroke="#ef4444" stroke-width="1" stroke-dasharray="4 4" opacity="0.5"/>' +
      '<text x="42" y="40" text-anchor="end" fill="#7dd3fc" font-size="9.5">+4m</text>' +
      '<text x="42" y="84" text-anchor="end" fill="#94a3b8" font-size="9.5">0m</text>' +
      '<text x="42" y="128" text-anchor="end" fill="#fca5a5" font-size="9.5">-4m</text>' +
      '<path d="' + posLine + '" fill="none" stroke="#eab308" stroke-width="2.4" stroke-linejoin="round"/>' +
      '<circle cx="' + pX(last.t).toFixed(1) + '" cy="' + pY(last.pos).toFixed(1) + '" r="4" fill="#eab308"/>' +
      '<rect x="508" y="4" width="488" height="' + (H - 8) + '" rx="8" fill="#0f1522" stroke="#253045"/>' +
      '<text x="520" y="20" fill="#cbd5e1" font-size="11" font-weight="800">TENSIÓN DE TRACCIÓN (kgf) · 🔴 ' + Math.round(last.fA) + ' vs 🔵 ' + Math.round(last.fB) + '</text>' +
      '<line x1="548" y1="36" x2="980" y2="36" stroke="#334155" stroke-width="1" stroke-dasharray="3 4"/>' +
      '<line x1="548" y1="80" x2="980" y2="80" stroke="#334155" stroke-width="1" stroke-dasharray="3 4"/>' +
      '<line x1="548" y1="124" x2="980" y2="124" stroke="#334155" stroke-width="1"/>' +
      '<text x="542" y="40" text-anchor="end" fill="#94a3b8" font-size="9.5">' + Math.round(maxF) + '</text>' +
      '<text x="542" y="84" text-anchor="end" fill="#94a3b8" font-size="9.5">' + Math.round(maxF / 2) + '</text>' +
      '<text x="542" y="128" text-anchor="end" fill="#94a3b8" font-size="9.5">0</text>' +
      '<path d="' + fALine + '" fill="none" stroke="#ef4444" stroke-width="2.2" stroke-linejoin="round"/>' +
      '<path d="' + fBLine + '" fill="none" stroke="#38bdf8" stroke-width="2.2" stroke-linejoin="round"/>' +
      '</svg>';
  }

  return { renderArenaSVG, renderTelemetrySVG };
});