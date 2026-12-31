/* Sogatira Sim 1v1 v1.0 — Salón de la Fama permanente (hofArchive), cinturón de campeón,
   historial H2H y vitrina de récords que sobreviven al borrado/reemplazo de listas. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.THof = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const norm = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

  function defaultHof() {
    return { editions: [], titlesByName: {}, albaChallenges: [] };
  }
  function defaultRecords() {
    return { fastestPull: null, peakForce: null, bestComeback: null, bestStreak: null };
  }

  function recordH2H(h2h, nameA, nameB, winnerSide, scores) {
    if (!h2h) return;
    const kA = norm(nameA), kB = norm(nameB);
    if (!kA || !kB) return;
    const pair = kA < kB ? kA + '::' + kB : kB + '::' + kA;
    if (!h2h[pair]) h2h[pair] = { a: kA < kB ? nameA : nameB, b: kA < kB ? nameB : nameA, winsA: 0, winsB: 0, lastTs: 0 };
    const winnerIsFirst = (kA < kB && winnerSide === 0) || (kB < kA && winnerSide === 1);
    if (winnerIsFirst) h2h[pair].winsA++; else h2h[pair].winsB++;
    h2h[pair].lastTs = Date.now();
    h2h[pair].lastScore = scores ? scores.join('-') : '';
  }

  function getH2HFor(h2h, name) {
    const k = norm(name), out = [];
    Object.keys(h2h || {}).forEach((pair) => {
      const r = h2h[pair];
      if (norm(r.a) === k) out.push({ opp: r.b, wins: r.winsA, losses: r.winsB });
      else if (norm(r.b) === k) out.push({ opp: r.a, wins: r.winsB, losses: r.winsA });
    });
    return out.sort((a, b) => (b.wins + b.losses) - (a.wins + a.losses));
  }

  function updateRecords(records, res, winnerProfile) {
    const rec = Object.assign(defaultRecords(), records || {});
    const s = res.summary;
    if (!rec.fastestPull || s.fastestPullSec < rec.fastestPull.val) {
      rec.fastestPull = { val: s.fastestPullSec, holder: s.winnerName, opp: s.loserName, surface: s.surfaceName, ts: res.ts };
    }
    const maxP = Math.max(s.peakA, s.peakB);
    const maxHolder = s.peakA >= s.peakB ? res.profA.name : res.profB.name;
    if (!rec.peakForce || maxP > rec.peakForce.val) {
      rec.peakForce = { val: maxP, holder: maxHolder, opp: maxHolder === res.profA.name ? res.profB.name : res.profA.name, surface: s.surfaceName, ts: res.ts };
    }
    if (s.comeback) {
      if (!rec.bestComeback || s.durationSec > rec.bestComeback.val) {
        rec.bestComeback = { val: s.durationSec, holder: s.winnerName, opp: s.loserName, scores: s.scores.join('-'), ts: res.ts };
      }
    }
    const st = winnerProfile && winnerProfile.career ? winnerProfile.career.bestStreak : 0;
    if (st > 0 && (!rec.bestStreak || st > rec.bestStreak.val)) {
      rec.bestStreak = { val: st, holder: winnerProfile.name, ts: res.ts };
    }
    return rec;
  }

  function updateBelt(belt, winnerName, loserName, surfaceName, reason) {
    if (!belt || !belt.holder) {
      return { holder: winnerName, defenses: 0, sinceTs: Date.now(), lastReason: reason || 'Coronación', surface: surfaceName };
    }
    if (norm(belt.holder) === norm(winnerName)) {
      return Object.assign({}, belt, { defenses: (belt.defenses || 0) + 1, lastReason: reason || 'Defensa exitosa', surface: surfaceName });
    }
    if (norm(belt.holder) === norm(loserName)) {
      return { holder: winnerName, defenses: 0, sinceTs: Date.now(), lastReason: reason || 'Nuevo campeón', surface: surfaceName };
    }
    return belt;
  }

  function recordTourney(hof, t, champName, runnerName, thirdName) {
    const h = Object.assign(defaultHof(), hof || {});
    h.editions.unshift({
      edition: t.edition, ts: Date.now(), format: t.format, surface: t.opts.surface,
      division: t.opts.division, entrantsCount: t.entrants.length,
      champion: champName, runnerUp: runnerName, third: thirdName
    });
    const k = norm(champName);
    if (!h.titlesByName[k]) h.titlesByName[k] = { name: champName, titles: 0 };
    h.titlesByName[k].titles++;
    return h;
  }

  function recordAlbaChallenge(hof, nameA, nameB, winnerName, scores, method) {
    const h = Object.assign(defaultHof(), hof || {});
    h.albaChallenges.unshift({ ts: Date.now(), a: nameA, b: nameB, winner: winnerName, scores: scores.join('-'), method, exhibition: true });
    return h;
  }

  // El ganador del torneo recibe siempre el cinturón.
  function awardTournamentBelt(belt, champ, runner, surfaceName, reason) {
    if (belt && belt.holder && norm(belt.holder) !== norm(champ) && norm(belt.holder) !== norm(runner)) {
      return { holder: champ, defenses: 0, sinceTs: Date.now(), lastReason: reason, surface: surfaceName };
    }
    return updateBelt(belt, champ, runner, surfaceName, reason);
  }

  function migrateExhibitionBelt(st, allFights) {
    const h = st.hof || defaultHof();
    const challenges = Array.isArray(h.albaChallenges) ? h.albaChallenges : [];
    const legacy = challenges.filter((c) => c && !c.exhibition);
    const t = st.tourney;
    const legacyTour = !!(t && t.albaChallenge && !t.albaChallenge.exhibition);
    const result = { changed: false, fights: [] };
    if (!legacy.length && !legacyTour) return result;
    result.changed = true;

    const editions = (Array.isArray(h.editions) ? h.editions : []).filter((e) => e && e.champion && !e.exhibition);
    const ordered = editions.slice().reverse().sort((a, b) => (+a.ts || 0) - (+b.ts || 0));
    let belt = null;
    ordered.forEach((e) => {
      const reason = 'Campeón Edición #' + e.edition;
      if (belt && norm(belt.holder) === norm(e.champion)) {
        belt = Object.assign({}, belt, { holder: e.champion, defenses: belt.defenses + 1, lastReason: reason, surface: e.surface || belt.surface });
      } else {
        belt = { holder: e.champion, defenses: 0, sinceTs: +e.ts || Date.now(), lastReason: reason, surface: e.surface || '' };
      }
    });
    if (!editions.length && t && t.finished && legacyTour) {
      // Sin historial de ediciones no se conserva un cinturón obtenido en una exhibición.
      belt = null;
    }
    st.belt = belt;

    const fights = (allFights || st.fights || []).slice().sort((a, b) => (+a.ts || 0) - (+b.ts || 0));
    legacy.slice().reverse().forEach((c) => {
      let match = null;
      fights.forEach((f) => {
        if (f.exhibition || (+f.ts || 0) > (+c.ts || 0)) return;
        if (norm(f.nameA) === norm(c.a) && norm(f.nameB) === norm(c.b) && norm(f.winnerName) === norm(c.winner)) match = f;
      });
      if (match) {
        match.exhibition = true;
        match.isAlbaChallenge = true;
        match.context = 'Superpelea de exhibición vs 🔒 ' + c.b + ' (no vale título)';
        result.fights.push(match);
      }
      if (match) c.fightId = match.id;
      c.exhibition = true;
    });
    if (t && t.albaChallenge) t.albaChallenge.exhibition = true;
    return result;
  }

  return { awardTournamentBelt, migrateExhibitionBelt, defaultHof, defaultRecords, recordH2H, getH2HFor, updateRecords, updateBelt, recordTourney, recordAlbaChallenge };
});