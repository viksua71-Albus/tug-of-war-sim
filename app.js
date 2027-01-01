/* Sogatira Sim 1v1 v1.2 — Controlador principal de la aplicación PWA (solo PC, español de España). */
(function () {
  'use strict';

  const DB = window.TDb;
  const ENG = window.TEngine;
  const ARENA = window.TArena;
  const FACES = window.TFaces;
  const AUDIO = window.TAudio;
  const BULK = window.TBulk;
  const CD = window.TCountdown;
  const ELO = window.TElo;
  const CAR = window.TCareer;
  const TRN = window.TTourney;
  const HOF = window.THof;
  const PROF = window.TProfile;
  const CMP = window.TCompare;
  const BCAST = window.TBroadcast;

  const $ = (s) => document.querySelector(s);
  const $$ = (s) => Array.from(document.querySelectorAll(s));
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const state = {
    view: 'combat',
    profiles: [],
    fights: [],
    tourney: null,
    hof: HOF.defaultHof(),
    records: HOF.defaultRecords(),
    elo: {},
    h2h: {},
    belt: null,
    medSusp: {},
    countdown: CD.defaultState(),
    nextEdition: 1,
    activeMatch: null // { res, profA, profB, tourneyMatchId, isAlbaChallenge, flatSteps, ptr, timer, playing, committed }
  };

  function sortProfiles() {
    state.profiles.sort((a, b) => {
      if (!!a.protected !== !!b.protected) return a.protected ? -1 : 1;
      return a.name.localeCompare(b.name, 'es');
    });
  }

  function getAlbaProfile() {
    return state.profiles.find((p) => p.protected || CAR.isProtectedName(p.name)) || null;
  }

  function findProfileById(id) { return state.profiles.find((p) => p.id === id) || null; }
  function findProfileByName(name) {
    const k = ELO.normName(name);
    return state.profiles.find((p) => ELO.normName(p.name) === k) || null;
  }

  async function saveMetaAll() {
    if (!DB.isAvailable()) return;
    await Promise.all([
      DB.setMeta('tourney', state.tourney),
      DB.setMeta('hof', state.hof),
      DB.setMeta('records', state.records),
      DB.setMeta('elo', state.elo),
      DB.setMeta('h2h', state.h2h),
      DB.setMeta('belt', state.belt),
      DB.setMeta('medSusp', state.medSusp),
      DB.setMeta('countdown', state.countdown),
      DB.setMeta('nextEdition', state.nextEdition)
    ]);
  }


  async function runCampIfBetween(pool) {
    if ((state.nextEdition || 1) <= 1 && !state.tourney) return [];
    const log = ENG.runTrainingCamp(pool, Date.now());
    state.campLog = log;
    await saveProfilesAll();
    return log;
  }

  async function saveProfilesAll() {
    if (!DB.isAvailable()) return;
    await DB.clearStore('profiles');
    for (const p of state.profiles) await DB.put('profiles', p);
  }

  async function loadAll() {
    try {
      const [profiles, fights, tourney, hof, records, elo, h2h, belt, medSusp, countdown, nextEd] = await Promise.all([
        DB.getAll('profiles'), DB.getAll('fights'),
        DB.getMeta('tourney'), DB.getMeta('hof'), DB.getMeta('records'),
        DB.getMeta('elo'), DB.getMeta('h2h'), DB.getMeta('belt'),
        DB.getMeta('medSusp'), DB.getMeta('countdown'), DB.getMeta('nextEdition')
      ]);
      state.profiles = (profiles || []).map((p) => {
        const n = ENG.normalize(p);
        if (p.protected === true || CAR.isProtectedName(n.name)) n.protected = true;
        CAR.ensureCareer(n);
        return n;
      });
      sortProfiles();
      state.fights = (fights || []).sort((a, b) => (b.ts || 0) - (a.ts || 0)).slice(0, 120);
      state.tourney = tourney || null;
      state.hof = Object.assign(HOF.defaultHof(), hof || {});
      state.records = Object.assign(HOF.defaultRecords(), records || {});
      state.elo = elo && typeof elo === 'object' ? elo : {};
      state.h2h = h2h && typeof h2h === 'object' ? h2h : {};
      state.belt = belt || null;
      state.medSusp = medSusp && typeof medSusp === 'object' ? medSusp : {};
      state.countdown = CD.normalize(countdown || null);
      state.nextEdition = Number(nextEd) || 1;
      const migration = HOF.migrateExhibitionBelt(state, fights || []);
      if (migration.changed) {
        const changed = new Map(migration.fights.map((f) => [f.id, f]));
        state.fights = state.fights.map((f) => changed.get(f.id) || f);
        await saveMetaAll();
        if (DB.isAvailable()) await Promise.all(migration.fights.map((f) => DB.put('fights', f)));
      }
    } catch (e) {
      console.warn('IndexedDB fallback:', e);
    }
    await syncHeal();
  }

  async function syncHeal(nowMs) {
    const changed = CAR.syncRealTimeHeal(state.profiles, nowMs || Date.now());
    if (changed) await saveProfilesAll();
  }

  // ==================== NAVEGACIÓN ====================
  async function setView(v) {
    state.view = v;
    await syncHeal();
    $$('.view').forEach((el) => el.classList.toggle('hidden', el.id !== 'view-' + v));
    $$('#tabs-top .tab').forEach((b) => b.classList.toggle('active', b.dataset.view === v));
    renderCurrentView();
  }

  function renderCurrentView() {
    if (state.view === 'setup') renderSetup();
    else if (state.view === 'combat') renderCombatSelectors();
    else if (state.view === 'medical') renderMedical();
    else if (state.view === 'career') renderCareer();
    else if (state.view === 'tourney') renderTourney();
    else if (state.view === 'hof') renderHof();
  }

  // ==================== COMPETIDORES ====================
  function renderSetup() {
    $('#roster-count').textContent = String(state.profiles.length);
    const list = $('#roster-list');
    if (!state.profiles.length) {
      list.innerHTML = '<div class="muted">Plantilla vacía. Añade competidores manualmente o usa la importación masiva en 1 clic.</div>';
      return;
    }
    list.innerHTML = state.profiles.map((p) => {
      const a = ENG.anthro(p);
      const susp = CAR.getActiveSuspension(state.medSusp, p.name);
      const lockBtn = CAR.isProtectedName(p.name) ? '' : '<button class="btn ghost small" type="button" data-lock-id="' + esc(p.id) + '" title="Alternar protección">' + (p.protected ? '🔓' : '🔒') + '</button>';
      const delBtn = p.protected ? '' : '<button class="btn ghost small" type="button" data-del-id="' + esc(p.id) + '" title="Eliminar">🗑</button>';
      return '<div class="lib-item ' + (p.protected ? 'protected' : '') + '">' +
        '<div class="lib-left">' + FACES.avatarSVG(p, 2) +
          '<div><div>' + (p.protected ? '<span class="badge gold">🔒 Protegido</span> ' : '') +
          '<button type="button" class="link-fighter" data-profile-name="' + esc(p.name) + '">' + esc(p.name) + '</button>' +
          (susp ? ' <span class="badge red">🏥 Baja ' + susp.daysLeft + 'd</span>' : '') + '</div>' +
          '<div class="muted small-txt">' + (p.sex === 'F' ? 'F' : 'M') + ' · ' + p.age + ' años · ' + p.height + ' cm · ' + p.weight + ' kg · OVR ' + a.ovr + ' · ' + a.peakPullKgf + ' kgf</div></div>' +
        '</div>' +
        '<div class="row-gap">' + lockBtn + delBtn + '</div>' +
      '</div>';
    }).join('');
  }

  // ==================== COMBATE EN DIRECTO (SIN SPOILERS) ====================
  function renderCombatSelectors() {
    const selA = $('#sel-a'), selB = $('#sel-b');
    const prevA = selA.value, prevB = selB.value;
    const opts = state.profiles.map((p) => {
      const susp = CAR.getActiveSuspension(state.medSusp, p.name);
      return '<option value="' + esc(p.id) + '">' + (p.protected ? '🔒 ' : '') + esc(p.name) + ' (' + p.weight + ' kg)' + (susp ? ' [BAJA ' + susp.daysLeft + 'd]' : '') + '</option>';
    }).join('');
    selA.innerHTML = opts; selB.innerHTML = opts;
    if (state.profiles.length >= 2) {
      selA.value = findProfileById(prevA) ? prevA : state.profiles[0].id;
      selB.value = (findProfileById(prevB) && prevB !== selA.value) ? prevB : state.profiles.find((p) => p.id !== selA.value).id;
    } else if (state.profiles.length === 1) {
      selA.value = state.profiles[0].id; selB.value = state.profiles[0].id;
    }
    const hasTwo = state.profiles.length >= 2;
    $('#combat-empty').classList.toggle('hidden', hasTwo);
    $('#combat-stage').classList.toggle('hidden', !hasTwo);
    renderTeamLineupUI();
    if (hasTwo && !state.activeMatch) renderIdleArena();
  }

  function getSelectedPair() {
    const pA = findProfileById($('#sel-a').value);
    const pB = findProfileById($('#sel-b').value);
    return { pA, pB };
  }

  function updateFatigueBars(fatA, fatB, palmA, palmB, burnA, burnB, meta) {
    ['grip', 'quads', 'back'].forEach((k) => {
      const vA = fatA ? fatA[k] : 100, vB = fatB ? fatB[k] : 100;
      $('#bar-a-' + k).style.width = vA + '%'; $('#val-a-' + k).textContent = vA + '%';
      $('#bar-b-' + k).style.width = vB + '%'; $('#val-b-' + k).textContent = vB + '%';
    });
    const pA = Math.round(palmA || 0), pB = Math.round(palmB || 0);
    if ($('#bar-a-palm')) { $('#bar-a-palm').style.width = pA + '%'; $('#val-a-palm').textContent = pA + '%'; }
    if ($('#bar-b-palm')) { $('#bar-b-palm').style.width = pB + '%'; $('#val-b-palm').textContent = pB + '%'; }
    const bLbl = { grip: 'AGARRE', quads: 'CUÁDRICEPS', back: 'LUMBAR' };
    const m = meta || {};
    const fmtTacMeta = (ang, cad, sync, align, coachOrd) => {
      const a = Math.round(ang != null ? ang : 44);
      const aCls = a < 21 ? 'crit' : (a < 26 ? 'low' : '');
      const cadHtml = cad === 'steps' ? '<span class="cad-pill steps">👣 Pasos coordinados</span>'
        : (cad === 'jerk' ? '<span class="cad-pill jerk">💥 Tirones agresivos</span>' : '');
      const sHtml = sync != null ? ('<span class="sync-pill ' + (sync < 60 ? 'low' : '') + '">🤝 Sincronización: ' + Math.round(sync) + '%</span>') : '';
      const alHtml = align != null ? ('<span class="badge align-pill">📏 Alineación de cuerda: ' + Math.round(align) + '%</span>') : '';
      const cHtml = coachOrd ? ('<span class="badge ' + (coachOrd.good !== false ? 'gold' : 'red') + '">' + (coachOrd.good === false ? '⚠️ ' : '') + esc(coachOrd.label) + '</span>') : '';
      return sHtml + alHtml + '<span class="lean-pill ' + aCls + '">📐 Inclinación: ' + a + '°</span>' + cadHtml + cHtml;
    };
    if ($('#tac-meta-a')) $('#tac-meta-a').innerHTML = fmtTacMeta(m.bodyAngleA, m.cadenceA, m.syncA, m.alignmentA, m.coachOrderA);
    if ($('#tac-meta-b')) $('#tac-meta-b').innerHTML = fmtTacMeta(m.bodyAngleB, m.cadenceB, m.syncB, m.alignmentB, m.coachOrderB);
    const fmtAlerts = (burn, cramp, scr) => {
      let out = (burn || []).map((k) => '<span class="burn-pill">⚠️ COLAPSO ' + bLbl[k] + '</span>').join('');
      if (cramp) out += '<span class="cramp-pill">⚡ ' + (cramp === 'quads' ? 'CALAMBRE CUÁDRICEPS' : 'TIRÓN ESPALDA BAJA') + '</span>';
      if (scr === 'ok') out += '<span class="scramble-pill">🔄 REINCORPORACIÓN</span>';
      return out;
    };
    if ($('#burn-a')) $('#burn-a').innerHTML = fmtAlerts(burnA, m.crampA, m.scrambleA);
    if ($('#burn-b')) $('#burn-b').innerHTML = fmtAlerts(burnB, m.crampB, m.scrambleB);
  }

  function renderStyleFreshness(elId, styleObj, freshness) {
    const el = $(elId);
    if (!el) return;
    const f = Math.round(freshness != null ? freshness : 100);
    const fCls = f < 65 ? 'low' : (f < 82 ? 'warn' : '');
    const stHtml = styleObj ? ('<span class="style-pill ' + styleObj.id + '" title="' + esc(styleObj.desc) + '">' + esc(styleObj.short) + '</span>') : '';
    const frHtml = '<span class="fresh-pill ' + fCls + '">🔋 Frescura Supermatch: ' + f + '%</span>';
    el.innerHTML = stHtml + frHtml;
  }

  function renderSupermatchStrip(completedPulls, bestOf, profA, profB) {
    const el = $('#supermatch-strip');
    if (!el) return;
    if (!completedPulls || !completedPulls.length || (bestOf || 1) <= 1) {
      el.classList.add('hidden');
      el.innerHTML = '';
      return;
    }
    el.classList.remove('hidden');
    el.innerHTML = '<span class="sm-title">Supermatch Bo' + bestOf + ':</span>' + completedPulls.map((cp) => {
      const cls = cp.tag.includes('Guerra') ? 'war' : (cp.tag.includes('Relámpago') ? 'lightning' : 'tactic');
      const wIcon = cp.winner === 0 ? '🔴' : '🔵';
      const wNm = cp.winner === 0 ? profA.name.split(' ')[0] : profB.name.split(' ')[0];
      return '<span class="sm-chip ' + cls + '">T' + cp.pullNum + ' · ' + wIcon + ' ' + esc(wNm) + ' (' + cp.durationSec.toFixed(1).replace('.', ',') + ' s · ' + esc(cp.tag) + ')</span>';
    }).join('');
  }

  function getCombatTeamSize() {
    const mode = ($('#sel-mode') && $('#sel-mode').value) || '1v1';
    return (ENG.TEAM_FORMATS[mode] && ENG.TEAM_FORMATS[mode].size) || 1;
  }

  async function fillSpareProfilesTo(targetCount) {
    const need = Math.max(0, targetCount - state.profiles.length);
    if (need <= 0) return 0;
    const spares = ENG.generateSpareProfiles(need, state.profiles.map((p) => p.name));
    spares.forEach((p) => { CAR.ensureCareer(p); state.profiles.push(p); });
    sortProfiles();
    await saveProfilesAll();
    return spares.length;
  }

  function ensureTeamLineup(forceAuto) {
    if (!Array.isArray(state.teamIdsA)) state.teamIdsA = [];
    if (!Array.isArray(state.teamIdsB)) state.teamIdsB = [];
    const size = getCombatTeamSize();
    if (size <= 1) return;
    const validIds = new Set(state.profiles.map((p) => p.id));
    const curValid = !forceAuto && state.teamIdsA.length === size && state.teamIdsB.length === size &&
      state.teamIdsA.every((id) => validIds.has(id)) && state.teamIdsB.every((id) => validIds.has(id));
    if (!curValid) {
      const bal = ENG.autoBalanceTeams(state.profiles, size, [
        ($('#team-name-a') && $('#team-name-a').value) || 'Equipo Rojo',
        ($('#team-name-b') && $('#team-name-b').value) || 'Equipo Azul'
      ]);
      state.teamIdsA = bal.teamA.members.map((p) => p.id);
      state.teamIdsB = bal.teamB.members.map((p) => p.id);
    }
  }

  function getSelectedTeams() {
    const size = getCombatTeamSize();
    const mA = state.teamIdsA.slice(0, size).map((id) => findProfileById(id)).filter(Boolean);
    const mB = state.teamIdsB.slice(0, size).map((id) => findProfileById(id)).filter(Boolean);
    const nameA = (($('#team-name-a') && $('#team-name-a').value) || 'Equipo Rojo').trim() || 'Equipo Rojo';
    const nameB = (($('#team-name-b') && $('#team-name-b').value) || 'Equipo Azul').trim() || 'Equipo Azul';
    const coachA = Math.max(1, Math.min(10, Number(($('#team-coach-a') && $('#team-coach-a').value) || 7)));
    const coachB = Math.max(1, Math.min(10, Number(($('#team-coach-b') && $('#team-coach-b').value) || 7)));
    const resIdA = $('#team-reserve-a') ? $('#team-reserve-a').value : (state.teamReserveA || '');
    const resIdB = $('#team-reserve-b') ? $('#team-reserve-b').value : (state.teamReserveB || '');
    const resA = resIdA ? [findProfileById(resIdA)].filter(Boolean) : [];
    const resB = resIdB ? [findProfileById(resIdB)].filter(Boolean) : [];
    return {
      size,
      ready: mA.length === size && mB.length === size,
      autoSub: !$('#chk-team-auto-sub') || $('#chk-team-auto-sub').checked,
      teamA: { id: 'team-red', name: nameA, members: mA, coachQuality: coachA, reserves: resA },
      teamB: { id: 'team-blue', name: nameB, members: mB, coachQuality: coachB, reserves: resB }
    };
  }

  function renderTeamLineupUI() {
    const size = getCombatTeamSize();
    const isTeam = size > 1;
    if ($('#ctl-1v1')) $('#ctl-1v1').classList.toggle('hidden', isTeam);
    if ($('#team-lineup-panel')) $('#team-lineup-panel').classList.toggle('hidden', !isTeam);
    if (!isTeam) return;

    ensureTeamLineup(false);
    const needTotal = size * 2;
    const missing = Math.max(0, needTotal - state.profiles.length);
    const optsHtml = state.profiles.map((p) => '<option value="' + esc(p.id) + '">' + (p.protected ? '🔒 ' : '') + esc(p.name) + ' (' + p.weight + ' kg)</option>').join('');

    const renderSlots = (containerId, ids, side) => {
      const el = $(containerId); if (!el) return;
      let html = '';
      for (let i = 0; i < size; i++) {
        const isAnchor = i === size - 1;
        const curId = ids[i] || '';
        html += '<div class="team-slot-row' + (isAnchor ? ' anchor' : '') + '">' +
          '<span class="slot-lbl">' + (isAnchor ? '⚓ ANCLA' : ('Tirador #' + (i + 1))) + '</span>' +
          '<select data-team-slot="' + side + '-' + i + '">' + (optsHtml || '<option value="">Sin competidores</option>') + '</select>' +
          '</div>';
      }
      el.innerHTML = html;
      for (let i = 0; i < size; i++) {
        const sel = el.querySelector('select[data-team-slot="' + side + '-' + i + '"]');
        if (sel && ids[i]) sel.value = ids[i];
        if (sel) sel.onchange = () => {
          if (side === 'a') state.teamIdsA[i] = sel.value; else state.teamIdsB[i] = sel.value;
          updateTeamWeightsHeader();
          if (!state.activeMatch || state.activeMatch.committed) { state.activeMatch = null; renderIdleArena(); }
        };
      }
    };
    renderSlots('#team-slots-a', state.teamIdsA, 'a');
    renderSlots('#team-slots-b', state.teamIdsB, 'b');

    const fillReserveSel = (selId, usedIds, side) => {
      const sel = $(selId); if (!sel) return;
      const used = new Set(usedIds);
      const avail = state.profiles.filter((p) => !used.has(p.id));
      const curVal = side === 'a' ? (state.teamReserveA || '') : (state.teamReserveB || '');
      sel.innerHTML = '<option value="">Sin reserva</option>' +
        avail.map((p) => '<option value="' + esc(p.id) + '">' + (p.protected ? '🔒 ' : '') + esc(p.name) + ' (' + p.weight + ' kg · ' + p.height + ' cm)</option>').join('');
      if (curVal && avail.some((p) => p.id === curVal)) sel.value = curVal;
      else if (avail.length && !curVal) {
        // Por defecto, elegir un reserva que respete el límite de peso TWIF del equipo.
        const starters = (side === 'a' ? state.teamIdsA : state.teamIdsB).map((id) => findProfileById(id)).filter(Boolean);
        const total = starters.reduce((sum, p) => sum + p.weight, 0);
        const limit = starters.length ? ENG.twifLimitForTeam(total, starters.length) : 9999;
        const legal = avail.filter((p) => starters.some((m) => total - m.weight + p.weight <= limit));
        const chosen = legal[0] || avail[0];
        sel.value = chosen.id; if (side === 'a') state.teamReserveA = chosen.id; else state.teamReserveB = chosen.id;
      }
      sel.onchange = () => { if (side === 'a') state.teamReserveA = sel.value; else state.teamReserveB = sel.value; updateTeamWeightsHeader(); };
    };
    fillReserveSel('#team-reserve-a', state.teamIdsA.concat(state.teamIdsB), 'a');
    fillReserveSel('#team-reserve-b', state.teamIdsA.concat(state.teamIdsB, state.teamReserveA ? [state.teamReserveA] : []), 'b');

    if ($('#btn-team-fill')) $('#btn-team-fill').classList.toggle('hidden', missing === 0);
    updateTeamWeightsHeader(missing);
  }

  function updateTeamWeightsHeader(missingOverride) {
    const { size, teamA, teamB } = getSelectedTeams();
    const missing = missingOverride != null ? missingOverride : Math.max(0, size * 2 - state.profiles.length);
    const sA = ENG.summarizeTeam(teamA, $('#sel-surface').value || 'grass');
    const sB = ENG.summarizeTeam(teamB, $('#sel-surface').value || 'grass');
    if ($('#team-weight-a')) $('#team-weight-a').textContent = Math.round(sA.totalWeight) + ' / ' + Math.round(sA.twifLimitKg) + ' kg TWIF · ' + sA.weightClass.name;
    if ($('#team-weight-b')) $('#team-weight-b').textContent = Math.round(sB.totalWeight) + ' / ' + Math.round(sB.twifLimitKg) + ' kg TWIF · ' + sB.weightClass.name;
    if ($('#team-align-a')) $('#team-align-a').textContent = '📏 Alineación: ' + sA.alignment.pct + '% (' + (sA.alignment.leadAngleOffset >= 0 ? '+' : '') + sA.alignment.leadAngleOffset + '°)';
    if ($('#team-align-b')) $('#team-align-b').textContent = '📏 Alineación: ' + sB.alignment.pct + '% (' + (sB.alignment.leadAngleOffset >= 0 ? '+' : '') + sB.alignment.leadAngleOffset + '°)';
    const diff = Math.round(Math.abs(sA.totalWeight - sB.totalWeight));
    if ($('#team-lineup-status')) {
      $('#team-lineup-status').textContent = missing > 0
        ? ('⚠️ Faltan ' + missing + ' competidores para completar ' + size + 'v' + size + ' (pulsa «Completar huecos de prueba»).')
        : ('Diferencia de peso: ' + diff + ' kg · Anclas: ⚓ ' + (sA.anchor ? sA.anchor.name : '—') + ' vs ⚓ ' + (sB.anchor ? sB.anchor.name : '—'));
    }
  }

  function startTeamMatchLive(teamAObj, teamBObj, opts) {
    stopActiveTimer();
    const o = Object.assign({
      bestOf: Number($('#sel-bestof').value) || 3,
      surface: $('#sel-surface').value || 'grass',
      weather: $('#sel-weather').value || 'dry',
      ropeType: ($('#sel-rope') && $('#sel-rope').value) || 'natural',
      autoSub: !$('#chk-team-auto-sub') || $('#chk-team-auto-sub').checked,
      switchSides: $('#chk-switch-sides').checked,
      timeLimit90: !!($('#chk-timelimit-90') && $('#chk-timelimit-90').checked),
      tourneyMatchId: null
    }, opts || {});

    const res = ENG.simulateTeamMatch(teamAObj, teamBObj, o);
    const flatSteps = [];
    let curScoreA = 0, curScoreB = 0;
    res.pulls.forEach((pl, pIdx) => {
      pl.steps.forEach((st, sIdx) => {
        const isLastStep = sIdx === pl.steps.length - 1;
        if (isLastStep && pl.review) {
          flatSteps.push({
            pullIdx: pIdx, pullNum: pl.pullNum, switchedSide: pl.switchedSide,
            step: st, isFirst: false, isLast: false, isReview: true, review: pl.review,
            pullWinner: null, pullMethod: null, scoreA: curScoreA, scoreB: curScoreB
          });
        }
        const scA = isLastStep && pl.winner === 0 ? curScoreA + 1 : curScoreA;
        const scB = isLastStep && pl.winner === 1 ? curScoreB + 1 : curScoreB;
        flatSteps.push({
          pullIdx: pIdx, pullNum: pl.pullNum, switchedSide: pl.switchedSide,
          step: st, isFirst: sIdx === 0, isLast: isLastStep, isReview: false, review: isLastStep ? pl.review : null,
          pullWinner: isLastStep ? pl.winner : null, pullMethod: isLastStep ? pl.method : null,
          pullTag: isLastStep ? pl.pullTag : null, pullDur: isLastStep ? pl.durationSec : null,
          scoreA: scA, scoreB: scB
        });
      });
      if (pl.winner === 0) curScoreA++; else curScoreB++;
    });

    const pA = { name: res.teamA.name, weight: res.teamA.totalWeight };
    const pB = { name: res.teamB.name, weight: res.teamB.totalWeight };
    state.activeMatch = {
      res, teamMode: true, profA: pA, profB: pB, opts: o, flatSteps, ptr: 0, history: [], completedPulls: [],
      timer: null, playing: true, committed: false
    };

    $('#sb-name-a').textContent = '🔴 ' + res.teamA.name + ' (' + res.format + ')';
    $('#sb-name-b').textContent = '🔵 ' + res.teamB.name + ' (' + res.format + ')';
    $('#sb-meta-a').textContent = Math.round(res.teamA.totalWeight) + ' kg · ' + res.teamA.weightClass.name + ' · ⚓ ' + (res.teamA.anchor ? res.teamA.anchor.name : '');
    $('#sb-meta-b').textContent = Math.round(res.teamB.totalWeight) + ' kg · ' + res.teamB.weightClass.name + ' · ⚓ ' + (res.teamB.anchor ? res.teamB.anchor.name : '');
    renderStyleFreshness('#sb-style-a', { id: 'low_anchor', short: '👥 ' + res.format + ' · ⚓ Ancla', desc: 'Equipo oficial' }, 100);
    renderStyleFreshness('#sb-style-b', { id: 'high_back', short: '👥 ' + res.format + ' · ⚓ Ancla', desc: 'Equipo oficial' }, 100);
    renderSupermatchStrip([], o.bestOf, pA, pB);

    $('#live-log').innerHTML = '';
    $('#verdict-box').innerHTML = '<div class="muted">⏳ Duelo de equipos ' + esc(res.format) + ' en curso… Sin spoilers hasta concluir la simulación.</div>';
    $('#btn-pause-match').disabled = false; $('#btn-pause-match').textContent = '⏸ Pausa';
    $('#btn-skip-match').disabled = false;
    $('#btn-replay-05').classList.add('hidden');
    $('#btn-replay-025').classList.add('hidden');
    $('#btn-replay-stop').classList.add('hidden');
    $('#btn-back-tourney').classList.toggle('hidden', !o.tourneyMatchId);

    AUDIO.playWhistle();
    stepPlayback();
    schedulePlayback();
  }

  function renderIdleArena() {
    const tSize = getCombatTeamSize();
    if (tSize > 1) {
      const { ready, teamA, teamB } = getSelectedTeams();
      const sA = ENG.summarizeTeam(teamA, $('#sel-surface').value || 'grass');
      const sB = ENG.summarizeTeam(teamB, $('#sel-surface').value || 'grass');
      $('#sb-name-a').textContent = '🔴 ' + sA.name + ' (' + tSize + 'v' + tSize + ')';
      $('#sb-name-b').textContent = '🔵 ' + sB.name + ' (' + tSize + 'v' + tSize + ')';
      $('#sb-meta-a').textContent = Math.round(sA.totalWeight) + ' kg · ' + sA.weightClass.name + ' · ⚓ ' + (sA.anchor ? sA.anchor.name : '—');
      $('#sb-meta-b').textContent = Math.round(sB.totalWeight) + ' kg · ' + sB.weightClass.name + ' · ⚓ ' + (sB.anchor ? sB.anchor.name : '—');
      renderStyleFreshness('#sb-style-a', { id: 'low_anchor', short: '👥 ' + tSize + 'v' + tSize + ' · ⚓ Ancla', desc: 'Equipo' }, 100);
      renderStyleFreshness('#sb-style-b', { id: 'high_back', short: '👥 ' + tSize + 'v' + tSize + ' · ⚓ Ancla', desc: 'Equipo' }, 100);
      $('#sb-score-a').textContent = '0'; $('#sb-score-b').textContent = '0';
      $('#sb-fouls-a').textContent = 'Faltas TWIF: 0/3'; $('#sb-fouls-b').textContent = 'Faltas TWIF: 0/3';
      $('#sb-pull-info').textContent = ready ? ('Listo · ' + tSize + 'v' + tSize) : ('Faltan tiradores para ' + tSize + 'v' + tSize);
      $('#sb-clock').textContent = '0,0 s';
      const toSnap = (ms) => ms.map((p, idx) => ({ name: p.name, height: p.height, weight: p.weight, skin: p.skin, sex: p.sex, posture: 'standing', isAnchor: idx === ms.length - 1 }));
      $('#arena-wrap').innerHTML = ARENA.renderArenaSVG({
        teamMode: true, profA: { name: sA.name }, profB: { name: sB.name },
        membersA: toSnap(sA.members), membersB: toSnap(sB.members),
        teamWeightA: sA.totalWeight, teamWeightB: sB.totalWeight, syncA: 85, syncB: 85,
        pos: 0, fA: 0, fB: 0, surface: $('#sel-surface').value, weather: $('#sel-weather').value
      });
      $('#telemetry-wrap').innerHTML = ARENA.renderTelemetrySVG([{ t: 0, pos: 0, fA: 0, fB: 0 }]);
      updateFatigueBars({ grip: 100, quads: 100, back: 100 }, { grip: 100, quads: 100, back: 100 }, 0, 0, [], [], { syncA: 85, syncB: 85, bodyAngleA: 44, bodyAngleB: 44 });
      return;
    }
    const { pA, pB } = getSelectedPair();
    if (!pA || !pB) return;
    const surfId = $('#sel-surface').value || 'grass';
    const aA = ENG.anthro(pA, surfId), aB = ENG.anthro(pB, surfId);
    $('#sb-name-a').innerHTML = '<button type="button" class="link-fighter" data-profile-name="' + esc(pA.name) + '">' + (pA.protected ? '🔒 ' : '') + esc(pA.name) + '</button>';
    $('#sb-name-b').innerHTML = '<button type="button" class="link-fighter" data-profile-name="' + esc(pB.name) + '">' + (pB.protected ? '🔒 ' : '') + esc(pB.name) + '</button>';
    $('#sb-meta-a').textContent = pA.weight + ' kg · ' + pA.height + ' cm · OVR ' + aA.ovr + ' · ' + aA.peakPullKgf + ' kgf';
    $('#sb-meta-b').textContent = pB.weight + ' kg · ' + pB.height + ' cm · OVR ' + aB.ovr + ' · ' + aB.peakPullKgf + ' kgf';
    renderStyleFreshness('#sb-style-a', aA.style, 100);
    renderStyleFreshness('#sb-style-b', aB.style, 100);
    renderSupermatchStrip([], 1, pA, pB);
    $('#sb-score-a').textContent = '0'; $('#sb-score-b').textContent = '0';
    $('#sb-fouls-a').textContent = 'Faltas TWIF: 0/3'; $('#sb-fouls-b').textContent = 'Faltas TWIF: 0/3';
    $('#sb-pull-info').textContent = 'Listo para tensar';
    $('#sb-clock').textContent = '0,0 s';
    $('#arena-wrap').innerHTML = ARENA.renderArenaSVG({ profA: pA, profB: pB, pos: 0, fA: 0, fB: 0, surface: $('#sel-surface').value, weather: $('#sel-weather').value });
    $('#telemetry-wrap').innerHTML = ARENA.renderTelemetrySVG([{ t: 0, pos: 0, fA: 0, fB: 0 }]);
    updateFatigueBars({ grip: 100, quads: 100, back: 100 }, { grip: 100, quads: 100, back: 100 }, 0, 0, [], []);
    $('#radar-wrap').innerHTML = CMP.renderRadarSVG(pA, pB) + '<div class="small-txt"><div><span class="badge red">🔴 ' + esc(pA.name) + '</span></div><div class="mt6"><span class="badge blue">🔵 ' + esc(pB.name) + '</span></div></div>';
  }

  let replayTimer = null;
  function stopReplay() {
    if (replayTimer) { clearInterval(replayTimer); replayTimer = null; }
    if ($('#btn-replay-stop')) $('#btn-replay-stop').classList.add('hidden');
  }

  function stopActiveTimer() {
    stopReplay();
    if (state.activeMatch && state.activeMatch.timer) {
      clearInterval(state.activeMatch.timer);
      state.activeMatch.timer = null;
    }
    if (state.activeMatch && state.activeMatch.reviewTimer) {
      clearTimeout(state.activeMatch.reviewTimer);
      state.activeMatch.reviewTimer = null;
    }
  }

  function startSlowMoReplay(speed) {
    const am = state.activeMatch;
    if (!am || !am.res || !am.res.pulls.length) return;
    stopReplay();
    const lastPull = am.res.pulls[am.res.pulls.length - 1];
    const playSteps = lastPull.steps.filter((st) => !st.startPhase);
    const clip = playSteps.slice(Math.max(0, playSteps.length - 18));
    if (!clip.length) return;
    let idx = 0;
    $('#btn-replay-stop').classList.remove('hidden');
    const drawFrame = () => {
      if (idx >= clip.length) { stopReplay(); return; }
      const st = clip[idx++];
      const isEnd = idx === clip.length;
      $('#arena-wrap').innerHTML = ARENA.renderArenaSVG({
        profA: am.profA, profB: am.profB, pos: st.pos, fA: st.fA, fB: st.fB,
        leanA: st.leanA, leanB: st.leanB, tacA: st.tacA, tacB: st.tacB,
        postureA: st.postureA, postureB: st.postureB, balanceA: st.balanceA, balanceB: st.balanceB,
        ropeSlipA: st.ropeSlipA, ropeSlipB: st.ropeSlipB,
        groundRuts: st.groundRuts, uprootedA: st.uprootedA, uprootedB: st.uprootedB,
        ropeWhip: st.ropeWhip, whipPhase: st.whipPhase, lacticZone: st.lacticZone, countdown15: st.countdown15,
        bodyAngleA: st.bodyAngleA, bodyAngleB: st.bodyAngleB,
        cadenceA: st.cadenceA, cadenceB: st.cadenceB,
        ropeLockA: st.ropeLockA, ropeLockB: st.ropeLockB,
        scrambleA: st.scrambleA, scrambleB: st.scrambleB,
        crampA: st.crampA, crampB: st.crampB,
        teamMode: !!am.teamMode,
        membersA: st.membersA, membersB: st.membersB,
        syncA: st.syncA, syncB: st.syncB,
        teamWeightA: am.teamMode && am.res.teamA ? am.res.teamA.totalWeight : null,
        teamWeightB: am.teamMode && am.res.teamB ? am.res.teamB.totalWeight : null,
        bodyAngleA: st.bodyAngleA, bodyAngleB: st.bodyAngleB,
        cadenceA: st.cadenceA, cadenceB: st.cadenceB,
        ropeLockA: st.ropeLockA, ropeLockB: st.ropeLockB,
        scrambleA: st.scrambleA, scrambleB: st.scrambleB,
        crampA: st.crampA, crampB: st.crampB,
        teamMode: !!am.teamMode,
        membersA: st.membersA, membersB: st.membersB,
        syncA: st.syncA, syncB: st.syncB,
        teamWeightA: am.teamMode && am.res.teamA ? am.res.teamA.totalWeight : null,
        teamWeightB: am.teamMode && am.res.teamB ? am.res.teamB.totalWeight : null,
        surface: am.res.opts.surface, weather: am.res.opts.weather,
        winner: isEnd ? lastPull.winner : null, replaySpeed: speed
      });
      updateFatigueBars(st.fatA, st.fatB, st.palmWearA, st.palmWearB, st.burnoutA, st.burnoutB, Object.assign({}, st, { alignmentA: am.res.summary.alignmentA, alignmentB: am.res.summary.alignmentB }));
    renderStyleFreshness('#sb-style-a', am.res.anthA && am.res.anthA.style, st.freshnessA);
    renderStyleFreshness('#sb-style-b', am.res.anthB && am.res.anthB.style, st.freshnessB);
    };
    drawFrame();
    const ms = speed <= 0.25 ? 480 : 260;
    replayTimer = setInterval(drawFrame, ms);
  }

  function startMatchLive(profA, profB, opts) {
    stopActiveTimer();
    const o = Object.assign({
      bestOf: Number($('#sel-bestof').value) || 3,
      surface: $('#sel-surface').value || 'grass',
      weather: $('#sel-weather').value || 'dry',
      ropeType: ($('#sel-rope') && $('#sel-rope').value) || 'natural',
      switchSides: $('#chk-switch-sides').checked,
      timeLimit90: !!($('#chk-timelimit-90') && $('#chk-timelimit-90').checked),
      tourneyMatchId: null,
      isAlbaChallenge: false
    }, opts || {});

    const res = ENG.simulateMatch(profA, profB, o);
    // Aplanar todos los tirones en secuencia para reproducción en vivo SIN SPOILERS
    const flatSteps = [];
    let curScoreA = 0, curScoreB = 0;
    res.pulls.forEach((pl, pIdx) => {
      pl.steps.forEach((st, sIdx) => {
        const isLastStep = sIdx === pl.steps.length - 1;
        if (isLastStep && pl.review) {
          // Frame de revisión arbitral SIN SPOILERS antes de desvelar marcador/ganador
          flatSteps.push({
            pullIdx: pIdx, pullNum: pl.pullNum, switchedSide: pl.switchedSide,
            step: st, isFirst: false, isLast: false, isReview: true, review: pl.review,
            pullWinner: null, pullMethod: null,
            scoreA: curScoreA, scoreB: curScoreB
          });
        }
        const scA = isLastStep && pl.winner === 0 ? curScoreA + 1 : curScoreA;
        const scB = isLastStep && pl.winner === 1 ? curScoreB + 1 : curScoreB;
        flatSteps.push({
          pullIdx: pIdx, pullNum: pl.pullNum, switchedSide: pl.switchedSide,
          step: st, isFirst: sIdx === 0, isLast: isLastStep, isReview: false, review: isLastStep ? pl.review : null,
          pullWinner: isLastStep ? pl.winner : null,
          pullMethod: isLastStep ? pl.method : null,
          pullTag: isLastStep ? pl.pullTag : null,
          pullDur: isLastStep ? pl.durationSec : null,
          scoreA: scA, scoreB: scB
        });
      });
      if (pl.winner === 0) curScoreA++; else curScoreB++;
    });

    state.activeMatch = {
      res, profA, profB, opts: o, flatSteps, ptr: 0, history: [], completedPulls: [],
      timer: null, playing: true, committed: false
    };

    const aA = res.anthA || ENG.anthro(profA, o.surface), aB = res.anthB || ENG.anthro(profB, o.surface);
    $('#sb-name-a').innerHTML = '<button type="button" class="link-fighter" data-profile-name="' + esc(profA.name) + '">' + (profA.protected ? '🔒 ' : '') + esc(profA.name) + '</button>';
    $('#sb-name-b').innerHTML = '<button type="button" class="link-fighter" data-profile-name="' + esc(profB.name) + '">' + (profB.protected ? '🔒 ' : '') + esc(profB.name) + '</button>';
    $('#sb-meta-a').textContent = profA.weight + ' kg · OVR ' + aA.ovr + ' · ' + aA.peakPullKgf + ' kgf';
    $('#sb-meta-b').textContent = profB.weight + ' kg · OVR ' + aB.ovr + ' · ' + aB.peakPullKgf + ' kgf';
    renderStyleFreshness('#sb-style-a', aA.style, 100);
    renderStyleFreshness('#sb-style-b', aB.style, 100);
    renderSupermatchStrip([], o.bestOf, profA, profB);
    $('#live-log').innerHTML = '';
    if (o.isAlbaChallenge) appendLog('⭐ Superpelea de exhibición vs 🔒 ' + profB.name + ': no se juega el cinturón. Cuenta para historial, récord, H2H y ELO.');
    // CERO SPOILERS mientras corre la simulación
    $('#verdict-box').innerHTML = '<div class="muted">⏳ Duelo en curso… El veredicto final y el parte médico oficial se revelarán al concluir la simulación en vivo.</div>';
    $('#btn-pause-match').disabled = false; $('#btn-pause-match').textContent = '⏸ Pausa';
    $('#btn-skip-match').disabled = false;
    $('#btn-replay-05').classList.add('hidden');
    $('#btn-replay-025').classList.add('hidden');
    $('#btn-replay-stop').classList.add('hidden');
    $('#btn-back-tourney').classList.toggle('hidden', !o.tourneyMatchId && !o.isAlbaChallenge);
    $('#radar-wrap').innerHTML = CMP.renderRadarSVG(profA, profB) + '<div class="small-txt"><div><span class="badge red">🔴 ' + esc(profA.name) + '</span></div><div class="mt6"><span class="badge blue">🔵 ' + esc(profB.name) + '</span></div></div>';

    AUDIO.playWhistle();
    AUDIO.speak('Tensen la cuerda. Tiren. ' + profA.name + ' contra ' + profB.name);
    stepPlayback();
    schedulePlayback();
  }

  function schedulePlayback() {
    stopActiveTimer();
    const am = state.activeMatch;
    if (!am || !am.playing) return;
    const speed = Number($('#sel-speed').value) || 2;
    const intervalMs = Math.max(28, Math.round(180 / speed));
    am.timer = setInterval(() => stepPlayback(), intervalMs);
  }

  function appendLog(txt, cls) {
    const box = $('#live-log');
    const div = document.createElement('div');
    div.className = 'log-item' + (cls ? ' ' + cls : '');
    div.textContent = txt;
    box.prepend(div);
  }

  function playedTeamWeight(am, side, pullNum) {
    const team = side === 0 ? am.res.teamA : am.res.teamB;
    let w = team.totalWeight;
    (am.res.summary.substitutions || []).forEach((x) => {
      if (!x.blocked && x.side === side && (pullNum == null || x.pullNum <= pullNum)) w = x.newTotalKg;
    });
    return w;
  }

  function stepPlayback() {
    const am = state.activeMatch;
    if (!am) return;
    if (am.ptr >= am.flatSteps.length) { finishLiveMatch(); return; }
    const frame = am.flatSteps[am.ptr++];
    const st = frame.step;
    if (am.teamMode && frame.isFirst) {
      [0, 1].forEach((side) => {
        const team = side === 0 ? am.res.teamA : am.res.teamB;
        const mem = side === 0 ? st.membersA : st.membersB;
        const anchor = mem && mem.length ? mem[mem.length - 1].name : (team.anchor ? team.anchor.name : '');
        $('#sb-meta-' + (side === 0 ? 'a' : 'b')).textContent = Math.round(playedTeamWeight(am, side, frame.pullNum)) + ' kg · ' + team.weightClass.name + ' · ⚓ ' + anchor;
      });
    }
    if ($('#live-subs')) {
      const shownSubs = am.teamMode ? (am.res.summary.substitutions || []).filter((x) => x.pullNum <= frame.pullNum) : [];
      $('#live-subs').classList.toggle('hidden', !shownSubs.length);
      $('#live-subs').innerHTML = shownSubs.map((x) => '<div data-sub="' + (x.blocked ? 'blocked' : 'in') + '"><b>T' + x.pullNum + '</b> · ' + esc(x.text) + '</div>').join('');
    }
    if (frame.isFirst) {
      am.history = [];
      if (am.teamMode && am.res.summary.substitutions && frame.pullNum > 1) {
        am.res.summary.substitutions.filter((sub) => sub.pullNum === frame.pullNum).forEach((sub) => appendLog(sub.text, sub.blocked ? 'foul' : 'win'));
      }
      appendLog('🪢 Tirón ' + frame.pullNum + (frame.switchedSide ? ' (Cambio oficial de lado)' : '') + ' · ' + (am.res.summary.ropeName || 'Fibra natural') + ' · Protocolo arbitral');
    }
    if (frame.isReview) {
      AUDIO.playReviewBeep();
      appendLog('📺 REVISIÓN ARBITRAL EN CURSO · ' + frame.review.reason, 'review');
      $('#sb-score-a').textContent = String(frame.scoreA);
      $('#sb-score-b').textContent = String(frame.scoreB);
      $('#sb-pull-info').textContent = '📺 REVISIÓN ARBITRAL EN CURSO';
      $('#verdict-box').innerHTML = '<div class="muted">⏳ <b>Revisión arbitral en curso…</b> Evaluando ' + esc(frame.review.reason) + ' sin spoilers.</div>';
      $('#arena-wrap').innerHTML = ARENA.renderArenaSVG({
        profA: am.profA, profB: am.profB, pos: st.pos, fA: st.fA, fB: st.fB,
        leanA: st.leanA, leanB: st.leanB, tacA: st.tacA, tacB: st.tacB,
        postureA: st.postureA, postureB: st.postureB, balanceA: st.balanceA, balanceB: st.balanceB,
        groundRuts: st.groundRuts, uprootedA: st.uprootedA, uprootedB: st.uprootedB,
        ropeWhip: st.ropeWhip, whipPhase: st.whipPhase, lacticZone: st.lacticZone, countdown15: st.countdown15,
        bodyAngleA: st.bodyAngleA, bodyAngleB: st.bodyAngleB,
        cadenceA: st.cadenceA, cadenceB: st.cadenceB,
        ropeLockA: st.ropeLockA, ropeLockB: st.ropeLockB,
        scrambleA: st.scrambleA, scrambleB: st.scrambleB,
        crampA: st.crampA, crampB: st.crampB,
        teamMode: !!am.teamMode,
        membersA: st.membersA, membersB: st.membersB,
        syncA: st.syncA, syncB: st.syncB,
        teamWeightA: am.teamMode && am.res.teamA ? playedTeamWeight(am, 0, frame.pullNum) : null,
        teamWeightB: am.teamMode && am.res.teamB ? playedTeamWeight(am, 1, frame.pullNum) : null,
        surface: am.res.opts.surface, weather: am.res.opts.weather, ropeType: am.res.opts.ropeType || 'natural',
        coachOrderA: st.coachOrderA, coachOrderB: st.coachOrderB,
        alignmentA: am.res.summary.alignmentA, alignmentB: am.res.summary.alignmentB,
        winner: null, reviewActive: true, reviewReason: frame.review.reason
      });
      stopActiveTimer();
      am.reviewTimer = setTimeout(() => { am.reviewTimer = null; if (am.playing) { stepPlayback(); schedulePlayback(); } }, 1800);
      return;
    }
    if (!st.startPhase) am.history.push({ t: st.t, pos: st.pos, fA: st.fA, fB: st.fB });
    if (st.startPhase === 'go') AUDIO.playWhistle();
    if (st.startPhase === 'false_start') AUDIO.playFoul();
    if (st.ropeSlipA || st.ropeSlipB) AUDIO.playRopeSlip();
    if (st.event) {
      const isFoul = st.event.includes('Aviso') || st.event.includes('SALIDA EN FALSO');
      const isFall = st.event.includes('CAE AL SUELO') || st.event.includes('pierde el apoyo') || st.event.includes('COLAPSO');
      const isSlip = st.event.includes('RESBALÓN') || st.event.includes('HUELLA');
      const isWhip = st.event.includes('LATIGAZO');
      const isLactic = st.event.includes('LÁCTICA') || st.event.includes('CALAMBRE') || st.event.includes('TIRÓN EN ESPALDA');
      appendLog((st.startPhase ? '[Salida] ' : '[' + st.t.toFixed(1) + 's] ') + st.event, isFoul ? 'foul' : (isLactic ? 'lactic' : (isWhip ? 'whip' : (isSlip ? 'slip' : (isFall ? 'fall' : '')))));
      if (isFoul && !st.startPhase) AUDIO.playFoul();
    }
    if (am.ptr % 12 === 0 && (st.fA + st.fB) > 160) AUDIO.playRopeCreak();

    $('#sb-score-a').textContent = String(frame.scoreA);
    $('#sb-score-b').textContent = String(frame.scoreB);
    $('#sb-fouls-a').textContent = 'Faltas TWIF: ' + st.foulsA + '/3';
    $('#sb-fouls-b').textContent = 'Faltas TWIF: ' + st.foulsB + '/3';
    $('#sb-pull-info').textContent = 'Tirón ' + frame.pullNum + ' · ' + am.res.summary.surfaceName + ' · ' + (am.res.summary.ropeName || 'Fibra natural');
    $('#sb-clock').textContent = st.t.toFixed(1).replace('.', ',') + ' s';

    $('#arena-wrap').innerHTML = ARENA.renderArenaSVG({
      profA: am.profA, profB: am.profB, pos: st.pos, fA: st.fA, fB: st.fB,
      leanA: st.leanA, leanB: st.leanB, tacA: st.tacA, tacB: st.tacB,
      postureA: st.postureA, postureB: st.postureB, balanceA: st.balanceA, balanceB: st.balanceB,
      ropeSlipA: st.ropeSlipA, ropeSlipB: st.ropeSlipB, startPhase: st.startPhase,
      groundRuts: st.groundRuts, uprootedA: st.uprootedA, uprootedB: st.uprootedB,
      ropeWhip: st.ropeWhip, whipPhase: st.whipPhase, lacticZone: st.lacticZone, countdown15: st.countdown15,
      bodyAngleA: st.bodyAngleA, bodyAngleB: st.bodyAngleB,
      cadenceA: st.cadenceA, cadenceB: st.cadenceB,
      ropeLockA: st.ropeLockA, ropeLockB: st.ropeLockB,
      scrambleA: st.scrambleA, scrambleB: st.scrambleB,
      crampA: st.crampA, crampB: st.crampB,
      teamMode: !!am.teamMode, membersA: st.membersA, membersB: st.membersB,
      syncA: st.syncA, syncB: st.syncB,
      teamWeightA: am.teamMode && am.res.teamA ? playedTeamWeight(am, 0, frame.pullNum) : null,
      teamWeightB: am.teamMode && am.res.teamB ? playedTeamWeight(am, 1, frame.pullNum) : null,
      surface: am.res.opts.surface, weather: am.res.opts.weather, ropeType: am.res.opts.ropeType || 'natural',
      coachOrderA: st.coachOrderA, coachOrderB: st.coachOrderB,
      alignmentA: am.res.summary.alignmentA, alignmentB: am.res.summary.alignmentB,
      winner: frame.pullWinner
    });
    $('#telemetry-wrap').innerHTML = ARENA.renderTelemetrySVG(am.history);
    updateFatigueBars(st.fatA, st.fatB, st.palmWearA, st.palmWearB, st.burnoutA, st.burnoutB, st);

    if (frame.isLast) {
      const wName = frame.pullWinner === 0 ? am.profA.name : am.profB.name;
      appendLog('🏆 Fin del Tirón ' + frame.pullNum + ': gana ' + wName + ' (' + frame.pullMethod + (frame.pullTag ? ' · ' + frame.pullTag : '') + ')', 'win');
      am.completedPulls.push({ pullNum: frame.pullNum, winner: frame.pullWinner, durationSec: frame.pullDur || st.t, tag: frame.pullTag || '⚖️ Táctico' });
      renderSupermatchStrip(am.completedPulls, am.opts.bestOf, am.profA, am.profB);
    }
    if (am.ptr >= am.flatSteps.length) finishLiveMatch();
  }

  async function commitMatchOutcome(res, profA, profB, opts) {
    const s = res.summary;
    const liveA = findProfileById(profA.id) || profA;
    const liveB = findProfileById(profB.id) || profB;
    CAR.applyMatchToProfile(liveA, res, 0, state.medSusp);
    CAR.applyMatchToProfile(liveB, res, 1, state.medSusp);
    const dElo = ELO.recordMatch(state.elo, liveA.name, liveB.name, s.winner, s.sweep);
    HOF.recordH2H(state.h2h, liveA.name, liveB.name, s.winner, s.scores);
    state.records = HOF.updateRecords(state.records, res, s.winner === 0 ? liveA : liveB);
    const isAlba = !!(opts && opts.isAlbaChallenge);
    // La superpelea de exhibición no da ni quita el cinturón ni cuenta como defensa.
    if (!isAlba) {
      state.belt = HOF.updateBelt(state.belt, s.winnerName, s.loserName, s.surfaceName, opts && opts.tourneyMatchId ? 'Torneo oficial' : 'Duelo 1v1');
    }

    const slimFight = {
      id: res.id,
      ...(isAlba ? { isAlbaChallenge: true, exhibition: true, context: 'Superpelea de exhibición vs 🔒 ' + liveB.name + ' (no vale título)' } : {}), ts: res.ts, nameA: liveA.name, nameB: liveB.name,
      winnerName: s.winnerName, scores: s.scores, method: s.method,
      surfaceName: s.surfaceName, durationSec: s.durationSec, peakA: s.peakA, peakB: s.peakB
    };
    state.fights.unshift(slimFight);
    if (state.fights.length > 120) state.fights.length = 120;
    if (DB.isAvailable()) await DB.put('fights', slimFight);

    if (!isAlba && opts && opts.tourneyMatchId && state.tourney) {
      TRN.recordResult(state.tourney, opts.tourneyMatchId, s.winner, s.scores, s.method);
      if (state.tourney.finished && !state.tourney.hofRecorded) {
        state.tourney.hofRecorded = true;
        const cNm = TRN.nameOf(state.tourney, state.tourney.champion);
        const rNm = TRN.nameOf(state.tourney, state.tourney.runnerUp);
        const tNm = TRN.nameOf(state.tourney, state.tourney.third);
        state.hof = HOF.recordTourney(state.hof, state.tourney, cNm, rNm, tNm);
        state.belt = HOF.awardTournamentBelt(state.belt, cNm, rNm, s.surfaceName, 'Campeón Edición #' + state.tourney.edition);
      }
    }
    if (opts && opts.isAlbaChallenge && state.tourney) {
      state.hof = HOF.recordAlbaChallenge(state.hof, liveA.name, liveB.name, s.winnerName, s.scores, s.method);
      state.tourney.albaChallenge = { winnerName: s.winnerName, scores: s.scores, method: s.method, ts: Date.now(), exhibition: true };
    }

    await saveProfilesAll();
    await saveMetaAll();
    return dElo;
  }

  async function finishLiveMatch() {
    stopActiveTimer();
    const am = state.activeMatch;
    if (!am || am.committed) return;
    am.committed = true; am.playing = false;
    $('#btn-pause-match').disabled = true;
    $('#btn-skip-match').disabled = true;
    $('#btn-replay-05').classList.remove('hidden');
    $('#btn-replay-025').classList.remove('hidden');
    AUDIO.playWin();
    const s = am.res.summary;
    if (s.pullSummaries && s.pullSummaries.length) renderSupermatchStrip(s.pullSummaries, am.opts.bestOf, am.profA, am.profB);
    renderStyleFreshness('#sb-style-a', s.styleA, s.freshnessA);
    renderStyleFreshness('#sb-style-b', s.styleB, s.freshnessB);
    AUDIO.speak('Victoria para ' + s.winnerName + ', ' + s.scores[0] + ' a ' + s.scores[1]);

    if (am.teamMode) {
      // Actualizar bajas médicas reales para integrantes lesionados del equipo
      const applyTeamMed = (medList) => (medList || []).forEach((m) => {
        const prof = findProfileById(m.id);
        if (!prof) return;
        const c = CAR.ensureCareer(prof);
        c.damage = Math.min(100, Math.round(((c.damage || 0) + (m.damageDelta || 0)) * 10) / 10);
        if (m.suspDays > 0 && m.injuries && m.injuries.length) {
          const top = m.injuries.reduce((a, b) => ((b.days || 0) > (a.days || 0) ? b : a), m.injuries[0]);
          const sKey = ELO.normName(prof.name); const nowTs = Date.now(); const uTs = nowTs + m.suspDays * 86400000;
          if (!state.medSusp[sKey] || state.medSusp[sKey].untilTs < uTs) state.medSusp[sKey] = { name: prof.name, reason: top.name, days: m.suspDays, untilTs: uTs, issuedTs: nowTs };
        }
      });
      applyTeamMed(am.res.teamMedical[0]);
      applyTeamMed(am.res.teamMedical[1]);
      if (am.opts && am.opts.tourneyMatchId && state.tourney && state.tourney.teamMode) {
        recordTourneyNightFatigue(state.tourney, am.res, am.opts.tourneyMatchId);
        TRN.recordResult(state.tourney, am.opts.tourneyMatchId, s.winner, s.scores, s.method);
        if (state.tourney.finished && !state.tourney.hofRecorded) {
          state.tourney.hofRecorded = true;
          state.hof.teamEditions = state.hof.teamEditions || [];
          state.hof.teamEditions.unshift({
            edition: state.tourney.edition, format: state.tourney.teamSize + 'v' + state.tourney.teamSize + ' ' + state.tourney.format,
            champion: TRN.nameOf(state.tourney, state.tourney.champion),
            runnerUp: TRN.nameOf(state.tourney, state.tourney.runnerUp),
            third: state.tourney.third ? TRN.nameOf(state.tourney, state.tourney.third) : '—'
          });
        }
      }
      await saveProfilesAll(); await saveMetaAll();
      const fmtTeamMed = (tName, list) => {
        const inj = (list || []).filter((m) => m.injuries && m.injuries.length);
        if (!inj.length) return '<div class="med-item">✅ <b>' + esc(tName) + '</b>: Bloque sin lesiones clínicas relevantes.</div>';
        return '<div class="med-item">🏥 <b>' + esc(tName) + '</b>: ' + inj.slice(0, 4).map((m) => (m.isAnchor ? '⚓ ' : '') + '<b>' + esc(m.name) + '</b> (' + m.injuries.map((i) => esc(i.name) + (i.days ? ' · ' + i.days + 'd baja' : '')).join(', ') + ')').join(' · ') + '</div>';
      };
      const subsHtml = (s.substitutions && s.substitutions.length)
        ? ('<div class="med-item">' + s.substitutions.map((x) => esc(x.text)).join(' · ') + '</div>') : '';
      $('#verdict-box').innerHTML = '<div class="verdict-head">🏆 GANA ' + esc(s.winnerName.toUpperCase()) + ' (' + s.scores[0] + '–' + s.scores[1] + ') · ' + esc(am.res.format) + '</div>' +
        '<div class="small-txt muted">Método: ' + esc(s.method) + ' · Cuerda: ' + esc(s.ropeName || 'Fibra natural') + ' · 📏 Alineación: 🔴 ' + (s.alignmentA || 100) + '% vs 🔵 ' + (s.alignmentB || 100) + '% · Duración: ' + s.durationSec + ' s · Pesos: 🔴 ' + Math.round(s.totalWeightA) + ' kg vs 🔵 ' + Math.round(s.totalWeightB) + ' kg · Picos: 🔴 ' + s.peakA + ' vs 🔵 ' + s.peakB + ' kgf</div>' +
        subsHtml + fmtTeamMed(am.res.teamA.name, am.res.teamMedical[0]) + fmtTeamMed(am.res.teamB.name, am.res.teamMedical[1]);
      return;
    }
    const dElo = await commitMatchOutcome(am.res, am.profA, am.profB, am.opts);
    const mA = am.res.medical[0], mB = am.res.medical[1];
    const fmtMed = (name, m) => {
      if (!m.injuries.length) return '<div class="med-item">✅ <b>' + esc(name) + '</b>: Sin lesiones clínicas · Pico ' + m.peakForceKgf + ' kgf · Daño +' + m.damageDelta + '%</div>';
      return '<div class="med-item">🏥 <b>' + esc(name) + '</b>: ' + m.injuries.map((i) => esc(i.name) + (i.days ? ' (' + i.days + ' días baja)' : '')).join(' · ') + '</div>';
    };
    if (am.opts && am.opts.tourneyMatchId && state.tourney && !state.tourney.teamMode) {
      recordTourneyNightFatigue(state.tourney, am.res, am.opts.tourneyMatchId);
      await saveMetaAll();
    }
    $('#verdict-box').innerHTML = '<div class="verdict-head">🏆 GANA ' + esc(s.winnerName.toUpperCase()) + ' (' + s.scores[0] + '–' + s.scores[1] + ')</div>' +
      '<div class="small-txt muted">Método: ' + esc(s.method) + ' · Cuerda: ' + esc(s.ropeName || 'Fibra natural') + ' · Duración total: ' + s.durationSec + ' s · Pico kgf: 🔴 ' + s.peakA + ' vs 🔵 ' + s.peakB + ' · Caídas al suelo: 🔴 ' + (s.fallsA || 0) + ' / 🔵 ' + (s.fallsB || 0) + ' · ELO: ' + (dElo.deltaA >= 0 ? '+' : '') + dElo.deltaA + ' / ' + (dElo.deltaB >= 0 ? '+' : '') + dElo.deltaB + '</div>' +
      fmtMed(am.profA.name, mA) + fmtMed(am.profB.name, mB);
  }

  // ==================== RESUMEN MÉDICO ====================
  function renderMedical() {
    const active = CAR.listActiveSuspensions(state.medSusp);
    $('#med-active-list').innerHTML = active.length
      ? active.map((r) => '<div class="lib-item"><div><span class="badge red">🏥 BAJA ACTIVA</span> <button type="button" class="link-fighter" data-profile-name="' + esc(r.name) + '">' + esc(r.name) + '</button> · ' + esc(r.reason) + '</div><div class="row-gap"><span class="badge gold">⏱ ' + CAR.formatCountdown(r.remMs) + '</span><button type="button" class="btn ghost small" data-clear-susp="' + esc(r.key) + '">Dar alta</button></div></div>').join('')
      : '<div class="muted">✅ Ningún competidor está actualmente de baja médica.</div>';

    if (!state.profiles.length) { $('#med-roster-table').innerHTML = '<div class="muted">Sin competidores.</div>'; return; }
    $('#med-roster-table').innerHTML = '<table class="tbl"><thead><tr><th>Competidor</th><th>Estado</th><th>Daño acumulado</th><th>Última lesión</th></tr></thead><tbody>' +
      state.profiles.map((p) => {
        const c = CAR.ensureCareer(p);
        const susp = CAR.getActiveSuspension(state.medSusp, p.name);
        const lastInj = c.injuriesLog && c.injuriesLog[0] ? c.injuriesLog[0].name : 'Sin incidencias';
        return '<tr><td>' + (p.protected ? '🔒 ' : '') + '<button type="button" class="link-fighter" data-profile-name="' + esc(p.name) + '">' + esc(p.name) + '</button></td>' +
          '<td>' + (susp ? '<span class="badge red">Baja ' + CAR.formatCountdown(susp.remMs) + '</span>' : '<span class="badge ok">Apto</span>') + '</td>' +
          '<td>' + Math.round(c.damage || 0) + '%</td><td class="muted">' + esc(lastInj) + '</td></tr>';
      }).join('') + '</tbody></table>';
  }

  // ==================== CARRERA ====================
  function renderCareer() {
    if (!state.profiles.length) { $('#career-table').innerHTML = '<div class="muted">Sin competidores en plantilla.</div>'; }
    else {
      const rows = state.profiles.slice().sort((a, b) => ELO.getRating(state.elo, b.name) - ELO.getRating(state.elo, a.name));
      $('#career-table').innerHTML = '<table class="tbl"><thead><tr><th>#</th><th>Competidor</th><th>ELO</th><th>V-D</th><th>Tirones</th><th>Racha</th><th>Pico kgf</th><th>Estado</th></tr></thead><tbody>' +
        rows.map((p, i) => {
          const c = CAR.ensureCareer(p), r = ELO.getRating(state.elo, p.name);
          const susp = CAR.getActiveSuspension(state.medSusp, p.name);
          return '<tr><td>' + (i + 1) + '</td><td>' + (p.protected ? '🔒 ' : '') + '<button type="button" class="link-fighter" data-profile-name="' + esc(p.name) + '">' + esc(p.name) + '</button></td>' +
            '<td><b>' + r + '</b></td><td>' + c.wins + '-' + c.losses + '</td><td>' + c.pullsWon + '-' + c.pullsLost + '</td><td>' + c.streak + ' (máx ' + c.bestStreak + ')</td><td>' + (c.peakForceKgf || 0) + '</td>' +
            '<td>' + (susp ? '<span class="badge red">Baja ' + susp.daysLeft + 'd</span>' : '<span class="badge ok">Apto</span>') + '</td></tr>';
        }).join('') + '</tbody></table>';
    }
    $('#fights-history').innerHTML = state.fights.length
      ? '<table class="tbl"><thead><tr><th>Duelo</th><th>Ganador</th><th>Marcador</th><th>Método</th><th>Superficie</th><th>Picos kgf</th></tr></thead><tbody>' +
        state.fights.slice(0, 25).map((f) => '<tr><td>' + esc(f.nameA) + ' vs ' + esc(f.nameB) + '</td><td><b>' + esc(f.winnerName) + '</b></td><td>' + (f.scores ? f.scores.join('–') : '') + '</td><td class="muted">' + esc(f.method) + '</td><td>' + esc(f.surfaceName) + '</td><td>' + f.peakA + ' / ' + f.peakB + '</td></tr>').join('') + '</tbody></table>'
      : '<div class="muted">Todavía no se ha disputado ningún duelo.</div>';
  }

  // ==================== TORNEO ====================
  let ppvHandlersBound = false;
  function bindPPVHandlers(w) {
    if (ppvHandlersBound) return;
    ppvHandlersBound = true;
    w.addEventListener('click', (ev) => {
      const b = ev.target.closest('button');
      if (!b) return;
      const cd = state.countdown;
      if (b.id === 'btn-ppv-fs') { if (w.requestFullscreen) w.requestFullscreen().catch(() => {}); return; }
      if (b.id === 'btn-ppv-15m') {
        const base = cd.scheduled && cd.targetTs > Date.now() ? cd.targetTs : Date.now();
        cd.targetTs = base + 15 * 60000; cd.scheduled = true;
        const v = CD.madridInputValues(cd.targetTs); cd.dateStr = v.date; cd.timeStr = v.time;
        saveMetaAll(); renderPPVBox(true);
        return;
      }
      if (b.id === 'btn-ppv-now') { cd.targetTs = Date.now() - 1000; cd.scheduled = true; saveMetaAll(); renderPPVBox(true); return; }
      if (b.id === 'btn-ppv-clear') { cd.scheduled = false; cd.targetTs = null; saveMetaAll(); renderPPVBox(true); return; }
      if (b.id === 'btn-ppv-schedule') {
        const title = ($('#ppv-in-title').value || '').trim();
        const d = $('#ppv-in-date').value, t = $('#ppv-in-time').value;
        const msg = $('#ppv-sched-msg');
        const ts = CD.madridToUtcTs(d, t);
        if (ts == null) { msg.textContent = 'Elige una fecha y una hora peninsular válidas.'; msg.className = 'ppv-sched-msg err'; return; }
        if (title) cd.title = title;
        cd.dateStr = d; cd.timeStr = t; cd.targetTs = ts; cd.scheduled = true;
        saveMetaAll();
        renderPPVBox(true);
        const m2 = $('#ppv-sched-msg');
        if (m2) { m2.textContent = '✅ Programada: ' + CD.formatMadrid(ts) + (ts <= Date.now() ? ' (ya ha comenzado)' : ''); m2.className = 'ppv-sched-msg ok'; }
      }
    });
  }

  function renderPPVBox(force) {
    const w = $('#ppv-countdown-wrap');
    if (!w) return;
    bindPPVHandlers(w);
    if (force || !w.querySelector('.ppv-box')) w.innerHTML = CD.renderBoxHTML(state.countdown, Date.now());
    else CD.tick(w, state.countdown, Date.now());
  }


  // ==================== v1.6: DESGASTE NOCTURNO Y REVISIÓN MÉDICA DE TORNEO ====================
  function ensureTourneyNightState(t) {
    if (!t) return;
    if (!t.nightFatigue) t.nightFatigue = {};
    if (!t.walkovers) t.walkovers = {};
  }

  function tourneyMedicalCheck(t, prof, ctxMatch) {
    return ENG.preMatchMedicalCheck(prof, t.nightFatigue[prof.id] || null, CAR.getActiveSuspension(state.medSusp, prof.name), {
      createdTs: t.createdTs || 1,
      grandFinal: !!(ctxMatch && (ctxMatch.id === 'GF-1' || ctxMatch.id === 'GF-RESET' || ctxMatch.id === 'PO-FIN')),
      previousInjuryReviewed: !!(t.previousInjuriesReviewed && t.previousInjuriesReviewed[prof.id])
    });
  }

  function recordTourneyNightFatigue(t, res, matchId) {
    if (!t || !res) return;
    ensureTourneyNightState(t);
    const m = TRN.getMatch(t, matchId);
    if (!m) return;
    const save = (id, st, med, teamSize) => {
      if (!st) return;
      const prev = t.nightFatigue[id] || {};
      t.nightFatigue[id] = ENG.recoverNightFatigue({
        grip: st.grip, quads: st.quads, back: st.back, palmWear: st.palmWear,
        roundsPlayed: (prev.roundsPlayed || 0) + 1,
        weather: res.opts ? res.opts.weather : (t.opts && t.opts.weather),
        ropeType: res.opts ? res.opts.ropeType : (t.opts && t.opts.ropeType),
        medical: med || { injuries: [] },
        teamSize: teamSize || 1,
        seed: t.id + '|' + t.edition + '|' + matchId + '|' + id + '|' + ((prev.roundsPlayed || 0) + 1)
      });
    };
    if (res.teamMode) {
      [0, 1].forEach((side) => {
        const list = side === 0 ? res.summary.finalMembersA : res.summary.finalMembersB;
        const meds = (res.teamMedical && res.teamMedical[side]) || [];
        (list || []).forEach((st) => {
          const team = t.teamMap && t.teamMap[side === 0 ? m.a : m.b];
          save(st.id, st, meds.find((x) => x.id === st.id), team ? team.members.length : (t.teamSize || 4));
          // El cambio entre tiradas ya se ha producido: el reserva que entró permanece en la alineación del torneo.
        });
        (res.removedMembers || []).filter((x) => x.side === side).forEach((st) => {
          const team0 = t.teamMap && t.teamMap[side === 0 ? m.a : m.b];
          save(st.id, st, { injuries: [] }, team0 ? team0.members.length : (t.teamSize || 4));
        });
        const team = t.teamMap && t.teamMap[side === 0 ? m.a : m.b];
        if (team && list && list.length === team.members.length) {
          const pool = team.members.concat(team.reserves || []);
          const members = list.map((st) => pool.find((x) => x.id === st.id));
          if (members.every(Boolean)) {
            const ids = new Set(members.map((x) => x.id));
            team.reserves = pool.filter((x) => !ids.has(x.id));
            team.members = members;
          }
        }
      });
    } else {
      save(m.a, res.summary.finalFatA, res.medical && res.medical[0], 1);
      save(m.b, res.summary.finalFatB, res.medical && res.medical[1], 1);
    }
  }

  function assignTourneyReserves(teams, spares, tSize) {
    const remaining = spares.slice();
    teams.forEach((tm) => {
      tm.reserves = []; tm.coachQuality = 7;
      tm.twifLimitKg = ENG.twifLimitForTeam(tm.members.reduce((s, x) => s + x.weight, 0), tSize);
    });
    for (let round = 0; round < 2 && remaining.length; round++) {
      teams.forEach((tm) => {
        if (!remaining.length) return;
        const total = tm.members.reduce((s, x) => s + x.weight, 0);
        // Preferir reservas que puedan sustituir legalmente a cualquier titular.
        remaining.sort((x, y) => x.weight - y.weight);
        let best = -1;
        if (round === 0) {
          // Entre los legales para el titular más ligero, elegir el más parecido al peso medio.
          const lightest = Math.min.apply(null, tm.members.map((x) => x.weight));
          let bestScore = Infinity;
          remaining.forEach((r, i) => {
            const legal = total - lightest + r.weight <= tm.twifLimitKg;
            const score = (legal ? 0 : 1000) + (legal ? Math.abs(r.weight - total / tm.members.length) : r.weight);
            if (score < bestScore) { bestScore = score; best = i; }
          });
          // Si otro equipo espera reserva, no repartir de forma que agote necesariamente a los ligeros:
          if (best < 0) best = 0;
        } else best = 0;
        tm.reserves.push(remaining.splice(best, 1)[0]);
      });
    }
  }

  function checkTeamPreMatchMedical(t, team, match) {
    ensureTourneyNightState(t);
    const initialKg = team.members.reduce((s, m) => s + m.weight, 0);
    if (!team.twifLimitKg) team.twifLimitKg = ENG.twifLimitForTeam(initialKg, team.members.length);
    const limitKg = team.twifLimitKg;
    if (!Array.isArray(team.reserves)) team.reserves = [];
    const log = [];
    let failure = null;
    for (let i = 0; i < team.members.length; i++) {
      const mem = team.members[i];
      const live = findProfileById(mem.id) || mem;
      const chk = tourneyMedicalCheck(t, Object.assign({}, mem, { career: live.career }), match);
      if (chk.cleared) continue;
      const usedIds = new Set(team.members.map((x) => x.id));
      const baseW = team.members.reduce((s, x, idx) => s + (idx === i ? 0 : x.weight), 0);
      const legalRes = team.reserves
        .filter((r) => !usedIds.has(r.id))
        .filter((r) => (baseW + r.weight) <= limitKg && tourneyMedicalCheck(t, findProfileById(r.id) || r, match).cleared)
        .sort((x, y) => bScore(y) - bScore(x))[0];
      if (legalRes) {
        team.members[i] = legalRes;
        team.reserves = team.reserves.filter((r) => r.id !== legalRes.id);
        // El retirado pasa al banquillo y solo podrá volver si supera una nueva revisión médica.
        team.reserves.push(mem);
        const text = '🔁 Revisión médica en ' + team.name + ': ' + mem.name + ' retirado (' + chk.reason + '), entra reserva ' + legalRes.name;
        log.push(text);
        if (match) {
          if (!t.medicalSubs) t.medicalSubs = {};
          if (!t.medicalSubs[match.id]) t.medicalSubs[match.id] = [];
          t.medicalSubs[match.id].push({ team: team.id, outId: mem.id, inId: legalRes.id, text, totalKg: baseW + legalRes.weight, limitKg });
        }
      } else if (!failure) {
        failure = mem.name + ' retirado (' + chk.reason + ') sin reserva legal TWIF';
      }
    }
    function bScore(r) {
      const nf = t.nightFatigue[r.id];
      return nf ? (nf.grip + nf.quads + nf.back) / 3 : 100;
    }
    if (log.length) team.totalWeight = Math.round(team.members.reduce((s, x) => s + x.weight, 0) * 10) / 10;
    return { cleared: !failure, reason: failure, log };
  }

  function getTourneyInitialState(t, match) {
    ensureTourneyNightState(t);
    const prepared = (prof) => {
      if (!prof) return null;
      const nf = t.nightFatigue[prof.id] || null;
      const susp = CAR.getActiveSuspension(state.medSusp, prof.name);
      if (!susp) return nf;
      // Vendaje y tratamiento: el tirador puede continuar con lesiones leves o moderadas, pero pierde algo de energía.
      const base = nf || { grip: 100, quads: 100, back: 100, palmWear: 0, roundsPlayed: 0 };
      return Object.assign({}, base, {
        grip: Math.max(0, base.grip - 5), quads: Math.max(0, base.quads - 4), back: Math.max(0, base.back - 4)
      });
    };
    if (t.teamMode && t.teamMap) {
      const tA = t.teamMap[match.a], tB = t.teamMap[match.b];
      const byId = {};
      [tA, tB].forEach((tm) => {
        if (!tm) return;
        tm.members.concat(tm.reserves || []).forEach((m) => {
          const v = prepared(m);
          if (v) byId[m.id] = v;
        });
      });
      return {
        byId,
        membersA: (tA && tA.members || []).map(prepared),
        membersB: (tB && tB.members || []).map(prepared)
      };
    }
    return { a: prepared(findProfileById(match.a)), b: prepared(findProfileById(match.b)) };
  }

  async function resolveTourneyWalkoverIfNeeded(t, next) {
    ensureTourneyNightState(t);
    let cA, cB;
    if (t.teamMode && t.teamMap) {
      const tA = t.teamMap[next.a], tB = t.teamMap[next.b];
      if (!tA || !tB) return false;
      cA = checkTeamPreMatchMedical(t, tA, next);
      cB = checkTeamPreMatchMedical(t, tB, next);
      const logs = cA.log.concat(cB.log);
      if (logs.length && $('#tourney-msg')) $('#tourney-msg').textContent = logs.join(' · ');
    } else {
      const pA = findProfileById(next.a), pB = findProfileById(next.b);
      if (!pA || !pB) return false;
      cA = tourneyMedicalCheck(t, pA, next);
      cB = tourneyMedicalCheck(t, pB, next);
      if (!cA.cleared) cA = Object.assign({}, cA, { reason: pA.name + ': ' + cA.reason });
      if (!cB.cleared) cB = Object.assign({}, cB, { reason: pB.name + ': ' + cB.reason });
    }
    // La retirada programada se aplica al cruce revisado; después vuelve a evaluarse al tirador.
    if (!t.teamMode) {
      [next.a, next.b].forEach((id, side) => {
        const nf = t.nightFatigue[id];
        if (nf && (side === 0 ? !cA.cleared : !cB.cleared)) { nf.withdrawReason = null; nf.finalWithdraw = false; }
      });
    } else if (t.teamMap) {
      [next.a, next.b].forEach((id) => {
        const tm = t.teamMap[id];
        tm.members.concat(tm.reserves || []).forEach((m) => {
          const nf = t.nightFatigue[m.id];
          if (nf) { nf.withdrawReason = null; nf.finalWithdraw = false; }
        });
      });
    }
    if (!t.previousInjuriesReviewed) t.previousInjuriesReviewed = {};
    const reviewed = t.teamMode && t.teamMap
      ? [t.teamMap[next.a], t.teamMap[next.b]].flatMap((tm) => tm.members.concat(tm.reserves || [])).map((m) => m.id)
      : [next.a, next.b];
    reviewed.forEach((id) => { t.previousInjuriesReviewed[id] = true; });

    if (!cA.cleared || !cB.cleared) {
      const both = !cA.cleared && !cB.cleared;
      let winSide = !cA.cleared && cB.cleared ? 1 : 0;
      if (both) {
        // Si ambos quedan retirados, avanza el competidor con mejor estado físico disponible.
        const score = (id) => {
          if (t.teamMode && t.teamMap) {
            const ms = t.teamMap[id].members;
            return ms.reduce((s, m) => { const f = t.nightFatigue[m.id]; return s + (f ? (f.grip + f.quads + f.back) / 3 : 100); }, 0) / Math.max(1, ms.length);
          }
          const f = t.nightFatigue[id];
          return f ? (f.grip + f.quads + f.back) / 3 : 100;
        };
        winSide = score(next.b) > score(next.a) ? 1 : 0;
      }
      const reason = both ? (cA.reason + ' / ' + cB.reason) : (!cA.cleared ? cA.reason : cB.reason);
      t.walkovers[next.id] = { winnerSide: winSide, reason };
      TRN.recordResult(t, next.id, winSide, [0, 0], 'W.O. · Retirada médica');
      await saveMetaAll();
      return true;
    }
    return false;
  }

  function formatNightChip(t, id) {
    if (!t || !t.nightFatigue) return '';
    if (t.teamMode && t.teamMap && t.teamMap[id]) {
      const ms = t.teamMap[id].members || [];
      const vals = ms.map((m) => t.nightFatigue[m.id]).filter(Boolean);
      if (!vals.length) return '';
      const avg = Math.round(vals.reduce((s, v) => s + (v.grip + v.quads + v.back) / 3, 0) / vals.length);
      return '<span class="night-fat-chip" title="Desgaste acumulado de la noche">🔋 ' + avg + '%</span>';
    }
    const nf = t.nightFatigue[id];
    if (!nf) return '';
    const avg = Math.round((nf.grip + nf.quads + nf.back) / 3);
    return '<span class="night-fat-chip" title="Agarre ' + nf.grip + '% · Piernas ' + nf.quads + '% · Lumbar ' + nf.back + '% · Palma ' + nf.palmWear + '%">🔋 ' + avg + '%</span>';
  }

  function renderTourney() {
    renderPPVBox();
    const t = state.tourney;
    $('#tourney-active').classList.toggle('hidden', !t);
    if (!t) return;
    const fmtName = t.format === 'double' ? 'Doble Eliminación TWIF' : (t.format === 'league' ? 'Liga + Playoffs Top 4' : 'Eliminación Directa');
    $('#tourney-title').textContent = 'Edición #' + t.edition + ' · ' + fmtName + ' · ' + (ENG.SURFACES[t.opts.surface] ? ENG.SURFACES[t.opts.surface].short : t.opts.surface) + ' · ' + (ENG.ROPE_TYPES[t.opts.ropeType || 'natural'] ? ENG.ROPE_TYPES[t.opts.ropeType || 'natural'].short : 'Fibra natural');

    const next = TRN.nextPlayable(t);
    $('#btn-t-play-next').disabled = !next;
    $('#btn-t-sim-next').disabled = !next;
    $('#btn-t-sim-all').disabled = !next;

    if (next) {
      const pA = findProfileById(next.a), pB = findProfileById(next.b);
      $('#tourney-faceoff').innerHTML = (pA && pB) ? BCAST.renderFaceOff(pA, pB, { surface: t.opts.surface, bestOf: next.bestOf }) : '';
    } else { $('#tourney-faceoff').innerHTML = ''; }

    // Podio + Desafío Alba
    if (t.finished) {
      const cNm = TRN.nameOf(t, t.champion), rNm = TRN.nameOf(t, t.runnerUp), tNm = TRN.nameOf(t, t.third);
      const alba = getAlbaProfile();
      const canAlba = !t.teamMode && alba && alba.id !== t.champion && !t.albaChallenge;
      $('#tourney-podium').innerHTML = '<div class="podium-bar"><div>🥇 <b>Campeón:</b> ' + esc(cNm) + ' &nbsp;·&nbsp; 🥈 <b>Subcampeón:</b> ' + esc(rNm) + (t.third ? ' &nbsp;·&nbsp; 🥉 <b>3.º:</b> ' + esc(tNm) : '') + '</div>' +
        (canAlba ? '<button type="button" class="btn warn small" id="btn-alba-challenge" title="Exhibición: no da ni quita el cinturón ni cuenta como defensa">⭐ Superpelea de exhibición vs ' + esc(alba.name) + ' (no vale título)</button>' : '') +
        (t.albaChallenge ? '<span class="badge gold">Superpelea de exhibición vs 🔒 Alba (no vale título): ganó ' + esc(t.albaChallenge.winnerName) + ' (' + t.albaChallenge.scores.join('–') + ')</span>' : '') +
        '</div>';
      const bAlba = $('#btn-alba-challenge');
      if (bAlba) bAlba.onclick = () => {
        const champP = findProfileById(t.champion);
        if (champP && alba) { setView('combat'); startMatchLive(champP, alba, { bestOf: t.opts.finalBestOf || 3, surface: t.opts.surface, switchSides: true, isAlbaChallenge: true }); }
      };
    } else { $('#tourney-podium').innerHTML = ''; }

    let html = '';
    if (t.format === 'league') {
      const tbl = TRN.computeLeagueTable(t);
      html += '<table class="tbl"><thead><tr><th>#</th><th>Competidor</th><th>PJ</th><th>V</th><th>D</th><th>Tirones</th><th>Pts</th></tr></thead><tbody>' +
        tbl.map((r, i) => '<tr><td>' + (i + 1) + '</td><td><b>' + esc(r.name) + '</b></td><td>' + r.played + '</td><td>' + r.wins + '</td><td>' + r.losses + '</td><td>' + r.pf + '-' + r.pa + '</td><td><b>' + r.pts + '</b></td></tr>').join('') + '</tbody></table><div class="mt12"></div>';
    }
    const visible = t.matches.filter((m) => !m.optional && !m.bye);
    html += '<div class="bracket-grid">' + visible.map((m) => {
      const isPlay = !m.winner && m.a && m.b;
      const nA = TRN.nameOf(t, m.a), nB = TRN.nameOf(t, m.b);
      const wo = t.walkovers && t.walkovers[m.id];
      const woHtml = wo ? ('<span class="wo-badge" title="' + esc(wo.reason) + '">🚑 W.O. médica</span>') : '';
      const medSubs = t.medicalSubs && t.medicalSubs[m.id];
      return '<div class="m-card ' + (isPlay ? 'playable' : (m.winner ? 'done' : '')) + '">' +
        '<div class="m-lbl"><span>' + esc(m.label) + woHtml + '</span><span>' + (wo ? 'W.O.' : ('Bo' + m.bestOf)) + '</span></div>' +
        '<div class="m-slot ' + (m.winner && m.winner === m.a ? 'win' : '') + '"><span>🔴 ' + esc(nA) + formatNightChip(t, m.a) + '</span><b>' + (wo ? (m.winner === m.a ? 'W.O.' : 'RET') : (m.scores ? m.scores[0] : '')) + '</b></div>' +
        '<div class="m-slot ' + (m.winner && m.winner === m.b ? 'win' : '') + '"><span>🔵 ' + esc(nB) + formatNightChip(t, m.b) + '</span><b>' + (wo ? (m.winner === m.b ? 'W.O.' : 'RET') : (m.scores ? m.scores[1] : '')) + '</b></div>' +
        (medSubs ? '<div class="small-txt muted" data-medical-sub="1">' + medSubs.map((x) => esc(x.text)).join('<br>') + '</div>' : '') +
      '</div>';
    }).join('') + '</div>';
    $('#tourney-bracket').innerHTML = html;
  }

  // ==================== SALÓN DE LA FAMA ====================
  function renderHof() {
    const b = state.belt;
    $('#hof-belt').innerHTML = b && b.holder
      ? '<div class="subcard"><div style="font-size:20px;font-weight:900;color:#fde047">👑 <button type="button" class="link-fighter" data-profile-name="' + esc(b.holder) + '">' + esc(b.holder) + '</button></div><div class="muted mt6">Defensas exitosas: <b>' + (b.defenses || 0) + '</b> · ' + esc(b.lastReason || '') + ' (' + esc(b.surface || '') + ')</div></div>'
      : '<div class="muted">Vacante. Disputa un duelo o torneo para coronar al primer campeón.</div>';

    const r = state.records || {};
    $('#hof-records').innerHTML =
      '<div class="kv"><span>⚡ Tirón más rápido</span><b>' + (r.fastestPull ? r.fastestPull.val + ' s · ' + esc(r.fastestPull.holder) : '—') + '</b></div>' +
      '<div class="kv"><span>💥 Mayor pico de tracción</span><b>' + (r.peakForce ? r.peakForce.val + ' kgf · ' + esc(r.peakForce.holder) : '—') + '</b></div>' +
      '<div class="kv"><span>🔥 Remontada más épica</span><b>' + (r.bestComeback ? esc(r.bestComeback.holder) + ' vs ' + esc(r.bestComeback.opp) + ' (' + r.bestComeback.scores + ')' : '—') + '</b></div>' +
      '<div class="kv"><span>🏆 Mayor racha de victorias</span><b>' + (r.bestStreak ? r.bestStreak.val + ' seguidas · ' + esc(r.bestStreak.holder) : '—') + '</b></div>';

    const eloList = ELO.sorted(state.elo).slice(0, 15);
    $('#hof-elo').innerHTML = eloList.length
      ? '<table class="tbl"><thead><tr><th>#</th><th>Competidor</th><th>ELO</th><th>Pico</th><th>V-D</th></tr></thead><tbody>' +
        eloList.map((e, i) => '<tr><td>' + (i + 1) + '</td><td><button type="button" class="link-fighter" data-profile-name="' + esc(e.name) + '">' + esc(e.name) + '</button></td><td><b>' + e.rating + '</b></td><td>' + e.peak + '</td><td>' + e.wins + '-' + e.losses + '</td></tr>').join('') + '</tbody></table>'
      : '<div class="muted">Sin historial ELO aún.</div>';

    const eds = (state.hof && state.hof.editions) || [];
    $('#hof-editions').innerHTML = eds.length
      ? '<table class="tbl"><thead><tr><th>Ed.</th><th>Campeón</th><th>Subcampeón</th><th>3.º</th><th>Formato</th></tr></thead><tbody>' +
        eds.map((e) => '<tr><td>#' + e.edition + '</td><td>🥇 <b>' + esc(e.champion) + '</b></td><td>' + esc(e.runnerUp) + '</td><td>' + esc(e.third || '—') + '</td><td class="muted">' + esc(e.format) + '</td></tr>').join('') + '</tbody></table>'
      : '<div class="muted">Aún no se ha completado ninguna edición de torneo.</div>';
  }

  // ==================== MODAL FICHA DE COMPETIDOR ====================
  async function openProfileModal(name) {
    await syncHeal();
    const p = findProfileByName(name) || ENG.normalize({ name });
    const modal = $('#profile-modal');
    modal.innerHTML = PROF.renderModalHTML(p, { eloMap: state.elo, h2h: state.h2h, medSusp: state.medSusp, belt: state.belt });
    modal.classList.remove('hidden');
    const closeBtn = $('#btn-close-modal');
    if (closeBtn) closeBtn.onclick = () => modal.classList.add('hidden');
  }

  // ==================== EVENTOS ====================
  function downloadDataURL(url, filename) {
    const a = document.createElement('a'); a.href = url; a.download = filename; a.click();
  }

  function bindEvents() {
    $$('#tabs-top .tab').forEach((b) => b.addEventListener('click', () => setView(b.dataset.view)));

    // Toggles audio / voz (sin micrófono)
    $('#btn-toggle-sfx').onclick = () => { AUDIO.setSfx(!AUDIO.isSfx()); $('#btn-toggle-sfx').textContent = AUDIO.isSfx() ? '🔔 SFX: ON' : '🔕 SFX: OFF'; };
    $('#btn-toggle-voice').onclick = () => { AUDIO.setVoice(!AUDIO.isVoice()); $('#btn-toggle-voice').textContent = AUDIO.isVoice() ? '🔊 Locutor: ON' : '🔇 Locutor: OFF'; };

    // Export / Import JSON / Reiniciar
    $('#btn-export-json').onclick = async () => {
      const data = await DB.exportAll();
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      downloadDataURL(URL.createObjectURL(blob), 'sogatira-sim-backup.json');
    };
    $('#inp-import-json').onchange = async (ev) => {
      const file = ev.target.files && ev.target.files[0]; if (!file) return;
      try { await DB.importAll(JSON.parse(await file.text())); await loadAll(); renderCurrentView(); } catch (e) { alert('Error al importar JSON: ' + e.message); }
      ev.target.value = '';
    };
    $('#btn-reset-all').onclick = async () => {
      if (!confirm('¿Reiniciar todos los datos locales (perfiles no protegidos, torneo y ajustes)?')) return;
      state.profiles = state.profiles.filter((p) => p.protected || CAR.isProtectedName(p.name));
      state.tourney = null; state.fights = []; state.medSusp = {};
      await DB.clearStore('fights'); await saveProfilesAll(); await saveMetaAll();
      renderCurrentView();
    };

    // Competidor manual
    $('#form-manual').onsubmit = async (ev) => {
      ev.preventDefault();
      const p = ENG.normalize({
        name: $('#f-name').value, sex: $('#f-sex').value, age: $('#f-age').value,
        height: $('#f-height').value, weight: $('#f-weight').value, bodyFat: $('#f-fat').value,
        grip: $('#f-grip').value, legs: $('#f-legs').value, back: $('#f-back').value,
        exp: $('#f-exp').value, skin: $('#f-skin').value, protected: $('#f-protected').checked,
        boot: $('#f-boot') ? $('#f-boot').value : undefined,
        temple: $('#f-temple') && $('#f-temple').value ? $('#f-temple').value : undefined
      });
      CAR.ensureCareer(p);
      state.profiles.push(p); sortProfiles();
      await saveProfilesAll();
      $('#f-name').value = ''; $('#f-protected').checked = false;
      renderSetup();
    };

    // Carga masiva (añadir / reemplazar respetando 🔒)
    async function doBulk(replace) {
      const parsed = BULK.parseBulk($('#bulk-text').value, { defSex: $('#bulk-def-sex').value });
      if (replace) {
        const kept = state.profiles.filter((p) => p.protected || CAR.isProtectedName(p.name));
        const keptNames = new Set(kept.map((p) => ELO.normName(p.name)));
        const added = parsed.ok.filter((p) => !keptNames.has(ELO.normName(p.name)));
        added.forEach((p) => CAR.ensureCareer(p));
        state.profiles = kept.concat(added);
      } else {
        parsed.ok.forEach((p) => { CAR.ensureCareer(p); state.profiles.push(p); });
      }
      sortProfiles(); await saveProfilesAll(); renderSetup();
      $('#bulk-msg').textContent = 'Importados ' + parsed.ok.length + ' competidores' + (parsed.errors.length ? ' (' + parsed.errors.length + ' líneas omitidas)' : '') + '.';
    }
    function updateTugBulkPreview() {
      const txt = $('#bulk-text').value, prev = $('#bulk-preview');
      if (!prev) return;
      if (!txt.trim()) { prev.innerHTML = ''; return; }
      const r = BULK.parseBulk(txt, { defSex: $('#bulk-def-sex').value });
      const e = (v) => String(v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
      prev.innerHTML = '<div>✅ Detectados: <b>' + r.ok.length + ' competidores válidos</b></div>' +
        r.errors.map((x) => '<div style="color:#fca5a5">Línea ' + x.line + ': ' + e(x.error) + '</div>').join('') +
        (r.warnings.length ? '<div class="bulk-warnings">' + r.warnings.map((w) => '<div>Línea ' + w.line + ' (' + e(w.name) + '): ' + e(w.warning) + '</div>').join('') + '</div>' : '') +
        (r.ok.length ? '<div class="bulk-detected"><table><thead><tr><th>Nombre</th><th>Sexo</th><th>Edad</th><th>Altura</th><th>Peso</th></tr></thead><tbody>' +
          r.ok.map((d) => '<tr><td>' + e(d.name) + '</td><td>' + (d.sex === 'F' ? 'Femenino' : 'Masculino') + '</td><td>' + d.age + ' años</td><td>' + d.height + ' cm</td><td>' + d.weight + ' kg</td></tr>').join('') +
          '</tbody></table></div>' : '');
    }
    $('#bulk-text').addEventListener('input', updateTugBulkPreview);
    $('#bulk-def-sex').addEventListener('change', updateTugBulkPreview);
    $('#btn-bulk-add').onclick = () => doBulk(false);
    $('#btn-bulk-replace').onclick = () => doBulk(true);
    $('#btn-clear-roster').onclick = async () => {
      state.profiles = state.profiles.filter((p) => p.protected || CAR.isProtectedName(p.name));
      await saveProfilesAll(); renderSetup();
    };

    // Delegación global: fichas clicables, borrar, proteger, dar alta médica
    document.addEventListener('click', async (ev) => {
      const profBtn = ev.target.closest('[data-profile-name]');
      if (profBtn) { openProfileModal(profBtn.dataset.profileName); return; }
      const delBtn = ev.target.closest('[data-del-id]');
      if (delBtn) {
        const p = findProfileById(delBtn.dataset.delId);
        if (p && !p.protected && !CAR.isProtectedName(p.name)) {
          state.profiles = state.profiles.filter((x) => x.id !== p.id);
          await saveProfilesAll(); renderSetup();
        }
        return;
      }
      const lockBtn = ev.target.closest('[data-lock-id]');
      if (lockBtn) {
        const p = findProfileById(lockBtn.dataset.lockId);
        if (p && !CAR.isProtectedName(p.name)) { p.protected = !p.protected; sortProfiles(); await saveProfilesAll(); renderSetup(); }
        return;
      }
      const clrSusp = ev.target.closest('[data-clear-susp]');
      if (clrSusp) { CAR.clearSuspension(state.medSusp, clrSusp.dataset.clearSusp); await saveMetaAll(); renderMedical(); return; }
      if (ev.target === $('#profile-modal')) $('#profile-modal').classList.add('hidden');
    });

    // Controles de combate
    $('#sel-a').onchange = $('#sel-b').onchange = $('#sel-surface').onchange = $('#sel-weather').onchange = () => { if (!state.activeMatch || state.activeMatch.committed) { state.activeMatch = null; renderIdleArena(); } };
    $('#btn-swap-sides').onclick = () => { const a = $('#sel-a').value, b = $('#sel-b').value; $('#sel-a').value = b; $('#sel-b').value = a; state.activeMatch = null; renderIdleArena(); };
    $('#sel-speed').onchange = () => { if (state.activeMatch && state.activeMatch.playing) schedulePlayback(); };
    if ($('#sel-mode')) $('#sel-mode').onchange = () => {
      state.teamMode = $('#sel-mode').value;
      state.activeMatch = null;
      renderTeamLineupUI();
      renderIdleArena();
    };
    if ($('#btn-team-auto')) $('#btn-team-auto').onclick = () => {
      ensureTeamLineup(true);
      renderTeamLineupUI();
      state.activeMatch = null;
      renderIdleArena();
    };
    if ($('#btn-team-swap')) $('#btn-team-swap').onclick = () => {
      const tmp = state.teamIdsA; state.teamIdsA = state.teamIdsB; state.teamIdsB = tmp;
      const nA = $('#team-name-a').value; $('#team-name-a').value = $('#team-name-b').value; $('#team-name-b').value = nA;
      renderTeamLineupUI();
      state.activeMatch = null;
      renderIdleArena();
    };
    if ($('#btn-team-fill')) $('#btn-team-fill').onclick = async () => {
      await fillSpareProfilesTo(getCombatTeamSize() * 2);
      ensureTeamLineup(true);
      renderCombatSelectors();
      renderIdleArena();
    };
    $('#btn-start-match').onclick = () => {
      if (getCombatTeamSize() > 1) {
        const { ready, teamA, teamB } = getSelectedTeams();
        if (!ready) { alert('Completa todos los huecos de ambos equipos antes de tirar.'); return; }
        startTeamMatchLive(teamA, teamB);
        return;
      }
      const { pA, pB } = getSelectedPair(); if (pA && pB && pA.id !== pB.id) startMatchLive(pA, pB);
    };
    $('#btn-pause-match').onclick = () => {
      const am = state.activeMatch; if (!am || am.committed) return;
      am.playing = !am.playing;
      $('#btn-pause-match').textContent = am.playing ? '⏸ Pausa' : '▶ Reanudar';
      if (am.playing) schedulePlayback(); else stopActiveTimer();
    };
    $('#btn-skip-match').onclick = () => {
      const am = state.activeMatch; if (!am || am.committed) return;
      stopActiveTimer();
      am.ptr = Math.max(0, am.flatSteps.length - 1);
      stepPlayback();
    };
    $('#btn-dl-poster').onclick = () => {
      const { pA, pB } = getSelectedPair();
      const url = BCAST.generatePosterDataURL('SOGATIRA 1v1 · DUELO ESTELAR', '4,0 metros de pura tracción y agarre', pA, pB, { surface: $('#sel-surface').value, bestOf: Number($('#sel-bestof').value) || 3 });
      downloadDataURL(url, 'sogatira-poster-1200x675.png');
    };
    $('#btn-back-tourney').onclick = () => setView('tourney');
    $('#btn-replay-05').onclick = () => startSlowMoReplay(0.5);
    $('#btn-replay-025').onclick = () => startSlowMoReplay(0.25);
    $('#btn-replay-stop').onclick = () => stopReplay();

    // Laboratorio 100 duelos
    $('#btn-run-lab').onclick = () => {
      const { pA, pB } = getSelectedPair(); if (!pA || !pB) return;
      const lab = ENG.simulateLab(pA, pB, { bestOf: Number($('#sel-bestof').value) || 3, surface: $('#sel-surface').value, weather: $('#sel-weather').value, switchSides: $('#chk-switch-sides').checked, timeLimit90: !!($('#chk-timelimit-90') && $('#chk-timelimit-90').checked) }, 100);
      $('#lab-output').innerHTML =
        '<div class="kv"><span>🔴 ' + esc(pA.name) + '</span><b>' + lab.winsA + ' victorias (' + lab.pctA + '%) · pico medio ' + lab.avgPeakA + ' kgf</b></div>' +
        '<div class="kv"><span>🔵 ' + esc(pB.name) + '</span><b>' + lab.winsB + ' victorias (' + lab.pctB + '%) · pico medio ' + lab.avgPeakB + ' kgf</b></div>' +
        '<div class="kv"><span>Duración media / Remontadas / DQ</span><b>' + lab.avgDurSec + ' s · ' + lab.comebackPct + '% · ' + lab.dqPct + '%</b></div>' +
        '<div class="kv"><span>Riesgo de baja médica (Rojo / Azul)</span><b>' + lab.injPctA + '% / ' + lab.injPctB + '%</b></div>';
    };

    // Descansar plantilla
    $('#btn-rest-roster').onclick = async () => {
      const now = Date.now();
      state.profiles.forEach((p) => { const c = CAR.ensureCareer(p, now); c.damage = Math.max(0, Math.round((c.damage - 5) * 10) / 10); c.lastHealTs = now; });
      await saveProfilesAll(); renderCareer();
    };

    // Torneo
    if ($('#t-mode')) $('#t-mode').onchange = () => {
      const tm = $('#t-mode').value;
      const sz = (ENG.TEAM_FORMATS[tm] && ENG.TEAM_FORMATS[tm].size) || 1;
      if ($('#btn-t-fill-spares')) $('#btn-t-fill-spares').classList.toggle('hidden', sz <= 1 || state.profiles.length >= sz * 4);
    };
    if ($('#btn-t-fill-spares')) $('#btn-t-fill-spares').onclick = async () => {
      const tm = ($('#t-mode') && $('#t-mode').value) || '2v2';
      const sz = (ENG.TEAM_FORMATS[tm] && ENG.TEAM_FORMATS[tm].size) || 2;
      const target = Math.max(sz * 4, state.profiles.length);
      const added = await fillSpareProfilesTo(target);
      $('#tourney-msg').textContent = added > 0 ? ('Añadidos ' + added + ' competidores de prueba. Ya puedes generar el Torneo ' + tm + '.') : 'Plantilla lista para equipos.';
      $('#btn-t-fill-spares').classList.add('hidden');
    };
    $('#btn-create-tourney').onclick = async () => {
      const campLog = await runCampIfBetween(state.profiles);
      const campTxt = campLog.length ? (' · 🏋️ Campamento previo: ' + campLog.length + ' tiradores entrenaron su punto débil. ' + campLog.slice(0, 4).join(' · ')) : '';
      const tMode = ($('#t-mode') && $('#t-mode').value) || '1v1';
      const tSize = (ENG.TEAM_FORMATS[tMode] && ENG.TEAM_FORMATS[tMode].size) || 1;
      if (tSize > 1) {
        const div = $('#t-division').value;
        let pool = state.profiles.filter((p) => div === 'open' || ENG.weightClassOf(p.weight).id === div);
        const numTeams = Math.floor(pool.length / tSize);
        if (numTeams < 2) {
          $('#tourney-msg').textContent = 'Se necesitan al menos ' + (tSize * 2) + ' competidores para un torneo ' + tMode + ' (actuales: ' + pool.length + ').';
          if ($('#btn-t-fill-spares')) $('#btn-t-fill-spares').classList.remove('hidden');
          return;
        }
        // Reparto equilibrado en N equipos por serpiente, colocando el más pesado como Ancla
        const sorted = pool.slice().sort((a, b) => (ENG.anthro(b).ovr * 1.3 + b.weight) - (ENG.anthro(a).ovr * 1.3 + a.weight));
        const teamNames = ['Club Rojo', 'Club Azul', 'Titanes Norte', 'Anclas Sur', 'Fuerza Vasco', 'Sierra Brava', 'Atlántico', 'Costa Hierro'];
        const teams = Array.from({ length: numTeams }, (_, i) => ({ id: 'tm-' + (i + 1), name: (teamNames[i] || ('Equipo ' + (i + 1))) + ' (' + tMode + ')', members: [] }));
        for (let i = 0; i < numTeams * tSize; i++) {
          const r = Math.floor(i / numTeams);
          const idx = r % 2 === 0 ? (i % numTeams) : (numTeams - 1 - (i % numTeams));
          teams[idx].members.push(sorted[i]);
        }
        const teamMap = {};
        teams.forEach((tm) => {
          tm.members.sort((x, y) => (x.weight * 1.2 + x.legs * 3) - (y.weight * 1.2 + y.legs * 3));
          const sum = ENG.summarizeTeam(tm, $('#t-surface').value);
          tm.totalWeight = sum.totalWeight; tm.weightClass = sum.weightClass.name; tm.anchorName = sum.anchor ? sum.anchor.name : '—';
          teamMap[tm.id] = tm;
        });
        const bo = Number($('#t-bestof').value) || 3;
        const usedIds = new Set(teams.flatMap((tm) => tm.members.map((m) => m.id)));
        const spareRes = pool.filter((p) => !usedIds.has(p.id));
        assignTourneyReserves(teams, spareRes, tSize);
        state.tourney = TRN.create(teams, {
          format: $('#t-format').value, division: div, surface: $('#t-surface').value, weather: $('#t-weather').value,
          ropeType: ($('#t-rope') && $('#t-rope').value) || 'natural',
          timeLimit90: !!($('#t-timelimit-90') && $('#t-timelimit-90').checked),
          bestOf: bo, finalBestOf: bo === 1 ? 3 : 5, seedMode: $('#t-seed').value, edition: state.nextEdition++
        });
        state.tourney.nightFatigue = {}; state.tourney.walkovers = {};
        state.tourney.teamMode = true;
        state.tourney.teamSize = tSize;
        state.tourney.teamMap = teamMap;
        await saveMetaAll();
        $('#tourney-msg').textContent = 'Torneo por Equipos ' + tMode + ' (Edición #' + state.tourney.edition + ') generado con ' + teams.length + ' equipos.' + campTxt;
        if ($('#tourney-teams-preview')) {
          $('#tourney-teams-preview').classList.remove('hidden');
          $('#tourney-teams-preview').innerHTML = teams.map((tm) => '<div class="t-team-card"><b>' + esc(tm.name) + '</b> · ' + Math.round(tm.totalWeight) + ' kg (' + esc(tm.weightClass) + ')<div class="muted">⚓ Ancla: ' + esc(tm.anchorName) + '</div></div>').join('');
        }
        renderTourney();
        return;
      }
      if ($('#tourney-teams-preview')) $('#tourney-teams-preview').classList.add('hidden');
      const div = $('#t-division').value;
      let pool = state.profiles.filter((p) => div === 'open' || ENG.weightClassOf(p.weight).id === div);
      if (pool.length < 2) { $('#tourney-msg').textContent = 'Se necesitan al menos 2 competidores en esta división.'; return; }
      const seedMode = $('#t-seed').value;
      if (seedMode === 'elo') pool = pool.slice().sort((a, b) => ELO.getRating(state.elo, b.name) - ELO.getRating(state.elo, a.name));
      const bo = Number($('#t-bestof').value) || 3;
      state.tourney = TRN.create(pool, {
        format: $('#t-format').value, division: div, surface: $('#t-surface').value, weather: $('#t-weather').value,
        ropeType: ($('#t-rope') && $('#t-rope').value) || 'natural',
        timeLimit90: !!($('#t-timelimit-90') && $('#t-timelimit-90').checked),
        bestOf: bo, finalBestOf: bo === 1 ? 3 : 5, seedMode, edition: state.nextEdition++
      });
      state.tourney.nightFatigue = {}; state.tourney.walkovers = {};
      await saveMetaAll();
      $('#tourney-msg').textContent = 'Torneo Edición #' + state.tourney.edition + ' generado con ' + pool.length + ' competidores.' + campTxt;
      renderTourney();
    };
    $('#btn-tourney-clear').onclick = async () => { state.tourney = null; await saveMetaAll(); renderTourney(); };
    $('#btn-tourney-poster').onclick = () => {
      const t = state.tourney, next = t ? TRN.nextPlayable(t) : null;
      const pA = next ? findProfileById(next.a) : state.profiles[0];
      const pB = next ? findProfileById(next.b) : state.profiles[1];
      const url = BCAST.generatePosterDataURL(t ? ('TORNEO SOGATIRA · EDICIÓN #' + t.edition) : 'TORNEO OFICIAL SOGATIRA 1v1', 'Emisión PPV · Europe/Madrid', pA, pB, t ? t.opts : { surface: 'grass', bestOf: 3 });
      downloadDataURL(url, 'sogatira-torneo-ppv-1200x675.png');
    };
    $('#btn-t-play-next').onclick = async () => {
      const next = TRN.nextPlayable(state.tourney); if (!next) return;
      if (await resolveTourneyWalkoverIfNeeded(state.tourney, next)) {
        const wo = state.tourney.walkovers[next.id];
        $('#tourney-msg').textContent = '🚑 Walkover médico en ' + next.label + ': ' + (wo ? wo.reason : 'Retirada médica');
        renderTourney(); return;
      }
      const initSt = getTourneyInitialState(state.tourney, next);
      const tOpts = {
        bestOf: next.bestOf, surface: state.tourney.opts.surface, weather: state.tourney.opts.weather || 'dry',
        ropeType: state.tourney.opts.ropeType || 'natural', timeLimit90: !!state.tourney.opts.timeLimit90,
        switchSides: true, tourneyMatchId: next.id, initialState: initSt
      };
      if (state.tourney.teamMode && state.tourney.teamMap) {
        const tA = state.tourney.teamMap[next.a], tB = state.tourney.teamMap[next.b];
        if (!tA || !tB) return;
        setView('combat');
        startTeamMatchLive(tA, tB, tOpts);
        return;
      }
      const pA = findProfileById(next.a), pB = findProfileById(next.b); if (!pA || !pB) return;
      setView('combat');
      startMatchLive(pA, pB, tOpts);
    };
    $('#btn-t-sim-next').onclick = async () => {
      const next = TRN.nextPlayable(state.tourney); if (!next) return;
      if (await resolveTourneyWalkoverIfNeeded(state.tourney, next)) {
        const wo = state.tourney.walkovers[next.id];
        $('#tourney-msg').textContent = '🚑 Walkover médico en ' + next.label + ': ' + (wo ? wo.reason : 'Retirada médica');
        renderTourney(); return;
      }
      const initSt = getTourneyInitialState(state.tourney, next);
      const tOpts = {
        bestOf: next.bestOf, surface: state.tourney.opts.surface, weather: state.tourney.opts.weather || 'dry',
        ropeType: state.tourney.opts.ropeType || 'natural', timeLimit90: !!state.tourney.opts.timeLimit90,
        switchSides: true, initialState: initSt
      };
      if (state.tourney.teamMode && state.tourney.teamMap) {
        const tA = state.tourney.teamMap[next.a], tB = state.tourney.teamMap[next.b];
        if (!tA || !tB) return;
        const res = ENG.simulateTeamMatch(tA, tB, tOpts);
        recordTourneyNightFatigue(state.tourney, res, next.id);
        TRN.recordResult(state.tourney, next.id, res.summary.winner, res.summary.scores, res.summary.method);
        await saveMetaAll(); renderTourney(); return;
      }
      const pA = findProfileById(next.a), pB = findProfileById(next.b); if (!pA || !pB) return;
      const res = ENG.simulateMatch(pA, pB, tOpts);
      recordTourneyNightFatigue(state.tourney, res, next.id);
      await commitMatchOutcome(res, pA, pB, { tourneyMatchId: next.id });
      renderTourney();
    };
    $('#btn-t-sim-all').onclick = async () => {
      let guard = 0;
      while (state.tourney && !state.tourney.finished && guard++ < 200) {
        const next = TRN.nextPlayable(state.tourney); if (!next) break;
        if (await resolveTourneyWalkoverIfNeeded(state.tourney, next)) continue;
        const initSt = getTourneyInitialState(state.tourney, next);
        const tOpts = {
          bestOf: next.bestOf, surface: state.tourney.opts.surface, weather: state.tourney.opts.weather || 'dry',
          ropeType: state.tourney.opts.ropeType || 'natural', timeLimit90: !!state.tourney.opts.timeLimit90,
          switchSides: true, initialState: initSt
        };
        if (state.tourney.teamMode && state.tourney.teamMap) {
          const tA = state.tourney.teamMap[next.a], tB = state.tourney.teamMap[next.b];
          if (!tA || !tB) break;
          const res = ENG.simulateTeamMatch(tA, tB, tOpts);
          recordTourneyNightFatigue(state.tourney, res, next.id);
          TRN.recordResult(state.tourney, next.id, res.summary.winner, res.summary.scores, res.summary.method);
          if (state.tourney.finished && !state.tourney.hofRecorded) {
            state.tourney.hofRecorded = true;
            state.hof.teamEditions = state.hof.teamEditions || [];
            state.hof.teamEditions.unshift({ edition: state.tourney.edition, format: state.tourney.teamSize + 'v' + state.tourney.teamSize + ' ' + state.tourney.format, champion: TRN.nameOf(state.tourney, state.tourney.champion), runnerUp: TRN.nameOf(state.tourney, state.tourney.runnerUp), third: state.tourney.third ? TRN.nameOf(state.tourney, state.tourney.third) : '—' });
          }
          continue;
        }
        const pA = findProfileById(next.a), pB = findProfileById(next.b); if (!pA || !pB) break;
        const res = ENG.simulateMatch(pA, pB, tOpts);
        recordTourneyNightFatigue(state.tourney, res, next.id);
        await commitMatchOutcome(res, pA, pB, { tourneyMatchId: next.id });
      }
      renderTourney();
    };

    // Actualización en tiempo real cada 60s + visibilitychange + reloj PPV 1s
    setInterval(async () => { await syncHeal(); if (state.view === 'medical' || state.view === 'career') renderCurrentView(); }, 60000);
    setInterval(() => { if (state.view === 'tourney') renderPPVBox(); }, 1000);
    document.addEventListener('visibilitychange', async () => { if (!document.hidden) { await syncHeal(); renderCurrentView(); } });
  }

  // Exponer hook de diagnóstico seguro para tests automatizados
  window.__TOW_APP__ = {
    state, setView, renderArenaPreview: function (cfg) {
      $('#arena-wrap').innerHTML = ARENA.renderArenaSVG(cfg);
      if (cfg.history) $('#telemetry-wrap').innerHTML = ARENA.renderTelemetrySVG(cfg.history);
      if (cfg.fatA && cfg.fatB) updateFatigueBars(cfg.fatA, cfg.fatB, cfg.palmWearA, cfg.palmWearB, cfg.burnoutA, cfg.burnoutB);
    }
  };

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }

  (async function init() {
    bindEvents();
    await loadAll();
    setView('combat');
  })();
})();