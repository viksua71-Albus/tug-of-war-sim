/* Sogatira Sim 1v1 v1.4 — Motor biomecánico real de Sogatira 1v1 (Tug of War).
   Incluye:
   - Protocolo oficial de salida arbitral con salidas en falso e impulso de reacción
   - Clima/terreno real (Seco / Lluvia / Barro intenso)
   - Huella y desgaste real del terreno (Ground Rutting, rutDepth 0-100%, persistente en Bo3/Bo5)
   - Tensión elástica y efecto látigo de la cuerda (Rope Whip)
   - Estilos reales de tiro según antropometría y superficie (Anclaje bajo / Tiro alto / Arranque explosivo)
   - Estrategia real de Supermatch entre tirones (Frescura Supermatch, ⚡ Relámpago vs 🔥 Guerra)
   - Fatiga láctica crítica (>45 s) y límite oficial opcional de 90 s con desempate por metros
   - Deslizamiento de cuerda (Rope Slip) + desgaste de palma (palmWear), colapso muscular (burnout) y revisión arbitral sin spoilers. */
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
      mu: 1.08, slipPenalty: 0.85, quadDrain: 1.0, gripDrain: 1.06, deformable: 0.0,
      desc: 'Tracción muy alta y seca; los tirones explosivos y el agarre deciden.'
    },
    grass: {
      id: 'grass', name: 'Césped oficial TWIF', short: 'Césped TWIF',
      mu: 1.00, slipPenalty: 1.00, quadDrain: 1.05, gripDrain: 1.00, deformable: 1.0,
      desc: 'Superficie clásica con tacos; equilibrio entre peso, anclaje, huellas y desgaste.'
    },
    sand: {
      id: 'sand', name: 'Tierra / Arena compacta', short: 'Tierra / Arena',
      mu: 0.88, slipPenalty: 1.24, quadDrain: 1.22, gripDrain: 0.96, deformable: 1.25,
      desc: 'Fricción exigente y deslizamiento; excava huellas profundas y castiga piernas.'
    }
  };

  const WEATHERS = {
    dry:  { id: 'dry',  name: 'Seco (condición normal)', short: 'Seco',          muMul: 1.00, slipMul: 1.00, fallMul: 1.00, rutMul: 1.00, icon: '☀️' },
    rain: { id: 'rain', name: 'Lluvia / Mojado',         short: 'Lluvia',        muMul: 0.80, slipMul: 1.75, fallMul: 1.28, rutMul: 1.35, icon: '🌧️' },
    mud:  { id: 'mud',  name: 'Barro intenso',           short: 'Barro intenso', muMul: 0.64, slipMul: 2.05, fallMul: 1.72, rutMul: 1.75, icon: '🟤' }
  };

  const STYLES = {
    low_anchor: {
      id: 'low_anchor', icon: '⚓', name: 'Anclaje bajo',
      short: '⚓ Anclaje bajo',
      desc: 'Mayor fricción estática y defensa en césped/barro; mayor riesgo de falta Sitting si cede.'
    },
    high_back: {
      id: 'high_back', icon: '📐', name: 'Tiro alto de espalda',
      short: '📐 Tiro alto',
      desc: 'Mejor palanca continua en tarima indoor y desgaste sostenido; mayor carga lumbar.'
    },
    short_burst: {
      id: 'short_burst', icon: '⚡', name: 'Arranque corto explosivo',
      short: '⚡ Arranque explosivo',
      desc: 'Picos fuertes de tirón explosivo y reacción en el ¡TIREN!; gasta cuádriceps más rápido.'
    }
  };

  const TACTICS = {
    anchor: { id: 'anchor', name: 'Anclaje defensivo', icon: '⚓', forceMul: 0.94, resistMul: 1.15, drainMul: 0.78 },
    surge:  { id: 'surge',  name: 'Tirón explosivo',   icon: '⚡', forceMul: 1.19, resistMul: 0.96, drainMul: 1.48 },
    grind:  { id: 'grind',  name: 'Ritmo de desgaste', icon: '🔥', forceMul: 1.05, resistMul: 1.04, drainMul: 1.02 }
  };

  const CADENCES = {
    steps: { id: 'steps', icon: '👣', name: 'Pasos coordinados', forceMul: 0.98, resistMul: 1.02, drainMul: 0.92, slipMul: 0.70, uprootMul: 1.00 },
    jerk:  { id: 'jerk',  icon: '💥', name: 'Tirones agresivos', forceMul: 1.04, resistMul: 0.97, drainMul: 1.14, slipMul: 1.15, uprootMul: 1.35 }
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
    const name = String(r.name || 'Competidor').trim() || 'Competidor';
    const sex = r.sex === 'F' ? 'F' : 'M';
    const height = clamp(Number(r.height) || (sex === 'F' ? 168 : 180), LIMITS.height[0], LIMITS.height[1]);
    const weight = clamp(Number(r.weight) || (sex === 'F' ? 64 : 84), LIMITS.weight[0], LIMITS.weight[1]);
    const age = clamp(Math.round(Number(r.age) || 28), LIMITS.age[0], LIMITS.age[1]);
    const bodyFat = clamp(Number(r.bodyFat != null ? r.bodyFat : (sex === 'F' ? 23 : 16)), LIMITS.bodyFat[0], LIMITS.bodyFat[1]);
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

  function assignStyle(raw, surfaceId) {
    const f = normalize(raw);
    const surf = surfaceId || 'grass';
    const cogFactor = clamp(1.0 + (180 - f.height) * 0.0028, 0.90, 1.12);
    // Puntuación biomecánica de cada estilo según antropometría + superficie
    const scoreLow = (f.weight - 78) * 0.9 + (cogFactor - 1) * 260 + (f.legs - 5) * 2.2 + (surf === 'grass' || surf === 'sand' ? 7 : -2);
    const scoreHigh = (f.height - 178) * 1.15 + (f.back - 5) * 3.1 + (surf === 'indoor' ? 9 : 0) - (f.weight > 102 ? 4 : 0);
    const scoreBurst = (86 - f.weight) * 0.72 + (f.grip + f.legs - 11) * 2.4 + (f.age <= 31 ? 5 : -2) + (surf === 'indoor' ? 3 : 0);
    if (scoreLow >= scoreHigh && scoreLow >= scoreBurst) return STYLES.low_anchor;
    if (scoreHigh >= scoreLow && scoreHigh >= scoreBurst) return STYLES.high_back;
    return STYLES.short_burst;
  }

  function anthro(p, surfaceId) {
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
    const style = assignStyle(f, surfaceId || 'grass');
    return {
      leanMass: round1(leanMass), gripKg, quadForceKg, lumbarTorque,
      anchorMass, muBase, staminaCap, peakPullKgf,
      cogFactor: round2(cogFactor), ovr, weightClass: weightClassOf(f.weight),
      style
    };
  }

  function makeRng(seed) {
    let s = (seed >>> 0) || ((Date.now() ^ Math.floor(Math.random() * 1e9)) >>> 0);
    return function () { s = (Math.imul(1664525, s) + 1013904223) >>> 0; return s / 4294967296; };
  }

  function chooseTactic(myPosAdv, myAvgFatigue, oppAvgFatigue, t, prevTactic, burnoutList, styleId, lacticZone, timeRem, rng) {
    if (burnoutList && burnoutList.length > 0) return 'anchor'; // Colapso muscular bloquea Surge y fuerza Anclaje
    // Últimos 15 s con límite de tiempo: ataques desesperados si vas perdiendo
    if (timeRem != null && timeRem <= 15) {
      if (myPosAdv <= 0.1 && myAvgFatigue > 24) return 'surge';
      if (myPosAdv > 0.8 && myAvgFatigue < 45) return 'anchor';
    }
    // Zona láctica (>45 s): ambos buscan romper el bloqueo antes del colapso total
    if (lacticZone && myAvgFatigue > 26 && rng() < 0.48) return 'surge';
    if (myAvgFatigue < 28) return 'anchor';
    if (myPosAdv > 2.2 && myAvgFatigue > 35) return 'surge';
    if (myPosAdv < -1.8 && myAvgFatigue > 42 && rng() < 0.45) return 'surge';
    if (myPosAdv < -1.0 && myAvgFatigue < 52) return 'anchor';
    if (t < 3.5 && myAvgFatigue > 70 && rng() < (styleId === 'short_burst' ? 0.56 : 0.35)) return 'surge';
    if (myAvgFatigue > oppAvgFatigue + 10 && rng() < (styleId === 'high_back' ? 0.68 : 0.55)) return 'grind';
    if (prevTactic === 'surge' && rng() < 0.65) return 'grind';
    const r = rng();
    if (styleId === 'low_anchor') {
      if (r < 0.20) return 'surge';
      if (r < 0.52) return 'grind';
      return 'anchor';
    }
    if (styleId === 'high_back') {
      if (r < 0.24) return 'surge';
      if (r < 0.74) return 'grind';
      return 'anchor';
    }
    if (r < 0.34) return 'surge';
    if (r < 0.66) return 'grind';
    return 'anchor';
  }

  function computePullForce(anth, surfId, effMu, fat, palmWear, tacticKey, leanBonus, carryPenalty, reactionBoost, rutMuMul, bodyAngle, cadenceKey, crampMul, rng) {
    const tac = TACTICS[tacticKey] || TACTICS.grind;
    const styleId = anth.style ? anth.style.id : 'low_anchor';
    const palmMul = 1 - clamp(palmWear || 0, 0, 100) * 0.002; // hasta -20 % de retención de agarre
    const gEff = (0.32 + 0.68 * Math.pow(clamp(fat.grip, 0, 100) / 100, 0.72)) * palmMul;
    const qEff = 0.30 + 0.70 * Math.pow(clamp(fat.quads, 0, 100) / 100, 0.75);
    const bEff = 0.34 + 0.66 * Math.pow(clamp(fat.back, 0, 100) / 100, 0.72);

    // Modificadores reales por estilo de tiro y superficie
    let styleForceMul = 1.0, styleMuMul = 1.0;
    if (styleId === 'low_anchor') {
      styleMuMul = (surfId === 'grass' || surfId === 'sand') ? 1.12 : 1.07;
      if (tacticKey === 'anchor') styleMuMul *= 1.06;
    } else if (styleId === 'high_back') {
      if (tacticKey === 'grind') styleForceMul = surfId === 'indoor' ? 1.12 : 1.08;
      else if (surfId === 'indoor') styleForceMul = 1.05;
    } else if (styleId === 'short_burst') {
      if (tacticKey === 'surge') styleForceMul = 1.11;
    }

    const muscleF = (anth.quadForceKg * 0.44 * qEff + anth.lumbarTorque * 0.33 * bEff + anth.gripKg * 0.46 * gEff);
    const cad = cadenceKey && CADENCES[cadenceKey] ? CADENCES[cadenceKey] : null;
    const angleBonus = 1 + clamp((36 - (bodyAngle != null ? bodyAngle : 36)) * 0.0055, -0.07, 0.10); // Tumbarse multiplica tracción
    const frictionCap = anth.anchorMass * anth.muBase * effMu * styleMuMul * (rutMuMul || 1.0) * angleBonus * (0.94 + leanBonus * 0.16) * tac.resistMul * (cad ? cad.resistMul : 1.0);
    const raw = Math.min(muscleF * tac.forceMul * styleForceMul * (cad ? cad.forceMul : 1.0), frictionCap * 1.18) * (0.72 + 0.28 * gEff);
    const noise = 0.95 + rng() * 0.10;
    return Math.max(14, raw * (1 - carryPenalty) * (1 + (reactionBoost || 0)) * (crampMul != null ? crampMul : 1.0) * noise);
  }

  function assessMedical(prof, anth, maxStrain, finalFat, pullCount, rng, falls, palmWear, matchCramps, ropeLocks) {
    falls = falls || 0;
    palmWear = palmWear || 0;
    matchCramps = Array.isArray(matchCramps) ? matchCramps : [];
    ropeLocks = ropeLocks || 0;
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
        name: 'Tendinitis de flexores de antebrazo',
        severity: sev,
        days: sev === 'moderada' ? 7 + Math.floor(rng() * 5) : 0,
        damage: sev === 'moderada' ? 14 : 6
      });
    }
    if (falls >= 1 && rng() < clamp(0.18 + falls * 0.16, 0.18, 0.65)) {
      const sev = falls >= 2 && rng() < 0.45 ? 'moderada' : 'leve';
      injuries.push({
        zone: 'hip',
        name: sev === 'moderada' ? 'Contusión de cadera / rodilla por caída al suelo' : 'Erosión de rodilla por arrastre',
        severity: sev,
        days: sev === 'moderada' ? 4 + Math.floor(rng() * 4) : 0,
        damage: sev === 'moderada' ? 11 : 5
      });
    }

    // Lesiones directas por calambre / tirón agudo sufrido en directo
    for (const cr of matchCramps) {
      if (cr.zone === 'quad' && !injuries.some((i) => i.zone === 'quad')) {
        const sev = cr.severe ? 'grave' : 'moderada';
        injuries.push({
          zone: 'quad',
          name: sev === 'grave' ? 'Tirón fibrilar agudo de cuádriceps (en directo)' : 'Calambre muscular agudo de cuádriceps (en directo)',
          severity: sev,
          days: sev === 'grave' ? 9 + Math.floor(rng() * 6) : 4 + Math.floor(rng() * 4),
          damage: sev === 'grave' ? 20 : 12
        });
      }
      if (cr.zone === 'lumbar' && !injuries.some((i) => i.zone === 'lumbar')) {
        const sev = cr.severe ? 'grave' : 'moderada';
        injuries.push({
          zone: 'lumbar',
          name: sev === 'grave' ? 'Tirón lumbar agudo en mitad de la tirada' : 'Contractura lumbar aguda (en directo)',
          severity: sev,
          days: sev === 'grave' ? 10 + Math.floor(rng() * 6) : 5 + Math.floor(rng() * 4),
          damage: sev === 'grave' ? 22 : 13
        });
      }
    }
    // Sobrecarga de hombro / antebrazo por bloqueo ilegal de cuerda (Rope Lock)
    if (ropeLocks >= 1 && rng() < clamp(0.32 + ropeLocks * 0.22, 0.32, 0.80)) {
      injuries.push({
        zone: 'shoulder',
        name: 'Sobrecarga de hombro / plexo por bloqueo de cuerda',
        severity: ropeLocks >= 2 ? 'moderada' : 'leve',
        days: ropeLocks >= 2 ? 5 + Math.floor(rng() * 4) : 0,
        damage: ropeLocks >= 2 ? 12 : 6
      });
    }

    const totalDmg = clamp(Math.round(4 + pullCount * 2.5 + injuries.reduce((a, b) => a + b.damage, 0)), 3, 45);
    const maxDays = injuries.reduce((m, i) => Math.max(m, i.days || 0), 0);
    return {
      injuries, damageDelta: totalDmg, suspDays: maxDays,
      peakForceKgf: round1(maxStrain), palmWear: Math.round(palmWear),
      finalFatigue: { grip: Math.round(finalFat.grip), quads: Math.round(finalFat.quads), back: Math.round(finalFat.back) }
    };
  }

  function postureMul(posture) {
    if (posture === 'fallen') return 0.36;
    if (posture === 'stumbling') return 0.72;
    return 1.0;
  }

  function fallThresholdFor(prof, anth, effMu, weather, styleId) {
    let thr = 18;
    if (prof.weight < 75) thr += 2;
    if (prof.weight > 105) thr -= 2;
    thr -= (prof.exp - 5) * 0.6;
    thr += (effMu - 1) * 8;
    if (styleId === 'low_anchor') thr -= 1.2; // Más estable en pie, pero si cae tiene más riesgo de Sitting
    thr = thr / (weather.fallMul || 1);
    return clamp(thr, 9, 32);
  }

  function recordRut(groundRuts, pos, depth, side) {
    if (!groundRuts || depth < 10) return;
    const p = round2(pos);
    for (let i = 0; i < groundRuts.length; i++) {
      if (groundRuts[i].side === side && Math.abs(groundRuts[i].pos - p) < 0.45) {
        groundRuts[i].depth = Math.max(groundRuts[i].depth, Math.round(depth));
        return;
      }
    }
    groundRuts.push({ pos: p, depth: Math.round(depth), side });
    if (groundRuts.length > 8) groundRuts.shift();
  }

  function simulatePull(profA, profB, anthA, anthB, surf, weather, fatA, fatB, palmA, palmB, freshA, freshB, groundRuts, pullNum, opts, rng) {
    const dt = 0.25;
    const timeLimit90 = !!opts.timeLimit90;
    const maxSec = timeLimit90 ? 90 : 150;
    const effMu = round2(surf.mu * weather.muMul);
    const styleA = anthA.style ? anthA.style.id : 'low_anchor';
    const styleB = anthB.style ? anthB.style.id : 'low_anchor';
    let pos = 0, vel = 0, t = 0;
    let tacA = 'grind', tacB = 'grind';
    let foulsA = 0, foulsB = 0, peakA = 0, peakB = 0, maxAdvA = 0, maxAdvB = 0;
    let falseStartsA = 0, falseStartsB = 0, ropeSlipsA = 0, ropeSlipsB = 0;
    let ropeWhips = 0, uprootsA = 0, uprootsB = 0;
    let ropeLocksA = 0, ropeLocksB = 0, sittingFoulsA = 0, sittingFoulsB = 0;
    let scramblesOkA = 0, scramblesOkB = 0, scramblesFailA = 0, scramblesFailB = 0;
    let slipCdA = 0, slipCdB = 0, lockCdA = 0, lockCdB = 0, sitCdA = 0, sitCdB = 0;
    let bodyAngleA = 44, bodyAngleB = 44, prevFA = 40, prevFB = 40;
    let cadenceA = null, cadenceB = null;
    const crampStA = { active: null, timer: 0, hadQuads: false, hadBack: false, list: [] };
    const crampStB = { active: null, timer: 0, hadQuads: false, hadBack: false, list: [] };
    let whipTimer = 0, whipPhase = 0, lacticLogged = false;
    let sumTension = 0, tensionSamples = 0;

    const stA = { balance: 100, posture: 'standing', tIn: 0, falls: 0, foulFlagged: false, scrambleFailed: false, scrambleTimer: 0, scrambleState: null };
    const stB = { balance: 100, posture: 'standing', tIn: 0, falls: 0, foulFlagged: false, scrambleFailed: false, scrambleTimer: 0, scrambleState: null };
    const rutA = { anchorPos: 0, depth: 0, uprootedTimer: 0 };
    const rutB = { anchorPos: 0, depth: 0, uprootedTimer: 0 };
    const burnA = { grip: false, quads: false, back: false };
    const burnB = { grip: false, quads: false, back: false };
    const dmgA = profA.career && profA.career.damage ? clamp(profA.career.damage * 0.0025, 0, 0.18) : 0;
    const dmgB = profB.career && profB.career.damage ? clamp(profB.career.damage * 0.0025, 0, 0.18) : 0;
    const sideBias = opts.switchSides && (pullNum % 2 === 0) ? -0.012 : 0.012;
    const steps = [], events = [];
    let winner = null, method = 'Arrastre (4,0 m)', dqBy = null, review = null;

    const snapFat = (f) => ({ grip: Math.round(f.grip), quads: Math.round(f.quads), back: Math.round(f.back) });
    const listBurn = (b) => Object.keys(b).filter((k) => b[k]);
    const snapRuts = () => groundRuts.map((r) => ({ pos: r.pos, depth: r.depth, side: r.side }));

    // 1. Protocolo oficial de salida arbitral: ¡COJAN CUERDA! -> ¡TENSEN! -> (Salida en falso?) -> ¡TIREN!
    const pushStartFrame = (phase, evText, f0, f1) => {
      steps.push({
        t: 0, pos: 0, vel: 0, fA: f0 || 0, fB: f1 || 0, leanA: phase === 'grip' ? -6 : -14, leanB: phase === 'grip' ? 6 : 14,
        tacA: 'anchor', tacB: 'anchor', foulsA, foulsB,
        postureA: 'standing', postureB: 'standing', balanceA: 100, balanceB: 100,
        palmWearA: Math.round(palmA.val), palmWearB: Math.round(palmB.val),
        freshnessA: Math.round(freshA), freshnessB: Math.round(freshB),
        rutDepthA: 0, rutDepthB: 0, uprootedA: false, uprootedB: false, groundRuts: snapRuts(),
        ropeWhip: false, whipPhase: 0, lacticZone: false, countdown15: null,
        bodyAngleA: 46, bodyAngleB: 46, cadenceA: null, cadenceB: null,
        ropeLockA: false, ropeLockB: false, sittingFoulA: false, sittingFoulB: false,
        scrambleA: null, scrambleB: null, crampA: null, crampB: null,
        burnoutA: [], burnoutB: [], ropeSlipA: false, ropeSlipB: false,
        startPhase: phase,
        fatA: snapFat(fatA), fatB: snapFat(fatB),
        event: evText
      });
    };

    for (let attempt = 0; attempt < 3 && winner === null; attempt++) {
      pushStartFrame('grip', '✊ Árbitro: «¡COJAN CUERDA!»', 0, 0);
      pushStartFrame('tension', '⚡ Árbitro: «¡TENSEN!»', 28, 28);
      const fsRiskA = clamp(0.085 - profA.exp * 0.005 + (styleA === 'short_burst' ? 0.015 : 0), 0.03, 0.12);
      const fsRiskB = clamp(0.085 - profB.exp * 0.005 + (styleB === 'short_burst' ? 0.015 : 0), 0.03, 0.12);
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

    // Reacción limpia -> impulso inicial real en los primeros 0,65 s (potenciado por Arranque corto explosivo)
    const reactA = 0.22 - profA.exp * 0.008 - (styleA === 'short_burst' ? 0.035 : 0) + rng() * 0.12;
    const reactB = 0.22 - profB.exp * 0.008 - (styleB === 'short_burst' ? 0.035 : 0) + rng() * 0.12;
    const boostA = reactA < reactB - 0.02 ? (styleA === 'short_burst' ? 0.19 : 0.15) : 0;
    const boostB = reactB < reactA - 0.02 ? (styleB === 'short_burst' ? 0.19 : 0.15) : 0;
    if (winner === null) {
      const goMsg = boostA > 0 ? ('🟢 ¡TIREN! Salida más rápida de ' + profA.name + ' (+impulso inicial)')
        : (boostB > 0 ? ('🟢 ¡TIREN! Salida más rápida de ' + profB.name + ' (+impulso inicial)') : '🟢 Árbitro: «¡TIREN!» · Salida limpia');
      pushStartFrame('go', goMsg, 42 + boostA * 100, 42 + boostB * 100);
    }

    while (t < maxSec && winner === null) {
      t = round2(t + dt);
      if (slipCdA > 0) slipCdA = Math.max(0, slipCdA - dt);
      if (slipCdB > 0) slipCdB = Math.max(0, slipCdB - dt);
      if (lockCdA > 0) lockCdA = Math.max(0, lockCdA - dt);
      if (lockCdB > 0) lockCdB = Math.max(0, lockCdB - dt);
      if (sitCdA > 0) sitCdA = Math.max(0, sitCdA - dt);
      if (sitCdB > 0) sitCdB = Math.max(0, sitCdB - dt);
      if (stA.scrambleTimer > 0) { stA.scrambleTimer = Math.max(0, stA.scrambleTimer - dt); if (stA.scrambleTimer === 0) stA.scrambleState = null; }
      if (stB.scrambleTimer > 0) { stB.scrambleTimer = Math.max(0, stB.scrambleTimer - dt); if (stB.scrambleTimer === 0) stB.scrambleState = null; }
      if (crampStA.timer > 0) { crampStA.timer = Math.max(0, crampStA.timer - dt); if (crampStA.timer === 0) crampStA.active = null; }
      if (crampStB.timer > 0) { crampStB.timer = Math.max(0, crampStB.timer - dt); if (crampStB.timer === 0) crampStB.active = null; }
      if (rutA.uprootedTimer > 0) rutA.uprootedTimer = Math.max(0, rutA.uprootedTimer - dt);
      if (rutB.uprootedTimer > 0) rutB.uprootedTimer = Math.max(0, rutB.uprootedTimer - dt);
      if (whipTimer > 0) { whipTimer = Math.max(0, whipTimer - dt); whipPhase++; }

      const lacticZone = t >= 45;
      const timeRem = timeLimit90 ? Math.max(0, round1(90 - t)) : null;
      const countdown15 = (timeLimit90 && timeRem <= 15) ? Math.max(0, Math.ceil(timeRem)) : null;

      const avgA = (fatA.grip + fatA.quads + fatA.back) / 3;
      const avgB = (fatB.grip + fatB.quads + fatB.back) / 3;
      const bListA = listBurn(burnA), bListB = listBurn(burnB);
      if (Math.round(t * 4) % 8 === 0 || t === dt) {
        const newTacA = chooseTactic(-pos, avgA, avgB, t, tacA, bListA, styleA, lacticZone, timeRem, rng);
        const newTacB = chooseTactic(pos, avgB, avgA, t, tacB, bListB, styleB, lacticZone, timeRem, rng);
        if (newTacA !== tacA && newTacA === 'surge') events.push({ t, type: 'surge', side: 0, text: '⚡ ' + profA.name + ' lanza tirón explosivo' });
        if (newTacB !== tacB && newTacB === 'surge') events.push({ t, type: 'surge', side: 1, text: '⚡ ' + profB.name + ' lanza tirón explosivo' });
        tacA = newTacA; tacB = newTacB;
        // 3. Cadencia de pasos atrás vs tirones bruscos (Step-Back Cadence) cuando lleva iniciativa
        const pickCadence = (myAdv, myFat, myTac, myPosture) => {
          if (myPosture !== 'standing' || myAdv < 0.45) return null;
          const legBack = (myFat.quads + myFat.back) / 2;
          if (weather.id === 'mud' || weather.id === 'rain' || surf.id === 'sand') {
            return (myTac === 'surge' && legBack > 68 && rng() < 0.35) ? 'jerk' : 'steps';
          }
          if (myTac === 'surge' || (legBack > 58 && rng() < 0.55)) return 'jerk';
          return 'steps';
        };
        const nextCadA = pickCadence(-pos, fatA, tacA, stA.posture);
        const nextCadB = pickCadence(pos, fatB, tacB, stB.posture);
        if (nextCadA && nextCadA !== cadenceA) events.push({ t, type: 'cadence', side: 0, cadence: nextCadA, text: CADENCES[nextCadA].icon + ' ' + profA.name + ' pasa a ' + CADENCES[nextCadA].name });
        if (nextCadB && nextCadB !== cadenceB) events.push({ t, type: 'cadence', side: 1, cadence: nextCadB, text: CADENCES[nextCadB].icon + ' ' + profB.name + ' pasa a ' + CADENCES[nextCadB].name });
        cadenceA = nextCadA; cadenceB = nextCadB;
      }

      const evts = [];
      if (lacticZone && !lacticLogged) {
        lacticLogged = true;
        const msg = '🔥 ZONA LÁCTICA (>45 s) · El ácido láctico dispara el desgaste muscular';
        events.push({ t, type: 'lactic', side: -1, text: msg });
        evts.push(msg);
      }

      // 1. Huella y desgaste real del terreno (Ground Rutting)
      let rutMuA = 1.0, rutMuB = 1.0;
      const updateRut = (side, rut, myPos, myProf, st, name) => {
        if (surf.deformable <= 0) return 1.0;
        if (rut.uprootedTimer > 0) return 0.85; // -15 % de fricción durante 1,2 s al ser arrancado
        const dist = Math.abs(myPos - rut.anchorPos);
        const oppCad = side === 0 ? cadenceB : cadenceA;
        const uprootDist = oppCad === 'jerk' ? 0.26 : 0.35;
        if (dist > uprootDist) {
          if (rut.depth >= 22) {
            rut.uprootedTimer = 1.2;
            rut.depth = 0;
            rut.anchorPos = myPos;
            if (side === 0) uprootsA++; else uprootsB++;
            const msg = '🕳️ ARRANCADO DE LA HUELLA · ' + name + ' pierde su anclaje (−15% fricción)';
            events.push({ t, type: 'uproot', side, text: msg });
            evts.push(msg);
            return 0.85;
          }
          rut.anchorPos = myPos;
          rut.depth = Math.max(0, rut.depth - 12);
          return 1.0;
        }
        if (st.posture === 'standing' && Math.abs(vel) < 0.30) {
          const digRate = (5.5 + (myProf.weight / 35)) * surf.deformable * (weather.rutMul || 1.0) * dt;
          rut.depth = clamp(rut.depth + digRate, 0, 100);
          if (rut.depth >= 15) recordRut(groundRuts, rut.anchorPos, rut.depth, side);
        }
        const maxBonus = (surf.id === 'grass' || surf.id === 'sand') ? 0.16 : 0.12;
        return 1.0 + (rut.depth / 100) * maxBonus;
      };
      rutMuA = updateRut(0, rutA, pos, profA, stA, profA.name);
      rutMuB = updateRut(1, rutB, pos, profB, stB, profB.name);

      const leanBonusA = clamp(-pos / 4.0, -0.65, 0.85);
      const leanBonusB = clamp(pos / 4.0, -0.65, 0.85);
      const rBoostA = t <= 0.65 ? boostA : 0;
      const rBoostB = t <= 0.65 ? boostB : 0;
      // 1. Ángulo real de inclinación corporal (48° erguido -> 18° tumbado al límite)
      const calcBodyAngle = (st, tac, myStyle, prevF, oppDrop, myFat) => {
        if (st.posture === 'fallen') return 15;
        if (st.posture === 'stumbling') return round1(clamp(23 + (st.balance - 20) * 0.14, 19, 29));
        let ang = (tac === 'anchor' ? 27 : (tac === 'grind' ? 34 : 40)) - (myStyle === 'low_anchor' ? 3.5 : (myStyle === 'high_back' ? -2.0 : 0));
        if (weather.id === 'mud') ang -= 2.2;
        else if (weather.id === 'rain') ang -= 1.2;
        if (oppDrop > 18) ang -= clamp((oppDrop - 16) * 0.22, 0, 5.5); // Si el rival suelta tensión de golpe, te caes hacia atrás
        if (myFat.quads < 32) ang -= 1.8;
        const minSafe = (weather.id === 'dry' && oppDrop <= 22) ? 21 : 18;
        return round1(clamp(ang + (rng() - 0.5) * 2.2, minSafe, 48));
      };
      const crampMulA = crampStA.active ? (crampStA.active === 'quads' ? 0.66 : 0.68) : 1.0;
      const crampMulB = crampStB.active ? (crampStB.active === 'quads' ? 0.66 : 0.68) : 1.0;
      const rawA = computePullForce(anthA, surf.id, effMu, fatA, palmA.val, tacA, leanBonusA, dmgA, rBoostA, rutMuA, bodyAngleA, cadenceA, crampMulA, rng) * (1 + sideBias);
      const rawB = computePullForce(anthB, surf.id, effMu, fatB, palmB.val, tacB, leanBonusB, dmgB, rBoostB, rutMuB, bodyAngleB, cadenceB, crampMulB, rng) * (1 - sideBias);
      const fA = rawA * postureMul(stA.posture);
      const fB = rawB * postureMul(stB.posture);
      const dropB = Math.max(0, prevFB - fB);
      const dropA = Math.max(0, prevFA - fA);
      bodyAngleA = calcBodyAngle(stA, tacA, styleA, fA, dropB, fatA);
      bodyAngleB = calcBodyAngle(stB, tacB, styleB, fB, dropA, fatB);
      prevFA = fA; prevFB = fB;
      if (fA > peakA) peakA = fA;
      if (fB > peakB) peakB = fB;
      sumTension += (fA + fB);
      tensionSamples++;

      const netF = fB - fA;
      const totalMass = (profA.weight + profB.weight) * 1.35;
      const staticThresh = (Math.abs(vel) < 0.04) ? (6.5 * effMu) : 1.5;
      let effNet = 0;
      if (Math.abs(netF) > staticThresh) effNet = Math.sign(netF) * (Math.abs(netF) - staticThresh);
      const accel = (effNet * 9.81) / (totalMass * 4.4);
      const anyFallen = stA.posture === 'fallen' || stB.posture === 'fallen';
      vel = clamp(vel * 0.78 + accel * dt * surf.slipPenalty * (anyFallen ? 1.35 : 1), anyFallen ? -2.3 : -1.65, anyFallen ? 2.3 : 1.65);
      pos = clamp(pos + vel * dt, -WIN_DIST, WIN_DIST);

      let ropeSlipA = false, ropeSlipB = false;
      let whipTriggeredSide = null;

      // 2. Deslizamiento real de cuerda (Rope Slip) y desgaste de palma (palmWear)
      const checkRopeSlip = (side, myAnth, myFat, myPalm, oppF, myF, name) => {
        const cd = side === 0 ? slipCdA : slipCdB;
        if (cd > 0) return false;
        const palmMul = 1 - clamp(myPalm.val, 0, 100) * 0.002;
        const wetGripMul = weather.id === 'mud' ? 0.68 : (weather.id === 'rain' ? 0.78 : 1.0);
        const effGrip = myAnth.gripKg * (0.35 + 0.65 * (myFat.grip / 100)) * palmMul * wetGripMul;
        const tensionRatio = oppF / Math.max(25, effGrip);
        const slipChance = clamp((tensionRatio - 0.92) * 0.22 * (weather.slipMul || 1) + (myFat.grip < 38 ? 0.07 : 0), 0, 0.34);
        if ((tensionRatio > 1.02 || myFat.grip < 36) && rng() < slipChance) {
          const loss = round2(0.30 + rng() * 0.45);
          pos = clamp(pos + (side === 0 ? loss : -loss), -WIN_DIST, WIN_DIST);
          const wearGain = Math.round(9 + rng() * 9);
          myPalm.val = clamp(myPalm.val + wearGain, 0, 100);
          myFat.grip = clamp(myFat.grip - 4.5, 5, 100);
          if (side === 0) { slipCdA = 3.2; ropeSlipsA++; } else { slipCdB = 3.2; ropeSlipsB++; }
          const msg = '🔥 ¡RESBALÓN DE CUERDA! ' + name + ' pierde ' + loss.toFixed(2).replace('.', ',') + ' m (Palma ' + Math.round(myPalm.val) + '%)';
          events.push({ t, type: 'rope_slip', side, text: msg });
          evts.push(msg);
          if (fA + fB >= (weather.id === 'dry' ? 135 : 118)) whipTriggeredSide = side === 0 ? 1 : 0;
          return true;
        }
        return false;
      };
      ropeSlipA = checkRopeSlip(0, anthA, fatA, palmA, fB, fA, profA.name);
      ropeSlipB = checkRopeSlip(1, anthB, fatB, palmB, fA, fB, profB.name);

      // Desgaste gradual de palma bajo tensión alta + humedad
      if (fA + fB > 130) {
        const baseWear = (weather.id === 'dry' ? 0.22 : (weather.id === 'rain' ? 0.42 : 0.56)) * dt;
        palmA.val = clamp(palmA.val + baseWear, 0, 100);
        palmB.val = clamp(palmB.val + baseWear, 0, 100);
      }

      if (-pos > maxAdvA) maxAdvA = -pos;
      if (pos > maxAdvB) maxAdvB = pos;

      // 3. Fatigas musculares (aceleradas en Zona Láctica >45 s + modificadores de estilo)
      const tacObjA = TACTICS[tacA], tacObjB = TACTICS[tacB];
      const lacticMul = lacticZone ? clamp(1.55 + (t - 45) * 0.022, 1.55, 2.25) : 1.0;
      const loadA = (fA + fB * 0.45) / Math.max(40, anthA.staminaCap * 1.45);
      const loadB = (fB + fA * 0.45) / Math.max(40, anthB.staminaCap * 1.45);
      const styleQuadA = (styleA === 'short_burst' && t > 12) ? 1.18 : 1.0;
      const styleQuadB = (styleB === 'short_burst' && t > 12) ? 1.18 : 1.0;
      const styleBackA = styleA === 'high_back' ? 1.16 : 1.0;
      const styleBackB = styleB === 'high_back' ? 1.16 : 1.0;

      fatA.grip = clamp(fatA.grip - (1.05 * loadA * tacObjA.drainMul * surf.gripDrain * lacticMul) * dt, 5, 100);
      const cadDrainA = cadenceA && CADENCES[cadenceA] ? CADENCES[cadenceA].drainMul : 1.0;
      const cadDrainB = cadenceB && CADENCES[cadenceB] ? CADENCES[cadenceB].drainMul : 1.0;
      fatA.quads = clamp(fatA.quads - (1.22 * loadA * tacObjA.drainMul * surf.quadDrain * styleQuadA * cadDrainA * lacticMul) * dt, 5, 100);
      fatA.back = clamp(fatA.back - (0.95 * loadA * tacObjA.drainMul * styleBackA * cadDrainA * lacticMul) * dt, 5, 100);

      fatB.grip = clamp(fatB.grip - (1.05 * loadB * tacObjB.drainMul * surf.gripDrain * lacticMul) * dt, 5, 100);
      fatB.quads = clamp(fatB.quads - (1.22 * loadB * tacObjB.drainMul * surf.quadDrain * styleQuadB * cadDrainB * lacticMul) * dt, 5, 100);
      fatB.back = clamp(fatB.back - (0.95 * loadB * tacObjB.drainMul * styleBackB * cadDrainB * lacticMul) * dt, 5, 100);

      // 4. Colapso muscular (Burnout < 20 %) -> fuerza cambio de táctica en vivo
      const checkBurnout = (side, myFat, myBurn, mySt, name) => {
        const labels = { grip: 'AGARRE', quads: 'CUÁDRICEPS', back: 'ESPALDA BAJA' };
        for (const k of ['grip', 'quads', 'back']) {
          if (!myBurn[k] && myFat[k] < 20) {
            myBurn[k] = true;
            if (side === 0) tacA = 'anchor'; else tacB = 'anchor';
            if (k === 'quads') mySt.balance = clamp(mySt.balance - 30, 0, 100);
            const msg = '⚠️ COLAPSO DE ' + labels[k] + ' en ' + name + ' · pasa a Anclaje';
            events.push({ t, type: 'burnout', side, muscle: k, text: msg });
            evts.push(msg);
          }
        }
      };
      checkBurnout(0, fatA, burnA, stA, profA.name);
      checkBurnout(1, fatB, burnB, stB, profB.name);

      // 5. Calambre o tirón agudo en mitad de la tirada (In-Match Muscle Cramp)
      const checkCramp = (side, myFat, myFresh, myCramp, mySt, name) => {
        if (myCramp.active) return;
        const highStress = lacticZone || myFresh < 72 || myFat.quads < 30 || myFat.back < 30;
        if (!highStress) return;
        const baseP = (lacticZone ? 0.0016 : 0.0012) + (myFresh < 72 ? (72 - myFresh) * 0.00018 : 0);
        if (!myCramp.hadQuads && myFat.quads < 28 && rng() < clamp(baseP + (28 - myFat.quads) * 0.00025, 0.0012, 0.012)) {
          myCramp.hadQuads = true; myCramp.active = 'quads'; myCramp.timer = 2.75;
          mySt.balance = clamp(mySt.balance - 18, 8, 100);
          myCramp.list.push({ zone: 'quad', severe: myFat.quads < 18 || lacticZone });
          const msg = '⚡ ¡CALAMBRE EN CUÁDRICEPS! ' + name + ' pierde tracción bruscamente';
          events.push({ t, type: 'cramp', side, muscle: 'quads', text: msg });
          evts.push(msg);
        } else if (!myCramp.hadBack && myFat.back < 28 && rng() < clamp(baseP + (28 - myFat.back) * 0.00025, 0.0012, 0.012)) {
          myCramp.hadBack = true; myCramp.active = 'back'; myCramp.timer = 2.75;
          myCramp.list.push({ zone: 'lumbar', severe: myFat.back < 18 || lacticZone });
          const msg = '⚡ ¡TIRÓN EN ESPALDA BAJA! ' + name + ' cede terreno por dolor lumbar';
          events.push({ t, type: 'cramp', side, muscle: 'back', text: msg });
          evts.push(msg);
        }
      };
      checkCramp(0, fatA, freshA, crampStA, stA, profA.name);
      checkCramp(1, fatB, freshB, crampStB, stB, profB.name);

      // 5. Estabilidad y caídas al suelo (standing -> stumbling -> fallen)
      const updateStability = (st, side, oppF, myF, dragSpeed, myFat, myProf, myAnth, myStyle) => {
        st.tIn = round2(st.tIn + dt);
        const fDiff = oppF - myF;
        const thr = fallThresholdFor(myProf, myAnth, effMu, weather, myStyle);
        const mudBoost = weather.fallMul || 1.0;
        let drain = 0;
        const myCad = side === 0 ? cadenceA : cadenceB;
        const cadSlip = myCad && CADENCES[myCad] ? CADENCES[myCad].slipMul : 1.0;
        if (dragSpeed > 0.25) drain += dragSpeed * 21 * surf.slipPenalty * mudBoost * cadSlip;
        if (fDiff > thr) drain += (fDiff - thr) * 0.65 * surf.slipPenalty * mudBoost * cadSlip;
        if (myFat.quads < 35) drain += (35 - myFat.quads) * 0.36;
        if (myProf.bodyFat > 26) drain += (myProf.bodyFat - 26) * 0.14;

        let rec = 0;
        if (dragSpeed <= 0.12 && fDiff < thr * 0.5) rec = 9.5 + myProf.exp * 0.6;
        else if (st.posture === 'fallen' && st.tIn > 1.0 && dragSpeed < 0.35) rec = 7.5;
        st.balance = clamp(st.balance - drain * dt + rec * dt, 0, 100);

        const prev = st.posture;
        if (prev === 'standing' && st.balance < 50) {
          st.posture = 'stumbling'; st.tIn = 0;
          const msg = '⚠️ ' + myProf.name + ' pierde el apoyo y tropieza';
          events.push({ t, type: 'stumble', side, text: msg });
          evts.push(msg);
        } else if (prev === 'stumbling' && st.balance < 20) {
          st.posture = 'fallen'; st.tIn = 0; st.falls++; st.foulFlagged = false; st.scrambleFailed = false;
          const msg = '💥 ¡' + myProf.name + ' CAE AL SUELO y es arrastrado!';
          events.push({ t, type: 'fall', side, text: msg });
          evts.push(msg);
          if (fA + fB >= (weather.id === 'dry' ? 132 : 115)) whipTriggeredSide = side === 0 ? 1 : 0;
        } else if (prev === 'fallen' && st.tIn >= 0.75 && !st.scrambleFailed) {
          // 4. Reincorporación tras caída (Scramble Recovery) si está lejos de derrota (< 2,6 m) y conserva piernas/espalda
          const myDisadv = side === 0 ? pos : -pos;
          if (myDisadv < 2.6 && myFat.quads >= 26 && myFat.back >= 26) {
            const scProb = clamp(0.42 + ((myFat.quads + myFat.back - 70) * 0.004) + (myProf.exp * 0.025) - (weather.id === 'mud' ? 0.30 : (weather.id === 'rain' ? 0.14 : 0)), 0.12, 0.78);
            const groundYield = round2(0.22 + rng() * 0.23);
            pos = clamp(pos + (side === 0 ? groundYield : -groundYield), -WIN_DIST, WIN_DIST);
            myFat.quads = clamp(myFat.quads - 5.5, 5, 100);
            myFat.back = clamp(myFat.back - 4.5, 5, 100);
            if (rng() < scProb) {
              st.posture = 'stumbling'; st.tIn = 0; st.balance = 48;
              st.scrambleState = 'ok'; st.scrambleTimer = 1.5;
              if (side === 0) scramblesOkA++; else scramblesOkB++;
              const msg = '🔄 ¡REINCORPORACIÓN! ' + myProf.name + ' se levanta sobre la marcha (cede ' + groundYield.toFixed(2).replace('.', ',') + ' m)';
              events.push({ t, type: 'scramble', side, ok: true, text: msg });
              evts.push(msg);
            } else {
              st.scrambleFailed = true; st.scrambleState = 'fail'; st.scrambleTimer = 1.2;
              if (side === 0) scramblesFailA++; else scramblesFailB++;
              const msg = '❌ Reincorporación fallida de ' + myProf.name + ' · queda arrastrado';
              events.push({ t, type: 'scramble', side, ok: false, text: msg });
              evts.push(msg);
            }
          }
        } else if (prev === 'stumbling' && st.balance > 64) {
          st.posture = 'standing'; st.tIn = 0;
        }
        // Aviso TWIF Sitting (Anclaje bajo asume mayor riesgo real de Sitting al caer)
        const sitThreshold = myStyle === 'low_anchor' ? 0.55 : 0.75;
        if (st.posture === 'fallen' && st.tIn >= sitThreshold && !st.foulFlagged) {
          st.foulFlagged = true;
          if (side === 0) foulsA++; else foulsB++;
          const fc = side === 0 ? foulsA : foulsB;
          const msg = '🟨 Aviso ' + fc + '/3 a ' + myProf.name + ': Sitting (Caída al suelo)';
          events.push({ t, type: 'foul', side, foul: 'sitting', text: msg });
          evts.push(msg);
          if (fc >= 3) {
            winner = side === 0 ? 1 : 0; dqBy = side; method = 'Descalificación (3 avisos TWIF)';
            review = { type: 'dq_foul', reason: 'Revisión de 3.er aviso TWIF (Sitting vs tropiezo recuperado)', outcome: 'Confirmado: 3.er aviso válido · DQ' };
          }
        }
      };

      updateStability(stA, 0, fB, fA, Math.max(0, vel), fatA, profA, anthA, styleA);
      if (winner === null) updateStability(stB, 1, fA, fB, Math.max(0, -vel), fatB, profB, anthB, styleB);

      const leanA = stA.posture === 'fallen' ? -64 : (stA.posture === 'stumbling' ? -38 : round1(-clamp(60 - bodyAngleA, 10, 42)));
      const leanB = stB.posture === 'fallen' ? 64 : (stB.posture === 'stumbling' ? 38 : round1(clamp(60 - bodyAngleB, 10, 42)));

      // Falta TWIF por inclinación extrema (< 20° = Sitting Foul por glúteo/rodilla al suelo)
      let sittingFoulA = false, sittingFoulB = false;
      const checkLeanSitting = (side, ang, st, name) => {
        if (winner !== null || st.posture === 'fallen') return false;
        const cd = side === 0 ? sitCdA : sitCdB;
        if (cd > 0 || ang >= 20) return false;
        const risk = clamp((20 - ang) * 0.22 + (weather.id === 'mud' ? 0.22 : (weather.id === 'rain' ? 0.12 : 0.04)), 0.08, 0.58);
        if (rng() < risk) {
          if (side === 0) { foulsA++; sittingFoulsA++; sitCdA = 4.5; } else { foulsB++; sittingFoulsB++; sitCdB = 4.5; }
          const fc = side === 0 ? foulsA : foulsB;
          st.balance = clamp(st.balance - 16, 10, 100);
          const msg = '🟨 Aviso ' + fc + '/3 a ' + name + ': Sitting por inclinación extrema (' + Math.round(ang) + '° < 20°)';
          events.push({ t, type: 'sitting_foul', side, angle: ang, text: msg });
          evts.push(msg);
          if (fc >= 3) {
            winner = side === 0 ? 1 : 0; dqBy = side; method = 'Descalificación (3 avisos TWIF · Sitting)';
            review = { type: 'dq_foul', reason: 'Revisión de 3.er aviso TWIF: Sentarse (' + Math.round(ang) + '°)', outcome: 'Confirmado: contacto con el suelo · DQ' };
          }
          return true;
        }
        return false;
      };
      sittingFoulA = checkLeanSitting(0, bodyAngleA, stA, profA.name);
      sittingFoulB = checkLeanSitting(1, bodyAngleB, stB, profB.name);

      // 2. Falta oficial TWIF de «Bloqueo de cuerda» (Rope Lock) cuando el agarre/palma está al límite en Anclaje
      let ropeLockA = false, ropeLockB = false;
      const checkRopeLock = (side, myFat, myPalm, myTac, oppF, myF, name) => {
        if (winner !== null) return false;
        const cd = side === 0 ? lockCdA : lockCdB;
        if (cd > 0) return false;
        const gripStress = myFat.grip < 28 || myPalm.val >= 46;
        if (!gripStress || (myTac !== 'anchor' && oppF <= myF * 1.08)) return false;
        const lockProb = clamp(((28 - Math.min(28, myFat.grip)) * 0.00018) + (Math.max(0, myPalm.val - 45) * 0.00010), 0.0008, 0.0045);
        if (rng() < lockProb) {
          if (side === 0) { foulsA++; ropeLocksA++; lockCdA = 15.0; } else { foulsB++; ropeLocksB++; lockCdB = 15.0; }
          const fc = side === 0 ? foulsA : foulsB;
          const msg = '🟨 Aviso ' + fc + '/3 a ' + name + ': 🪢 Bloqueo de cuerda (Rope Lock)';
          events.push({ t, type: 'rope_lock', side, text: msg });
          evts.push(msg);
          if (fc >= 3) {
            winner = side === 0 ? 1 : 0; dqBy = side; method = 'Descalificación (Bloqueo ilegal de cuerda · TWIF)';
            review = { type: 'rope_lock', reason: 'Revisión arbitral: 🪢 Bloqueo de cuerda contra brazo/axila (3.er aviso)', outcome: 'Confirmado: bloqueo ilegal TWIF · DQ' };
          }
          return true;
        }
        return false;
      };
      ropeLockA = checkRopeLock(0, fatA, palmA, tacA, fB, fA, profA.name);
      ropeLockB = checkRopeLock(1, fatB, palmB, tacB, fA, fB, profB.name);

      // 6. Tensión elástica y efecto látigo de la cuerda (Rope Whip)
      if (whipTriggeredSide !== null && whipTimer <= 0 && winner === null) {
        whipTimer = 0.75;
        whipPhase = 1;
        ropeWhips++;
        const attSt = whipTriggeredSide === 0 ? stA : stB;
        const attLean = whipTriggeredSide === 0 ? Math.abs(leanA) : Math.abs(leanB);
        const attTac = whipTriggeredSide === 0 ? tacA : tacB;
        const attName = whipTriggeredSide === 0 ? profA.name : profB.name;
        if (attLean >= 20 || attTac === 'surge') {
          const lossBal = Math.round(14 + rng() * 10);
          attSt.balance = clamp(attSt.balance - lossBal, 10, 100);
          const msg = '〰️ LATIGAZO DE CUERDA · ' + attName + ' pierde equilibrio (−' + lossBal + '% estabilidad)';
          events.push({ t, type: 'rope_whip', side: whipTriggeredSide, text: msg });
          evts.push(msg);
        } else {
          const msg = '〰️ LATIGAZO DE CUERDA · onda elástica amortiguada';
          events.push({ t, type: 'rope_whip', side: whipTriggeredSide, text: msg });
          evts.push(msg);
        }
      }

      // Otras faltas TWIF
      if (winner === null) {
        const foulProbA = (stA.posture === 'stumbling' ? 0.009 : 0.0012) * (fatA.quads < 32 ? 1.6 : 1) * surf.slipPenalty * (styleA === 'low_anchor' ? 1.15 : 1);
        const foulProbB = (stB.posture === 'stumbling' ? 0.009 : 0.0012) * (fatB.quads < 32 ? 1.6 : 1) * surf.slipPenalty * (styleB === 'low_anchor' ? 1.15 : 1);
        if (rng() < foulProbA) {
          foulsA++;
          const ft = FOUL_TYPES[Math.floor(rng() * FOUL_TYPES.length)];
          const msg = '🟨 Aviso ' + foulsA + '/3 a ' + profA.name + ': ' + ft.short;
          events.push({ t, type: 'foul', side: 0, foul: ft.id, text: msg }); evts.push(msg);
          if (foulsA >= 3) {
            winner = 1; dqBy = 0; method = 'Descalificación (3 avisos TWIF)';
            review = { type: 'dq_foul', reason: 'Revisión de 3.er aviso TWIF (' + ft.short + ')', outcome: 'Confirmado: 3.er aviso válido · DQ' };
          }
        } else if (rng() < foulProbB) {
          foulsB++;
          const ft = FOUL_TYPES[Math.floor(rng() * FOUL_TYPES.length)];
          const msg = '🟨 Aviso ' + foulsB + '/3 a ' + profB.name + ': ' + ft.short;
          events.push({ t, type: 'foul', side: 1, foul: ft.id, text: msg }); evts.push(msg);
          if (foulsB >= 3) {
            winner = 0; dqBy = 1; method = 'Descalificación (3 avisos TWIF)';
            review = { type: 'dq_foul', reason: 'Revisión de 3.er aviso TWIF (' + ft.short + ')', outcome: 'Confirmado: 3.er aviso válido · DQ' };
          }
        }
      }

      if (winner === null && pos <= -WIN_DIST) {
        winner = 0; method = 'Arrastre (4,0 m)';
        if (Math.abs(vel) < 0.38 || (stA.posture === 'fallen' && stB.posture === 'fallen')) {
          review = { type: 'tight_line', reason: 'Verificación de cruce milimétrico en línea −4,0 m', outcome: 'Confirmado: cinta roja cruza −4,0 m' };
        }
      } else if (winner === null && pos >= WIN_DIST) {
        winner = 1; method = 'Arrastre (4,0 m)';
        if (Math.abs(vel) < 0.38 || (stA.posture === 'fallen' && stB.posture === 'fallen')) {
          review = { type: 'tight_line', reason: 'Verificación de cruce milimétrico en línea +4,0 m', outcome: 'Confirmado: cinta azul cruza +4,0 m' };
        }
      }

      steps.push({
        t, pos: round2(pos), vel: round2(vel), fA: round1(fA), fB: round1(fB),
        leanA: round1(leanA), leanB: round1(leanB), tacA, tacB, foulsA, foulsB,
        postureA: stA.posture, postureB: stB.posture, balanceA: Math.round(stA.balance), balanceB: Math.round(stB.balance),
        palmWearA: Math.round(palmA.val), palmWearB: Math.round(palmB.val),
        freshnessA: Math.round(freshA), freshnessB: Math.round(freshB),
        rutDepthA: Math.round(rutA.depth), rutDepthB: Math.round(rutB.depth),
        uprootedA: rutA.uprootedTimer > 0, uprootedB: rutB.uprootedTimer > 0,
        groundRuts: snapRuts(),
        ropeWhip: whipTimer > 0, whipPhase,
        lacticZone, countdown15,
        bodyAngleA: Math.round(bodyAngleA), bodyAngleB: Math.round(bodyAngleB),
        cadenceA, cadenceB, ropeLockA, ropeLockB, sittingFoulA, sittingFoulB,
        scrambleA: stA.scrambleState, scrambleB: stB.scrambleState,
        crampA: crampStA.active, crampB: crampStB.active,
        burnoutA: listBurn(burnA), burnoutB: listBurn(burnB),
        ropeSlipA, ropeSlipB, startPhase: null,
        fatA: snapFat(fatA), fatB: snapFat(fatB),
        event: evts.length ? evts.join(' · ') : null
      });
    }

    if (winner === null) {
      if (timeLimit90) {
        if (Math.abs(pos) <= 0.02) {
          winner = peakA >= peakB ? 0 : 1;
          method = 'Muerte súbita por metros (90 s)';
          review = { type: 'time_limit', reason: 'Desempate milimétrico tras límite oficial de 90 s', outcome: 'Confirmado: victoria por ventaja en 90 s' };
        } else {
          winner = pos < 0 ? 0 : 1;
          method = 'Desempate por metros (90 s · ' + (pos < 0 ? '' : '+') + pos.toFixed(2).replace('.', ',') + ' m)';
          if (Math.abs(pos) < 0.35) {
            review = { type: 'time_limit', reason: 'Medición oficial de bandera al sonar los 90 s', outcome: 'Confirmado: ventaja territorial válida' };
          }
        }
      } else {
        winner = pos <= 0 ? 0 : 1;
        method = 'Decisión por ventaja territorial (' + Math.abs(pos).toFixed(2).replace('.', ',') + ' m)';
      }
    }

    const avgTension = tensionSamples > 0 ? round1(sumTension / tensionSamples) : 0;
    const pullTag = t < 6 ? '⚡ Relámpago' : ((t >= 20 || (t >= 14 && avgTension >= 175)) ? '🔥 Guerra' : '⚖️ Táctico');
    const comeback = (winner === 0 && maxAdvB >= 1.8) || (winner === 1 && maxAdvA >= 1.8);

    return {
      pullNum, winner, method, dqBy, review, durationSec: round1(t), finalPos: round2(pos),
      peakA: round1(peakA), peakB: round1(peakB), avgTension,
      foulsA, foulsB, fallsA: stA.falls, fallsB: stB.falls,
      falseStartsA, falseStartsB, ropeSlipsA, ropeSlipsB, ropeWhips,
      uprootsA, uprootsB, ropeLocksA, ropeLocksB, sittingFoulsA, sittingFoulsB,
      scramblesOkA, scramblesOkB, scramblesFailA, scramblesFailB,
      crampsA: crampStA.list, crampsB: crampStB.list,
      palmWearA: Math.round(palmA.val), palmWearB: Math.round(palmB.val),
      freshnessA: Math.round(freshA), freshnessB: Math.round(freshB),
      pullTag, lacticReached: lacticLogged, timeLimitReached: timeLimit90 && t >= 90,
      comeback, switchedSide: !!(opts.switchSides && pullNum % 2 === 0), steps, events
    };
  }

  function simulateMatch(rawA, rawB, options) {
    const profA = normalize(rawA);
    const profB = normalize(rawB);
    const opts = Object.assign({ bestOf: 3, surface: 'grass', weather: 'dry', switchSides: true, timeLimit90: false, seed: null }, options || {});
    const surf = SURFACES[opts.surface] || SURFACES.grass;
    const weather = WEATHERS[opts.weather] || WEATHERS.dry;
    const anthA = anthro(profA, surf.id);
    const anthB = anthro(profB, surf.id);
    const rng = makeRng(opts.seed);
    const targetWins = Math.floor(opts.bestOf / 2) + 1;

    const fatA = { grip: 100, quads: 100, back: 100 };
    const fatB = { grip: 100, quads: 100, back: 100 };
    const palmA = { val: 0 }, palmB = { val: 0 };
    let freshA = 100, freshB = 100;
    const groundRuts = []; // Persiste entre tirones dentro del Supermatch Bo3/Bo5

    const pulls = [];
    let scoreA = 0, scoreB = 0, pullNum = 0;
    let peakA = 0, peakB = 0, totalDur = 0, totalFouls = 0, anyComeback = false, anyDQ = false;
    let fallsA = 0, fallsB = 0, ropeSlips = 0, falseStarts = 0, ropeWhips = 0;
    let ropeLocksA = 0, ropeLocksB = 0, scramblesOk = 0;
    const matchCrampsA = [], matchCrampsB = [];

    while (scoreA < targetWins && scoreB < targetWins) {
      pullNum++;
      if (pullNum > 1) {
        const prev = pulls[pulls.length - 1];
        // Estrategia real de Supermatch: fatiga residual proporcional a la duración y dureza del tirón anterior
        const dur = prev.durationSec;
        const intensity = clamp(prev.avgTension / 160, 0.75, 1.35);
        const calcResLoss = (anth, finalFat) => {
          const spent = 100 - ((finalFat.grip + finalFat.quads + finalFat.back) / 3);
          const stamBonus = clamp((anth.staminaCap - 75) * 0.004, -0.10, 0.16);
          if (dur < 6) return clamp((4 + dur * 0.5) * (1 - stamBonus), 3.5, 7.5);
          if (dur >= 20 || (dur >= 14 && prev.avgTension >= 175)) {
            return clamp((18 + (dur - 14) * 0.45 + spent * 0.12) * intensity * (1 - stamBonus), 18, 30);
          }
          return clamp((9 + dur * 0.45 + spent * 0.06) * intensity * (1 - stamBonus), 8, 17);
        };
        freshA = clamp(freshA - calcResLoss(anthA, fatA), 35, 100);
        freshB = clamp(freshB - calcResLoss(anthB, fatB), 35, 100);
        // Recuperación entre tirones acotada por la Frescura Supermatch real
        fatA.grip = clamp(Math.max(fatA.grip + 22, freshA - 4), 25, freshA);
        fatA.quads = clamp(Math.max(fatA.quads + 24, freshA - 3), 25, freshA);
        fatA.back = clamp(Math.max(fatA.back + 20, freshA - 4), 25, freshA);
        fatB.grip = clamp(Math.max(fatB.grip + 22, freshB - 4), 25, freshB);
        fatB.quads = clamp(Math.max(fatB.quads + 24, freshB - 3), 25, freshB);
        fatB.back = clamp(Math.max(fatB.back + 20, freshB - 4), 25, freshB);

        // Si hay cambio de lado, el terreno ya castigado se espeja entre ambos competidores
        if (opts.switchSides) {
          groundRuts.forEach((r) => { r.pos = round2(-r.pos); r.side = r.side === 0 ? 1 : 0; });
        }
      }
      const pr = simulatePull(profA, profB, anthA, anthB, surf, weather, fatA, fatB, palmA, palmB, freshA, freshB, groundRuts, pullNum, opts, rng);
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
      ropeWhips += pr.ropeWhips;
      ropeLocksA += pr.ropeLocksA; ropeLocksB += pr.ropeLocksB;
      scramblesOk += pr.scramblesOkA + pr.scramblesOkB;
      if (pr.crampsA && pr.crampsA.length) matchCrampsA.push(...pr.crampsA);
      if (pr.crampsB && pr.crampsB.length) matchCrampsB.push(...pr.crampsB);
    }

    const winner = scoreA >= scoreB ? 0 : 1;
    const winnerName = winner === 0 ? profA.name : profB.name;
    const loserName = winner === 0 ? profB.name : profA.name;
    const lastPull = pulls[pulls.length - 1];
    const fastestPull = pulls.reduce((best, p) => (!best || p.durationSec < best.durationSec ? p : best), null);
    const medA = assessMedical(profA, anthA, peakA, fatA, pulls.length, rng, fallsA, palmA.val, matchCrampsA, ropeLocksA);
    const medB = assessMedical(profB, anthB, peakB, fatB, pulls.length, rng, fallsB, palmB.val, matchCrampsB, ropeLocksB);
    const sweep = (scoreA === targetWins && scoreB === 0) || (scoreB === targetWins && scoreA === 0);

    return {
      id: 'tow-m-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6),
      ts: Date.now(), profA, profB, anthA, anthB,
      opts: {
        bestOf: opts.bestOf, surface: surf.id, surfaceName: surf.name,
        weather: weather.id, weatherName: weather.name, effMu: round2(surf.mu * weather.muMul), switchSides: !!opts.switchSides,
        timeLimit90: !!opts.timeLimit90
      },
      pulls,
      summary: {
        winner, winnerName, loserName, scores: [scoreA, scoreB], sweep,
        method: lastPull.method, durationSec: round1(totalDur),
        fastestPullSec: fastestPull ? fastestPull.durationSec : round1(totalDur),
        peakA: round1(peakA), peakB: round1(peakB), totalFouls,
        comeback: anyComeback || (pulls.length >= 3 && pulls[0].winner !== winner),
        anyDQ, fallsA, fallsB, ropeSlips, falseStarts, ropeWhips, ropeLocks: ropeLocksA + ropeLocksB, scramblesOk, cramps: matchCrampsA.length + matchCrampsB.length,
        palmWearA: Math.round(palmA.val), palmWearB: Math.round(palmB.val),
        freshnessA: Math.round(freshA), freshnessB: Math.round(freshB),
        styleA: anthA.style, styleB: anthB.style,
        pullSummaries: pulls.map((p) => ({ pullNum: p.pullNum, winner: p.winner, durationSec: p.durationSec, tag: p.pullTag, method: p.method })),
        surface: surf.id, surfaceName: surf.short,
        weather: weather.id, weatherName: weather.short,
        timeLimit90: !!opts.timeLimit90,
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
    LIMITS, WEIGHT_CLASSES, SURFACES, WEATHERS, STYLES, TACTICS, CADENCES, FOUL_TYPES, WIN_DIST,
    isProtectedName, weightClassOf, normalize, assignStyle, anthro, simulateMatch, simulateLab
  };
});
