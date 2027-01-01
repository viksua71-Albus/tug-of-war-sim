/* Sogatira Sim 1v1 v1.0 — Carrera, parte médico en tiempo real (medSusp),
   curación progresiva de 21 días (lastHealTs) y protección absoluta de Alba. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.TCareer = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const DAY_MS = 86400000;
  const HEAL_HALF_LIFE_DAYS = 7.0; // curva exponencial de 21 días (~87% curado en 21 días)
  const normName = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

  function isProtectedName(name) {
    return /\b(alba|albuchis)\b/i.test(String(name || ''));
  }

  function ensureCareer(p, nowMs) {
    const now = nowMs || Date.now();
    if (!p.career || typeof p.career !== 'object') {
      p.career = {
        wins: 0, losses: 0, pullsWon: 0, pullsLost: 0, dqWins: 0, dqLosses: 0,
        streak: 0, bestStreak: 0, peakForceKgf: 0, damage: 0,
        lastHealTs: now, lastMatchTs: 0, injuriesLog: []
      };
    }
    if (!p.career.lastHealTs) p.career.lastHealTs = now;
    if (!Array.isArray(p.career.injuriesLog)) p.career.injuriesLog = [];
    return p.career;
  }

  // Curación real basada en tiempo transcurrido (curva exponencial de 21 días)
  function syncRealTimeHeal(profiles, nowMs) {
    const now = nowMs || Date.now();
    let changed = false;
    (profiles || []).forEach((p) => {
      const c = ensureCareer(p, now);
      const elapsedMs = Math.max(0, now - (c.lastHealTs || now));
      if (elapsedMs > 60000 && c.damage > 0) {
        const days = elapsedMs / DAY_MS;
        const factor = Math.pow(0.5, days / HEAL_HALF_LIFE_DAYS);
        const nextDmg = Math.max(0, Math.round(c.damage * factor * 10) / 10);
        if (nextDmg !== c.damage) {
          c.damage = nextDmg < 0.5 ? 0 : nextDmg;
          c.lastHealTs = now;
          changed = true;
        }
      }
    });
    return changed;
  }

  function getActiveSuspension(medSusp, name, nowMs) {
    const now = nowMs || Date.now();
    const key = normName(name);
    const rec = medSusp && medSusp[key];
    if (!rec || !rec.untilTs || rec.untilTs <= now) return null;
    const remMs = rec.untilTs - now;
    const daysLeft = Math.ceil(remMs / DAY_MS);
    const hoursLeft = Math.ceil(remMs / 3600000);
    return Object.assign({}, rec, { remMs, daysLeft, hoursLeft });
  }

  function listActiveSuspensions(medSusp, nowMs) {
    const now = nowMs || Date.now();
    const out = [];
    Object.keys(medSusp || {}).forEach((k) => {
      const r = medSusp[k];
      if (r && r.untilTs > now) {
        const remMs = r.untilTs - now;
        out.push(Object.assign({ key: k }, r, { remMs, daysLeft: Math.ceil(remMs / DAY_MS), hoursLeft: Math.ceil(remMs / 3600000) }));
      }
    });
    return out.sort((a, b) => b.remMs - a.remMs);
  }

  function clearSuspension(medSusp, keyOrName) {
    if (!medSusp) return;
    const k = normName(keyOrName);
    delete medSusp[k];
    delete medSusp[keyOrName];
  }

  function applyMatchToProfile(prof, res, side, medSusp, nowMs) {
    const now = nowMs || Date.now();
    const c = ensureCareer(prof, now);
    const s = res.summary;
    const won = s.winner === side;
    const myScore = s.scores[side], oppScore = s.scores[1 - side];
    const med = res.medical[side];

    if (won) { c.wins++; c.streak++; if (c.streak > c.bestStreak) c.bestStreak = c.streak; }
    else { c.losses++; c.streak = 0; }
    c.pullsWon += myScore; c.pullsLost += oppScore;
    if (s.anyDQ) { if (won) c.dqWins++; else c.dqLosses++; }
    const myPeak = side === 0 ? s.peakA : s.peakB;
    if (myPeak > (c.peakForceKgf || 0)) c.peakForceKgf = myPeak;
    c.damage = Math.min(100, Math.round(((c.damage || 0) + med.damageDelta) * 10) / 10);
    c.lastHealTs = now;
    c.lastMatchTs = now;

    if (med.injuries && med.injuries.length) {
      med.injuries.forEach((inj) => {
        c.injuriesLog.unshift({ name: inj.name, zone: inj.zone, severity: inj.severity, days: inj.days, ts: now });
      });
      if (c.injuriesLog.length > 15) c.injuriesLog.length = 15;
    }

    if (med.suspDays > 0 && medSusp) {
      const key = normName(prof.name);
      const untilTs = now + med.suspDays * DAY_MS;
      const prev = medSusp[key];
      if (!prev || prev.untilTs < untilTs) {
        medSusp[key] = {
          name: prof.name,
          reason: med.injuries.map((i) => i.name).join(' · ') || 'Sobrecarga muscular',
          days: med.suspDays,
          untilTs,
          issuedTs: now
        };
      }
    }
  }

  function formatCountdown(remMs) {
    if (remMs <= 0) return 'Alta médica';
    const d = Math.floor(remMs / DAY_MS);
    const h = Math.floor((remMs % DAY_MS) / 3600000);
    const m = Math.floor((remMs % 3600000) / 60000);
    if (d > 0) return d + 'd ' + h + 'h ' + m + 'm';
    return h + 'h ' + m + 'm';
  }

  return {
    normName, isProtectedName, ensureCareer, syncRealTimeHeal,
    getActiveSuspension, listActiveSuspensions, clearSuspension,
    applyMatchToProfile, formatCountdown
  };
});