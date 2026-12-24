/* Sogatira Sim 1v1 v1.2 — Motor biomecánico real de Sogatira 1v1 (Tug of War).
   Incluye: protocolo oficial de salida arbitral con salidas en falso e impulso de reacción,
   clima/terreno real (Seco / Lluvia / Barro intenso), deslizamiento de cuerda (Rope Slip) con desgaste
   de palma persistente entre tirones (palmWear), colapso muscular (burnout) con cambio forzado de táctica,
   estabilidad/caída al suelo (standing/stumbling/fallen) y revisión arbitral sin spoilers. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.TEngine = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const LIMITS = {
    height: [140, 225], weight: [42, 220], age: [16, 75], bodyFat: [5, 48],
    grip: [1, 10], legs: [1, 10], back: [1, 10], exp: [1, 10], skin: [0, 5]
  };

  const WEIGHT_CLASSES = [
    { id: 'w64', name: 'Ligero (≤64 kg)', max: 64 },
    { id: 'w72', name: 'Wélter (≤72 kg)', max: 72 },
    { id: 'w80', name: 'Medio (≤80 kg)', max: 80 },
    { id: 'w90', name: 'Semipesado (≤90 kg)', max: 90 },
    { id: 'w105', name: 'Pesado (≤105 kg)', max: 105 },
    { id: 'w105p', name: 'Superpesado (+105 kg)', max: 999 }
  ];

  const SURFACES = {
    indoor: {
      id: 'indoor', name: 'Indoor / Tarima oficial', short: 'Indoor (Tarima)',
      mu: 1.08, slipPenalty: 0.85, quadDrain: 1.0, gripDrain: 1.06,
      desc: 'Tracción muy alta y seca; los tirones explosivos y el agarre deciden.'
    },
    grass: {
      id: 'grass', name: 'Césped oficial TWIF', short: 'Césped TWIF',
      mu: 1.00, slipPenalty: 1.00, quadDrain: 1.05, gripDrain: 1.00,
      desc: 'Superficie clásica con tacos; equilibrio entre peso, anclaje y desgaste.'
    },
    sand: {
      id: 'sand', name: 'Tierra / Arena compacta', short: 'Tierra / Arena',
      mu: 0.88, slipPenalty: 1.24, quadDrain: 1.22, gripDrain: 0.96,
      desc: 'Fricción exigente y deslizamiento; castiga piernas y pérdida de centro de gravedad.'
    }
  };

  const WEATHERS = {
    dry:  { id: 'dry',  name: 'Seco (condición normal)', short: 'Seco',          muMul: 1.00, slipMul: 1.00, fallMul: 1.00, icon: '☀️' },
    rain: { id: 'rain', name: 'Lluvia / Mojado',         short: 'Lluvia',        muMul: 0.80, slipMul: 1.75, fallMul: 1.28, icon: '🌧️' },
    mud:  { id: 'mud',  name: 'Barro intenso',           short: 'Barro intenso', muMul: 0.64, slipMul: 2.05, fallMul: 1.72, icon: '🟤' }
  };

  const TACTICS = {
    anchor: { id: 'anchor', name: 'Anclaje defensivo', icon: '⚓', forceMul: 0.94, resistMul: 1.15, drainMul: 0.78 },
    surge:  { id: 'surge',  name: 'Tirón explosivo',   icon: '⚡', forceMul: 1.19, resistMul: 0.96, drainMul: 1.48 },
    grind:  { id: 'grind',  name: 'Ritmo de desgaste', icon: '🔥', forceMul: 1.05, resistMul: 1.04, drainMul: 1.02 }
  };

  const FOUL_TYPES = [
    { id: 'sitting',   name: 'Sentarse / Caída al suelo (Sitting)', short: 'Sitting (Caída)' },
    { id: 'grounding', name: 'Apoyo de mano en suelo (Grounding)', short: 'Grounding (Mano)' },
    { id: 'locking',   name: 'Bloqueo ilegal de cuerda (Locking)', short: 'Locking (Bloqueo)' }
  ];

  const WIN_DIST = 4.0;
  const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
  const round1 = (x) => Math.round(x * 10) / 10;
  const round2 = (x) => Math.round(x * 100) / 100;

  function isProtectedName(name) { return /\balba\b/i.test(String(name || '')); }

  function weightClassOf(weight) {
    const w = Number(weight) || 80;
    for (const c of WEIGHT_CLASSES) if (w <= c.max) return c;
    return WEIGHT_CLASSES[WEIGHT_CLASSES.length - 1];
  }

  function normalize(raw) {
    const r = raw || {};
    const name = String(r.name || 'Competidor').trim().slice(0, 200) || 'Competidor';
    const sex = r.sex === 'F' ? 'F' : 'M';
    const height = clamp(Number(r.height) || 178, LIMITS.height[0], LIMITS.height[1]);
    const weight = clamp(Number(r.weight) || 82, LIMITS.weight[0], LIMITS.weight[1]);
    const age = clamp(Math.round(Number(r.age) || 29), LIMITS.age[0], LIMITS.age[1]);
    const bodyFat = clamp(Number(r.bodyFat != null ? r.bodyFat : (sex === 'F' ? 23 : 17)), LIMITS.bodyFat[0], LIMITS.bodyFat[1]);
    const grip = clamp(Math.round(Number(r.grip != null ? r.grip : 6)), LIMITS.grip[0], LIMITS.grip[1]);
    const legs = clamp(Math.round(Number(r.legs != null ? r.legs : 6)), LIMITS.legs[0], LIMITS.legs[1]);
    const back = clamp(Math.round(Number(r.back != null ? r.back : 6)), LIMITS.back[0], LIMITS.back[1]);
    const exp = clamp(Math.round(Number(r.exp != null ? r.exp : 3)), LIMITS.exp[0], LIMITS.exp[1]);
    const skin = clamp(Math.round(Number(r.skin != null ? r.skin : 2)), LIMITS.skin[0], LIMITS.skin[1]);
    const prot = r.protected === true || isProtectedName(name);
    return {
      id: r.id || ('tow-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 7)),
      name, sex, height: round1(height), weight: round1(weight), age,
      bodyFat: round1(bodyFat), grip, legs, back, exp, skin,
      protected: prot, career: r.career || null
    };
  }

  function anthro(p) {
    const f = normalize(p);
    const sexMul = f.sex === 'F' ? 0.84 : 1.0;
    const leanMass = f.weight * (1 - f.bodyFat / 100);
    const ageForce = f.age < 24 ? 0.90 + (f.age - 16) * 0.0125 : (f.age <= 38 ? 1.0 : Math.max(0.74, 1.0 - (f.age - 38) * 0.0085));
    const ageStam = f.age <= 34 ? 1.0 : Math.max(0.76, 1.0 - (f.age - 34) * 0.0075);
    const cogFactor = clamp(1.0 + (180 - f.height) * 0.0028, 0.90, 1.12);
    const gripKg = round1((36 + leanMass * 0.54 + f.grip * 3.8 + f.exp * 0.7) * sexMul * ageForce);
    const quadForceKg = round1((62 + leanMass * 1.15 + f.legs * 6.4) * sexMul * ageForce * cogFactor);
    const lumbarTorque = round1((50 + leanMass * 0.92 + f.back * 5.6 + f.exp * 1.1) * sexMul * ageForce);
    const anchorMass = round1(f.weight * cogFactor);
    const muBase = round2(clamp(0.76 + (f.weight / 260) + (f.exp * 0.014) + (cogFactor - 1) * 0.35, 0.74, 1.32));
    const staminaCap = round1(clamp((62 + (100 - f.bodyFat) * 0.34 + f.exp * 2.2) * ageStam, 50, 125));
    const peakPullKgf = round1(Math.min(
      anchorMass * muBase * 1.12,
      (quadForceKg * 0.44 + lumbarTorque * 0.34 + gripKg * 0.46) * (0.92 + f.exp * 0.015)
    ));
    const ovr = Math.round(clamp(34 + (peakPullKgf - 55) * 0.44 + (staminaCap - 60) * 0.22 + f.exp * 1.1, 40, 99));
    return {
      leanMass: round1(leanMass), gripKg, quadForceKg, lumbarTorque,
      anchorMass, muBase, staminaCap, peakPullKgf,
      cogFactor: round2(cogFactor), ovr, weightClass: weightClassOf(f.weight)
    };
  }

  function makeRng(seed) {
    let s = (seed >>> 0) || ((Date.now() ^ Math.floor(Math.random() * 1e9)) >>> 0);
    return function () { s = (Math.imul(1664525, s) + 1013904223) >>> 0; return s / 4294967296; };
  }

  function chooseTactic(myPosAdv, myAvgFatigue, oppAvgFatigue, t, prevTactic, burnoutList, rng) {
    if (burnoutList && burnoutList.length > 0) return 'anchor'; // Colapso muscular bloquea Surge y fuerza Anclaje
    if (myAvgFatigue < 28) return 'anchor';
    if (myPosAdv > 2.2 && myAvgFatigue > 35) return 'surge';
    if (myPosAdv < -1.8 && myAvgFatigue > 42 && rng() < 0.45) return 'surge';
    if (myPosAdv < -1.0 && myAvgFatigue < 52) return 'anchor';
    if (t < 3.5 && myAvgFatigue > 70 && rng() < 0.35) return 'surge';
    if (myAvgFatigue > oppAvgFatigue + 10 && rng() < 0.55) return 'grind';
    if (prevTactic === 'surge' && rng() < 0.65) return 'grind';
    const r = rng();
    if (r < 0.26) return 'surge';
    if (r < 0.62) return 'grind';
    return 'anchor';
  }

  function computePullForce(anth, effMu, fat, palmWear, tacticKey, leanBonus, carryPenalty, reactionBoost, rng) {
    const tac = TACTICS[tacticKey] || TACTICS.grind;
    const palmMul = 1 - clamp(palmWear || 0, 0, 100) * 0.002; // hasta -20 % de retención de agarre
    const gEff = (0.32 + 0.68 * Math.pow(clamp(fat.grip, 0, 100) / 100, 0.72)) * palmMul;
    const qEff = 0.30 + 0.70 * Math.pow(clamp(fat.quads, 0, 100) / 100, 0.75);
    const bEff = 0.34 + 0.66 * Math.pow(clamp(fat.back, 0, 100) / 100, 0.72);
    const muscleF = (anth.quadForceKg * 0.44 * qEff + anth.lumbarTorque * 0.33 * bEff + anth.gripKg * 0.46 * gEff);
    const frictionCap = anth.anchorMass * anth.muBase * effMu * (0.94 + leanBonus * 0.16) * tac.resistMul;
    const raw = Math.min(muscleF * tac.forceMul, frictionCap * 1.18) * (0.72 + 0.28 * gEff);
    const noise = 0.95 + rng() * 0.10;
    return Math.max(18, raw * (1 - carryPenalty) * (1 + (reactionBoost || 0)) * noise);
  }

  function assessMedical(prof, anth, maxStrain, finalFat, pullCount, rng, falls, palmWear) {
    falls = falls || 0;
    palmWear = palmWear || 0;
    const injuries = [];
    const lowGrip = 100 - finalFat.grip;
    const lowQuads = 100 - finalFat.quads;
    const lowBack = 100 - finalFat.back;
    const ageRisk = prof.age > 38 ? 1 + (prof.age - 38) * 0.025 : 1.0;

    // 1. Ampollas / abrasión palmar (potenciada por palmWear / Rope Slip)
    const palmProb = clamp(((lowGrip - 52) * 0.011 + palmWear * 0.0065) * ageRisk, 0, 0.78);
    if ((lowGrip > 58 || palmWear >= 25) && rng() < palmProb) {
      const sev = (lowGrip > 82 || palmWear >= 55) && rng() < 0.55 ? 'moderada' : 'leve';
      injuries.push({
        zone: 'palm',
        name: sev === 'moderada' ? 'Abrasión palmar profunda por resbalón de cuerda' : 'Ampollas palmares por fricción',
        severity: sev,
        days: sev === 'moderada' ? 5 + Math.floor(rng() * 4) : 0,
        damage: sev === 'moderada' ? 14 : 6
      });
    }
    if (lowBack > 62 && rng() < clamp((lowBack - 56) * 0.011 * ageRisk, 0.04, 0.42)) {
      const sev = lowBack > 85 && rng() < 0.42 ? 'grave' : 'moderada';
      injuries.push({
        zone: 'lumbar',
        name: sev === 'grave' ? 'Pinzamiento lumbar agudo' : 'Sobrecarga lumbar',
        severity: sev,
        days: sev === 'grave' ? 12 + Math.floor(rng() * 8) : (rng() < 0.5 ? 5 + Math.floor(rng() * 4) : 0),
        damage: sev === 'grave' ? 24 : 12
      });
    }
    if (lowQuads > 64 && rng() < clamp((lowQuads - 58) * 0.010 * ageRisk, 0.04, 0.38)) {
      const sev = lowQuads > 86 && rng() < 0.36 ? 'grave' : 'leve';
      injuries.push({
        zone: 'quad',
        name: sev === 'grave' ? 'Microrrotura fibrilar de cuádriceps' : 'Calambre severo de cuádriceps',
        severity: sev,
        days: sev === 'grave' ? 14 + Math.floor(rng() * 10) : 0,
        damage: sev === 'grave' ? 26 : 8
      });
    }
    if (lowGrip > 70 && pullCount >= 2 && rng() < clamp((lowGrip - 64) * 0.010 * ageRisk, 0.04, 0.35)) {
      const sev = rng() < 0.45 ? 'moderada' : 'leve';
      injuries.push({
        zone: 'forearm',
        name: sev === 'moderada' ? 'Tendinitis de flexores del antebrazo' : 'Sobrecarga de antebrazo y bíceps',
        severity: sev,
        days: sev === 'moderada' ? 7 + Math.floor(rng() * 6) : 0,
        damage: sev === 'moderada' ? 16 : 7
      });
    }
    if (falls > 0) {
      const pInj = clamp(0.30 + (falls - 1) * 0.18, 0, 0.8) * ageRisk;
      if (rng() < pInj) {
        const sev = falls >= 2 && rng() < 0.5 ? 'moderada' : 'leve';
        injuries.push({
          zone: 'fall',
          name: sev === 'moderada' ? 'Contusión por caída y abrasión por arrastre' : 'Abrasión en rodillas y cadera por caída al suelo',
          severity: sev,
          days: sev === 'moderada' ? 4 + Math.floor(rng() * 4) : 0,
          damage: sev === 'moderada' ? 13 : 6
        });
      }
    }

    const totalDays = injuries.reduce((a, b) => Math.max(a, b.days || 0), 0);
    const totalDamage = clamp(
      Math.round(injuries.reduce((a, b) => a + b.damage, 0) + (lowGrip + lowQuads + lowBack) * 0.04 + palmWear * 0.08),
      2, 48
    );
    return {
      injuries, suspDays: totalDays, damageDelta: totalDamage,
      peakForceKgf: round1(maxStrain), palmWear: Math.round(palmWear),
      endFatigue: { grip: Math.round(finalFat.grip), quads: Math.round(finalFat.quads), back: Math.round(finalFat.back) }
    };
  }

  function postureMul(posture) {
    if (posture === 'stumbling') return 0.55;
    if (posture === 'fallen') return 0.25;
    return 1;
  }

  function overloadThreshold(anth, fat, oppTac, oppAnth, effMu, weather) {
    let thr = 26;
    const leg = Math.min(fat.quads, fat.grip);
    if (leg < 50) thr -= (50 - leg) * 0.16;
    if (oppTac === 'surge') thr -= 4;
    const massRatio = oppAnth.anchorMass / Math.max(30, anth.anchorMass);
    if (massRatio > 1.2) thr -= (massRatio - 1.2) * 14;
    thr -= (1 - anth.muBase) * 6;
    thr += (effMu - 1) * 8;
    thr = thr / (weather.fallMul || 1);
    return clamp(thr, 9, 32);
  }

  function simulatePull(profA, profB, anthA, anthB, surf, weather, fatA, fatB, palmA, palmB, pullNum, opts, rng) {
    const dt = 0.25, maxSec = 150;
    const effMu = round2(surf.mu * weather.muMul);
    let pos = 0, vel = 0, t = 0;
    let tacA = 'grind', tacB = 'grind';
    let foulsA = 0, foulsB = 0, peakA = 0, peakB = 0, maxAdvA = 0, maxAdvB = 0;
    let falseStartsA = 0, falseStartsB = 0, ropeSlipsA = 0, ropeSlipsB = 0;
    let slipCdA = 0, slipCdB = 0;
    const stA = { balance: 100, posture: 'standing', tIn: 0, falls: 0, foulFlagged: false };
    const stB = { balance: 100, posture: 'standing', tIn: 0, falls: 0, foulFlagged: false };
    const burnA = { grip: false, quads: false, back: false };
    const burnB = { grip: false, quads: false, back: false };
    const dmgA = profA.career && profA.career.damage ? clamp(profA.career.damage * 0.0025, 0, 0.18) : 0;
    const dmgB = profB.career && profB.career.damage ? clamp(profB.career.damage * 0.0025, 0, 0.18) : 0;
    const sideBias = opts.switchSides && (pullNum % 2 === 0) ? -0.012 : 0.012;
    const steps = [], events = [];
    let winner = null, method = 'Arrastre (4,0 m)', dqBy = null, review = null;

    const snapFat = (f) => ({ grip: Math.round(f.grip), quads: Math.round(f.quads), back: Math.round(f.back) });
    const listBurn = (b) => Object.keys(b).filter((k) => b[k]);

    // 1. Protocolo oficial de salida arbitral: ¡COJAN CUERDA! -> ¡TENSEN! -> (Salida en falso?) -> ¡TIREN!
    const pushStartFrame = (phase, evText, f0, f1) => {
      steps.push({
        t: 0, pos: 0, vel: 0, fA: f0 || 0, fB: f1 || 0, leanA: phase === 'grip' ? -6 : -14, leanB: phase === 'grip' ? 6 : 14,
        tacA: 'anchor', tacB: 'anchor', foulsA, foulsB,
        postureA: 'standing', postureB: 'standing', balanceA: 100, balanceB: 100,
        palmWearA: Math.round(palmA.val), palmWearB: Math.round(palmB.val),
        burnoutA: [], burnoutB: [], ropeSlipA: false, ropeSlipB: false,
        startPhase: phase,
        fatA: snapFat(fatA), fatB: snapFat(fatB),
        event: evText
      });
    };

    for (let attempt = 0; attempt < 3 && winner === null; attempt++) {
      pushStartFrame('grip', '✊ Árbitro: «¡COJAN CUERDA!»', 0, 0);
      pushStartFrame('tension', '⚡ Árbitro: «¡TENSEN!»', 28, 28);
      const fsRiskA = clamp(0.085 - profA.exp * 0.005, 0.03, 0.11);
      const fsRiskB = clamp(0.085 - profB.exp * 0.005, 0.03, 0.11);
      const roll = rng();
      if (roll < fsRiskA) {
        foulsA++; falseStartsA++;
        const msg = '🚨 SALIDA EN FALSO de ' + profA.name + ' (Aviso ' + foulsA + '/3)';
        events.push({ t: 0, type: 'false_start', side: 0, text: msg });
        pushStartFrame('false_start', msg, 45, 22);
        if (foulsA >= 3) { winner = 1; dqBy = 0; method = 'Descalificación (3 salidas en falso)'; break; }
      } else if (roll < fsRiskA + fsRiskB) {
        foulsB++; falseStartsB++;
        const msg = '🚨 SALIDA EN FALSO de ' + profB.name + ' (Aviso ' + foulsB + '/3)';
        events.push({ t: 0, type: 'false_start', side: 1, text: msg });
        pushStartFrame('false_start', msg, 22, 45);
        if (foulsB >= 3) { winner = 0; dqBy = 1; method = 'Descalificación (3 salidas en falso)'; break; }
      } else {
        break;
      }
    }

    // Reacción limpia -> impulso inicial real en los primeros 0,6 s
    const reactA = 0.22 - profA.exp * 0.008 + rng() * 0.12;
    const reactB = 0.22 - profB.exp * 0.008 + rng() * 0.12;
    const boostA = reactA < reactB - 0.025 ? 0.15 : 0;
    const boostB = reactB < reactA - 0.025 ? 0.15 : 0;
    const goMsg = boostA > 0
      ? '🟢 ¡TIREN! Reacción explosiva de ' + profA.name + ' (+impulso inicial)'
      : (boostB > 0 ? '🟢 ¡TIREN! Reacción explosiva de ' + profB.name + ' (+impulso inicial)' : '🟢 ¡TIREN! Salida igualada');
    if (winner === null) pushStartFrame('go', goMsg, 42, 42);

    while (t < maxSec && winner === null) {
      t = round2(t + dt);
      if (slipCdA > 0) slipCdA = Math.max(0, slipCdA - dt);
      if (slipCdB > 0) slipCdB = Math.max(0, slipCdB - dt);

      const bListA = listBurn(burnA), bListB = listBurn(burnB);
      if (Math.round(t * 4) % 7 === 0) {
        const avgA = (fatA.grip + fatA.quads + fatA.back) / 3;
        const avgB = (fatB.grip + fatB.quads + fatB.back) / 3;
        const newTacA = chooseTactic(-pos, avgA, avgB, t, tacA, bListA, rng);
        const newTacB = chooseTactic(pos, avgB, avgA, t, tacB, bListB, rng);
        if (newTacA !== tacA && newTacA === 'surge') events.push({ t, type: 'surge', side: 0, text: '⚡ ' + profA.name + ' lanza tirón explosivo' });
        if (newTacB !== tacB && newTacB === 'surge') events.push({ t, type: 'surge', side: 1, text: '⚡ ' + profB.name + ' lanza tirón explosivo' });
        tacA = newTacA; tacB = newTacB;
      }

      const leanBonusA = clamp(-pos / 4.0, -0.65, 0.85);
      const leanBonusB = clamp(pos / 4.0, -0.65, 0.85);
      const rBoostA = t <= 0.65 ? boostA : 0;
      const rBoostB = t <= 0.65 ? boostB : 0;
      const rawA = computePullForce(anthA, effMu, fatA, palmA.val, tacA, leanBonusA, dmgA, rBoostA, rng) * (1 + sideBias);
      const rawB = computePullForce(anthB, effMu, fatB, palmB.val, tacB, leanBonusB, dmgB, rBoostB, rng) * (1 - sideBias);
      const fA = rawA * postureMul(stA.posture);
      const fB = rawB * postureMul(stB.posture);
      if (fA > peakA) peakA = fA;
      if (fB > peakB) peakB = fB;

      const netF = fB - fA;
      const totalMass = (profA.weight + profB.weight) * 1.35;
      const staticThresh = (Math.abs(vel) < 0.04) ? (6.5 * effMu) : 1.5;
      let effNet = 0;
      if (Math.abs(netF) > staticThresh) effNet = Math.sign(netF) * (Math.abs(netF) - staticThresh);
      const accel = (effNet * 9.81) / (totalMass * 4.4);
      const anyFallen = stA.posture === 'fallen' || stB.posture === 'fallen';
      vel = clamp(vel * 0.78 + accel * dt * surf.slipPenalty * (anyFallen ? 1.35 : 1), anyFallen ? -2.3 : -1.65, anyFallen ? 2.3 : 1.65);
      pos = clamp(pos + vel * dt, -WIN_DIST, WIN_DIST);

      const evts = [];
      let ropeSlipA = false, ropeSlipB = false;

      // 2. Deslizamiento real de cuerda (Rope Slip) y desgaste de palma (palmWear)
      const checkRopeSlip = (side, myAnth, myFat, myPalm, oppF, myF, name) => {
        const wetGripMul = weather.id === 'mud' ? 0.68 : (weather.id === 'rain' ? 0.78 : 1.0);
        const effGrip = myAnth.gripKg * wetGripMul * (0.45 + 0.55 * (myFat.grip / 100)) * (1 - myPalm.val * 0.002);
        const overload = oppF - effGrip * 1.15;
        const lowGrip = myFat.grip < 46 && oppF > myF + 8;
        if ((overload > 10 || lowGrip) && rng() < clamp(0.055 * weather.slipMul * (1 + Math.max(0, overload) * 0.015), 0.03, 0.34)) {
          const lossM = round2(0.30 + rng() * 0.45);
          pos = clamp(pos + (side === 0 ? lossM : -lossM), -WIN_DIST, WIN_DIST);
          myPalm.val = clamp(myPalm.val + 11 + rng() * 9, 0, 100);
          myFat.grip = clamp(myFat.grip - 5, 0, 100);
          const txt = '🔥 ¡RESBALÓN DE CUERDA! ' + name + ' pierde ' + lossM.toFixed(2).replace('.', ',') + ' m (Palma ' + Math.round(myPalm.val) + '%)';
          evts.push({ t, type: 'rope_slip', side, lossM, text: txt });
          return true;
        }
        return false;
      };

      if (t > 1.0 && slipCdA <= 0 && checkRopeSlip(0, anthA, fatA, palmA, fB, fA, profA.name)) { ropeSlipA = true; ropeSlipsA++; slipCdA = 2.5; }
      if (t > 1.0 && slipCdB <= 0 && checkRopeSlip(1, anthB, fatB, palmB, fA, fB, profB.name)) { ropeSlipB = true; ropeSlipsB++; slipCdB = 2.5; }

      if (-pos > maxAdvA) maxAdvA = -pos;
      if (pos > maxAdvB) maxAdvB = pos;

      // Drenaje de las 3 fatigas + desgaste suave continuo de palma
      const strainA = clamp(fA / Math.max(40, anthA.peakPullKgf), 0.45, 1.35);
      const strainB = clamp(fB / Math.max(40, anthB.peakPullKgf), 0.45, 1.35);
      const dMulA = TACTICS[tacA].drainMul * (100 / anthA.staminaCap);
      const dMulB = TACTICS[tacB].drainMul * (100 / anthB.staminaCap);
      const dragExtraA = pos > 0.4 ? 1 + pos * 0.08 : 1;
      const dragExtraB = pos < -0.4 ? 1 + (-pos) * 0.08 : 1;

      fatA.grip  = clamp(fatA.grip  - dt * 1.35 * strainA * dMulA * surf.gripDrain * dragExtraA, 0, 100);
      fatA.quads = clamp(fatA.quads - dt * 1.25 * strainA * dMulA * surf.quadDrain * dragExtraA, 0, 100);
      fatA.back  = clamp(fatA.back  - dt * 1.05 * strainA * dMulA * (1 + Math.abs(pos) * 0.04), 0, 100);
      fatB.grip  = clamp(fatB.grip  - dt * 1.35 * strainB * dMulB * surf.gripDrain * dragExtraB, 0, 100);
      fatB.quads = clamp(fatB.quads - dt * 1.25 * strainB * dMulB * surf.quadDrain * dragExtraB, 0, 100);
      fatB.back  = clamp(fatB.back  - dt * 1.05 * strainB * dMulB * (1 + Math.abs(pos) * 0.04), 0, 100);
      palmA.val  = clamp(palmA.val  + dt * 0.35 * strainA * weather.slipMul, 0, 100);
      palmB.val  = clamp(palmB.val  + dt * 0.35 * strainB * weather.slipMul, 0, 100);

      // 3. Colapso muscular (Burnout < 20 %) que fuerza cambio de táctica en vivo
      const checkBurnout = (fat, burn, st, side, name) => {
        const labels = { grip: 'AGARRE', quads: 'CUÁDRICEPS', back: 'LUMBAR' };
        ['grip', 'quads', 'back'].forEach((k) => {
          if (!burn[k] && fat[k] < 20) {
            burn[k] = true;
            if (side === 0) tacA = 'anchor'; else tacB = 'anchor';
            if (k === 'quads') st.balance = clamp(st.balance - 30, 0, 100);
            evts.push({ t, type: 'burnout', side, muscle: k, text: '⚠️ COLAPSO DE ' + labels[k] + ' en ' + name + ' · pasa a Anclaje' });
          }
        });
      };
      checkBurnout(fatA, burnA, stA, 0, profA.name);
      checkBurnout(fatB, burnB, stB, 1, profB.name);

      // 4. Estabilidad y caída al suelo (balance 0–100)
      const updStab = (st, myRaw, oppRaw, anth, fat, oppTac, oppAnth, name, side) => {
        st.tIn += dt;
        const overload = oppRaw - myRaw;
        const thr = overloadThreshold(anth, fat, oppTac, oppAnth, effMu, weather);
        if (st.posture === 'standing') {
          if (overload > thr) st.balance -= Math.min(18, (overload - thr) * 0.44 * weather.fallMul);
          else st.balance += 7 * dt;
        } else if (st.posture === 'stumbling') {
          if (overload > thr * 0.6) st.balance -= Math.min(16, (overload - thr * 0.6) * 0.48 * weather.fallMul);
          else st.balance += 10 * dt;
        } else {
          st.balance -= 2 * dt;
        }
        st.balance = clamp(st.balance, 0, 100);
        if (st.posture === 'standing' && st.balance < 40 && t > 1.0) {
          st.posture = 'stumbling'; st.tIn = 0;
          evts.push({ t, type: 'stumble', side, text: '⚠️ ' + name + ' pierde el apoyo (tropiezo)' });
        } else if (st.posture === 'stumbling') {
          if (st.tIn >= 1.0 && (st.balance < 15 || overload > thr + 14)) {
            st.posture = 'fallen'; st.tIn = 0; st.falls++; st.foulFlagged = false;
            evts.push({ t, type: 'fall', side, text: '💥 ¡' + name + ' CAE AL SUELO Y ES ARRASTRADO!' });
          } else if (st.tIn >= 1.25 && st.balance >= 45 && overload < thr * 0.6) {
            st.posture = 'standing'; st.tIn = 0;
            evts.push({ t, type: 'recover', side, text: '✅ ' + name + ' recupera el apoyo' });
          }
        } else if (st.posture === 'fallen') {
          const energy = Math.min(fat.quads, fat.grip);
          if (st.tIn >= 1.75 && energy > 25 && overload < thr * 0.5) {
            st.posture = 'stumbling'; st.tIn = 0; st.balance = 45;
            evts.push({ t, type: 'recover', side, text: '🦵 ' + name + ' logra incorporarse de rodillas' });
          }
        }
      };
      updStab(stA, rawA, rawB, anthA, fatA, tacB, anthB, profA.name, 0);
      updStab(stB, rawB, rawA, anthB, fatB, tacA, anthA, profB.name, 1);

      // Falta TWIF por permanecer caído > 1,8 s
      const fallFoul = (st, name, side) => {
        if (st.posture !== 'fallen' || st.tIn < 1.8 || st.foulFlagged) return;
        st.foulFlagged = true;
        if (side === 0) foulsA++; else foulsB++;
        const cnt = side === 0 ? foulsA : foulsB;
        const ft = FOUL_TYPES[rng() < 0.6 ? 0 : 1];
        const txt = '⚠️ Aviso ' + cnt + '/3 a ' + name + ': ' + ft.short + ' (caído al suelo)';
        evts.push({ t, type: 'foul', side, foul: ft.id, count: cnt, text: txt });
        if (cnt >= 3) {
          winner = 1 - side; dqBy = side;
          method = 'Descalificación (3 faltas · ' + ft.short + ')';
          review = { reason: 'Revisión de 3.er aviso TWIF (' + ft.short + ')', verdict: 'Confirmado: DQ reglamentaria' };
        }
      };
      if (winner === null) { fallFoul(stA, profA.name, 0); fallFoul(stB, profB.name, 1); }

      const foulRiskA = ((100 - fatA.quads) * 0.00018 + (pos > 1.2 ? 0.0032 : 0.0005)) * (1.12 - profA.exp * 0.035);
      const foulRiskB = ((100 - fatB.quads) * 0.00018 + (pos < -1.2 ? 0.0032 : 0.0005)) * (1.12 - profB.exp * 0.035);
      if (winner === null && t > 2.5 && rng() < foulRiskA) {
        foulsA++;
        const ft = FOUL_TYPES[Math.floor(rng() * FOUL_TYPES.length)];
        const txt = '⚠️ Aviso ' + foulsA + '/3 a ' + profA.name + ': ' + ft.short;
        evts.push({ t, type: 'foul', side: 0, foul: ft.id, count: foulsA, text: txt });
        if (foulsA >= 3) {
          winner = 1; dqBy = 0; method = 'Descalificación (3 faltas · ' + ft.short + ')';
          review = { reason: 'Revisión de 3.er aviso TWIF (' + ft.short + ')', verdict: 'Confirmado: DQ reglamentaria' };
        }
      } else if (winner === null && t > 2.5 && rng() < foulRiskB) {
        foulsB++;
        const ft = FOUL_TYPES[Math.floor(rng() * FOUL_TYPES.length)];
        const txt = '⚠️ Aviso ' + foulsB + '/3 a ' + profB.name + ': ' + ft.short;
        evts.push({ t, type: 'foul', side: 1, foul: ft.id, count: foulsB, text: txt });
        if (foulsB >= 3) {
          winner = 0; dqBy = 1; method = 'Descalificación (3 faltas · ' + ft.short + ')';
          review = { reason: 'Revisión de 3.er aviso TWIF (' + ft.short + ')', verdict: 'Confirmado: DQ reglamentaria' };
        }
      }

      if (winner === null) {
        if (pos <= -WIN_DIST) {
          winner = 0; method = 'Arrastre limpio (-4,0 m)';
          if (Math.abs(vel) < 0.45 || stA.posture !== 'standing' || rng() < 0.30) {
            review = { reason: 'Verificación de cruce milimétrico en línea -4,0 m', verdict: 'Confirmado: bandera cruzó -4,0 m' };
          }
        } else if (pos >= WIN_DIST) {
          winner = 1; method = 'Arrastre limpio (+4,0 m)';
          if (Math.abs(vel) < 0.45 || stB.posture !== 'standing' || rng() < 0.30) {
            review = { reason: 'Verificación de cruce milimétrico en línea +4,0 m', verdict: 'Confirmado: bandera cruzó +4,0 m' };
          }
        }
      }

      let stepEvent = null;
      if (evts.length) { evts.forEach((e) => events.push(e)); stepEvent = evts.map((e) => e.text).join(' · '); }

      const leanA = round1(clamp(-16 - (-pos * 3.2) + (vel > 0.15 ? 11 : 0) - (tacA === 'anchor' ? 5 : 0), -30, 10));
      const leanB = round1(clamp( 16 + ( pos * 3.2) - (vel < -0.15 ? 11 : 0) + (tacB === 'anchor' ? 5 : 0), -10, 30));

      steps.push({
        t, pos: round2(pos), vel: round2(vel), fA: round1(fA), fB: round1(fB),
        postureA: stA.posture, postureB: stB.posture, balanceA: Math.round(stA.balance), balanceB: Math.round(stB.balance),
        palmWearA: Math.round(palmA.val), palmWearB: Math.round(palmB.val),
        burnoutA: listBurn(burnA), burnoutB: listBurn(burnB),
        ropeSlipA, ropeSlipB, startPhase: null,
        leanA, leanB, tacA, tacB, foulsA, foulsB,
        fatA: snapFat(fatA), fatB: snapFat(fatB),
        event: stepEvent
      });
    }

    if (winner === null) {
      winner = pos <= 0 ? 0 : 1;
      method = 'Decisión por distancia (' + (pos > 0 ? '+' : '') + pos.toFixed(2).replace('.', ',') + ' m)';
      review = { reason: 'Medición arbitral al límite de tiempo', verdict: 'Confirmado por distancia oficial' };
    }
    const comeback = (winner === 0 && maxAdvB >= 2.2) || (winner === 1 && maxAdvA >= 2.2);
    return {
      pullNum, winner, method, dqBy, review,
      durationSec: round1(t), finalPos: round2(pos),
      peakA: round1(peakA), peakB: round1(peakB), foulsA, foulsB, comeback,
      fallsA: stA.falls, fallsB: stB.falls,
      falseStartsA, falseStartsB, ropeSlipsA, ropeSlipsB,
      palmWearA: Math.round(palmA.val), palmWearB: Math.round(palmB.val),
      switchedSide: !!(opts.switchSides && pullNum % 2 === 0), steps, events
    };
  }

  function simulateMatch(rawA, rawB, options) {
    const opts = Object.assign({ bestOf: 3, surface: 'grass', weather: 'dry', switchSides: true, seed: null }, options || {});
    const profA = normalize(rawA), profB = normalize(rawB);
    const anthA = anthro(profA), anthB = anthro(profB);
    const surf = SURFACES[opts.surface] || SURFACES.grass;
    const weather = WEATHERS[opts.weather] || WEATHERS.dry;
    const rng = makeRng(opts.seed);
    const targetWins = Math.ceil((opts.bestOf || 3) / 2);
    let scoreA = 0, scoreB = 0;
    const pulls = [];
    const fatA = { grip: 100, quads: 100, back: 100 };
    const fatB = { grip: 100, quads: 100, back: 100 };
    // palmWear persiste entre tirones dentro del Supermatch
    const palmA = { val: 0 }, palmB = { val: 0 };
    let peakA = 0, peakB = 0, totalDur = 0, totalFouls = 0, anyComeback = false, anyDQ = false;
    let fallsA = 0, fallsB = 0, ropeSlips = 0, falseStarts = 0;

    let pullNum = 0;
    while (scoreA < targetWins && scoreB < targetWins && pullNum < (opts.bestOf || 3)) {
      pullNum++;
      if (pullNum > 1) {
        fatA.grip = clamp(fatA.grip + 26, 28, 92);
        fatA.quads = clamp(fatA.quads + 28, 30, 94);
        fatA.back = clamp(fatA.back + 24, 30, 92);
        fatB.grip = clamp(fatB.grip + 26, 28, 92);
        fatB.quads = clamp(fatB.quads + 28, 30, 94);
        fatB.back = clamp(fatB.back + 24, 30, 92);
      }
      const pr = simulatePull(profA, profB, anthA, anthB, surf, weather, fatA, fatB, palmA, palmB, pullNum, opts, rng);
      pulls.push(pr);
      if (pr.winner === 0) scoreA++; else scoreB++;
      if (pr.peakA > peakA) peakA = pr.peakA;
      if (pr.peakB > peakB) peakB = pr.peakB;
      totalDur += pr.durationSec;
      totalFouls += pr.foulsA + pr.foulsB;
      if (pr.comeback) anyComeback = true;
      if (pr.dqBy !== null) anyDQ = true;
      fallsA += pr.fallsA; fallsB += pr.fallsB;
      ropeSlips += pr.ropeSlipsA + pr.ropeSlipsB;
      falseStarts += pr.falseStartsA + pr.falseStartsB;
    }

    const winner = scoreA >= scoreB ? 0 : 1;
    const winnerName = winner === 0 ? profA.name : profB.name;
    const loserName = winner === 0 ? profB.name : profA.name;
    const lastPull = pulls[pulls.length - 1];
    const fastestPull = pulls.reduce((best, p) => (!best || p.durationSec < best.durationSec ? p : best), null);
    const medA = assessMedical(profA, anthA, peakA, fatA, pulls.length, rng, fallsA, palmA.val);
    const medB = assessMedical(profB, anthB, peakB, fatB, pulls.length, rng, fallsB, palmB.val);
    const sweep = (scoreA === targetWins && scoreB === 0) || (scoreB === targetWins && scoreA === 0);

    return {
      id: 'tow-m-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6),
      ts: Date.now(), profA, profB, anthA, anthB,
      opts: {
        bestOf: opts.bestOf, surface: surf.id, surfaceName: surf.name,
        weather: weather.id, weatherName: weather.short, effMu: round2(surf.mu * weather.muMul),
        switchSides: !!opts.switchSides
      },
      pulls,
      summary: {
        winner, winnerName, loserName, scores: [scoreA, scoreB], sweep,
        method: lastPull ? lastPull.method : 'Arrastre (4,0 m)',
        durationSec: round1(totalDur),
        fastestPullSec: fastestPull ? fastestPull.durationSec : round1(totalDur),
        peakA: round1(peakA), peakB: round1(peakB), totalFouls,
        comeback: anyComeback || (pulls.length >= 3 && pulls[0].winner !== winner),
        anyDQ, fallsA, fallsB, ropeSlips, falseStarts,
        palmWearA: Math.round(palmA.val), palmWearB: Math.round(palmB.val),
        surface: surf.id, surfaceName: surf.short,
        weather: weather.id, weatherName: weather.short,
        bestOf: opts.bestOf
      },
      medical: [medA, medB]
    };
  }

  function simulateLab(rawA, rawB, options, runs) {
    const n = clamp(Math.round(runs || 100), 10, 500);
    let winsA = 0, winsB = 0, sumDur = 0, sumPeakA = 0, sumPeakB = 0, dqCount = 0, comebacks = 0, injA = 0, injB = 0;
    for (let i = 0; i < n; i++) {
      const r = simulateMatch(rawA, rawB, Object.assign({}, options, { seed: null }));
      if (r.summary.winner === 0) winsA++; else winsB++;
      sumDur += r.summary.durationSec; sumPeakA += r.summary.peakA; sumPeakB += r.summary.peakB;
      if (r.summary.anyDQ) dqCount++; if (r.summary.comeback) comebacks++;
      if (r.medical[0].suspDays > 0) injA++; if (r.medical[1].suspDays > 0) injB++;
    }
    return {
      runs: n, winsA, winsB, pctA: round1((winsA / n) * 100), pctB: round1((winsB / n) * 100),
      avgDurSec: round1(sumDur / n), avgPeakA: round1(sumPeakA / n), avgPeakB: round1(sumPeakB / n),
      dqPct: round1((dqCount / n) * 100), comebackPct: round1((comebacks / n) * 100),
      injPctA: round1((injA / n) * 100), injPctB: round1((injB / n) * 100)
    };
  }

  return {
    LIMITS, WEIGHT_CLASSES, SURFACES, WEATHERS, TACTICS, FOUL_TYPES, WIN_DIST,
    isProtectedName, weightClassOf, normalize, anthro, simulateMatch, simulateLab
  };
});
