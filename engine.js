/* Sogatira Sim v1.6.1 (1v1 & Equipos 2v2/4v4/8v8 TWIF) — Motor biomecánico real de Sogatira 1v1 (Tug of War).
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

  const ROPE_TYPES = {
    natural: {
      id: 'natural', icon: '🪢', name: 'Fibra natural (Manila)', short: 'Fibra natural',
      desc: 'Excelente agarre en seco, pero absorbe agua/barro y abrasa más las palmas.'
    },
    synthetic: {
      id: 'synthetic', icon: '🧵', name: 'Sintética (Polipropileno)', short: 'Sintética',
      desc: 'Más suave con las palmas y repele agua/barro; algo menos de agarre en seco.'
    }
  };

  function ropeModifiers(ropeId, weatherId) {
    const r = ropeId === 'synthetic' ? 'synthetic' : 'natural';
    const w = weatherId || 'dry';
    if (r === 'natural') {
      if (w === 'mud')  return { id: r, gripMul: 0.90, slipMul: 1.30, palmMul: 1.38, dragWeightMul: 1.12 };
      if (w === 'rain') return { id: r, gripMul: 0.94, slipMul: 1.18, palmMul: 1.30, dragWeightMul: 1.07 };
      return { id: r, gripMul: 1.00, slipMul: 1.00, palmMul: 1.00, dragWeightMul: 1.00 };
    }
    // synthetic: repele humedad y cuida palmas
    if (w === 'mud')  return { id: r, gripMul: 0.99, slipMul: 0.80, palmMul: 0.82, dragWeightMul: 1.00 };
    if (w === 'rain') return { id: r, gripMul: 1.00, slipMul: 0.86, palmMul: 0.80, dragWeightMul: 1.00 };
    return { id: r, gripMul: 0.96, slipMul: 1.12, palmMul: 0.78, dragWeightMul: 1.00 };
  }

  const COACH_ORDERS = {
    hold:        { id: 'hold',        label: '🗣️ ¡AGUANTAR!',        forceMul: 0.96, resistMul: 1.08, drainMul: 0.85, syncDelta: 6 },
    block_pull:  { id: 'block_pull',  label: '🗣️ ¡TIRAR EN BLOQUE!', forceMul: 1.11, resistMul: 1.00, drainMul: 1.18, syncDelta: 8 },
    tempo_shift: { id: 'tempo_shift', label: '🗣️ CAMBIO DE RITMO',   forceMul: 1.06, resistMul: 1.02, drainMul: 1.08, syncDelta: 4, oppSyncHit: 10 }
  };

  function computeLineAlignment(members) {
    const ms = Array.isArray(members) ? members : [];
    if (ms.length <= 1) return { pct: 100, vectorMul: 1.0, leadHeight: ms[0] ? ms[0].height : 180, leadAngleOffset: 0 };
    let totalDiff = 0, maxJump = 0;
    for (let i = 1; i < ms.length; i++) {
      const d = Math.abs((Number(ms[i].height) || 180) - (Number(ms[i - 1].height) || 180));
      totalDiff += d;
      if (d > maxJump) maxJump = d;
    }
    const avgJump = totalDiff / (ms.length - 1);
    const pct = Math.round(clamp(100 - avgJump * 1.65 - Math.max(0, maxJump - 12) * 0.9, 58, 100));
    const vectorMul = round2(0.86 + (pct / 100) * 0.18); // 0.96 a 1.04 si alineados, hasta 0.86 si muy irregulares
    const leadHeight = Number(ms[0].height) || 180;
    const leadAngleOffset = round1(clamp((180 - leadHeight) * 0.14, -3.5, 3.5));
    return { pct, vectorMul, leadHeight, leadAngleOffset };
  }

  function twifLimitForTeam(totalKg, size) {
    const s = Number(size) || 8;
    const eq8 = s === 8 ? totalKg : (totalKg / s) * 8;
    const tiers = [520, 560, 600, 640, 680, 720];
    for (const lim of tiers) {
      if (eq8 <= lim) return Math.round((lim * s) / 8);
    }
    return 9999; // Open / Catchweight sin techo
  }

  function recoverNightFatigue(prev) {
    if (!prev) return { nightModel: 2, grip: 100, quads: 100, back: 100, palmWear: 0, roundsPlayed: 0 };
    const rounds = Math.max(1, prev.roundsPlayed || 1);
    const wet = prev.weather === 'mud' ? (prev.ropeType === 'synthetic' ? 3 : 5)
      : (prev.weather === 'rain' ? (prev.ropeType === 'synthetic' ? 2 : 3) : 0);
    const injuries = prev.medical && Array.isArray(prev.medical.injuries) ? prev.medical.injuries : [];
    let keep = 1, cause = null, top = 0;
    for (const inj of injuries) {
      let risk = 0;
      if (inj.severity === 'grave') risk = 0.085;
      else if (inj.zone === 'palm' && inj.severity === 'moderada') risk = (prev.palmWear || 0) >= 85 ? 0.035 : 0.015;
      else if (inj.severity === 'moderada') risk = /calambre|tirón/i.test(inj.name || '') ? 0.07 : 0.018;
      else if ((inj.zone === 'quad' || inj.zone === 'lumbar') && /calambre|tirón/i.test(inj.name || '')) risk = 0.025;
      keep *= (1 - risk);
      if (risk > top) { top = risk; cause = inj.name; }
    }
    const endAvg = ((prev.grip != null ? prev.grip : 100) + (prev.quads != null ? prev.quads : 100) + (prev.back != null ? prev.back : 100)) / 3;
    if (prev.medical && endAvg < 25) {
      const risk = 0.006;
      keep *= (1 - risk);
      if (risk > top) { top = risk; cause = 'Agotamiento muscular extremo tras el cruce'; }
    }
    const weatherRisk = prev.weather === 'mud' ? (prev.ropeType === 'synthetic' ? 1.55 : 2.0)
      : (prev.weather === 'rain' ? (prev.ropeType === 'synthetic' ? 1.30 : 1.55) : 1);
    const badWeather = weatherRisk > 1 && prev.medical;
    if (badWeather && !cause) cause = prev.weather === 'mud' ? 'Sobrecarga muscular severa por competir en barro' : 'Sobrecarga muscular severa bajo la lluvia';
    let risk = (1 - keep) * weatherRisk + (badWeather ? (prev.weather === 'mud' ? 0.025 : 0.015) * (prev.ropeType === 'synthetic' ? 0.8 : 1) : 0);
    // Los equipos comparten el esfuerzo; cada integrante tiene menos probabilidad de una retirada individual total.
    if (prev.teamSize > 1) risk *= Math.min(1, 1.4 / prev.teamSize);
    const scale = typeof prev.riskScale === 'number' ? prev.riskScale : 1.15;
    risk *= scale;
    let h = 2166136261;
    const seed = String(prev.seed || '') ;
    for (let i = 0; i < seed.length; i++) { h ^= seed.charCodeAt(i); h = Math.imul(h, 16777619); }
    h ^= h >>> 13; h = Math.imul(h, 0x5bd1e995); h ^= h >>> 15;
    const roll = (h >>> 0) / 4294967296;
    // Para la Gran Final se realiza un descanso y tratamiento médico ampliado; solo retira el caso más incapacitante.
    const withdraw = !!prev.medical && roll < risk;
    const rec = (value, amount, offset) => {
      const v = value != null ? Number(value) : 100;
      const ceiling = Math.max(58, 87 + offset - Math.min(20, (rounds - 1) * 4) - wet);
      const recovered = v + (100 - v) * amount;
      return Math.round(clamp(Math.min(recovered, ceiling), 0, 100));
    };
    return {
      nightModel: 2,
      grip: rec(prev.grip, 0.72, -3),
      quads: rec(prev.quads, 0.74, 0),
      back: rec(prev.back, 0.75, 0),
      palmWear: Math.round(clamp((prev.palmWear || 0) * (prev.weather === 'mud' ? 0.48 : prev.weather === 'rain' ? 0.44 : 0.38) + Math.min(12, (rounds - 1) * 3), 0, 90)),
      roundsPlayed: prev.roundsPlayed || 0,
      withdrawReason: withdraw ? cause : null,
      finalWithdraw: withdraw && (roll < risk * 0.08)
    };
  }

  function preMatchMedicalCheck(prof, nightSt, activeSusp, context) {
    const cx = context || {};
    // Las bajas previas al torneo siguen impidiendo competir mientras estén activas.
    // Las lesiones originadas durante la misma noche las reevalúa el médico entre cruces.
    if (activeSusp && activeSusp.remMs > 0) {
      const duringNight = cx.createdTs && activeSusp.issuedTs && activeSusp.issuedTs >= cx.createdTs;
      const treated = duringNight || (nightSt && nightSt.nightModel === 2);
      const grave = /Tirón fibrilar|Tirón lumbar|Pinzamiento lumbar agudo|Microrrotura fibrilar/i.test(activeSusp.reason || '');
      // Una baja previa moderada permite competir con vendaje; una grave impide entrar en un torneo nuevo.
      if (!treated && (cx.createdTs == null || grave) && !(cx.previousInjuryReviewed)) {
        return { fit: false, cleared: false, reason: 'Baja médica activa (' + activeSusp.reason + ')' };
      }
    }
    const dmg = (prof && prof.career && prof.career.damage) ? prof.career.damage : 0;
    // El daño acumulado reduce la reserva física; solo provoca retirada directa antes de disputar el primer cruce.
    if (dmg >= 90 && !nightSt) return { fit: false, cleared: false, reason: 'Daño acumulado crítico (' + Math.round(dmg) + '%)' };
    if (nightSt) {
      const num = (v, d) => v != null && Number.isFinite(Number(v)) ? Number(v) : d;
      const avg = (num(nightSt.grip, 100) + num(nightSt.quads, 100) + num(nightSt.back, 100)) / 3;
      if (num(nightSt.palmWear, 0) >= 90 && avg < 40) {
        return { fit: false, cleared: false, reason: 'Abrasión palmar muy severa en la velada (' + Math.round(nightSt.palmWear) + '%)' };
      }
      if (avg < 28) return { fit: false, cleared: false, reason: 'Agotamiento muscular extremo en el torneo (' + Math.round(avg) + '%)' };
      if (nightSt.withdrawReason && (!cx.grandFinal || nightSt.finalWithdraw)) {
        return { fit: false, cleared: false, reason: nightSt.withdrawReason };
      }
    }
    return { fit: true, cleared: true, reason: null };
  }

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


  // ==================== v1.7 ====================
  const BOOTS = {
    long:  { id: 'long',  icon: '👢', name: 'Tacos largos (césped/barro)', short: 'Tacos largos' },
    short: { id: 'short', icon: '👟', name: 'Tacos cortos multitaco',      short: 'Tacos cortos' },
    flat:  { id: 'flat',  icon: '🥿', name: 'Suela lisa / indoor',         short: 'Suela lisa' }
  };

  function hashStr(s) {
    let h = 2166136261;
    const str = String(s || '');
    for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
    return (h >>> 0);
  }

  function defaultBoot(p) {
    const h = hashStr((p.name || '') + '|' + (p.id || '')) % 100;
    // Reparto realista: mayoría multitaco, algunos especialistas de césped y de sala
    if (h < 24) return 'long';
    if (h < 80) return 'short';
    return 'flat';
  }

  function bootOf(p) { return p && BOOTS[p.boot] ? p.boot : defaultBoot(p || {}); }

  function bootLegal(boot, surfId) {
    if (surfId === 'indoor') return boot !== 'long'; // tacos largos prohibidos en tarima
    return boot !== 'flat'; // suela lisa no reglamentaria en exterior
  }

  function legalBootFor(surfId) { return surfId === 'indoor' ? 'short' : 'short'; }

  function bootFriction(boot, surfId, weatherId) {
    const wet = weatherId === 'mud' ? 2 : (weatherId === 'rain' ? 1 : 0);
    const table = {
      long:  { grass: [1.025, 1.03, 1.035], sand: [1.02, 1.025, 1.03], indoor: [0.97, 0.965, 0.965] },
      short: { grass: [1.00, 1.00, 1.00], sand: [1.00, 1.00, 1.00], indoor: [1.01, 1.01, 1.01] },
      flat:  { grass: [0.98, 0.965, 0.95], sand: [0.982, 0.97, 0.955], indoor: [1.02, 1.018, 1.018] }
    };
    const row = table[boot] || table.short;
    const col = row[surfId] || row.grass;
    return col[wet];
  }

  // Mezcla adicional para sucesos raros: reduce la correlación entre semillas consecutivas.
  function rareRoll(rng) {
    let x = Math.floor(rng() * 4294967296) >>> 0;
    x ^= x >>> 16; x = Math.imul(x, 0x7feb352d);
    x ^= x >>> 15; x = Math.imul(x, 0x846ca68b);
    x ^= x >>> 16;
    return (x >>> 0) / 4294967296;
  }

  // Inspección TWIF de calzado antes del tirón. Devuelve eventos y posible DQ.
  // v1.7.1: cada tirador se inspecciona una vez por combate (los suplentes, al entrar).
  function footwearInspection(sides, surf, rng) {
    // sides: [{ side, members: [prof], teamName }]
    const out = { events: [], dqSide: null, changes: 0, checks: 0, illegal: 0 };
    const total = Math.max(1, sides.reduce((acc, sd) => acc + sd.members.length, 0));
    for (const sd of sides) {
      for (const prof of sd.members) {
        if (prof.bootInspected) continue;
        Object.defineProperty(prof, 'bootInspected', { value: true, writable: true, configurable: true, enumerable: false });
        out.checks++;
        const boot = bootOf(prof);
        const wrongType = !bootLegal(boot, surf.id);
        if (wrongType) out.illegal++;
        const who = prof.name + (sd.teamName ? ' (' + sd.teamName + ')' : '');
        // La descalificación se reparte entre todos los tiradores: ~0,15 % por combate.
        const dqRoll = rareRoll(rng);
        const incidentRoll = rareRoll(rng);
        // Riesgo por tirador: ~2,5 % en total; algo mayor si la suela no corresponde al terreno.
        const wrongP = 0.040, otherP = 0.0215;
        if (dqRoll < 0.0015 / total) {
          out.dqSide = out.dqSide == null ? sd.side : out.dqSide;
          const detail = wrongType ? (BOOTS[boot].short + ' antirreglamentario en ' + surf.short) : 'calzado con tacos metálicos prohibidos';
          out.events.push({ t: 0, type: 'boot_dq', side: sd.side, text: '🥾⛔ Inspección TWIF de calzado: ' + who + ' lleva ' + detail + ' y es descalificado' });
          continue;
        }
        if (incidentRoll >= (wrongType ? wrongP : otherP)) continue;
        const nb = wrongType ? legalBootFor(surf.id) : boot;
        prof.boot = nb;
        out.changes++;
        const text = wrongType
          ? '🥾 Inspección TWIF de calzado: ' + who + ' debe cambiar ' + BOOTS[boot].short + ' por ' + BOOTS[nb].short + ' (cambio obligatorio)'
          : '🥾 Inspección TWIF de calzado: ' + who + ' debe cambiar su calzado (suela desgastada o tacos antirreglamentarios) por un par reglamentario de ' + BOOTS[nb].short + ' (cambio obligatorio)';
        out.events.push({ t: 0, type: 'boot_change', side: sd.side, text });
      }
    }
    return out;
  }

  function templeOf(p) {
    if (p && p.temple != null && Number.isFinite(Number(p.temple))) return clamp(Math.round(Number(p.temple)), 1, 10);
    const base = 3 + ((p && p.exp) || 3) * 0.45;
    const h = (hashStr('temple|' + ((p && p.name) || '')) % 100) / 100;
    return clamp(Math.round(base + (h - 0.5) * 3.2), 1, 10);
  }

  function careerAgeFactor(age) {
    const a = Number(age) || 28;
    if (a < 28) return clamp(0.955 + (a - 16) * 0.00375, 0.94, 1.0);
    if (a <= 35) return 1.0;
    return Math.max(0.80, 1.0 - (a - 35) * 0.011);
  }

  function careerAgeLabel(age) {
    const a = Number(age) || 28;
    if (a < 28) return 'En progresión';
    if (a <= 35) return 'Plenitud (28–35)';
    return 'Veterano (declive progresivo)';
  }

  // Campamento entre torneos: entrena el punto débil, aplica óxido por inactividad.
  function runTrainingCamp(profiles, nowMs, opts) {
    const now = nowMs || Date.now();
    const o = opts || {};
    const log = [];
    (profiles || []).forEach((p) => {
      if (!p.career || typeof p.career !== 'object') {
        p.career = { wins: 0, losses: 0, pullsWon: 0, pullsLost: 0, dqWins: 0, dqLosses: 0, streak: 0, bestStreak: 0, peakForceKgf: 0, damage: 0, lastHealTs: now, lastMatchTs: 0, injuriesLog: [] };
      }
      const c = p.career;
      if (!c.train || typeof c.train !== 'object') c.train = { grip: 0, legs: 0, back: 0 };
      if (!Array.isArray(c.campLog)) c.campLog = [];
      const last = c.lastMatchTs || c.lastCampTs || 0;
      const layoffDays = last ? Math.max(0, (now - last) / 86400000) : 0;
      let rustNote = '';
      if (layoffDays >= 45) {
        const loss = clamp((layoffDays - 45) / 120, 0.08, 0.45);
        ['grip', 'legs', 'back'].forEach((k) => { c.train[k] = Math.round((c.train[k] || 0) * (1 - loss) * 100) / 100; });
        c.rust = Math.round(clamp(loss * 0.25, 0, 0.10) * 1000) / 1000;
        rustNote = ' · 🕸️ óxido por ' + Math.round(layoffDays) + ' días sin competir (−' + Math.round(loss * 100) + '% de lo entrenado)';
      } else {
        c.rust = 0;
      }
      const vals = { grip: (p.grip || 6) + (c.train.grip || 0), legs: (p.legs || 6) + (c.train.legs || 0), back: (p.back || 6) + (c.train.back || 0) };
      let weak = 'grip';
      ['legs', 'back'].forEach((k) => { if (vals[k] < vals[weak]) weak = k; });
      const ageF = careerAgeFactor(p.age);
      const gainBase = p.age > 35 ? 0.10 * ageF : (p.age < 24 ? 0.30 : 0.22);
      const gain = Math.round(gainBase * (1 - (c.rust || 0)) * 100) / 100;
      const before = c.train[weak] || 0;
      c.train[weak] = Math.round(Math.min(2.0, before + gain) * 100) / 100;
      const realGain = Math.round((c.train[weak] - before) * 100) / 100;
      c.camps = (c.camps || 0) + 1;
      c.lastCampTs = now;
      const lbl = { grip: 'agarre', legs: 'piernas', back: 'lumbar' }[weak];
      const txt = '🏋️ Campamento: ' + p.name + ' trabaja su punto débil (' + lbl + ') +' + realGain.toFixed(2).replace('.', ',') + ' · ' + careerAgeLabel(p.age) + rustNote;
      c.campLog.unshift({ ts: now, text: txt, weak, gain: realGain });
      if (c.campLog.length > 8) c.campLog.length = 8;
      c.weakPoint = weak;
      log.push(txt);
    });
    return log;
  }

  function isProtectedName(name) { return /\b(alba|albuchis)\b/i.test(String(name || '')); }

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
    const boot = BOOTS[r.boot] ? r.boot : defaultBoot({ name, id: r.id });
    const temple = r.temple != null && Number.isFinite(Number(r.temple)) ? clamp(Math.round(Number(r.temple)), 1, 10) : templeOf({ name, exp });
    return {
      id: r.id || ('tow-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 7)),
      name, sex, height: round1(height), weight: round1(weight), age,
      bodyFat: round1(bodyFat), grip, legs, back, exp, skin,
      boot, temple,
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
    const tr = f.career && f.career.train ? f.career.train : null;
    const rust = f.career && f.career.rust ? clamp(f.career.rust, 0, 0.12) : 0;
    if (tr) {
      f.grip = clamp(f.grip + (Number(tr.grip) || 0), 1, 12);
      f.legs = clamp(f.legs + (Number(tr.legs) || 0), 1, 12);
      f.back = clamp(f.back + (Number(tr.back) || 0), 1, 12);
    }
    const sexMul = f.sex === 'F' ? 0.84 : 1.0;
    const leanMass = f.weight * (1 - f.bodyFat / 100);
    const ageForce = (f.age < 24 ? 0.90 + (f.age - 16) * 0.0125 : (f.age <= 38 ? 1.0 : Math.max(0.74, 1.0 - (f.age - 38) * 0.0085))) * careerAgeFactor(f.age) * (1 - rust);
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

  function assessMedical(prof, anth, maxStrain, finalFat, pullCount, rng, falls, palmWear, matchCramps, ropeLocks, ropeId, isTeam, lumbarBurned) {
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
        name: (sev === 'moderada' ? 'Abrasión palmar profunda por resbalón de cuerda' : 'Ampollas palmares por fricción') + (ropeId === 'natural' ? ' (fibra natural)' : (ropeId === 'synthetic' ? ' (sintética)' : '')),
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

    // v1.7.1: lesiones propias de la sogatira, con parte y días de baja propios
    const teamMul = isTeam ? 0.85 : 1.0; // en equipos la carga se reparte: ligera reducción por tirador
    const ropeMul = ropeId === 'synthetic' ? 0.82 : 1.0;
    // El desgaste de palma es bajo en equipos; se combina con la fatiga de agarre, común a ambos modos.
    const handLoad = isTeam
      ? clamp(lowGrip * 0.72 + palmWear * 2.2, 0, 100)
      : clamp(palmWear * 0.75 + lowGrip * 0.25, 0, 100);
    const burnP = (isTeam ? (0.068 + handLoad * 0.00105) : (palmWear >= 12 ? clamp((palmWear - 8) * 0.0016, 0.008, 0.16) : 0)) * ageRisk * teamMul;
    if (rareRoll(rng) < burnP) {
      const roll = rng();
      // La gran mayoría son leves: entre 0 y 3 días de baja
      const sev = roll < 0.10 ? 'moderada' : 'leve';
      let days;
      if (sev === 'moderada') days = 4 + Math.floor(rng() * 4);
      else {
        const m = rng();
        days = m < 0.30 ? 0 : (m < 0.55 ? 1 : (m < 0.85 ? 2 : 3));
      }
      injuries.push({ zone: 'hand', kind: 'rope_burn', name: 'Quemadura por cuerda en las manos' + (ropeId === 'natural' ? ' (fibra natural)' : (ropeId === 'synthetic' ? ' (sintética)' : '')), severity: sev, days, damage: sev === 'moderada' ? 9 : 3 });
    }

    const fingerP = (0.0018 + (ropeLocks >= 1 ? 0.0020 : 0) + (lowGrip >= 70 ? 0.0018 : 0) + (falls >= 1 ? 0.0010 : 0) + (isTeam ? 0.0016 : 0)) * ropeMul;
    if (rareRoll(rng) < fingerP * teamMul) {
      injuries.push({ zone: 'finger', kind: 'finger_dislocation', name: 'Luxación de dedo por tirón de cuerda', severity: 'moderada', days: 18 + Math.floor(rng() * 11), damage: 16 });
    }

    const severeLumbar = matchCramps.some((c) => c.zone === 'lumbar' && c.severe);
    const lumbarBurnout = !!lumbarBurned || finalFat.back < 20;
    // Riesgo progresivo según la fatiga lumbar; máximo con colapso lumbar.
    let discP = 0.00025 + 0.00075 * clamp(lowBack / 100, 0, 1);
    if (lowBack >= 70) discP += 0.0007;
    if (lumbarBurnout) discP += 0.0011;
    if (severeLumbar) discP += 0.0006;
    if (isTeam) discP += 0.00045; // carga compartida: compensa la menor fatiga individual final
    if (rareRoll(rng) < discP * ageRisk * teamMul) {
      injuries.push({ zone: 'lumbar', kind: 'disc_herniation', name: 'Hernia discal lumbar', severity: 'grave', days: 35 + Math.floor(rng() * 26), damage: 30 });
    }

    const kneeP = falls >= 1 ? clamp(0.017 + (falls - 1) * 0.003, 0.017, 0.030) : 0.0003;
    if (rareRoll(rng) < kneeP * (isTeam ? 0.75 : 1)) {
      const sev = rng() < 0.35 ? 'grave' : 'moderada';
      injuries.push({ zone: 'knee', kind: 'knee_sprain', name: falls >= 1 ? 'Esguince de rodilla por caída' : 'Esguince de rodilla por torsión al plantar el pie', severity: sev, days: sev === 'grave' ? 24 + Math.floor(rng() * 12) : 10 + Math.floor(rng() * 8), damage: sev === 'grave' ? 22 : 12 });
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
    const ropeMod = ropeModifiers(opts.ropeType, weather.id);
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

    // v1.7: inspección TWIF de calzado antes del tirón
    let bootInfo = null;
    if (winner === null) {
      const insp = footwearInspection([
        { side: 0, members: [profA] },
        { side: 1, members: [profB] }
      ], surf, rng);
      bootInfo = insp;
      insp.events.forEach((e) => { events.push(e); pushStartFrame('grip', e.text, 0, 0); });
      if (insp.dqSide != null) {
        winner = insp.dqSide === 0 ? 1 : 0;
        dqBy = insp.dqSide;
        method = 'Descalificación (calzado antirreglamentario TWIF)';
        review = { type: 'boot', reason: 'Revisión de la inspección de calzado TWIF', outcome: 'Confirmado: calzado antirreglamentario · DQ' };
      }
    }
    const bootMulA = () => bootFriction(bootOf(profA), surf.id, weather.id);
    const bootMulB = () => bootFriction(bootOf(profB), surf.id, weather.id);
    const templeA = templeOf(profA), templeB = templeOf(profB);
    let dragA = 0, dragB = 0, prevPosM = 0;
    let breakA = 0, breakB = 0, mentalBreaksA = 0, mentalBreaksB = 0, breakCdA = 0, breakCdB = 0;
    let weakA = 0, weakB = 0, countersA = 0, countersB = 0, prevUpA = false, prevUpB = false;
    let prevCadA = null, prevCadB = null;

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
      // v1.7: reajuste de pies/anclaje -> ventana débil que el rival puede contraatacar
      const upA = rutA.uprootedTimer > 0, upB = rutB.uprootedTimer > 0;
      const resetA = (upA && !prevUpA) || (prevCadA && cadenceA && cadenceA !== prevCadA);
      const resetB = (upB && !prevUpB) || (prevCadB && cadenceB && cadenceB !== prevCadB);
      prevUpA = upA; prevUpB = upB; prevCadA = cadenceA; prevCadB = cadenceB;
      if (resetA && weakA <= 0) { weakA = 1.0; }
      if (resetB && weakB <= 0) { weakB = 1.0; }
      let counterA = 1, counterB = 1;
      if (weakB > 0) {
        const reading = clamp((profA.exp + templeA) / 20, 0.2, 1);
        const surging = tacA === 'surge' || cadenceA === 'jerk';
        counterA = 1 + (surging ? 0.16 : 0.05) * reading;
        if (surging && rng() < 0.10 * reading) countersA++;
      }
      if (weakA > 0) {
        const reading = clamp((profB.exp + templeB) / 20, 0.2, 1);
        const surging = tacB === 'surge' || cadenceB === 'jerk';
        counterB = 1 + (surging ? 0.16 : 0.05) * reading;
        if (surging && rng() < 0.10 * reading) countersB++;
      }
      if (resetA && pos > 0.8) counterA *= 0.97; // reajuste a destiempo mientras es arrastrado
      if (resetB && pos < -0.8) counterB *= 0.97;
      weakA = Math.max(0, weakA - dt); weakB = Math.max(0, weakB - dt);

      // v1.7: quiebre mental tras ser arrastrado varios metros seguidos
      const dPos = pos - prevPosM;
      prevPosM = pos;
      if (dPos > 0.01) { dragA += dPos; dragB = 0; } else if (dPos < -0.01) { dragB -= dPos; dragA = 0; }
      breakCdA = Math.max(0, breakCdA - dt); breakCdB = Math.max(0, breakCdB - dt);
      breakA = Math.max(0, breakA - dt); breakB = Math.max(0, breakB - dt);
      const tryBreak = (side) => {
        const drag = side === 0 ? dragA : dragB;
        const cd = side === 0 ? breakCdA : breakCdB;
        if (drag < 1.5 || cd > 0) return;
        const temple = side === 0 ? templeA : templeB;
        const losingPos = side === 0 ? pos : -pos; // >0 significa que le arrastran hacia su derrota
        const nearLine = losingPos > 2.4;
        let chance = 0.055 * dt * 4 * clamp((drag - 1.2) / 1.6, 0.3, 1.6);
        chance *= 1.25 - temple * 0.07;
        if (nearLine) chance *= 1.15 - temple * 0.075; // el temple aguanta cerca de la línea
        if (rng() < chance) {
          const dur = clamp(4.2 - temple * 0.22, 1.8, 4.2);
          const nm = side === 0 ? profA.name : profB.name;
          if (side === 0) { breakA = dur; breakCdA = 9; mentalBreaksA++; dragA = 0; }
          else { breakB = dur; breakCdB = 9; mentalBreaksB++; dragB = 0; }
          const msg = '🧠 QUIEBRE MENTAL de ' + nm + ' tras ceder ' + drag.toFixed(1).replace('.', ',') + ' m seguidos (temple ' + temple + '/10)';
          events.push({ t, type: 'mental_break', side, text: msg });
          evts.push(msg);
        } else if (nearLine && temple >= 5 && rng() < 0.05) {
          const nm = side === 0 ? profA.name : profB.name;
          if (side === 0) { breakCdA = 6; dragA = 0; } else { breakCdB = 6; dragB = 0; }
          const msg = '🧠 ' + nm + ' aguanta con temple (' + temple + '/10) cerca de la línea y busca la remontada';
          events.push({ t, type: 'mental_hold', side, text: msg });
          evts.push(msg);
        }
      };
      tryBreak(0); tryBreak(1);

      const rawA = computePullForce(anthA, surf.id, effMu, fatA, palmA.val, tacA, leanBonusA, dmgA, rBoostA, rutMuA, bodyAngleA, cadenceA, crampMulA, rng) * (1 + sideBias);
      const rawB = computePullForce(anthB, surf.id, effMu, fatB, palmB.val, tacB, leanBonusB, dmgB, rBoostB, rutMuB, bodyAngleB, cadenceB, crampMulB, rng) * (1 - sideBias);
      const mindA = breakA > 0 ? 0.74 : 1;
      const mindB = breakB > 0 ? 0.74 : 1;
      const weakMulA = weakA > 0 ? 0.90 : 1;
      const weakMulB = weakB > 0 ? 0.90 : 1;
      const fA = rawA * postureMul(stA.posture) * bootMulA() * mindA * weakMulA * counterA;
      const fB = rawB * postureMul(stB.posture) * bootMulB() * mindB * weakMulB * counterB;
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
        const effGrip = myAnth.gripKg * (0.35 + 0.65 * (myFat.grip / 100)) * palmMul * wetGripMul * ropeMod.gripMul;
        const tensionRatio = oppF / Math.max(25, effGrip);
        const slipChance = clamp((tensionRatio - 0.92) * 0.22 * (weather.slipMul || 1) * ropeMod.slipMul + (myFat.grip < 38 ? 0.07 : 0), 0, ropeMod.slipMul > 1 ? 0.38 : 0.34);
        if ((tensionRatio > 1.02 || myFat.grip < 36) && rng() < slipChance) {
          const loss = round2(0.30 + rng() * 0.45);
          pos = clamp(pos + (side === 0 ? loss : -loss), -WIN_DIST, WIN_DIST);
          const wearGain = Math.round((9 + rng() * 9) * ropeMod.palmMul);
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
        const baseWear = (weather.id === 'dry' ? 0.22 : (weather.id === 'rain' ? 0.42 : 0.56)) * ropeMod.palmMul * dt;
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
      comeback, switchedSide: !!(opts.switchSides && pullNum % 2 === 0), steps, events,
      mentalBreaksA, mentalBreaksB, countersA, countersB,
      bootInspection: bootInfo ? { changes: bootInfo.changes, illegal: bootInfo.illegal, dq: bootInfo.dqSide != null } : null,
      bootA: bootOf(profA), bootB: bootOf(profB), templeA, templeB
    };
  }

  function simulateMatch(rawA, rawB, options) {
    const profA = normalize(rawA);
    const profB = normalize(rawB);
    const opts = Object.assign({ bestOf: 3, surface: 'grass', weather: 'dry', ropeType: 'natural', switchSides: true, timeLimit90: false, initialState: null, seed: null }, options || {});
    const ropeObj = ROPE_TYPES[opts.ropeType] || ROPE_TYPES.natural;
    const surf = SURFACES[opts.surface] || SURFACES.grass;
    const weather = WEATHERS[opts.weather] || WEATHERS.dry;
    const anthA = anthro(profA, surf.id);
    const anthB = anthro(profB, surf.id);
    const rng = makeRng(opts.seed);
    const targetWins = Math.floor(opts.bestOf / 2) + 1;

    const initA = opts.initialState && opts.initialState.a ? opts.initialState.a : null;
    const initB = opts.initialState && opts.initialState.b ? opts.initialState.b : null;
    const fatA = initA ? { grip: initA.grip, quads: initA.quads, back: initA.back } : { grip: 100, quads: 100, back: 100 };
    const fatB = initB ? { grip: initB.grip, quads: initB.quads, back: initB.back } : { grip: 100, quads: 100, back: 100 };
    const palmA = { val: initA ? (initA.palmWear || 0) : 0 }, palmB = { val: initB ? (initB.palmWear || 0) : 0 };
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
        [[fatA, initA], [fatB, initB]].forEach(([fat, init]) => {
          if (init) ['grip', 'quads', 'back'].forEach((k) => { fat[k] = Math.min(fat[k], clamp(init[k] + 5, 25, 100)); });
        });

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
    const medA = assessMedical(profA, anthA, peakA, fatA, pulls.length, rng, fallsA, palmA.val, matchCrampsA, ropeLocksA, ropeObj.id, false, pulls.some((pl) => pl.events.some((e) => e.type === 'burnout' && e.side === 0 && e.muscle === 'back')));
    const medB = assessMedical(profB, anthB, peakB, fatB, pulls.length, rng, fallsB, palmB.val, matchCrampsB, ropeLocksB, ropeObj.id, false, pulls.some((pl) => pl.events.some((e) => e.type === 'burnout' && e.side === 1 && e.muscle === 'back')));
    const sweep = (scoreA === targetWins && scoreB === 0) || (scoreB === targetWins && scoreA === 0);

    return {
      id: 'tow-m-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6),
      ts: Date.now(), profA, profB, anthA, anthB,
      opts: {
        bestOf: opts.bestOf, surface: surf.id, surfaceName: surf.name,
        weather: weather.id, weatherName: weather.name, ropeType: ropeObj.id, ropeName: ropeObj.short, effMu: round2(surf.mu * weather.muMul), switchSides: !!opts.switchSides,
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
        weather: weather.id, weatherName: weather.short, ropeType: ropeObj.id, ropeName: ropeObj.short,
        finalFatA: { grip: Math.round(fatA.grip), quads: Math.round(fatA.quads), back: Math.round(fatA.back), palmWear: Math.round(palmA.val) },
        finalFatB: { grip: Math.round(fatB.grip), quads: Math.round(fatB.quads), back: Math.round(fatB.back), palmWear: Math.round(palmB.val) },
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


  // ==================== MOTOR DE COMPETICIÓN POR EQUIPOS (v1.5: 2v2 / 4v4 / 8v8 TWIF) ====================
  const TEAM_FORMATS = {
    '1v1': { id: '1v1', size: 1, name: '1v1 Individual', short: '1v1' },
    '2v2': { id: '2v2', size: 2, name: '2v2 Dúos', short: '2v2' },
    '4v4': { id: '4v4', size: 4, name: '4v4 Cuartetos', short: '4v4' },
    '8v8': { id: '8v8', size: 8, name: '8v8 Oficial TWIF', short: '8v8 TWIF' }
  };

  function classifyTeamWeight(totalKg, size) {
    const kg = Math.round(Number(totalKg) || 0);
    const s = Number(size) || 8;
    const eq8 = s === 8 ? kg : Math.round((kg / s) * 8);
    if (eq8 <= 520) return { id: 'tw520', name: s === 8 ? 'TWIF ≤520 kg' : 'Ligero eq. ≤520 kg' };
    if (eq8 <= 560) return { id: 'tw560', name: s === 8 ? 'TWIF ≤560 kg' : 'Mixto/Ligero eq. ≤560 kg' };
    if (eq8 <= 600) return { id: 'tw600', name: s === 8 ? 'TWIF ≤600 kg' : 'Pluma eq. ≤600 kg' };
    if (eq8 <= 640) return { id: 'tw640', name: s === 8 ? 'TWIF ≤640 kg' : 'Medio eq. ≤640 kg' };
    if (eq8 <= 680) return { id: 'tw680', name: s === 8 ? 'TWIF ≤680 kg' : 'Semipesado eq. ≤680 kg' };
    if (eq8 <= 720) return { id: 'tw720', name: s === 8 ? 'TWIF ≤720 kg' : 'Pesado eq. ≤720 kg' };
    return { id: 'twOpen', name: s === 8 ? 'TWIF +720 kg (Open)' : 'Catchweight / Open' };
  }

  function autoBalanceTeams(profiles, size, names) {
    const s = clamp(Number(size) || 4, 2, 8);
    const pool = (profiles || []).map((p) => normalize(p));
    const scored = pool.map((p) => ({ p, a: anthro(p) })).sort((x, y) => (y.a.ovr * 1.4 + y.p.weight) - (x.a.ovr * 1.4 + x.p.weight));
    const need = Math.min(scored.length, s * 2);
    const teamA = [], teamB = [];
    for (let i = 0; i < need; i++) {
      const round = Math.floor(i / 2);
      const goA = (round % 2 === 0) ? (i % 2 === 0) : (i % 2 === 1);
      if (goA && teamA.length < s) teamA.push(scored[i].p);
      else if (teamB.length < s) teamB.push(scored[i].p);
      else teamA.push(scored[i].p);
    }
    // Colocar siempre al más pesado/fuerte atrás como Ancla y ordenar el resto por estatura para optimizar la alineación de cuerda
    const sortAnchorLast = (arr) => {
      if (arr.length <= 1) return arr.slice();
      const byAnchor = arr.slice().sort((x, y) => (x.weight * 1.25 + x.legs * 3) - (y.weight * 1.25 + y.legs * 3));
      const anchor = byAnchor.pop();
      byAnchor.sort((x, y) => (x.height || 180) - (y.height || 180));
      byAnchor.push(anchor);
      return byAnchor;
    };
    const mA = sortAnchorLast(teamA);
    const mB = sortAnchorLast(teamB);
    return {
      teamA: { id: 'team-red', name: (names && names[0]) || 'Equipo Rojo', members: mA },
      teamB: { id: 'team-blue', name: (names && names[1]) || 'Equipo Azul', members: mB }
    };
  }

  function generateSpareProfiles(count, existingNames) {
    const used = new Set((existingNames || []).map((n) => String(n || '').trim().toLowerCase()));
    const firsts = ['Mikel', 'Iñaki', 'Aitor', 'Unai', 'Gorka', 'Jon', 'Asier', 'Xabi', 'Nerea', 'Amaia', 'Maite', 'Ane', 'Iker', 'Oier', 'Beñat', 'Eneko', 'Leire', 'Irati', 'Uxue', 'Ander'];
    const lasts = ['Etxebarria', 'Zubizarreta', 'Urrutia', 'Goikoetxea', 'Agirre', 'Arrieta', 'Lasa', 'Mendizabal', 'Ibarra', 'Otaegi', 'Elorza', 'Salazar', 'Navarro', 'Vargas', 'Pardo', 'Serrano'];
    const out = [];
    let guard = 0;
    while (out.length < count && guard++ < 300) {
      const fn = firsts[(out.length * 7 + guard * 3) % firsts.length];
      const ln = lasts[(out.length * 5 + guard * 11) % lasts.length];
      const nm = fn + ' ' + ln;
      if (used.has(nm.toLowerCase()) || isProtectedName(nm)) continue;
      used.add(nm.toLowerCase());
      const isF = ['Nerea', 'Amaia', 'Maite', 'Ane', 'Leire', 'Irati', 'Uxue'].includes(fn);
      const weight = isF ? (62 + ((guard * 7) % 18)) : (76 + ((guard * 11) % 34));
      const height = isF ? (166 + ((guard * 5) % 14)) : (174 + ((guard * 7) % 20));
      out.push(normalize({
        name: nm, sex: isF ? 'F' : 'M', height, weight,
        age: 22 + ((guard * 3) % 16), bodyFat: isF ? 21 : 16,
        grip: 6 + (guard % 4), legs: 6 + ((guard + 1) % 4), back: 6 + ((guard + 2) % 4),
        exp: 4 + (guard % 5), skin: guard % 4
      }));
    }
    return out;
  }

  function summarizeTeam(teamObj, surfId) {
    const members = (teamObj && teamObj.members ? teamObj.members : []).map((m) => normalize(m));
    const anthros = members.map((m) => anthro(m, surfId));
    const totalWeight = round1(members.reduce((s, m) => s + m.weight, 0));
    const avgOvr = anthros.length ? Math.round(anthros.reduce((s, a) => s + a.ovr, 0) / anthros.length) : 50;
    const totalPeakKgf = round1(anthros.reduce((s, a) => s + a.peakPullKgf, 0));
    const anchor = members.length ? members[members.length - 1] : null;
    const weightClass = classifyTeamWeight(totalWeight, members.length || 1);
    const alignment = computeLineAlignment(members);
    const twifLimitKg = (teamObj && teamObj.twifLimitKg) || twifLimitForTeam(totalWeight, members.length || 1);
    const coachQuality = clamp(Math.round(Number(teamObj && teamObj.coachQuality != null ? teamObj.coachQuality : 7)), 1, 10);
    const reserves = Array.isArray(teamObj && teamObj.reserves) ? teamObj.reserves.map((r) => normalize(r)) : [];
    return {
      id: (teamObj && teamObj.id) || 'team',
      name: (teamObj && teamObj.name) || 'Equipo',
      size: members.length,
      members, anthros, totalWeight, avgOvr, totalPeakKgf, anchor, weightClass,
      alignment, twifLimitKg, coachQuality, reserves
    };
  }

  function simulateTeamPull(tA, tB, surf, weather, mStateA, mStateB, freshA, freshB, groundRuts, pullNum, opts, rng) {
    const dt = 0.25;
    const timeLimit90 = !!opts.timeLimit90;
    const maxSec = timeLimit90 ? 90 : 150;
    const effMu = round2(surf.mu * weather.muMul);
    const ropeMod = ropeModifiers(opts.ropeType, weather.id);
    const size = Math.max(tA.size, tB.size);
    const alignA = computeLineAlignment(mStateA.map((m) => m.prof));
    const alignB = computeLineAlignment(mStateB.map((m) => m.prof));
    let coachA = null, coachB = null, coachTimerA = 0, coachTimerB = 0, coachCdA = 1.5, coachCdB = 2.0;
    let coachCalls = 0;
    let pos = 0, vel = 0, t = 0;
    let tacA = 'grind', tacB = 'grind';
    let cadenceA = null, cadenceB = null;
    let foulsA = 0, foulsB = 0, peakA = 0, peakB = 0, maxAdvA = 0, maxAdvB = 0;
    let syncA = clamp(76 + (tA.members.reduce((s, m) => s + m.exp, 0) / Math.max(1, tA.size)) * 1.8, 70, 92);
    let syncB = clamp(76 + (tB.members.reduce((s, m) => s + m.exp, 0) / Math.max(1, tB.size)) * 1.8, 70, 92);
    let bodyAngleA = 44, bodyAngleB = 44, prevFA = 120 * size, prevFB = 120 * size;
    let rutA = { anchorPos: 0, depth: 0, uprootedTimer: 0 };
    let rutB = { anchorPos: 0, depth: 0, uprootedTimer: 0 };
    let whipTimer = 0, whipPhase = 0, lacticLogged = false;
    let lockCdA = 0, lockCdB = 0, sitCdA = 0, sitCdB = 0;
    let sumTension = 0, tensionSamples = 0;
    let ropeSlips = 0, ropeLocks = 0, sittingFouls = 0, cramps = 0, falseStarts = 0;
    const steps = [], events = [];
    let winner = null, method = 'Arrastre (4,0 m)', dqBy = null, review = null;

    const avgFat = (ms) => {
      const n = Math.max(1, ms.length);
      return {
        grip: Math.round(ms.reduce((s, x) => s + x.fat.grip, 0) / n),
        quads: Math.round(ms.reduce((s, x) => s + x.fat.quads, 0) / n),
        back: Math.round(ms.reduce((s, x) => s + x.fat.back, 0) / n)
      };
    };
    const avgPalm = (ms) => Math.round(ms.reduce((s, x) => s + x.palm, 0) / Math.max(1, ms.length));
    const snapMembers = (ms) => ms.map((x, idx) => ({
      name: x.prof.name, skin: x.prof.skin, sex: x.prof.sex, height: x.prof.height, weight: x.prof.weight,
      posture: x.posture, cramp: x.cramp, isAnchor: idx === ms.length - 1,
      fatAvg: Math.round((x.fat.grip + x.fat.quads + x.fat.back) / 3)
    }));
    const snapRuts = () => groundRuts.map((r) => ({ pos: r.pos, depth: r.depth, side: r.side }));

    const pushStartFrame = (phase, evText, f0, f1) => {
      steps.push({
        t: 0, pos: 0, vel: 0, fA: round1(f0 || 0), fB: round1(f1 || 0),
        leanA: phase === 'grip' ? -6 : -14, leanB: phase === 'grip' ? 6 : 14,
        bodyAngleA: 46, bodyAngleB: 46, tacA: 'anchor', tacB: 'anchor',
        cadenceA: null, cadenceB: null, syncA: Math.round(syncA), syncB: Math.round(syncB),
        foulsA, foulsB, postureA: 'standing', postureB: 'standing',
        palmWearA: avgPalm(mStateA), palmWearB: avgPalm(mStateB),
        freshnessA: Math.round(freshA), freshnessB: Math.round(freshB),
        rutDepthA: 0, rutDepthB: 0, uprootedA: false, uprootedB: false, groundRuts: snapRuts(),
        ropeWhip: false, whipPhase: 0, lacticZone: false, countdown15: null,
        ropeSlipA: false, ropeSlipB: false, ropeLockA: false, ropeLockB: false,
        scrambleA: null, scrambleB: null, crampA: null, crampB: null,
        alignmentA: alignA.pct, alignmentB: alignB.pct,
        coachOrderA: null, coachOrderB: null, ropeType: ropeMod.id,
        burnoutA: [], burnoutB: [], startPhase: phase,
        fatA: avgFat(mStateA), fatB: avgFat(mStateB),
        membersA: snapMembers(mStateA), membersB: snapMembers(mStateB),
        event: evText
      });
    };

    // Protocolo arbitral de salida colectiva
    for (let attempt = 0; attempt < 3 && winner === null; attempt++) {
      pushStartFrame('grip', '✊ Árbitro TWIF: «¡COJAN CUERDA!» (' + size + 'v' + size + ')', 0, 0);
      pushStartFrame('tension', '⚡ Árbitro TWIF: «¡TENSEN EL BLOQUE!»', 28 * size, 28 * size);
      const roll = rng();
      if (roll < 0.055) {
        foulsA++; falseStarts++;
        const msg = '🚨 SALIDA EN FALSO de ' + tA.name + ' (Aviso equipo ' + foulsA + '/3)';
        events.push({ t: 0, type: 'false_start', side: 0, text: msg });
        pushStartFrame('false_start', msg, 42 * size, 22 * size);
        if (foulsA >= 3) { winner = 1; dqBy = 0; method = 'Descalificación (3 salidas en falso)'; break; }
      } else if (roll < 0.11) {
        foulsB++; falseStarts++;
        const msg = '🚨 SALIDA EN FALSO de ' + tB.name + ' (Aviso equipo ' + foulsB + '/3)';
        events.push({ t: 0, type: 'false_start', side: 1, text: msg });
        pushStartFrame('false_start', msg, 22 * size, 42 * size);
        if (foulsB >= 3) { winner = 0; dqBy = 1; method = 'Descalificación (3 salidas en falso)'; break; }
      } else break;
    }
    const reactBoostA = rng() < 0.45 ? 0.12 : 0;
    const reactBoostB = reactBoostA === 0 && rng() < 0.5 ? 0.12 : 0;
    if (winner === null) {
      pushStartFrame('go', '🟢 ¡TIREN! · Arranca el bloque ' + size + 'v' + size, (40 + reactBoostA * 90) * size, (40 + reactBoostB * 90) * size);
    }

    // v1.7: inspección TWIF de calzado del bloque antes del tirón
    let bootInfo = null;
    if (winner === null) {
      const insp = footwearInspection([
        { side: 0, teamName: tA.name, members: mStateA.map((m) => m.prof) },
        { side: 1, teamName: tB.name, members: mStateB.map((m) => m.prof) }
      ], surf, rng);
      bootInfo = insp;
      insp.events.forEach((e) => { events.push(e); pushStartFrame('grip', e.text, 0, 0); });
      if (insp.dqSide != null) {
        winner = insp.dqSide === 0 ? 1 : 0;
        dqBy = insp.dqSide;
        method = 'Descalificación (calzado antirreglamentario TWIF)';
        review = { type: 'boot', reason: 'Revisión de la inspección de calzado TWIF', outcome: 'Confirmado: calzado antirreglamentario · DQ' };
      }
    }
    const teamBootMul = (ms) => ms.reduce((acc, m) => acc + bootFriction(bootOf(m.prof), surf.id, weather.id), 0) / Math.max(1, ms.length);
    const teamTemple = (ms) => ms.reduce((acc, m) => acc + templeOf(m.prof), 0) / Math.max(1, ms.length);
    const teamExp = (ms) => ms.reduce((acc, m) => acc + (m.prof.exp || 5), 0) / Math.max(1, ms.length);
    const templeA = teamTemple(mStateA), templeB = teamTemple(mStateB);
    let dragA = 0, dragB = 0, prevPosM = 0;
    let breakA = 0, breakB = 0, mentalBreaksA = 0, mentalBreaksB = 0, breakCdA = 0, breakCdB = 0;
    let weakA = 0, weakB = 0, countersA = 0, countersB = 0, prevUpA = false, prevUpB = false;
    let prevCadA = null, prevCadB = null;

    while (t < maxSec && winner === null) {
      t = round2(t + dt);
      if (lockCdA > 0) lockCdA = Math.max(0, lockCdA - dt);
      if (lockCdB > 0) lockCdB = Math.max(0, lockCdB - dt);
      if (sitCdA > 0) sitCdA = Math.max(0, sitCdA - dt);
      if (sitCdB > 0) sitCdB = Math.max(0, sitCdB - dt);
      if (rutA.uprootedTimer > 0) rutA.uprootedTimer = Math.max(0, rutA.uprootedTimer - dt);
      if (rutB.uprootedTimer > 0) rutB.uprootedTimer = Math.max(0, rutB.uprootedTimer - dt);
      if (whipTimer > 0) { whipTimer = Math.max(0, whipTimer - dt); whipPhase++; }

      const lacticZone = t >= 45;
      const timeRem = timeLimit90 ? Math.max(0, round1(90 - t)) : null;
      const countdown15 = (timeLimit90 && timeRem <= 15) ? Math.max(0, Math.ceil(timeRem)) : null;
      const evts = [];

      if (lacticZone && !lacticLogged) {
        lacticLogged = true;
        const msg = '🔥 ZONA LÁCTICA (>45 s) · Desgaste colectivo acelerado';
        events.push({ t, type: 'lactic', side: -1, text: msg }); evts.push(msg);
      }

      const fAvgA = avgFat(mStateA), fAvgB = avgFat(mStateB);
      const teamMeanA = (fAvgA.grip + fAvgA.quads + fAvgA.back) / 3;
      const teamMeanB = (fAvgB.grip + fAvgB.quads + fAvgB.back) / 3;
      const burnA = ['grip', 'quads', 'back'].filter((k) => fAvgA[k] < 20);
      const burnB = ['grip', 'quads', 'back'].filter((k) => fAvgB[k] < 20);

      if (Math.round(t * 4) % 8 === 0 || t === dt) {
        tacA = chooseTactic(-pos, teamMeanA, teamMeanB, t, tacA, burnA, 'low_anchor', lacticZone, timeRem, rng);
        tacB = chooseTactic(pos, teamMeanB, teamMeanA, t, tacB, burnB, 'low_anchor', lacticZone, timeRem, rng);
        const pickCad = (adv, fAvg, tac) => {
          if (adv < 0.40) return null;
          if (weather.id === 'mud' || weather.id === 'rain' || surf.id === 'sand') return (tac === 'surge' && fAvg.quads > 65 && rng() < 0.35) ? 'jerk' : 'steps';
          return (tac === 'surge' || (fAvg.quads > 56 && rng() < 0.50)) ? 'jerk' : 'steps';
        };
        cadenceA = pickCad(-pos, fAvgA, tacA);
        cadenceB = pickCad(pos, fAvgB, tacB);
      }

      // 3. Entrenador que marca el ritmo (órdenes automáticas con impacto real según calidad)
      if (coachCdA > 0) coachCdA = Math.max(0, coachCdA - dt);
      if (coachCdB > 0) coachCdB = Math.max(0, coachCdB - dt);
      if (coachTimerA > 0) { coachTimerA = Math.max(0, coachTimerA - dt); if (coachTimerA === 0) coachA = null; }
      if (coachTimerB > 0) { coachTimerB = Math.max(0, coachTimerB - dt); if (coachTimerB === 0) coachB = null; }
      const maybeCoachCall = (side, myAdv, mySync, myMean, teamSum) => {
        const cd = side === 0 ? coachCdA : coachCdB;
        if (cd > 0 || t < 1.5) return;
        const q = teamSum.coachQuality || 7;
        const good = rng() < clamp(0.32 + q * 0.062, 0.35, 0.94);
        let ordKey = 'hold';
        if (myAdv < -1.1 && myMean > 36) ordKey = good ? 'hold' : 'block_pull';
        else if (myAdv > 0.6 && mySync >= 72) ordKey = good ? 'block_pull' : 'hold';
        else ordKey = good ? 'tempo_shift' : 'block_pull';
        const ord = COACH_ORDERS[ordKey];
        const obj = { id: ord.id, label: ord.label, good };
        coachCalls++;
        if (side === 0) { coachA = obj; coachTimerA = 3.2; coachCdA = 7.0; }
        else { coachB = obj; coachTimerB = 3.2; coachCdB = 7.0; }
        if (good) {
          if (side === 0) { syncA = clamp(syncA + ord.syncDelta, 30, 100); if (ord.oppSyncHit) syncB = clamp(syncB - ord.oppSyncHit, 28, 100); }
          else { syncB = clamp(syncB + ord.syncDelta, 30, 100); if (ord.oppSyncHit) syncA = clamp(syncA - ord.oppSyncHit, 28, 100); }
          const msg = ord.label + ' · Entrenador de ' + teamSum.name + ' (calidad ' + q + '/10)';
          events.push({ t, type: 'coach', side, order: ord.id, good: true, text: msg }); evts.push(msg);
        } else {
          if (side === 0) syncA = clamp(syncA - 12, 28, 100); else syncB = clamp(syncB - 12, 28, 100);
          const msg = '⚠️ Orden descompasada (' + ord.label + ') del entrenador de ' + teamSum.name + ' (−12% sync)';
          events.push({ t, type: 'coach', side, order: ord.id, good: false, text: msg }); evts.push(msg);
        }
      };
      maybeCoachCall(0, -pos, syncA, teamMeanA, tA);
      maybeCoachCall(1, pos, syncB, teamMeanB, tB);

      // Huella colectiva reforzada por el rol de Ancla
      const updateTeamRut = (side, rut, teamSum, oppCad) => {
        if (surf.deformable <= 0) return 1.0;
        if (rut.uprootedTimer > 0) return 0.85;
        const anchorBoost = 1.35; // El Ancla atrás resiste mucho mejor ser arrancado
        const uprootDist = (oppCad === 'jerk' ? 0.30 : 0.40) * anchorBoost;
        if (Math.abs(pos - rut.anchorPos) > uprootDist) {
          if (rut.depth >= 24) {
            rut.uprootedTimer = 1.2; rut.depth = 0; rut.anchorPos = pos;
            if (side === 0) syncA = clamp(syncA - 12, 35, 100); else syncB = clamp(syncB - 12, 35, 100);
            const msg = '🕳️ ARRANCADO DE LA HUELLA · ' + teamSum.name + ' pierde el anclaje colectivo';
            events.push({ t, type: 'uproot', side, text: msg }); evts.push(msg);
            return 0.85;
          }
          rut.anchorPos = pos; rut.depth = Math.max(0, rut.depth - 10);
          return 1.0;
        }
        if (Math.abs(vel) < 0.28) {
          rut.depth = clamp(rut.depth + 8.5 * surf.deformable * (weather.rutMul || 1.0) * dt, 0, 100);
          if (rut.depth >= 15) recordRut(groundRuts, rut.anchorPos, rut.depth, side);
        }
        return 1.0 + (rut.depth / 100) * 0.16;
      };
      const rutMuA = updateTeamRut(0, rutA, tA, cadenceB);
      const rutMuB = updateTeamRut(1, rutB, tB, cadenceA);

      // Ángulo colectivo de inclinación
      const calcTeamAngle = (tac, oppDrop, fAvg, align) => {
        let ang = (tac === 'anchor' ? 27 : (tac === 'grind' ? 34 : 40)) - 2.0 - (align ? align.leadAngleOffset : 0);
        if (weather.id === 'mud') ang -= 2.4;
        else if (weather.id === 'rain') ang -= 1.3;
        if (oppDrop > 20 * size) ang -= 4.2;
        if (fAvg.quads < 32) ang -= 1.6;
        const minSafe = (weather.id === 'dry' && oppDrop <= 20 * size) ? 21 : 18;
        return round1(clamp(ang + (rng() - 0.5) * 2.0, minSafe, 48));
      };

      // Fuerza agregada miembro a miembro + Rol de Ancla + Sincronización colectiva
      const sideBias = opts.switchSides && (pullNum % 2 === 0) ? -0.01 : 0.01;
      const sumTeamForce = (ms, tac, cad, rutMu, bodyAng, sync, rBoost, bias, align, coach) => {
        let total = 0;
        const syncMul = 0.72 + 0.36 * (sync / 100);
        const alignMul = align ? align.vectorMul : 1.0;
        const coachF = coach ? (coach.good ? COACH_ORDERS[coach.id].forceMul : 0.90) : 1.0; // hasta +8 % a 100 % sync, hasta -28 % si se rompe
        for (let i = 0; i < ms.length; i++) {
          const m = ms[i];
          const isAnchor = i === ms.length - 1;
          const crMul = m.cramp ? 0.65 : 1.0;
          const anchorMul = isAnchor ? (tac === 'anchor' ? 1.24 : 1.15) : 1.0;
          const f = computePullForce(m.anth, surf.id, effMu, m.fat, m.palm, tac, 0, m.dmg, rBoost, rutMu * anchorMul, bodyAng, cad, crMul, rng);
          total += f * postureMul(m.posture);
        }
        return total * syncMul * alignMul * coachF * ropeMod.gripMul * (1 + bias);
      };

      // v1.7: reajuste de pies/anclaje del bloque -> ventana débil
      const upA = rutA.uprootedTimer > 0, upB = rutB.uprootedTimer > 0;
      const resetA = (upA && !prevUpA) || (prevCadA && cadenceA && cadenceA !== prevCadA);
      const resetB = (upB && !prevUpB) || (prevCadB && cadenceB && cadenceB !== prevCadB);
      prevUpA = upA; prevUpB = upB; prevCadA = cadenceA; prevCadB = cadenceB;
      if (resetA && weakA <= 0) weakA = 1.0;
      if (resetB && weakB <= 0) weakB = 1.0;
      let counterA = 1, counterB = 1;
      if (weakB > 0) {
        const reading = clamp((teamExp(mStateA) + templeA) / 20, 0.2, 1);
        const surging = tacA === 'surge' || cadenceA === 'jerk';
        counterA = 1 + (surging ? 0.14 : 0.04) * reading;
        if (surging && rng() < 0.08 * reading) countersA++;
      }
      if (weakA > 0) {
        const reading = clamp((teamExp(mStateB) + templeB) / 20, 0.2, 1);
        const surging = tacB === 'surge' || cadenceB === 'jerk';
        counterB = 1 + (surging ? 0.14 : 0.04) * reading;
        if (surging && rng() < 0.08 * reading) countersB++;
      }
      if (resetA && pos > 0.8) counterA *= 0.97;
      if (resetB && pos < -0.8) counterB *= 0.97;
      weakA = Math.max(0, weakA - dt); weakB = Math.max(0, weakB - dt);

      const dPos = pos - prevPosM;
      prevPosM = pos;
      if (dPos > 0.01) { dragA += dPos; dragB = 0; } else if (dPos < -0.01) { dragB -= dPos; dragA = 0; }
      breakCdA = Math.max(0, breakCdA - dt); breakCdB = Math.max(0, breakCdB - dt);
      breakA = Math.max(0, breakA - dt); breakB = Math.max(0, breakB - dt);
      const tryBreak = (side) => {
        const drag = side === 0 ? dragA : dragB;
        const cd = side === 0 ? breakCdA : breakCdB;
        if (drag < 1.5 || cd > 0) return;
        const temple = side === 0 ? templeA : templeB;
        const losingPos = side === 0 ? pos : -pos;
        const nearLine = losingPos > 2.4;
        let chance = 0.05 * dt * 4 * clamp((drag - 1.2) / 1.6, 0.3, 1.6);
        chance *= 1.25 - temple * 0.07;
        if (nearLine) chance *= 1.15 - temple * 0.075;
        const nm = side === 0 ? tA.name : tB.name;
        if (rng() < chance) {
          const dur = clamp(4.2 - temple * 0.22, 1.8, 4.2);
          if (side === 0) { breakA = dur; breakCdA = 9; mentalBreaksA++; dragA = 0; }
          else { breakB = dur; breakCdB = 9; mentalBreaksB++; dragB = 0; }
          const msg = '🧠 QUIEBRE MENTAL de ' + nm + ' tras ceder ' + drag.toFixed(1).replace('.', ',') + ' m seguidos (temple medio ' + temple.toFixed(1).replace('.', ',') + '/10)';
          events.push({ t, type: 'mental_break', side, text: msg });
          evts.push(msg);
        } else if (nearLine && temple >= 5 && rng() < 0.05) {
          if (side === 0) { breakCdA = 6; dragA = 0; } else { breakCdB = 6; dragB = 0; }
          const msg = '🧠 ' + nm + ' aguanta con temple cerca de la línea y busca la remontada';
          events.push({ t, type: 'mental_hold', side, text: msg });
          evts.push(msg);
        }
      };
      tryBreak(0); tryBreak(1);

      let fA = sumTeamForce(mStateA, tacA, cadenceA, rutMuA, bodyAngleA, syncA, t <= 0.65 ? reactBoostA : 0, sideBias, alignA, coachA);
      let fB = sumTeamForce(mStateB, tacB, cadenceB, rutMuB, bodyAngleB, syncB, t <= 0.65 ? reactBoostB : 0, -sideBias, alignB, coachB);
      fA *= teamBootMul(mStateA) * (breakA > 0 ? 0.76 : 1) * (weakA > 0 ? 0.91 : 1) * counterA;
      fB *= teamBootMul(mStateB) * (breakB > 0 ? 0.76 : 1) * (weakB > 0 ? 0.91 : 1) * counterB;
      if (fA > peakA) peakA = fA;
      if (fB > peakB) peakB = fB;
      sumTension += (fA + fB); tensionSamples++;

      const dropB = Math.max(0, prevFB - fB);
      const dropA = Math.max(0, prevFA - fA);
      bodyAngleA = calcTeamAngle(tacA, dropB, fAvgA, alignA);
      bodyAngleB = calcTeamAngle(tacB, dropA, fAvgB, alignB);
      prevFA = fA; prevFB = fB;

      // Física de masa total del bloque
      const netF = fB - fA;
      const totalMass = (tA.totalWeight + tB.totalWeight) * 1.35;
      const staticThresh = (Math.abs(vel) < 0.04) ? (6.5 * effMu * Math.sqrt(size)) : (1.5 * Math.sqrt(size));
      let effNet = 0;
      if (Math.abs(netF) > staticThresh) effNet = Math.sign(netF) * (Math.abs(netF) - staticThresh);
      const accel = (effNet * 9.81) / (totalMass * 4.4);
      vel = clamp(vel * 0.78 + accel * dt * surf.slipPenalty, -1.85, 1.85);
      pos = clamp(pos + vel * dt, -WIN_DIST, WIN_DIST);
      if (-pos > maxAdvA) maxAdvA = -pos;
      if (pos > maxAdvB) maxAdvB = pos;

      // Desgaste individual, tropiezos, calambres y sincronización colectiva
      let ropeSlipA = false, ropeSlipB = false, ropeLockA = false, ropeLockB = false;
      let crampEvA = null, crampEvB = null, scrambleEvA = null, scrambleEvB = null;
      const lacticMul = lacticZone ? clamp(1.55 + (t - 45) * 0.02, 1.55, 2.2) : 1.0;

      const stepMembers = (side, ms, tac, cad, dragSpd, oppTeamF, myTeamF, teamSum) => {
        const tacObj = TACTICS[tac] || TACTICS.grind;
        const cadDrain = cad && CADENCES[cad] ? CADENCES[cad].drainMul : 1.0;
        let broken = 0;
        for (let i = 0; i < ms.length; i++) {
          const m = ms[i];
          const isAnchor = i === ms.length - 1;
          if (m.crampTimer > 0) { m.crampTimer = Math.max(0, m.crampTimer - dt); if (m.crampTimer === 0) m.cramp = null; }
          const load = ((myTeamF + oppTeamF * 0.45) / size) / Math.max(40, m.anth.staminaCap * 1.45);
          m.fat.grip = clamp(m.fat.grip - (1.02 * load * tacObj.drainMul * surf.gripDrain * lacticMul) * dt, 5, 100);
          m.fat.quads = clamp(m.fat.quads - (1.18 * load * tacObj.drainMul * surf.quadDrain * cadDrain * lacticMul) * dt, 5, 100);
          m.fat.back = clamp(m.fat.back - (0.94 * load * tacObj.drainMul * (isAnchor ? 1.28 : 1.0) * cadDrain * lacticMul) * dt, 5, 100);
          if (m.fat.back < 20) m.lumbarBurned = true;
          if (myTeamF + oppTeamF > 130 * size) {
            m.palm = clamp(m.palm + (weather.id === 'mud' ? 0.50 : (weather.id === 'rain' ? 0.35 : 0.18)) * ropeMod.palmMul * dt, 0, 100);
          }

          // Estabilidad individual
          let drain = 0;
          if (dragSpd > 0.25) drain += dragSpd * 19 * surf.slipPenalty * (weather.fallMul || 1.0) * (isAnchor ? 0.78 : 1.0);
          if (oppTeamF > myTeamF * 1.12) drain += ((oppTeamF - myTeamF) / size) * 0.55 * (weather.fallMul || 1.0);
          if (m.fat.quads < 32) drain += (32 - m.fat.quads) * 0.32;
          const rec = dragSpd <= 0.15 ? 8.5 : 1.5;
          m.balance = clamp(m.balance - drain * dt + rec * dt, 0, 100);

          if (m.posture === 'standing' && m.balance < 46) {
            m.posture = 'stumbling'; broken++;
            if (side === 0) syncA = clamp(syncA - 9, 32, 100); else syncB = clamp(syncB - 9, 32, 100);
          } else if (m.posture === 'stumbling' && m.balance < 18) {
            m.posture = 'fallen'; m.falls++; broken += 2;
            if (side === 0) syncA = clamp(syncA - 16, 28, 100); else syncB = clamp(syncB - 16, 28, 100);
            const msg = '💥 ' + m.prof.name + ' (' + teamSum.name + ') cae al suelo · sincronización cae';
            events.push({ t, type: 'fall', side, text: msg }); evts.push(msg);
            if (whipTimer <= 0) { whipTimer = 0.75; whipPhase = 1; }
          } else if (m.posture === 'fallen' && m.balance > 32 && rng() < 0.22) {
            m.posture = 'stumbling'; m.balance = 46;
            if (side === 0) scrambleEvA = 'ok'; else scrambleEvB = 'ok';
            evts.push('🔄 ' + m.prof.name + ' se reincorpora al bloque');
          } else if (m.posture === 'stumbling' && m.balance > 62) {
            m.posture = 'standing';
          }

          // Calambre agudo en directo para un integrante al límite
          if (!m.cramp && (lacticZone || m.fat.quads < 26 || m.fat.back < 26) && rng() < (lacticZone ? 0.0025 : 0.0012)) {
            const z = m.fat.quads <= m.fat.back ? 'quads' : 'back';
            m.cramp = z; m.crampTimer = 2.75; cramps++;
            m.cramps.push({ zone: z === 'quads' ? 'quad' : 'lumbar', severe: lacticZone });
            if (side === 0) { syncA = clamp(syncA - 14, 28, 100); crampEvA = z; }
            else { syncB = clamp(syncB - 14, 28, 100); crampEvB = z; }
            const msg = '⚡ ' + (z === 'quads' ? 'CALAMBRE EN CUÁDRICEPS' : 'TIRÓN LUMBAR') + ' de ' + m.prof.name + ' (' + teamSum.name + ')';
            events.push({ t, type: 'cramp', side, text: msg }); evts.push(msg);
          }
        }
        // Recuperación de sincronización cuando tiran coordinados sin tropiezos
        if (broken === 0) {
          const gain = (cad === 'steps' ? 4.8 : 2.6) * dt;
          if (side === 0) syncA = clamp(syncA + gain, 30, 100); else syncB = clamp(syncB + gain, 30, 100);
        }
      };

      stepMembers(0, mStateA, tacA, cadenceA, Math.max(0, vel), fB, fA, tA);
      stepMembers(1, mStateB, tacB, cadenceB, Math.max(0, -vel), fA, fB, tB);

      // Resbalón colectivo de cuerda
      if (fAvgA.grip < 42 && rng() < 0.015 * (weather.slipMul || 1) * ropeMod.slipMul) {
        ropeSlipA = true; ropeSlips++; pos = clamp(pos + 0.35, -WIN_DIST, WIN_DIST);
        syncA = clamp(syncA - 15, 28, 100);
        evts.push('🔥 ¡RESBALÓN DE CUERDA en ' + tA.name + '! Sincronización baja a ' + Math.round(syncA) + '%');
      } else if (fAvgB.grip < 42 && rng() < 0.015 * (weather.slipMul || 1) * ropeMod.slipMul) {
        ropeSlipB = true; ropeSlips++; pos = clamp(pos - 0.35, -WIN_DIST, WIN_DIST);
        syncB = clamp(syncB - 15, 28, 100);
        evts.push('🔥 ¡RESBALÓN DE CUERDA en ' + tB.name + '! Sincronización baja a ' + Math.round(syncB) + '%');
      }

      // Faltas colectivas TWIF: Sitting (< 20°) y Bloqueo de cuerda (Rope Lock)
      const checkTeamFouls = (side, ang, fAvg, palmAvg, tac, teamSum) => {
        if (winner !== null) return;
        const scd = side === 0 ? sitCdA : sitCdB;
        const lcd = side === 0 ? lockCdA : lockCdB;
        if (scd <= 0 && ang < 20 && rng() < 0.20) {
          if (side === 0) { foulsA++; sitCdA = 6.5; } else { foulsB++; sitCdB = 6.5; }
          sittingFouls++;
          const fc = side === 0 ? foulsA : foulsB;
          const msg = '🟨 Aviso equipo ' + fc + '/3 a ' + teamSum.name + ': Sitting colectivo (' + Math.round(ang) + '°)';
          events.push({ t, type: 'sitting_foul', side, text: msg }); evts.push(msg);
          if (fc >= 3) {
            winner = side === 0 ? 1 : 0; dqBy = side; method = 'Descalificación de equipo (3 avisos TWIF · Sitting)';
            review = { type: 'dq_foul', reason: 'Revisión arbitral: 3.er aviso TWIF por Sitting colectivo (' + teamSum.name + ')', outcome: 'Confirmado: 3.er aviso válido · DQ' };
          }
          return;
        }
        if (lcd <= 0 && (fAvg.grip < 32 || palmAvg >= 45) && tac === 'anchor' && rng() < 0.006) {
          if (side === 0) { foulsA++; lockCdA = 12.0; ropeLockA = true; mStateA[mStateA.length - 1].ropeLocks++; }
          else { foulsB++; lockCdB = 12.0; ropeLockB = true; mStateB[mStateB.length - 1].ropeLocks++; }
          ropeLocks++;
          const fc = side === 0 ? foulsA : foulsB;
          const msg = '🟨 Aviso equipo ' + fc + '/3 a ' + teamSum.name + ': 🪢 Bloqueo de cuerda (TWIF)';
          events.push({ t, type: 'rope_lock', side, text: msg }); evts.push(msg);
          if (fc >= 3) {
            winner = side === 0 ? 1 : 0; dqBy = side; method = 'Descalificación de equipo (🪢 Bloqueo de cuerda · TWIF)';
            review = { type: 'rope_lock', reason: 'Revisión arbitral: 🪢 Bloqueo de cuerda en el bloque (' + teamSum.name + ')', outcome: 'Confirmado: bloqueo ilegal · DQ' };
          }
        }
      };
      checkTeamFouls(0, bodyAngleA, fAvgA, avgPalm(mStateA), tacA, tA);
      checkTeamFouls(1, bodyAngleB, fAvgB, avgPalm(mStateB), tacB, tB);

      if (winner === null && pos <= -WIN_DIST) {
        winner = 0; method = 'Arrastre colectivo (4,0 m)';
        if (Math.abs(vel) < 0.35) review = { type: 'tight_line', reason: 'Verificación de cruce milimétrico en línea −4,0 m', outcome: 'Confirmado: gana ' + tA.name };
      } else if (winner === null && pos >= WIN_DIST) {
        winner = 1; method = 'Arrastre colectivo (4,0 m)';
        if (Math.abs(vel) < 0.35) review = { type: 'tight_line', reason: 'Verificación de cruce milimétrico en línea +4,0 m', outcome: 'Confirmado: gana ' + tB.name };
      }

      const postureOf = (ms) => ms.some((x) => x.posture === 'fallen') ? 'fallen' : (ms.some((x) => x.posture === 'stumbling') ? 'stumbling' : 'standing');
      steps.push({
        t, pos: round2(pos), vel: round2(vel), fA: round1(fA), fB: round1(fB),
        leanA: round1(-clamp(60 - bodyAngleA, 10, 42)), leanB: round1(clamp(60 - bodyAngleB, 10, 42)),
        bodyAngleA: Math.round(bodyAngleA), bodyAngleB: Math.round(bodyAngleB),
        tacA, tacB, cadenceA, cadenceB,
        syncA: Math.round(syncA), syncB: Math.round(syncB),
        foulsA, foulsB, postureA: postureOf(mStateA), postureB: postureOf(mStateB),
        palmWearA: avgPalm(mStateA), palmWearB: avgPalm(mStateB),
        freshnessA: Math.round(freshA), freshnessB: Math.round(freshB),
        rutDepthA: Math.round(rutA.depth), rutDepthB: Math.round(rutB.depth),
        uprootedA: rutA.uprootedTimer > 0, uprootedB: rutB.uprootedTimer > 0, groundRuts: snapRuts(),
        ropeWhip: whipTimer > 0, whipPhase, lacticZone, countdown15,
        ropeSlipA, ropeSlipB, ropeLockA, ropeLockB,
        scrambleA: scrambleEvA, scrambleB: scrambleEvB, crampA: crampEvA, crampB: crampEvB,
        alignmentA: alignA.pct, alignmentB: alignB.pct,
        coachOrderA: coachA, coachOrderB: coachB, ropeType: ropeMod.id,
        burnoutA: burnA, burnoutB: burnB, startPhase: null,
        fatA: fAvgA, fatB: fAvgB,
        membersA: snapMembers(mStateA), membersB: snapMembers(mStateB),
        event: evts.length ? evts.join(' · ') : null
      });
    }

    if (winner === null) {
      if (timeLimit90) {
        winner = Math.abs(pos) <= 0.02 ? (peakA >= peakB ? 0 : 1) : (pos < 0 ? 0 : 1);
        method = 'Desempate por metros (90 s · ' + (pos < 0 ? '' : '+') + pos.toFixed(2).replace('.', ',') + ' m)';
        if (Math.abs(pos) < 0.35) review = { type: 'time_limit', reason: 'Medición oficial tras límite de 90 s', outcome: 'Confirmado: ventaja territorial válida' };
      } else {
        winner = pos <= 0 ? 0 : 1;
        method = 'Decisión por ventaja territorial (' + Math.abs(pos).toFixed(2).replace('.', ',') + ' m)';
      }
    }

    const avgTension = tensionSamples > 0 ? round1(sumTension / tensionSamples) : 0;
    const pullTag = t < 6 ? '⚡ Relámpago' : ((t >= 20 || (t >= 14 && avgTension >= 165 * size)) ? '🔥 Guerra' : '⚖️ Táctico');
    const comeback = (winner === 0 && maxAdvB >= 1.8) || (winner === 1 && maxAdvA >= 1.8);

    return {
      pullNum, winner, method, dqBy, review, durationSec: round1(t), finalPos: round2(pos),
      peakA: round1(peakA), peakB: round1(peakB), avgTension,
      foulsA, foulsB, syncEndA: Math.round(syncA), syncEndB: Math.round(syncB),
      ropeSlips, ropeLocks, sittingFouls, cramps, falseStarts, coachCalls, alignmentA: alignA.pct, alignmentB: alignB.pct,
      freshnessA: Math.round(freshA), freshnessB: Math.round(freshB),
      pullTag, lacticReached: lacticLogged, timeLimitReached: timeLimit90 && t >= 90,
      comeback, switchedSide: !!(opts.switchSides && pullNum % 2 === 0), steps, events,
      mentalBreaksA, mentalBreaksB, countersA, countersB,
      bootInspection: bootInfo ? { changes: bootInfo.changes, illegal: bootInfo.illegal, dq: bootInfo.dqSide != null } : null
    };
  }

  function simulateTeamMatch(teamAObj, teamBObj, options) {
    const opts = Object.assign({ bestOf: 3, surface: 'grass', weather: 'dry', ropeType: 'natural', autoSub: true, switchSides: true, timeLimit90: false, initialState: null, seed: null }, options || {});
    const ropeObj = ROPE_TYPES[opts.ropeType] || ROPE_TYPES.natural;
    const surf = SURFACES[opts.surface] || SURFACES.grass;
    const weather = WEATHERS[opts.weather] || WEATHERS.dry;
    const tA = summarizeTeam(teamAObj, surf.id);
    const tB = summarizeTeam(teamBObj, surf.id);
    const rng = makeRng(opts.seed);
    const targetWins = Math.floor(opts.bestOf / 2) + 1;

    const initMap = (opts.initialState && opts.initialState.byId) || {};
    const mkMemberState = (t) => t.members.map((p, i) => {
      const nSt = initMap[p.id];
      return {
        prof: p, anth: t.anthros[i],
        dmg: p.career && p.career.damage ? clamp(p.career.damage * 0.0025, 0, 0.18) : 0,
        fat: nSt ? { grip: nSt.grip, quads: nSt.quads, back: nSt.back } : { grip: 100, quads: 100, back: 100 },
        nightCap: nSt ? { grip: nSt.grip, quads: nSt.quads, back: nSt.back } : null,
        palm: nSt ? (nSt.palmWear || 0) : 0,
        balance: 100, posture: 'standing', falls: 0, ropeLocks: 0,
        cramp: null, crampTimer: 0, cramps: []
      };
    });
    const availResA = (tA.reserves || []).slice();
    const availResB = (tB.reserves || []).slice();
    const substitutions = [];
    const removedMembers = [];
    const mStateA = mkMemberState(tA);
    const mStateB = mkMemberState(tB);
    let freshA = 100, freshB = 100;
    const groundRuts = [];
    const pulls = [];
    let scoreA = 0, scoreB = 0, pullNum = 0, peakA = 0, peakB = 0, totalDur = 0, totalFouls = 0, anyDQ = false;

    while (scoreA < targetWins && scoreB < targetWins) {
      pullNum++;
      if (pullNum > 1) {
        const prev = pulls[pulls.length - 1];
        const loss = prev.durationSec < 6 ? 6 : (prev.durationSec >= 20 ? 22 : 12);
        freshA = clamp(freshA - loss, 38, 100);
        freshB = clamp(freshB - loss, 38, 100);
        const recTeam = (ms, fr) => ms.forEach((m) => {
          m.fat.grip = clamp(Math.max(m.fat.grip + 22, fr - 4), 25, fr);
          m.fat.quads = clamp(Math.max(m.fat.quads + 24, fr - 3), 25, fr);
          m.fat.back = clamp(Math.max(m.fat.back + 20, fr - 4), 25, fr);
          if (m.nightCap) ['grip', 'quads', 'back'].forEach((k) => { m.fat[k] = Math.min(m.fat[k], Math.max(25, m.nightCap[k] + 5)); });
          m.posture = 'standing'; m.balance = 100; m.cramp = null; m.crampTimer = 0;
        });
        recTeam(mStateA, freshA); recTeam(mStateB, freshB);
        // 4. Reservas entre tiradas (respetando límite oficial de peso TWIF)
        const tryTeamSub = (side, ms, availRes, teamSum) => {
          if (!opts.autoSub || !availRes.length) return;
          // Buscar el integrante más castigado o lesionado
          let worstIdx = -1, worstScore = 999;
          for (let i = 0; i < ms.length; i++) {
            const avg = (ms[i].fat.grip + ms[i].fat.quads + ms[i].fat.back) / 3;
            const sc = avg - (ms[i].cramps.length * 35) - (ms[i].falls * 12);
            if (sc < worstScore) { worstScore = sc; worstIdx = i; }
          }
          if (worstIdx < 0) return;
          const curTotalKg = ms.reduce((s, x) => s + x.prof.weight, 0);
          const scoreOf = (x) => (x.fat.grip + x.fat.quads + x.fat.back) / 3 - x.cramps.length * 35 - x.falls * 12;
          const candidates = ms.map((x, i) => i).filter((i) => {
            const x = ms[i];
            const av = (x.fat.grip + x.fat.quads + x.fat.back) / 3;
            return av < 82 || x.palm >= 65 || x.cramps.length > 0 || x.falls >= 1;
          }).sort((i, j) => scoreOf(ms[i]) - scoreOf(ms[j]));
          if (!candidates.length) return;
          for (let rIdx = 0; rIdx < availRes.length; rIdx++) {
            const resP = availRes[rIdx];
            // Si el más castigado no admite el cambio por peso, probar con otro tirador cansado sin superar el límite TWIF.
            const legalIdx = candidates.find((i) => round1(curTotalKg - ms[i].prof.weight + resP.weight) <= teamSum.twifLimitKg);
            const targetIdx = legalIdx != null ? legalIdx : candidates[0];
            const outM = ms[targetIdx];
            const newTotalKg = round1(curTotalKg - outM.prof.weight + resP.weight);
            if (newTotalKg > teamSum.twifLimitKg) {
              if (substitutions.some((x) => x.blocked && x.side === side && x.inName === resP.name)) continue;
              substitutions.push({
                pullNum, side, team: teamSum.name, blocked: true,
                inName: resP.name, outName: outM.prof.name, newTotalKg, limitKg: teamSum.twifLimitKg,
                text: '🚫 Reserva ' + resP.name + ' bloqueado en ' + teamSum.name + ' (' + Math.round(newTotalKg) + ' kg > límite TWIF ' + teamSum.twifLimitKg + ' kg)'
              });
              continue;
            }
            availRes.splice(rIdx, 1);
            removedMembers.push({ side, state: outM });
            const rn = initMap[resP.id];
            ms[targetIdx] = {
              prof: resP, anth: anthro(resP, surf.id),
              dmg: resP.career && resP.career.damage ? clamp(resP.career.damage * 0.0025, 0, 0.18) : 0,
              fat: rn ? { grip: rn.grip, quads: rn.quads, back: rn.back } : { grip: 100, quads: 100, back: 100 },
              palm: rn ? (rn.palmWear || 0) : 0,
              balance: 100, posture: 'standing', falls: 0, ropeLocks: 0,
              cramp: null, crampTimer: 0, cramps: []
            };
            substitutions.push({
              pullNum, side, team: teamSum.name, blocked: false,
              inName: resP.name, outName: outM.prof.name, newTotalKg, limitKg: teamSum.twifLimitKg,
              text: '🔁 Sustitución en ' + teamSum.name + ': entra ' + resP.name + ' por ' + outM.prof.name + ' (' + Math.round(newTotalKg) + '/' + (teamSum.twifLimitKg < 9000 ? teamSum.twifLimitKg + ' kg TWIF' : 'Open') + ')'
            });
            break;
          }
        };
        tryTeamSub(0, mStateA, availResA, tA);
        tryTeamSub(1, mStateB, availResB, tB);
        if (opts.switchSides) groundRuts.forEach((r) => { r.pos = round2(-r.pos); r.side = r.side === 0 ? 1 : 0; });
      }
      const pr = simulateTeamPull(tA, tB, surf, weather, mStateA, mStateB, freshA, freshB, groundRuts, pullNum, opts, rng);
      pulls.push(pr);
      if (pr.winner === 0) scoreA++; else scoreB++;
      if (pr.peakA > peakA) peakA = pr.peakA;
      if (pr.peakB > peakB) peakB = pr.peakB;
      totalDur += pr.durationSec; totalFouls += pr.foulsA + pr.foulsB;
      if (pr.dqBy !== null) anyDQ = true;
    }

    const winner = scoreA >= scoreB ? 0 : 1;
    const medTeam = (ms, peakTeam) => ms.map((m, idx) => Object.assign(
      { id: m.prof.id, name: m.prof.name, isAnchor: idx === ms.length - 1 },
      assessMedical(m.prof, m.anth, peakTeam / Math.max(1, ms.length), m.fat, pulls.length, rng, m.falls, m.palm, m.cramps, m.ropeLocks, ropeObj.id, true, !!m.lumbarBurned)
    ));
    const medListA = medTeam(mStateA, peakA);
    const medListB = medTeam(mStateB, peakB);
    const lastPull = pulls[pulls.length - 1];

    return {
      id: 'tow-tm-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6),
      ts: Date.now(), teamMode: true, teamSize: tA.size,
      format: tA.size + 'v' + tA.size,
      teamA: tA, teamB: tB,
      opts: {
        bestOf: opts.bestOf, surface: surf.id, surfaceName: surf.name,
        weather: weather.id, weatherName: weather.name, ropeType: ropeObj.id, ropeName: ropeObj.short, effMu: round2(surf.mu * weather.muMul),
        switchSides: !!opts.switchSides, timeLimit90: !!opts.timeLimit90
      },
      pulls,
      summary: {
        winner, winnerName: winner === 0 ? tA.name : tB.name, loserName: winner === 0 ? tB.name : tA.name,
        scores: [scoreA, scoreB], sweep: (scoreA === targetWins && scoreB === 0) || (scoreB === targetWins && scoreA === 0),
        method: lastPull.method, durationSec: round1(totalDur),
        peakA: round1(peakA), peakB: round1(peakB), totalFouls, anyDQ,
        totalWeightA: tA.totalWeight, totalWeightB: tB.totalWeight,
        weightClassA: tA.weightClass.name, weightClassB: tB.weightClass.name,
        freshnessA: Math.round(freshA), freshnessB: Math.round(freshB),
        pullSummaries: pulls.map((p) => ({ pullNum: p.pullNum, winner: p.winner, durationSec: p.durationSec, tag: p.pullTag, method: p.method })),
        surface: surf.id, surfaceName: surf.short, weather: weather.id, weatherName: weather.short,
        ropeType: ropeObj.id, ropeName: ropeObj.short,
        alignmentA: tA.alignment.pct, alignmentB: tB.alignment.pct,
        coachQualityA: tA.coachQuality, coachQualityB: tB.coachQuality,
        substitutions,
        finalMembersA: mStateA.map((m) => ({ id: m.prof.id, grip: Math.round(m.fat.grip), quads: Math.round(m.fat.quads), back: Math.round(m.fat.back), palmWear: Math.round(m.palm) })),
        finalMembersB: mStateB.map((m) => ({ id: m.prof.id, grip: Math.round(m.fat.grip), quads: Math.round(m.fat.quads), back: Math.round(m.fat.back), palmWear: Math.round(m.palm) })),
        timeLimit90: !!opts.timeLimit90, bestOf: opts.bestOf
      },
      teamMedical: [medListA, medListB],
      removedMembers: removedMembers.map((x) => ({ side: x.side, id: x.state.prof.id, grip: Math.round(x.state.fat.grip), quads: Math.round(x.state.fat.quads), back: Math.round(x.state.fat.back), palmWear: Math.round(x.state.palm) }))
    };
  }

  return {
    LIMITS, WEIGHT_CLASSES, SURFACES, WEATHERS, ROPE_TYPES, COACH_ORDERS, STYLES, TACTICS, CADENCES, FOUL_TYPES, WIN_DIST, TEAM_FORMATS,
    BOOTS, bootOf, bootLegal, bootFriction, footwearInspection, templeOf, careerAgeFactor, careerAgeLabel, runTrainingCamp,
    isProtectedName, weightClassOf, ropeModifiers, computeLineAlignment, twifLimitForTeam, recoverNightFatigue, preMatchMedicalCheck,
    classifyTeamWeight, autoBalanceTeams, generateSpareProfiles, summarizeTeam,
    normalize, assignStyle, anthro, simulateMatch, simulateTeamMatch, simulateLab
  };
});
