/* Sogatira Sim 1v1 v1.1 — Motor biomecánico real de Sogatira 1v1 (Tug of War).
   Física de tracción continua (-4,0 m victoria Rojo a +4,0 m victoria Azul), fricción por superficie,
   3 fatigas musculares independientes (agarre, cuádriceps, espalda baja), táctica automática por fases,
   faltas oficiales TWIF (3 avisos = DQ), Supermatch Bo1/Bo3/Bo5 con cambio de lado y parte médico real. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.TEngine = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const LIMITS = {
    height: [140, 225],
    weight: [42, 220],
    age: [16, 75],
    bodyFat: [5, 48],
    grip: [1, 10],
    legs: [1, 10],
    back: [1, 10],
    exp: [1, 10],
    skin: [0, 5]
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
      id: 'indoor',
      name: 'Indoor / Tarima oficial',
      short: 'Indoor (Tarima)',
      mu: 1.08,
      slipPenalty: 0.85,
      quadDrain: 1.0,
      gripDrain: 1.06,
      desc: 'Tracción muy alta y seca; los tirones explosivos y el agarre deciden.'
    },
    grass: {
      id: 'grass',
      name: 'Césped oficial TWIF',
      short: 'Césped TWIF',
      mu: 1.00,
      slipPenalty: 1.00,
      quadDrain: 1.05,
      gripDrain: 1.00,
      desc: 'Superficie clásica con tacos; equilibrio entre peso, anclaje y desgaste.'
    },
    sand: {
      id: 'sand',
      name: 'Tierra / Arena compacta',
      short: 'Tierra / Arena',
      mu: 0.88,
      slipPenalty: 1.24,
      quadDrain: 1.22,
      gripDrain: 0.96,
      desc: 'Fricción exigente y deslizamiento; castiga piernas y pérdida de centro de gravedad.'
    }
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

  function isProtectedName(name) {
    return /\balba\b/i.test(String(name || ''));
  }

  function weightClassOf(weight) {
    const w = Number(weight) || 80;
    for (const c of WEIGHT_CLASSES) {
      if (w <= c.max) return c;
    }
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
      protected: prot,
      career: r.career || null
    };
  }

  function anthro(p) {
    const f = normalize(p);
    const sexMul = f.sex === 'F' ? 0.84 : 1.0;
    const leanMass = f.weight * (1 - f.bodyFat / 100);
    const ageForce = f.age < 24
      ? 0.90 + (f.age - 16) * 0.0125
      : f.age <= 38
        ? 1.0
        : Math.max(0.74, 1.0 - (f.age - 38) * 0.0085);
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
    const ovr = Math.round(clamp(
      34 + (peakPullKgf - 55) * 0.44 + (staminaCap - 60) * 0.22 + f.exp * 1.1,
      40, 99
    ));
    return {
      leanMass: round1(leanMass), gripKg, quadForceKg, lumbarTorque,
      anchorMass, muBase, staminaCap, peakPullKgf,
      cogFactor: round2(cogFactor), ovr, weightClass: weightClassOf(f.weight)
    };
  }

  function makeRng(seed) {
    let s = (seed >>> 0) || ((Date.now() ^ Math.floor(Math.random() * 1e9)) >>> 0);
    return function () {
      s = (Math.imul(1664525, s) + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  function chooseTactic(myPosAdv, myAvgFatigue, oppAvgFatigue, t, prevTactic, rng) {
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

  function computePullForce(anth, surf, fat, tacticKey, leanBonus, carryPenalty, rng) {
    const tac = TACTICS[tacticKey] || TACTICS.grind;
    const gEff = 0.32 + 0.68 * Math.pow(clamp(fat.grip, 0, 100) / 100, 0.72);
    const qEff = 0.30 + 0.70 * Math.pow(clamp(fat.quads, 0, 100) / 100, 0.75);
    const bEff = 0.34 + 0.66 * Math.pow(clamp(fat.back, 0, 100) / 100, 0.72);
    const muscleF = (anth.quadForceKg * 0.44 * qEff + anth.lumbarTorque * 0.33 * bEff + anth.gripKg * 0.46 * gEff);
    const frictionCap = anth.anchorMass * anth.muBase * surf.mu * (0.94 + leanBonus * 0.16) * tac.resistMul;
    const raw = Math.min(muscleF * tac.forceMul, frictionCap * 1.18) * (0.72 + 0.28 * gEff);
    const noise = 0.95 + rng() * 0.10;
    return Math.max(18, raw * (1 - carryPenalty) * noise);
  }

  function assessMedical(prof, anth, maxStrain, finalFat, pullCount, rng, falls) {
    falls = falls || 0;
    const injuries = [];
    const lowGrip = 100 - finalFat.grip;
    const lowQuads = 100 - finalFat.quads;
    const lowBack = 100 - finalFat.back;
    const ageRisk = prof.age > 38 ? 1 + (prof.age - 38) * 0.025 : 1.0;

    if (lowGrip > 58 && rng() < clamp((lowGrip - 52) * 0.011 * ageRisk, 0.05, 0.48)) {
      const sev = lowGrip > 82 && rng() < 0.45 ? 'moderada' : 'leve';
      injuries.push({
        zone: 'palm',
        name: sev === 'moderada' ? 'Abrasión palmar profunda' : 'Ampollas palmares por fricción',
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

    // Contusiones / abrasiones por caídas al suelo y arrastre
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
      Math.round(injuries.reduce((a, b) => a + b.damage, 0) + (lowGrip + lowQuads + lowBack) * 0.04),
      2, 45
    );
    return {
      injuries, suspDays: totalDays, damageDelta: totalDamage,
      peakForceKgf: round1(maxStrain),
      endFatigue: { grip: Math.round(finalFat.grip), quads: Math.round(finalFat.quads), back: Math.round(finalFat.back) }
    };
  }

  function postureMul(posture) {
    if (posture === 'stumbling') return 0.55; // pierde ~45 % de tracción
    if (posture === 'fallen') return 0.25;    // pierde ~75 % de fricción/tracción
    return 1;
  }

  // Umbral de sobrecarga (kgf) a partir del cual el defensor empieza a perder estabilidad
  function overloadThreshold(anth, fat, oppTac, oppAnth, surf) {
    let thr = 26;
    const leg = Math.min(fat.quads, fat.grip);
    if (leg < 50) thr -= (50 - leg) * 0.16;
    if (oppTac === 'surge') thr -= 4;
    const massRatio = oppAnth.anchorMass / Math.max(30, anth.anchorMass);
    if (massRatio > 1.2) thr -= (massRatio - 1.2) * 14;
    thr -= (1 - anth.muBase) * 6;
    thr += (surf.mu - 1) * 4;
    return clamp(thr, 12, 32);
  }

  function simulatePull(profA, profB, anthA, anthB, surf, fatA, fatB, pullNum, opts, rng) {
    const dt = 0.25, maxSec = 150;
    let pos = 0, vel = 0, t = 0;
    let tacA = 'grind', tacB = 'grind';
    let foulsA = 0, foulsB = 0, peakA = 0, peakB = 0, maxAdvA = 0, maxAdvB = 0;
    const stA = { balance: 100, posture: 'standing', tIn: 0, falls: 0, foulFlagged: false };
    const stB = { balance: 100, posture: 'standing', tIn: 0, falls: 0, foulFlagged: false };
    const dmgA = profA.career && profA.career.damage ? clamp(profA.career.damage * 0.0025, 0, 0.18) : 0;
    const dmgB = profB.career && profB.career.damage ? clamp(profB.career.damage * 0.0025, 0, 0.18) : 0;
    const sideBias = opts.switchSides && (pullNum % 2 === 0) ? -0.012 : 0.012;
    const steps = [], events = [];

    steps.push({
      t: 0, pos: 0, vel: 0, fA: 0, fB: 0, leanA: -14, leanB: 14,
      tacA: 'anchor', tacB: 'anchor', foulsA: 0, foulsB: 0,
      postureA: 'standing', postureB: 'standing', balanceA: 100, balanceB: 100,
      fatA: { grip: Math.round(fatA.grip), quads: Math.round(fatA.quads), back: Math.round(fatA.back) },
      fatB: { grip: Math.round(fatB.grip), quads: Math.round(fatB.quads), back: Math.round(fatB.back) },
      event: '¡Tensen la cuerda! — ¡TIREN!'
    });

    let winner = null, method = 'Arrastre (4,0 m)', dqBy = null;

    while (t < maxSec && winner === null) {
      t = round2(t + dt);
      if (Math.round(t * 4) % 7 === 0) {
        const avgA = (fatA.grip + fatA.quads + fatA.back) / 3;
        const avgB = (fatB.grip + fatB.quads + fatB.back) / 3;
        const newTacA = chooseTactic(-pos, avgA, avgB, t, tacA, rng);
        const newTacB = chooseTactic(pos, avgB, avgA, t, tacB, rng);
        if (newTacA !== tacA && newTacA === 'surge') events.push({ t, type: 'surge', side: 0, text: '⚡ ' + profA.name + ' lanza tirón explosivo' });
        if (newTacB !== tacB && newTacB === 'surge') events.push({ t, type: 'surge', side: 1, text: '⚡ ' + profB.name + ' lanza tirón explosivo' });
        tacA = newTacA; tacB = newTacB;
      }

      const leanBonusA = clamp(-pos / 4.0, -0.65, 0.85);
      const leanBonusB = clamp(pos / 4.0, -0.65, 0.85);
      const rawA = computePullForce(anthA, surf, fatA, tacA, leanBonusA, dmgA, rng) * (1 + sideBias);
      const rawB = computePullForce(anthB, surf, fatB, tacB, leanBonusB, dmgB, rng) * (1 - sideBias);
      const fA = rawA * postureMul(stA.posture);
      const fB = rawB * postureMul(stB.posture);
      if (fA > peakA) peakA = fA;
      if (fB > peakB) peakB = fB;

      const netF = fB - fA;
      const totalMass = (profA.weight + profB.weight) * 1.35;
      const staticThresh = (Math.abs(vel) < 0.04) ? (6.5 * surf.mu) : 1.5;
      let effNet = 0;
      if (Math.abs(netF) > staticThresh) effNet = Math.sign(netF) * (Math.abs(netF) - staticThresh);
      const accel = (effNet * 9.81) / (totalMass * 4.4);
      const anyFallen = stA.posture === 'fallen' || stB.posture === 'fallen';
      vel = clamp(vel * 0.78 + accel * dt * surf.slipPenalty * (anyFallen ? 1.35 : 1), anyFallen ? -2.3 : -1.65, anyFallen ? 2.3 : 1.65);
      pos = clamp(pos + vel * dt, -WIN_DIST, WIN_DIST);
      if (-pos > maxAdvA) maxAdvA = -pos;
      if (pos > maxAdvB) maxAdvB = pos;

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

      let stepEvent = null;
      const evts = [];
      // ---- Estabilidad y caída (balance 0–100) ----
      const updStab = (st, myRaw, oppRaw, anth, fat, oppTac, oppAnth, name, side) => {
        st.tIn += dt;
        const overload = oppRaw - myRaw;
        const thr = overloadThreshold(anth, fat, oppTac, oppAnth, surf);
        if (st.posture === 'standing') {
          if (overload > thr) st.balance -= Math.min(16, (overload - thr) * 0.42);
          else st.balance += 7 * dt;
        } else if (st.posture === 'stumbling') {
          if (overload > thr * 0.6) st.balance -= Math.min(14, (overload - thr * 0.6) * 0.45);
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
      // Falta TWIF por permanecer caído/sentado en el suelo más de ~1,8 s
      const fallFoul = (st, name, side) => {
        if (st.posture !== 'fallen' || st.tIn < 1.8 || st.foulFlagged) return;
        st.foulFlagged = true;
        if (side === 0) foulsA++; else foulsB++;
        const cnt = side === 0 ? foulsA : foulsB;
        const ft = FOUL_TYPES[rng() < 0.6 ? 0 : 1];
        const txt = '⚠️ Aviso ' + cnt + '/3 a ' + name + ': ' + ft.short + ' (caído al suelo)';
        evts.push({ t, type: 'foul', side, foul: ft.id, count: cnt, text: txt });
        if (cnt >= 3) { winner = 1 - side; dqBy = side; method = 'Descalificación (3 faltas · ' + ft.short + ')'; }
      };
      if (winner === null) { fallFoul(stA, profA.name, 0); fallFoul(stB, profB.name, 1); }
      if (evts.length) { evts.forEach((e) => events.push(e)); stepEvent = evts.map((e) => e.text).join(' · '); }

      const foulRiskA = ((100 - fatA.quads) * 0.00018 + (pos > 1.2 ? 0.0032 : 0.0005)) * (1.12 - profA.exp * 0.035);
      const foulRiskB = ((100 - fatB.quads) * 0.00018 + (pos < -1.2 ? 0.0032 : 0.0005)) * (1.12 - profB.exp * 0.035);

      if (t > 2.5 && rng() < foulRiskA) {
        foulsA++;
        const ft = FOUL_TYPES[Math.floor(rng() * FOUL_TYPES.length)];
        stepEvent = '⚠️ Aviso ' + foulsA + '/3 a ' + profA.name + ': ' + ft.short;
        events.push({ t, type: 'foul', side: 0, foul: ft.id, count: foulsA, text: stepEvent });
        if (foulsA >= 3) { winner = 1; dqBy = 0; method = 'Descalificación (3 faltas · ' + ft.short + ')'; }
      } else if (t > 2.5 && rng() < foulRiskB) {
        foulsB++;
        const ft = FOUL_TYPES[Math.floor(rng() * FOUL_TYPES.length)];
        stepEvent = '⚠️ Aviso ' + foulsB + '/3 a ' + profB.name + ': ' + ft.short;
        events.push({ t, type: 'foul', side: 1, foul: ft.id, count: foulsB, text: stepEvent });
        if (foulsB >= 3) { winner = 0; dqBy = 1; method = 'Descalificación (3 faltas · ' + ft.short + ')'; }
      }

      if (winner === null) {
        if (pos <= -WIN_DIST) { winner = 0; method = 'Arrastre limpio (-4,0 m)'; }
        else if (pos >= WIN_DIST) { winner = 1; method = 'Arrastre limpio (+4,0 m)'; }
      }

      const leanA = round1(clamp(-16 - (-pos * 3.2) + (vel > 0.15 ? 11 : 0) - (tacA === 'anchor' ? 5 : 0), -30, 10));
      const leanB = round1(clamp( 16 + ( pos * 3.2) - (vel < -0.15 ? 11 : 0) + (tacB === 'anchor' ? 5 : 0), -10, 30));

      steps.push({
        t, pos: round2(pos), vel: round2(vel), fA: round1(fA), fB: round1(fB),
        postureA: stA.posture, postureB: stB.posture, balanceA: Math.round(stA.balance), balanceB: Math.round(stB.balance),
        leanA, leanB, tacA, tacB, foulsA, foulsB,
        fatA: { grip: Math.round(fatA.grip), quads: Math.round(fatA.quads), back: Math.round(fatA.back) },
        fatB: { grip: Math.round(fatB.grip), quads: Math.round(fatB.quads), back: Math.round(fatB.back) },
        event: stepEvent
      });
    }

    if (winner === null) {
      winner = pos <= 0 ? 0 : 1;
      method = 'Decisión por distancia (' + (pos > 0 ? '+' : '') + pos.toFixed(2).replace('.', ',') + ' m)';
    }
    const comeback = (winner === 0 && maxAdvB >= 2.2) || (winner === 1 && maxAdvA >= 2.2);
    return {
      pullNum, winner, method, dqBy, durationSec: round1(t), finalPos: round2(pos),
      peakA: round1(peakA), peakB: round1(peakB), foulsA, foulsB, comeback,
      fallsA: stA.falls, fallsB: stB.falls,
      switchedSide: !!(opts.switchSides && pullNum % 2 === 0), steps, events
    };
  }

  function simulateMatch(rawA, rawB, options) {
    const opts = Object.assign({ bestOf: 3, surface: 'grass', switchSides: true, seed: null }, options || {});
    const profA = normalize(rawA), profB = normalize(rawB);
    const anthA = anthro(profA), anthB = anthro(profB);
    const surf = SURFACES[opts.surface] || SURFACES.grass;
    const rng = makeRng(opts.seed);
    const targetWins = Math.ceil((opts.bestOf || 3) / 2);
    let scoreA = 0, scoreB = 0;
    const pulls = [];
    const fatA = { grip: 100, quads: 100, back: 100 };
    const fatB = { grip: 100, quads: 100, back: 100 };
    let peakA = 0, peakB = 0, totalDur = 0, totalFouls = 0, anyComeback = false, anyDQ = false;
    let fallsA = 0, fallsB = 0;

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
      const pr = simulatePull(profA, profB, anthA, anthB, surf, fatA, fatB, pullNum, opts, rng);
      pulls.push(pr);
      if (pr.winner === 0) scoreA++; else scoreB++;
      if (pr.peakA > peakA) peakA = pr.peakA;
      if (pr.peakB > peakB) peakB = pr.peakB;
      totalDur += pr.durationSec;
      totalFouls += pr.foulsA + pr.foulsB;
      if (pr.comeback) anyComeback = true;
      if (pr.dqBy !== null) anyDQ = true;
      fallsA += pr.fallsA; fallsB += pr.fallsB;
    }

    const winner = scoreA >= scoreB ? 0 : 1;
    const winnerName = winner === 0 ? profA.name : profB.name;
    const loserName = winner === 0 ? profB.name : profA.name;
    const lastPull = pulls[pulls.length - 1];
    const fastestPull = pulls.reduce((best, p) => (!best || p.durationSec < best.durationSec ? p : best), null);
    const medA = assessMedical(profA, anthA, peakA, fatA, pulls.length, rng, fallsA);
    const medB = assessMedical(profB, anthB, peakB, fatB, pulls.length, rng, fallsB);
    const sweep = (scoreA === targetWins && scoreB === 0) || (scoreB === targetWins && scoreA === 0);

    return {
      id: 'tow-m-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6),
      ts: Date.now(), profA, profB, anthA, anthB,
      opts: { bestOf: opts.bestOf, surface: surf.id, surfaceName: surf.name, switchSides: !!opts.switchSides },
      pulls,
      summary: {
        winner, winnerName, loserName, scores: [scoreA, scoreB], sweep,
        method: lastPull ? lastPull.method : 'Arrastre (4,0 m)',
        durationSec: round1(totalDur),
        fastestPullSec: fastestPull ? fastestPull.durationSec : round1(totalDur),
        peakA: round1(peakA), peakB: round1(peakB), totalFouls,
        comeback: anyComeback || (pulls.length >= 3 && pulls[0].winner !== winner),
        anyDQ, fallsA, fallsB, surface: surf.id, surfaceName: surf.short, bestOf: opts.bestOf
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
    LIMITS, WEIGHT_CLASSES, SURFACES, TACTICS, FOUL_TYPES, WIN_DIST,
    isProtectedName, weightClassOf, normalize, anthro, simulateMatch, simulateLab
  };
});