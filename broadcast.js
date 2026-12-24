/* Sogatira Sim 1v1 v1.0 — Face-Off previo, crónica post-duelo y descarga de póster PNG 1200×675. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./engine.js'), require('./faces.js'));
  else root.TBroadcast = factory(root.TEngine, root.TFaces);
})(typeof self !== 'undefined' ? self : this, function (ENG, FACES) {
  'use strict';

  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function renderFaceOff(profA, profB, opts) {
    const aA = ENG.anthro(profA), aB = ENG.anthro(profB);
    const surf = ENG.SURFACES[opts && opts.surface] || ENG.SURFACES.grass;
    return '<div class="faceoff-card">' +
      '<div class="fo-side red">' + FACES.avatarSVG(profA, 0) + '<div><div class="fo-name">' + esc(profA.name) + '</div><div class="muted">' + profA.weight + ' kg · ' + profA.height + ' cm · OVR ' + aA.ovr + ' · ' + aA.peakPullKgf + ' kgf</div></div></div>' +
      '<div class="fo-mid"><div class="fo-vs">VS</div><div class="badge gold">' + esc(surf.short) + ' · Bo' + (opts && opts.bestOf || 3) + '</div></div>' +
      '<div class="fo-side blue"><div><div class="fo-name">' + esc(profB.name) + '</div><div class="muted">' + profB.weight + ' kg · ' + profB.height + ' cm · OVR ' + aB.ovr + ' · ' + aB.peakPullKgf + ' kgf</div></div>' + FACES.avatarSVG(profB, 1) + '</div>' +
      '</div>';
  }

  function generatePosterDataURL(title, subtitle, profA, profB, opts) {
    const canvas = document.createElement('canvas');
    canvas.width = 1200; canvas.height = 675;
    const g = canvas.getContext('2d');
    const grd = g.createLinearGradient(0, 0, 1200, 675);
    grd.addColorStop(0, '#0b0e14'); grd.addColorStop(0.5, '#171e2c'); grd.addColorStop(1, '#0b0e14');
    g.fillStyle = grd; g.fillRect(0, 0, 1200, 675);

    // Bandas de esquina
    g.fillStyle = 'rgba(220,38,38,0.18)'; g.fillRect(0, 0, 560, 675);
    g.fillStyle = 'rgba(2,132,199,0.18)'; g.fillRect(640, 0, 560, 675);
    g.strokeStyle = '#eab308'; g.lineWidth = 4; g.strokeRect(24, 24, 1152, 627);

    // Cuerda decorativa central
    g.fillStyle = '#d97706'; g.fillRect(80, 326, 1040, 20);
    g.fillStyle = '#ef4444'; g.beginPath(); g.moveTo(600, 346); g.lineTo(580, 405); g.lineTo(600, 390); g.lineTo(620, 405); g.closePath(); g.fill();

    g.textAlign = 'center';
    g.fillStyle = '#eab308'; g.font = '800 22px system-ui, sans-serif';
    g.fillText('SOGATIRA SIM 1v1 · CARTEL OFICIAL PPV', 600, 86);
    g.fillStyle = '#f8fafc'; g.font = '900 42px system-ui, sans-serif';
    g.fillText(String(title || 'GRAN VELADA DE SOGATIRA 1v1').slice(0, 44), 600, 146);
    g.fillStyle = '#94a3b8'; g.font = '600 20px system-ui, sans-serif';
    g.fillText(String(subtitle || 'Campeonato Oficial TWIF · 4,0 m para la gloria'), 600, 184);

    const aA = profA ? ENG.anthro(profA) : null;
    const aB = profB ? ENG.anthro(profB) : null;
    g.fillStyle = '#fca5a5'; g.font = '900 34px system-ui, sans-serif';
    g.fillText(profA ? profA.name.slice(0, 22) : 'ESQUINA ROJA', 300, 290);
    g.fillStyle = '#e2e8f0'; g.font = '700 18px system-ui, sans-serif';
    if (profA && aA) g.fillText(profA.weight + ' kg · ' + profA.height + ' cm · ' + aA.peakPullKgf + ' kgf', 300, 440);

    g.fillStyle = '#7dd3fc'; g.font = '900 34px system-ui, sans-serif';
    g.fillText(profB ? profB.name.slice(0, 22) : 'ESQUINA AZUL', 900, 290);
    g.fillStyle = '#e2e8f0'; g.font = '700 18px system-ui, sans-serif';
    if (profB && aB) g.fillText(profB.weight + ' kg · ' + profB.height + ' cm · ' + aB.peakPullKgf + ' kgf', 900, 440);

    g.fillStyle = '#fde047'; g.font = '900 44px system-ui, sans-serif';
    g.fillText('VS', 600, 296);

    const surf = ENG.SURFACES[opts && opts.surface] || ENG.SURFACES.grass;
    g.fillStyle = '#cbd5e1'; g.font = '700 18px system-ui, sans-serif';
    g.fillText('Superficie: ' + surf.name + '  ·  Formato: Bo' + (opts && opts.bestOf || 3) + '  ·  Sogatira Sim v1.0', 600, 595);
    return canvas.toDataURL('image/png');
  }

  return { renderFaceOff, generatePosterDataURL };
});