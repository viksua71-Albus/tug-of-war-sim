/* Sogatira Sim 1v1 v1.0 — Escenario SVG proporcionado y telemetría en vivo.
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

    const groundY = 335, ropeY = 248;
    const flagX = 500 + pos * 80;
    const hipAX = 285 + pos * 38;
    const hipBX = 715 + pos * 38;
    const redGlow = clamp(-pos / 4.0, 0, 1);
    const blueGlow = clamp(pos / 4.0, 0, 1);

    let bannerBg = 'rgba(15, 23, 42, 0.92)', bannerBorder = '#475569';
    let bannerText = '⚖️ CENTRO · CUERDA EQUILIBRADA (' + fmtM(pos) + ')';
    if (winner === 0) {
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

    const ropeStart = Math.max(24, hipAX - 60);
    const ropeEnd = Math.min(976, hipBX + 60);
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
      '<linearGradient id="ropeGrad" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#f59e0b"/><stop offset="50%" stop-color="#d97706"/><stop offset="100%" stop-color="#92400e"/></linearGradient>' +
      '</defs>' +
      '<rect x="0" y="0" width="1000" height="' + groundY + '" fill="url(#skyGrad)"/>' +
      '<ellipse cx="220" cy="70" rx="180" ry="60" fill="rgba(239,68,68,0.06)"/>' +
      '<ellipse cx="780" cy="70" rx="180" ry="60" fill="rgba(56,189,248,0.06)"/>' +
      '<text x="500" y="76" text-anchor="middle" fill="#64748b" font-size="10.5" font-weight="700" letter-spacing="2.2">' + surface.label + '</text>' +
      '<rect x="0" y="' + groundY + '" width="1000" height="' + (410 - groundY) + '" fill="url(#groundGrad)"/>' +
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
      '<rect x="' + ropeStart + '" y="' + (ropeY - 4.5) + '" width="' + (ropeEnd - ropeStart) + '" height="9" rx="4.5" fill="url(#ropeGrad)" stroke="#78350f" stroke-width="1.4"/>' +
      braid +
      '<g class="center-flag">' +
      '<line x1="' + flagX + '" y1="' + (ropeY - 26) + '" x2="' + flagX + '" y2="' + (ropeY + 38) + '" stroke="#fde047" stroke-width="2" opacity="0.85"/>' +
      '<rect x="' + (flagX - 5) + '" y="' + (ropeY - 6) + '" width="10" height="12" rx="2" fill="#eab308" stroke="#78350f" stroke-width="1.2"/>' +
      '<polygon points="' + flagX + ',' + (ropeY + 6) + ' ' + (flagX - 14) + ',' + (ropeY + 42) + ' ' + flagX + ',' + (ropeY + 33) + ' ' + (flagX + 14) + ',' + (ropeY + 42) + '" fill="#ef4444" stroke="#fde047" stroke-width="2"/>' +
      '<rect x="' + (flagX - 36) + '" y="' + (ropeY - 44) + '" width="72" height="20" rx="6" fill="rgba(15,23,42,0.92)" stroke="#eab308" stroke-width="1.3"/>' +
      '<text x="' + flagX + '" y="' + (ropeY - 30) + '" text-anchor="middle" fill="#fde047" font-size="11.5" font-weight="800">' + fmtM(pos) + '</text>' +
      '</g>' +
      drawAthlete({ prof: profA, side: 0, hipX: hipAX, ropeY, leanDeg: leanA, isLosing: pos > 0.65 && winner !== 0, isWinner: winner === 0, tactic: tacA, forceKgf: fA }) +
      drawAthlete({ prof: profB, side: 1, hipX: hipBX, ropeY, leanDeg: leanB, isLosing: pos < -0.65 && winner !== 1, isWinner: winner === 1, tactic: tacB, forceKgf: fB }) +
      '<rect x="190" y="10" width="620" height="40" rx="10" fill="' + bannerBg + '" stroke="' + bannerBorder + '" stroke-width="1.8"/>' +
      '<text x="500" y="35" text-anchor="middle" fill="#f8fafc" font-size="15.5" font-weight="800" letter-spacing="0.3">' + esc(bannerText) + '</text>' +
      '<rect x="16" y="370" width="375" height="28" rx="7" fill="rgba(15,23,42,0.88)" stroke="#ef4444" stroke-width="1.2"/>' +
      '<text x="28" y="388" fill="#fca5a5" font-size="12" font-weight="800">🔴 ' + esc(profA.name.slice(0, 22)) + '</text>' +
      '<text x="380" y="388" text-anchor="end" fill="#f8fafc" font-size="12" font-weight="700">' + tbA.icon + ' ' + tbA.text + ' · ' + fA.toFixed(0) + ' kgf</text>' +
      '<rect x="609" y="370" width="375" height="28" rx="7" fill="rgba(15,23,42,0.88)" stroke="#38bdf8" stroke-width="1.2"/>' +
      '<text x="621" y="388" fill="#7dd3fc" font-size="12" font-weight="800">🔵 ' + esc(profB.name.slice(0, 22)) + '</text>' +
      '<text x="972" y="388" text-anchor="end" fill="#f8fafc" font-size="12" font-weight="700">' + tbB.icon + ' ' + tbB.text + ' · ' + fB.toFixed(0) + ' kgf</text>' +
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