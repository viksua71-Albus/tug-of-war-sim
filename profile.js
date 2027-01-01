/* Sogatira Sim 1v1 v1.0 — Modal de ficha de competidor clicable con datos en tiempo real. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./engine.js'), require('./elo.js'), require('./career.js'), require('./hof.js'), require('./faces.js'));
  else root.TProfile = factory(root.TEngine, root.TElo, root.TCareer, root.THof, root.TFaces);
})(typeof self !== 'undefined' ? self : this, function (ENG, ELO, CAR, HOF, FACES) {
  'use strict';

  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function renderModalHTML(prof, ctx) {
    const a = ENG.anthro(prof);
    const c = CAR.ensureCareer(prof);
    const susp = CAR.getActiveSuspension(ctx.medSusp, prof.name);
    const eloEntry = ctx.eloMap ? ctx.eloMap[ELO.normName(prof.name)] : null;
    const rating = eloEntry ? eloEntry.rating : ELO.START;
    const h2hList = HOF.getH2HFor(ctx.h2h, prof.name).slice(0, 6);
    const isChamp = ctx.belt && ELO.normName(ctx.belt.holder) === ELO.normName(prof.name);

    return '<div class="modal-card">' +
      '<div class="modal-head">' +
        '<div class="modal-id">' + FACES.avatarSVG(prof, 2) +
          '<div><h3>' + (prof.protected ? '🔒 ' : '') + esc(prof.name) + (isChamp ? ' <span class="badge gold">👑 Campeón</span>' : '') + '</h3>' +
          '<div class="muted">' + (prof.sex === 'F' ? 'Femenino' : 'Masculino') + ' · ' + prof.age + ' años · ' + prof.height + ' cm · ' + prof.weight + ' kg · ' + a.weightClass.name + '</div>' +
          '<div class="mt6">' + (a.style ? '<span class="style-pill ' + a.style.id + '">' + esc(a.style.short) + '</span> ' : '') + (susp ? '<span class="badge red">🏥 BAJA MÉDICA (' + CAR.formatCountdown(susp.remMs) + ') · ' + esc(susp.reason) + '</span>' : '<span class="badge ok">✅ Apto para tirar</span>') + '</div></div>' +
        '</div>' +
        '<button type="button" class="btn ghost" id="btn-close-modal">✕</button>' +
      '</div>' +
      '<div class="grid-2 mt12">' +
        '<div class="subcard"><h4>Biomecánica de Sogatira</h4>' +
          '<div class="kv"><span>Estilo de tiro</span><b>' + (a.style ? esc(a.style.icon + ' ' + a.style.name) : '—') + '</b></div>' +
          '<div class="kv"><span>Índice general (OVR)</span><b>' + a.ovr + '</b></div>' +
          '<div class="kv"><span>Tracción máxima teórica</span><b>' + a.peakPullKgf + ' kgf</b></div>' +
          '<div class="kv"><span>Fuerza de agarre</span><b>' + a.gripKg + ' kg</b></div>' +
          '<div class="kv"><span>Empuje cuádriceps</span><b>' + a.quadForceKg + ' kg</b></div>' +
          '<div class="kv"><span>Torque lumbar</span><b>' + a.lumbarTorque + ' kg</b></div>' +
          '<div class="kv"><span>Masa anclaje / μ suelo</span><b>' + a.anchorMass + ' kg · μ ' + a.muBase + '</b></div>' +
        '</div>' +
        '<div class="subcard"><h4>Carrera y ELO (' + rating + ')</h4>' +
          '<div class="kv"><span>Balance (V-D)</span><b>' + c.wins + ' - ' + c.losses + '</b></div>' +
          '<div class="kv"><span>Tirones (G-P)</span><b>' + c.pullsWon + ' - ' + c.pullsLost + '</b></div>' +
          '<div class="kv"><span>Racha actual / récord</span><b>' + c.streak + ' / ' + c.bestStreak + '</b></div>' +
          '<div class="kv"><span>Pico histórico en cuerda</span><b>' + (c.peakForceKgf || 0) + ' kgf</b></div>' +
          '<div class="kv"><span>Daño acumulado (curación 21d)</span><b>' + Math.round(c.damage || 0) + '%</b></div>' +
          '<div class="kv" style="display:block"><span>🏋️ Campamento</span><div><b>' + (function(){ const tr = c.train || {grip:0,legs:0,back:0}; const weak = {grip:'agarre',legs:'piernas',back:'lumbar'}[c.weakPoint] || '—'; return 'Punto débil: ' + weak + ' · agarre +' + (tr.grip||0).toFixed(2).replace('.', ',') + ' · piernas +' + (tr.legs||0).toFixed(2).replace('.', ',') + ' · lumbar +' + (tr.back||0).toFixed(2).replace('.', ',') + ' · ' + ENG.careerAgeLabel(prof.age) + (c.rust ? ' · 🕸️ óxido ' + Math.round(c.rust*100) + '%' : '') + ' · campamentos ' + (c.camps||0); })() + '</b></div></div>' +
          '<div class="kv"><span>👢 Calzado</span><b>' + (ENG.BOOTS[ENG.bootOf(prof)] ? ENG.BOOTS[ENG.bootOf(prof)].icon + ' ' + ENG.BOOTS[ENG.bootOf(prof)].name : '—') + '</b></div>' +
          '<div class="kv"><span>🧠 Temple</span><b>' + ENG.templeOf(prof) + '/10</b></div>' +
          ((c.campLog && c.campLog.length) ? '<div class="muted small-txt">' + c.campLog.slice(0,3).map((x) => esc(x.text)).join('<br>') + '</div>' : '') +

          ELO.renderChartSVG(eloEntry) +
        '</div>' +
      '</div>' +
      (h2hList.length ? '<div class="subcard mt12"><h4>Historial directo (H2H)</h4><div class="h2h-row">' + h2hList.map((x) => '<span class="pill">vs ' + esc(x.opp) + ': <b>' + x.wins + '-' + x.losses + '</b></span>').join('') + '</div></div>' : '') +
      '</div>';
  }

  return { renderModalHTML };
});