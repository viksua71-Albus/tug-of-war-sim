/* Sogatira Sim 1v1 v1.0 — Motor de torneos: Doble Eliminación oficial (con Bracket Reset en Gran Final),
   Eliminación Directa y Modo Liga (todos contra todos + Playoffs Top 4), divisiones de peso + Open y podio con 3.er puesto. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.TTourney = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  function nextPow2(n) { let p = 1; while (p < n) p <<= 1; return p; }
  function seedOrder(p) {
    let ord = [0, 1];
    while (ord.length < p) {
      const next = [], sum = ord.length * 2 - 1;
      for (let i = 0; i < ord.length; i++) next.push(ord[i], sum - ord[i]);
      ord = next;
    }
    return ord;
  }
  function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); const t = a[i]; a[i] = a[j]; a[j] = t; }
    return a;
  }

  function mkMatch(id, bracket, round, idx, label, bestOf) {
    return { id, bracket, round, idx, label, bestOf: bestOf || 3, a: null, b: null, winner: null, loser: null, scores: null, method: null, bye: false };
  }

  function buildSingle(entrants, opts) {
    const p = nextPow2(entrants.length);
    const ord = seedOrder(p);
    const matches = [];
    const rounds = Math.log2(p);
    const byRound = [];
    for (let r = 0; r < rounds; r++) {
      const cnt = p >> (r + 1);
      const arr = [];
      for (let i = 0; i < cnt; i++) {
        const lbl = cnt === 1 ? 'Gran Final' : (cnt === 2 ? 'Semifinal ' + (i + 1) : 'Ronda ' + (r + 1) + ' · M' + (i + 1));
        const m = mkMatch('S-' + r + '-' + i, 'W', r, i, lbl, cnt === 1 ? (opts.finalBestOf || opts.bestOf) : opts.bestOf);
        arr.push(m); matches.push(m);
      }
      byRound.push(arr);
    }
    // Sembrar ronda 0
    for (let i = 0; i < p / 2; i++) {
      const m = byRound[0][i];
      const sa = ord[i * 2], sb = ord[i * 2 + 1];
      m.a = entrants[sa] ? entrants[sa].id : null;
      m.b = entrants[sb] ? entrants[sb].id : null;
    }
    // Enlaces siguiente ronda
    for (let r = 0; r < rounds - 1; r++) {
      byRound[r].forEach((m, i) => { m.nextWin = byRound[r + 1][i >> 1].id; m.nextWinSlot = (i % 2 === 0) ? 'a' : 'b'; });
    }
    // Partido 3.er puesto si hay >= 4 competidores
    if (rounds >= 2) {
      const m3 = mkMatch('S-3RD', '3RD', rounds - 1, 1, '3.er y 4.º Puesto', opts.bestOf);
      matches.push(m3);
      byRound[rounds - 2][0].nextLose = m3.id; byRound[rounds - 2][0].nextLoseSlot = 'a';
      byRound[rounds - 2][1].nextLose = m3.id; byRound[rounds - 2][1].nextLoseSlot = 'b';
    }
    return matches;
  }

  function buildDouble(entrants, opts) {
    const p = nextPow2(entrants.length);
    const ord = seedOrder(p);
    const matches = [];
    const wRounds = Math.log2(p);
    const W = [];
    for (let r = 0; r < wRounds; r++) {
      const cnt = p >> (r + 1), arr = [];
      for (let i = 0; i < cnt; i++) {
        const lbl = cnt === 1 ? 'Final Ganadores' : 'Ganadores R' + (r + 1) + ' · M' + (i + 1);
        const m = mkMatch('W-' + r + '-' + i, 'W', r, i, lbl, opts.bestOf);
        arr.push(m); matches.push(m);
      }
      W.push(arr);
    }
    for (let i = 0; i < p / 2; i++) {
      W[0][i].a = entrants[ord[i * 2]] ? entrants[ord[i * 2]].id : null;
      W[0][i].b = entrants[ord[i * 2 + 1]] ? entrants[ord[i * 2 + 1]].id : null;
    }
    for (let r = 0; r < wRounds - 1; r++) {
      W[r].forEach((m, i) => { m.nextWin = W[r + 1][i >> 1].id; m.nextWinSlot = (i % 2 === 0) ? 'a' : 'b'; });
    }

    // Cuadro de Perdedores (2 * (wRounds - 1) rondas)
    const L = [];
    const lTotal = Math.max(1, (wRounds - 1) * 2);
    for (let lr = 0; lr < lTotal; lr++) {
      const cnt = Math.max(1, p >> (Math.floor(lr / 2) + 2));
      const arr = [];
      for (let i = 0; i < cnt; i++) {
        const lbl = lr === lTotal - 1 ? 'Final Perdedores (3.º)' : 'Perdedores R' + (lr + 1) + ' · M' + (i + 1);
        const m = mkMatch('L-' + lr + '-' + i, 'L', lr, i, lbl, opts.bestOf);
        arr.push(m); matches.push(m);
      }
      L.push(arr);
    }

    // Conectar perdedores de W a L
    if (W[0] && L[0]) {
      W[0].forEach((m, i) => { const lm = L[0][i >> 1]; if (lm) { m.nextLose = lm.id; m.nextLoseSlot = (i % 2 === 0) ? 'a' : 'b'; } });
    }
    for (let wr = 1; wr < wRounds; wr++) {
      const targetLr = (wr - 1) * 2 + 1;
      if (L[targetLr]) {
        W[wr].forEach((m, i) => {
          const idx = L[targetLr].length - 1 - i;
          const lm = L[targetLr][Math.max(0, idx)];
          if (lm) { m.nextLose = lm.id; m.nextLoseSlot = 'b'; }
        });
      }
    }
    for (let lr = 0; lr < lTotal - 1; lr++) {
      L[lr].forEach((m, i) => {
        const nextArr = L[lr + 1];
        if (nextArr.length === L[lr].length) {
          m.nextWin = nextArr[i].id; m.nextWinSlot = 'a';
        } else {
          m.nextWin = nextArr[i >> 1].id; m.nextWinSlot = (i % 2 === 0) ? 'a' : 'b';
        }
      });
    }

    // Gran Final + Bracket Reset oficial
    const gf = mkMatch('GF-1', 'GF', 0, 0, 'Gran Final', opts.finalBestOf || opts.bestOf);
    const gfReset = mkMatch('GF-RESET', 'GF', 1, 0, 'Gran Final · BRACKET RESET', opts.finalBestOf || opts.bestOf);
    gfReset.optional = true;
    matches.push(gf, gfReset);
    const wFinal = W[wRounds - 1][0];
    const lFinal = L[lTotal - 1][0];
    wFinal.nextWin = gf.id; wFinal.nextWinSlot = 'a';
    if (lFinal) { lFinal.nextWin = gf.id; lFinal.nextWinSlot = 'b'; }
    return matches;
  }

  function buildLeague(entrants, opts) {
    const matches = [];
    let idx = 0;
    for (let i = 0; i < entrants.length; i++) {
      for (let j = i + 1; j < entrants.length; j++) {
        const m = mkMatch('LG-' + idx, 'LG', 0, idx, 'Liga J' + (idx + 1), opts.bestOf);
        m.a = entrants[i].id; m.b = entrants[j].id;
        matches.push(m); idx++;
      }
    }
    return matches;
  }

  const BYE_ID = '__BYE__';
  function resolveByes(t) {
    let moved = true;
    while (moved) {
      moved = false;
      t.matches.forEach((m) => {
        if (m.winner || m.optional) return;
        const isW0 = m.round === 0 && m.bracket === 'W';
        const aBye = m.a === BYE_ID || (isW0 && !m.a);
        const bBye = m.b === BYE_ID || (isW0 && !m.b);
        if (aBye && bBye) {
          advance(t, m, BYE_ID, BYE_ID, [0, 0], 'BYE'); m.bye = true; moved = true;
        } else if (m.a && m.a !== BYE_ID && bBye) {
          advance(t, m, m.a, BYE_ID, [0, 0], 'BYE'); m.bye = true; moved = true;
        } else if (m.b && m.b !== BYE_ID && aBye) {
          advance(t, m, m.b, BYE_ID, [0, 0], 'BYE'); m.bye = true; moved = true;
        }
      });
    }
  }

  function getMatch(t, id) { return t.matches.find((m) => m.id === id) || null; }

  function advance(t, m, winId, loseId, scores, method) {
    m.winner = winId; m.loser = loseId; m.scores = scores; m.method = method;
    if (m.nextWin) {
      const nw = getMatch(t, m.nextWin);
      if (nw) nw[m.nextWinSlot || 'a'] = winId;
    }
    if (m.nextLose && loseId) {
      const nl = getMatch(t, m.nextLose);
      if (nl) nl[m.nextLoseSlot || 'b'] = loseId;
    }
  }

  function computeLeagueTable(t) {
    const tbl = {};
    t.entrants.forEach((e) => { tbl[e.id] = { id: e.id, name: e.name, played: 0, wins: 0, losses: 0, pts: 0, pf: 0, pa: 0 }; });
    t.matches.filter((m) => m.bracket === 'LG' && m.winner).forEach((m) => {
      const A = tbl[m.a], B = tbl[m.b];
      if (!A || !B) return;
      A.played++; B.played++;
      const sA = m.scores ? m.scores[0] : 0, sB = m.scores ? m.scores[1] : 0;
      A.pf += sA; A.pa += sB; B.pf += sB; B.pa += sA;
      if (m.winner === m.a) { A.wins++; A.pts += 3; B.losses++; } else { B.wins++; B.pts += 3; A.losses++; }
    });
    return Object.values(tbl).sort((a, b) => (b.pts - a.pts) || ((b.pf - b.pa) - (a.pf - a.pa)) || (b.pf - a.pf));
  }

  function maybeCreateLeaguePlayoffs(t) {
    if (t.format !== 'league' || t.playoffsCreated) return;
    const lgMatches = t.matches.filter((m) => m.bracket === 'LG');
    if (lgMatches.some((m) => !m.winner)) return;
    t.playoffsCreated = true;
    const table = computeLeagueTable(t);
    if (table.length < 4) {
      t.champion = table[0] ? table[0].id : null;
      t.runnerUp = table[1] ? table[1].id : null;
      t.third = table[2] ? table[2].id : null;
      t.finished = true;
      return;
    }
    const sf1 = mkMatch('PO-SF1', 'PO', 0, 0, 'Playoff Semifinal 1 (#1 vs #4)', t.opts.bestOf);
    const sf2 = mkMatch('PO-SF2', 'PO', 0, 1, 'Playoff Semifinal 2 (#2 vs #3)', t.opts.bestOf);
    const m3 = mkMatch('PO-3RD', '3RD', 1, 1, 'Playoff 3.er Puesto', t.opts.bestOf);
    const fin = mkMatch('PO-FIN', 'GF', 1, 0, 'Gran Final Playoffs', t.opts.finalBestOf || t.opts.bestOf);
    sf1.a = table[0].id; sf1.b = table[3].id; sf1.nextWin = fin.id; sf1.nextWinSlot = 'a'; sf1.nextLose = m3.id; sf1.nextLoseSlot = 'a';
    sf2.a = table[1].id; sf2.b = table[2].id; sf2.nextWin = fin.id; sf2.nextWinSlot = 'b'; sf2.nextLose = m3.id; sf2.nextLoseSlot = 'b';
    t.matches.push(sf1, sf2, m3, fin);
  }

  function create(profiles, opts) {
    const o = Object.assign({ format: 'double', bestOf: 3, finalBestOf: 5, surface: 'grass', switchSides: true, division: 'open', seedMode: 'elo', edition: 1 }, opts || {});
    let list = (profiles || []).slice();
    if (o.seedMode === 'random') list = shuffle(list);
    const entrants = list.map((p, i) => ({ id: p.id, name: p.name, weight: p.weight, seed: i + 1, protected: !!p.protected }));
    let matches = [];
    if (o.format === 'single') matches = buildSingle(entrants, o);
    else if (o.format === 'league') matches = buildLeague(entrants, o);
    else matches = buildDouble(entrants, o);

    const t = {
      id: 'tow-t-' + Date.now().toString(36),
      edition: o.edition || 1,
      createdTs: Date.now(),
      format: o.format,
      opts: o,
      entrants,
      matches,
      champion: null, runnerUp: null, third: null, finished: false,
      playoffsCreated: false, albaChallenge: null
    };
    if (o.format !== 'league') resolveByes(t);
    return t;
  }

  function recordResult(t, matchId, winnerSide, scores, method) {
    const m = getMatch(t, matchId);
    if (!m || m.winner) return t;
    const winId = winnerSide === 0 ? m.a : m.b;
    const loseId = winnerSide === 0 ? m.b : m.a;
    advance(t, m, winId, loseId, scores, method);
    if (t.format !== 'league') resolveByes(t);

    if (t.format === 'double') {
      if (m.id === 'GF-1') {
        const reset = getMatch(t, 'GF-RESET');
        if (winnerSide === 1 && reset) {
          // El campeón de Perdedores ganó la primera Gran Final -> ¡BRACKET RESET!
          reset.optional = false;
          reset.a = m.a; reset.b = m.b;
        } else {
          t.champion = winId; t.runnerUp = loseId;
          const lf = t.matches.filter((x) => x.bracket === 'L').slice(-1)[0];
          t.third = lf ? lf.loser : null;
          t.finished = true;
        }
      } else if (m.id === 'GF-RESET') {
        t.champion = winId; t.runnerUp = loseId;
        const lf = t.matches.filter((x) => x.bracket === 'L').slice(-1)[0];
        t.third = lf ? lf.loser : null;
        t.finished = true;
      }
    } else if (t.format === 'single') {
      const fin = t.matches.filter((x) => x.bracket === 'W').slice(-1)[0];
      const m3 = getMatch(t, 'S-3RD');
      if (fin && fin.winner && (!m3 || m3.winner)) {
        t.champion = fin.winner; t.runnerUp = fin.loser; t.third = m3 ? m3.winner : null; t.finished = true;
      }
    } else if (t.format === 'league') {
      maybeCreateLeaguePlayoffs(t);
      const fin = getMatch(t, 'PO-FIN'), m3 = getMatch(t, 'PO-3RD');
      if (fin && fin.winner && (!m3 || m3.winner)) {
        t.champion = fin.winner; t.runnerUp = fin.loser; t.third = m3 ? m3.winner : null; t.finished = true;
      }
    }
    return t;
  }

  function nextPlayable(t) {
    if (!t || t.finished) return null;
    return t.matches.find((m) => !m.winner && !m.optional && m.a && m.b && m.a !== BYE_ID && m.b !== BYE_ID) || null;
  }

  function nameOf(t, id) {
    if (!id) return '—';
    const e = (t.entrants || []).find((x) => x.id === id);
    return e ? e.name : '—';
  }

  return { create, recordResult, nextPlayable, computeLeagueTable, nameOf, getMatch };
});