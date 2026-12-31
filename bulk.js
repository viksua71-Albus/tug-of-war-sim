/* Sogatira Sim 1v1 v1.0 — Carga masiva en 1 clic.
   Soporta formato web copiado ('1. Ismael Pons Ferrer · 39 años · 25,5 P · 1,81 m · 84 kg'),
   CSV, tabuladores y punto y coma. Sexo opcional (masculino por defecto). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./engine.js'));
  else root.TBulk = factory(root.TEngine);
})(typeof self !== 'undefined' ? self : this, function (ENG) {
  'use strict';

  const DEF = { age: 29, bodyFat: 17, grip: 6, legs: 6, back: 6, exp: 3, skin: 2 };
  const SKINS = ['muy clara', 'clara', 'media', 'morena', 'oscura', 'muy oscura'];
  const strip = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  const HEAD_WORDS = new Set(['nombre', 'name', 'sexo', 'sex', 'genero', 'altura', 'estatura', 'height', 'peso', 'weight']);

  function sexOf(v) {
    const s = strip(v);
    if (!s) return null;
    if (s === 'm' || s === 'h' || s === 'masc' || s === 'masculino' || s === 'hombre' || s === 'male') return 'M';
    if (s === 'f' || s === 'w' || s === 'fem' || s === 'femenino' || s === 'mujer' || s === 'female') return 'F';
    return null;
  }

  function num(v) {
    let s = strip(v).replace(/\s+/g, '');
    s = s.replace(/(cm|mts?|m|kgs?|kilos?|lbs?|anos?|a|%)\.?$/, '');
    if (!/^-?\d+([.,]\d+)?$/.test(s)) return NaN;
    return parseFloat(s.replace(',', '.'));
  }

  const unitOf = (v) => { const m = strip(v).replace(/\s+/g, '').match(/(cm|mts?|m|kgs?|kilos?|lbs?)\.?$/); return m ? m[1] : ''; };
  function heightOf(v) {
    let h = num(v); if (!isFinite(h)) return NaN;
    const u = unitOf(v);
    if (u.startsWith('m') && h < 3) h *= 100;
    else if (!u && h > 0 && h <= 2.5) h *= 100;
    return Math.round(h * 10) / 10;
  }
  function weightOf(v) {
    let w = num(v); if (!isFinite(w)) return NaN;
    if (unitOf(v).startsWith('lb')) w *= 0.45359237;
    return Math.round(w * 10) / 10;
  }
  function skinOf(v) {
    const s = strip(v);
    const i = SKINS.indexOf(s); if (i >= 0) return i;
    const n = num(v); if (isFinite(n) && Number.isInteger(n)) { if (n >= 1 && n <= 6) return n - 1; if (n === 0) return 0; }
    return null;
  }
  function split(line, d) {
    const out = []; let cur = '', q = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') { q = !q; continue; }
      if (ch === d && !q) { out.push(cur.trim()); cur = ''; continue; }
      cur += ch;
    }
    out.push(cur.trim());
    return out;
  }
  function delim(line) {
    if (line.includes('\t')) return '\t';
    if (line.includes(';')) return ';';
    return ',';
  }
  const isHeader = (cells) => cells.slice(0, 4).filter((c) => HEAD_WORDS.has(strip(c))).length >= 2;

  // Formato web copiado: '1. Ismael Pons Ferrer · 39 años · 25,5 P · 1,81 m · 84 kg'
  function parseBulletLine(line, defSex) {
    if (!/[·•|]/.test(line)) return null;
    const parts = line.split(/[·•|]/).map((s) => s.trim()).filter(Boolean);
    if (parts.length < 3) return null;
    const d = { sex: defSex === 'F' ? 'F' : 'M' };
    const errs = [];
    // Primer segmento: nombre (quitando prefijo numérico '1. ' o '12) ')
    d.name = parts[0].replace(/^\d+\s*[\.)\-:]\s*/, '').trim();
    if (!d.name) errs.push('falta el nombre');
    for (let i = 1; i < parts.length; i++) {
      const seg = parts[i], st = strip(seg);
      const sx = sexOf(seg);
      if (sx) { d.sex = sx; continue; }
      if (/anos?\b/.test(st)) { const a = num(seg); if (isFinite(a)) d.age = Math.round(a); continue; }
      if (/\b(kg|kilos?|lbs?)\b/.test(st)) { const w = weightOf(seg); if (isFinite(w)) d.weight = w; continue; }
      if (/\b(cm|mts?|m)\b/.test(st)) { const h = heightOf(seg); if (isFinite(h)) d.height = h; continue; }
      if (/%/.test(seg)) { const bf = num(seg); if (isFinite(bf)) d.bodyFat = bf; continue; }
      // IMC / puntuación tipo '25,5 P' o '24,9 M' -> derivar % grasa aproximado si no viene explícito
      const imcM = st.match(/^(\d+[.,]\d+)\s*[a-z]?$/);
      if (imcM && d.bodyFat == null) {
        const imc = parseFloat(imcM[1].replace(',', '.'));
        if (imc >= 16 && imc <= 42) d.bodyFat = Math.round(Math.min(36, Math.max(9, (imc - 15) * 1.45)) * 10) / 10;
      }
    }
    if (!isFinite(d.height)) errs.push('falta estatura');
    if (!isFinite(d.weight)) errs.push('falta peso');
    if (errs.length) return { error: errs.join('; ') };
    return { data: ENG.normalize(Object.assign({}, DEF, d)) };
  }

  function parseCSVLine(cells, opts) {
    const defSex = opts && opts.defSex === 'F' ? 'F' : 'M';
    const c = cells.slice();
    while (c.length && c[c.length - 1] === '') c.pop();
    const d = { sex: defSex };
    const errs = [];
    if (c.length >= 4 && sexOf(c[1])) { d.sex = sexOf(c.splice(1, 1)[0]); }
    if (c.length < 3) return { error: 'faltan columnas (mínimo Nombre, Altura, Peso)' };
    d.name = c[0].replace(/^\d+\s*[\.)\-:]\s*/, '').trim();
    if (!d.name) errs.push('falta el nombre');
    d.height = heightOf(c[1]); if (!isFinite(d.height)) errs.push('altura no válida');
    d.weight = weightOf(c[2]); if (!isFinite(d.weight)) errs.push('peso no válido');
    ['age', 'bodyFat', 'grip', 'legs', 'back', 'exp'].forEach((k, idx) => {
      const val = c[3 + idx];
      if (val != null && val !== '') { const n = num(val); if (isFinite(n)) d[k] = n; }
    });
    if (c[9]) { const sk = skinOf(c[9]); if (sk != null) d.skin = sk; }
    if (errs.length) return { error: errs.join('; ') };
    return { data: ENG.normalize(Object.assign({}, DEF, d)) };
  }

  /* ===== Analizador tolerante: reconoce cada campo por su contenido ===== */
  const T_HEADERS = {
    name: ['nombre','name','nombre completo','competidor','competidora','atleta','participante','jugador','luchador','nombre y apellidos','full name'],
    height: ['altura','estatura','height','talla','altura (cm)','altura(cm)','altura (m)','altura cm','altura m'],
    weight: ['peso','weight','peso (kg)','peso(kg)','peso kg'],
    age: ['edad','age','edad (anos)','anos'],
    sex: ['sexo','sex','genero','gender'],
    index: ['#','n','n.','no','nº','n°','num','numero','pos','pos.','posicion','indice','id','ranking','rank','orden'],
    code: ['imc','bmi','indice imc','puntuacion','codigo'],
    bodyFat: ['grasa','grasa corporal','bodyfat','body fat','grasa (%)','grasa %'],
    grip: ['agarre','grip'], tendon: ['tendon','tendones'], exp: ['experiencia','exp','experience'],
    dom: ['brazo','mano','dominante','brazo dominante','mano dominante','dom'],
    skin: ['piel','skin','tono de piel'],
    hand: ['fuerza'], chin: ['menton','chin'], legs: ['piernas','legs'], back: ['espalda','back']
  };
  function tHeaderKey(c) {
    const s = strip(c || '').replace(/_/g, ' ');
    for (const k of Object.keys(T_HEADERS)) if (T_HEADERS[k].includes(s)) return k;
    return null;
  }
  function tSex(c) {
    const s = strip(c).replace(/^(sexo|sex|genero|gender)\s*[:=]\s*/, '');
    if (['m','masculino','hombre','h','male','varon','chico','♂'].includes(s)) return 'M';
    if (['f','femenino','mujer','female','chica','♀'].includes(s)) return 'F';
    return null;
  }
  function tDom(c) {
    const s = strip(c).replace(/^(brazo|mano)( dominante)?\s*[:=]\s*/, '');
    if (['d','derecha','derecho','diestro','diestra','r','right'].includes(s)) return 'D';
    if (['i','izquierda','izquierdo','zurdo','zurda','l','left'].includes(s)) return 'I';
    if (['ambidiestro','ambidiestra','ambidextrous'].includes(s)) return 'A';
    return null;
  }
  const tNum = (s) => parseFloat(String(s).replace(',', '.'));
  const tRound = (n) => Math.round(n * 10) / 10;
  const T_UNIT = String.raw`(?:cm|centimetros|centímetros|mts?|metros?|m|kgs?|kilos?|kilogramos?|lbs?|libras?|años?|anos?|years?|yrs?|%|p|d)`;
  function tSplit(line, d) {
    const out = []; let cur = '', q = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (q) {
        if (ch === '"') { if (line[i + 1] === '"') { cur += '"'; i++; } else q = false; }
        else cur += ch;
      } else if (ch === '"' && !cur.trim()) q = true;
      else if (d === 'free' ? /[·•|]/.test(ch) : ch === d) { out.push(cur.trim()); cur = ''; }
      else cur += ch;
    }
    out.push(cur.trim());
    return out;
  }

  function tProtect(s) {
    const save = (a, b) => a + '\u0001' + b;
    // Columnas separadas por «, »: una coma pegada entre cifras es decimal.
    if (/,\s+[^,\s]/.test(s)) return s.replace(/(\d),(\d)/g, (all, a, b) => save(a, b));
    // Altura en metros: 1,81 m.
    s = s.replace(/(^|,)(\s*)([12]),(\d{1,2})(?=\s*(?:m|mt|mts|metros)(?=\s*(?:,|$)))/gi,
      (all, pre, ws, a, b) => pre + ws + save(a, b));
    // Campo web: 25,5 P / 24,9 M / 24,4 D.
    s = s.replace(/(^|,)(\s*)(\d{1,2}),(\d{1,2})(?=\s*[PMD](?=\s*(?:,|$)))/gi,
      (all, pre, ws, a, b) => pre + ws + save(a, b));
    // Peso, centímetros y porcentajes decimales.
    s = s.replace(/(^|,)(\s*)(\d{1,3}),(\d{1,2})(?=\s*(?:kg|kgs|kilos?|lbs?|cm|%)(?=\s*(?:,|$)))/gi,
      (all, pre, ws, a, b) => {
        // 39,84 kg son dos columnas; 84,5 kg es un decimal.
        return b.length === 2 && Number(a) >= 10 && Number(b) >= 30 ? all : pre + ws + save(a, b);
      });
    // Decimales sin unidad: 1,81 (metros) y 25,5.
    s = s.replace(/(^|,)(\s*)([12]),(\d{2})(?=\s*(?:,|$))/g, (all, pre, ws, a, b) => {
      const v = Number(a + '.' + b);
      return v >= 1.40 && v <= 2.5 ? pre + ws + save(a, b) : all;
    });
    s = s.replace(/(^|,)(\s*)(\d{2,3}),(\d)(?=\s*(?:,|$))/g,
      (all, pre, ws, a, b) => pre + ws + save(a, b));
    return s;
  }

  function tExpand(input) {
    const out = [];
    const whole = new RegExp('^-?\\d+(?:[.,]\\d+)?(?:\\s*' + T_UNIT + ')?$', 'iu');
    const measure = new RegExp('(?<![\\p{L}\\d.,])\\d+(?:[.,]\\d+)?(?:\\s*' + T_UNIT + '(?![\\p{L}]))?', 'giu');
    input.forEach((cell, idx) => {
      let c = String(cell || '').replace(/^\s*"([\s\S]*)"\s*$/, '$1').trim();
      if (!c) { out.push(''); return; }
      if (idx === 0 || (idx === 1 && input.length > 1 && !input[0])) {
        const lead = c.match(/^(?:#\s*\d+|\(\d+\)|\d+\s*[.)º°:-]|\d+\s+)\s*(?=[\p{L}])/u);
        if (lead && !whole.test(c)) c = c.slice(lead[0].length).trim();
      }
      if (whole.test(c) || /^\s*[\p{L} ]+\s*[:=]\s*.+$/u.test(c)) { out.push(c); return; }
      const matches = [...c.matchAll(measure)].filter((m) => m[0].trim());
      if (!matches.length) { out.push(c); return; }
      let last = 0;
      const addText = (txt) => {
        txt.split(/\s+[—–-]\s+|[—–]/).map((x) => x.replace(/^[\s,;:()\[\]-]+|[\s,;:()\[\]-]+$/g, '').trim()).filter(Boolean).forEach((x) => out.push(x));
      };
      for (const m of matches) {
        addText(c.slice(last, m.index));
        out.push(m[0].trim());
        last = m.index + m[0].length;
      }
      addText(c.slice(last));
    });
    return out;
  }

  function tTokenize(raw) {
    let line = String(raw || '').replace(/^\uFEFF/, '').replace(/\u00a0/g, ' ').trim();
    const unq = line.replace(/"[^"]*"/g, '');
    let d = '';
    if (unq.includes('\t')) d = '\t';
    else if (unq.includes(';')) d = ';';
    else if (/[·•]/.test(unq)) d = 'free';
    else if (unq.includes('|')) d = 'free';
    else if (unq.includes(',')) {
        const remaining = tProtect(unq).replace(/\d+,\d+(?=\s*(?:m|mt|mts|cm|p|d|kg|kgs|kilos?|lbs?|%)(?:\s|$))/gi, '');
        if (remaining.includes(',')) d = ',';
      }
    let cells;
    if (d === ',') {
      // Una coma decimal es la única coma: conservar el número completo.
      line = line.split(/("[^"]*")/g).map((part, i) => i % 2 ? part : tProtect(part)).join('');
      cells = tSplit(line, ',').map((c) => c.replace(/\u0001/g, ','));
    } else if (d) cells = tSplit(line, d);
    else cells = [line];

    // Texto libre con comas en un único bloque: dividir medidas adicionales mezcladas.
    if (d && d !== ',' ) {
      cells = cells.flatMap((c) => {
        if (c.includes(',') && /\d/.test(c) && !/^\s*\d+,\d+(?:\s*\S+)?\s*$/.test(c) &&
            c.split(',').some((x) => /^\s*\d+(?:[.,]\d+)?(?:\s*[^\d\s,]+)?\s*$/.test(x))) {
          return tSplit(tProtect(c), ',').map((x) => x.replace(/\u0001/g, ','));
        }
        return [c];
      });
    }
    return { cells: tExpand(cells), original: cells, d: d || 'libre' };
  }

  function tMeasure(c) {
    const m = String(c).trim().match(/^(-?\d+(?:[.,]\d+)?)\s*(.*)$/);
    if (!m) return null;
    const v = tNum(m[1]), original = m[2].trim(), u = strip(original);
    let type = '';
    if (!u) type = 'bare';
    else if (['cm','centimetros','centimetro'].includes(u)) type = 'cm';
    else if (u === 'p' || u === 'd') type = 'code';
    else if (original === 'M' && v >= 10) type = 'code';
    else if (['m','mt','mts','metro','metros'].includes(u)) type = 'm';
    else if (['kg','kgs','kilo','kilos','kilogramo','kilogramos'].includes(u)) type = 'kg';
    else if (['lb','lbs','libra','libras'].includes(u)) type = 'lb';
    else if (/^(anos?|years?|yrs?)$/.test(u)) type = 'age';
    else if (u === '%') type = 'pct';
    else return null;
    return { v, type, decimal: /[.,]/.test(m[1]) };
  }

  function tolerantParse(raw, cfg, opts) {
    opts = opts || {};
    const tok = Array.isArray(raw) ? { cells: raw.slice(), d: ',' } : tTokenize(raw);
    const L = cfg.limits;
    let cells = tok.cells.map((c, i) => ({ text: String(c == null ? '' : c).trim(), i }));
    let header = opts.header || null;
    const firstText = cells.length ? cells[0].text : '';
    if (header && cells.length === header.length + 1 && /^(?:#\s*\d+|\d+\s*[.)º°]?)$/.test(firstText)) {
      cells.shift();
      cells = cells.map((c, i) => ({ text: c.text, i }));
    }
    const inRange = (k, v) => isFinite(v) && v >= L[k][0] && v <= L[k][1];
    const d = {}, warnings = [], errs = [];
    const first = cells.findIndex((c) => c.text !== '');
    if (first >= 0) {
      const c = cells[first];
      const hk = header ? header[c.i] : null;
      const marked = /^(?:#\s*\d+|\(\d+\)|\d+\s*[.)º°]|n[º°]\s*\d+)$/i.test(c.text);
      if (marked || hk === 'index') c.text = '';
      else if (/^\d+$/.test(c.text) && !hk) {
        const next = cells.slice(first + 1).find((x) => x.text !== '');
        const n = Number(c.text);
        if (next && /\p{L}/u.test(next.text) && !tMeasure(next.text)) c.text = '';
        else if (next && (n < 10 || cells.slice(first + 1).some((x) => x.text && /\p{L}{2}/u.test(x.text) && !tMeasure(x.text) && !tSex(x.text)))) {
          // Índice antes del nombre aunque haya datos intermedios; conservar una altura inicial plausible.
          if (!(n >= 100 && n <= L.height[1])) c.text = '';
        }
      }
    }

    // La plantilla puede no declarar la columna opcional de sexo.
    if (header && cells.length === header.length + 1 && !header.includes('sex')) {
      const si = cells.findIndex((c) => c.text && tSex(c.text));
      if (si >= 0) {
        header = header.slice();
        header.splice(si, 0, 'sex');
      }
    }

    // Plantilla completa sin cabecera: Nombre;Altura;Peso;Edad;Grasa;...;Piel.
    if (!header) {
      const active = cells.filter((c) => c.text !== '');
      const ni = cells.findIndex((c) => c.text && /\p{L}/u.test(c.text));
      if (ni >= 0 && cells.length - ni >= 5) {
        const seq = cells.slice(ni + 1);
        const sexSkipped = seq[0] && tSex(seq[0].text) ? 1 : 0;
        const rest = seq.slice(sexSkipped);
        const h = rest[0] && tMeasure(rest[0].text), w = rest[1] && tMeasure(rest[1].text);
        const hasCode = active.some((c) => { const m = tMeasure(c.text); return m && m.type === 'code'; });
        if (!hasCode && h && w && ['bare','m','cm'].includes(h.type) && ['bare','kg','lb'].includes(w.type) &&
            (h.type !== 'bare' || h.v >= 100 || h.v <= 2.5) && active.length >= 5) {
          header = cells.map(() => null);
          header[ni] = 'name';
          if (sexSkipped) header[ni + 1] = 'sex';
          cfg.legacy.forEach((k, j) => { const pos = ni + 1 + sexSkipped + j; if (pos < header.length) header[pos] = k; });
          if (cfg.legacySkin != null) {
            const pos = ni + 1 + sexSkipped + cfg.legacySkin;
            if (pos < header.length) header[pos] = 'skin';
          }
        }
      }
    }

    let name = '', sex = null, code = null;
    const assigned = new Set();
    const set = (k, v, c) => {
      if (d[k] != null) return false;
      d[k] = v;
      if (c) assigned.add(c);
      return true;
    };
    const heightVal = (m) => m.type === 'm' || (m.type === 'bare' && m.v > 0 && m.v <= 2.5) ? tRound(m.v * 100) : tRound(m.v);
    const weightVal = (m) => tRound(m.type === 'lb' ? m.v * 0.45359237 : m.v);

    const textCells = cells.filter((c) => c.text && /\p{L}/u.test(c.text) && !tMeasure(c.text));
    for (const c of textCells) {
      let t = c.text;
      const labeled = t.match(/^([\p{L} ]+?)\s*[:=]\s*(.+)$/u);
      if (labeled && tHeaderKey(labeled[1]) && tHeaderKey(labeled[1]) !== 'name') continue;
      if (labeled && tHeaderKey(labeled[1]) === 'name') { name = labeled[2].trim(); assigned.add(c); break; }
      if (header && header[c.i] && header[c.i] !== 'name') continue;
      if (tSex(t)) continue;
      const s = strip(t);
      const otherNames = textCells.filter((x) => x !== c && !tSex(x.text) && !(header && header[x.i] && header[x.i] !== 'name'));
      if (tDom(t) && (t.length === 1 || otherNames.some((x) => !tDom(x.text)))) continue;
      if (SKINS.includes(s) && otherNames.some((x) => x.i < c.i)) continue;
      if (/^\d/.test(t)) continue;
      t = t.replace(/^[\s\-–—•·*#]+|[\s,;:\-–—•·|]+$/g, '').trim();
      if (t) { name = t; assigned.add(c); break; }
    }
    d.name = name.slice(0, 200);

    cells.forEach((c) => {
      if (assigned.has(c) || !c.text) return;
      const lab = c.text.match(/^([\p{L} ]+?)\s*[:=]\s*(.+)$/u);
      if (!lab) return;
      const k = tHeaderKey(lab[1]);
      if (!k) return;
      c.hint = k; c.text = lab[2].trim();
    });
    const hintOf = (c) => c.hint || (header ? header[c.i] : null) || null;

    for (const c of cells) {
      if (assigned.has(c) || !c.text || /^[-–—?]+$/.test(c.text) || /^(n\/a|null|sin datos)$/i.test(c.text)) { assigned.add(c); continue; }
      const hint = hintOf(c);
      const m = tMeasure(c.text);
      if (m) {
        if (m.type === 'code' || (hint === 'code' && m.type === 'bare')) {
          if (!code) code = { v: m.v, c };
          assigned.add(c); continue;
        }
        if (m.type === 'cm' || m.type === 'm') {
          if (!(inRange('height', heightVal(m)) && set('height', heightVal(m), c))) warnings.push('altura «' + c.text + '» no válida o repetida');
          assigned.add(c); continue;
        }
        if (m.type === 'kg' || m.type === 'lb') {
          if (!(inRange('weight', weightVal(m)) && set('weight', weightVal(m), c))) warnings.push('peso «' + c.text + '» no válido o repetido');
          assigned.add(c); continue;
        }
        if (m.type === 'age') {
          if (m.v >= 10 && m.v <= 90) set('age', Math.round(m.v), c);
          else warnings.push('edad «' + c.text + '» no válida');
          assigned.add(c); continue;
        }
        if (m.type === 'pct') { set('bodyFat', m.v, c); assigned.add(c); continue; }
        continue;
      }
      const sx = tSex(c.text);
      if (sx && (hint === 'sex' || hint !== 'dom')) {
        if (!sex) sex = sx;
        assigned.add(c); continue;
      }
      const dm = tDom(c.text);
      if (dm && cfg.dom !== false) { set('dom', dm, c); assigned.add(c); continue; }
      const si = SKINS.indexOf(strip(c.text));
      if (si >= 0) { set('skin', si, c); assigned.add(c); continue; }
      warnings.push('dato no reconocido «' + c.text + '»');
      assigned.add(c);
    }

    for (const c of cells) {
      if (assigned.has(c) || !c.text) continue;
      const k = hintOf(c), m = tMeasure(c.text);
      if (!k || !m) continue;
      if (k === 'index') assigned.add(c);
      else if (k === 'height') {
        const v = heightVal(m);
        if (inRange('height', v)) set('height', v, c);
      } else if (k === 'weight') {
        const v = weightVal(m);
        if (inRange('weight', v)) set('weight', v, c);
      } else if (k === 'age') {
        if (m.v >= 10 && m.v <= 90) set('age', Math.round(m.v), c);
      } else if (k === 'skin') {
        if (Number.isInteger(m.v) && m.v >= 0 && m.v <= 6) set('skin', m.v === 0 ? 0 : m.v - 1, c);
      } else if (cfg.extras.includes(k)) set(k, m.v, c);
    }

    const bare = cells.filter((c) => !assigned.has(c) && c.text && tMeasure(c.text));
    bare.forEach((c) => { c.v = tMeasure(c.text).v; });

    if (d.height == null) {
      let candidates = bare.filter((c) => !assigned.has(c) && c.v >= 1.2 && c.v <= 2.5 && !Number.isInteger(c.v));
      if (!candidates.length) candidates = bare.filter((c) => !assigned.has(c) && inRange('height', c.v));
      const typical = candidates.filter((c) => c.v <= 2.5 || c.v >= 140);
      if (typical.length) candidates = typical;
      if (candidates.length) set('height', heightVal(tMeasure(candidates[0].text)), candidates[0]);
    }

    const heightCell = d.height == null ? null : cells.find((c) => {
      if (!assigned.has(c)) return false;
      const m = tMeasure(c.text);
      return m && (m.type === 'm' || m.type === 'cm' || (m.type === 'bare' && heightVal(m) === d.height));
    });

    let rest = bare.filter((c) => !assigned.has(c));
    if (d.weight == null && rest.length) {
      const wc = rest.filter((c) => inRange('weight', c.v));
      if (wc.length) {
        const score = (c) => {
          let s = 0;
          if (c.v > 90) s += 20;
          if (code && d.height != null) {
            const expected = code.v * Math.pow(d.height / 100, 2);
            s += 12 - Math.min(12, Math.abs(expected - c.v) / 3);
          }
          if (code) s += c.i > code.c.i ? 5 : -5;
          else if (heightCell && c.i < heightCell.i && Number.isInteger(c.v) && c.v >= 10 && c.v <= 90) s -= 4;
          if (!Number.isInteger(c.v)) s += 1;
          return s;
        };
        let chosen = wc.slice().sort((a, b) => score(b) - score(a))[0];
        if (wc.length === 1 && d.age == null) {
          const c = wc[0];
          if (Number.isInteger(c.v) && c.v >= 10 && c.v <= 90 &&
              (code && c.i < code.c.i)) chosen = null;
        }
        if (chosen) set('weight', tRound(chosen.v), chosen);
      }
    }
    rest = bare.filter((c) => !assigned.has(c));
    if (d.age == null) {
      const c = rest.find((x) => Number.isInteger(x.v) && x.v >= 10 && x.v <= 90);
      if (c) set('age', c.v, c);
    }

    if (code && cfg.codeToFat && d.bodyFat == null && code.v >= 16 && code.v <= 42) {
      d.bodyFat = Math.round(Math.min(36, Math.max(9, (code.v - 15) * 1.45)) * 10) / 10;
    }
    d.sex = sex || (opts.defSex === 'F' ? 'F' : 'M');

    if ((d.height == null) !== (d.weight == null)) {
      const bmi = code && code.v >= 16 && code.v <= 42 ? code.v : 24;
      if (d.height == null) {
        d.height = tRound(Math.min(L.height[1], Math.max(L.height[0], Math.sqrt(d.weight / bmi) * 100)));
        warnings.push('falta la altura; estimada en ' + d.height + ' cm');
      } else {
        d.weight = tRound(Math.min(L.weight[1], Math.max(L.weight[0], bmi * Math.pow(d.height / 100, 2))));
        warnings.push('falta el peso; estimado en ' + d.weight + ' kg');
      }
    }

    if (!d.name) errs.push('falta el nombre');
    if (d.height == null || d.weight == null) errs.push('no se encuentra la altura ni el peso, o no se pueden deducir');

    if (d.age == null) {
      d.age = cfg.def.age;
      warnings.push('sin edad; se usan ' + cfg.def.age + ' años');
    } else if (L.age && (d.age < L.age[0] || d.age > L.age[1])) {
      const adjusted = Math.min(L.age[1], Math.max(L.age[0], d.age));
      warnings.push('edad ' + d.age + ' ajustada a ' + adjusted + ' años');
      d.age = adjusted;
    }
    for (const c of bare.filter((x) => !assigned.has(x))) warnings.push('dato no reconocido «' + c.text + '»');
    return { d, errs, warnings, sexGiven: !!sex, full: Object.keys(d).some((k) => cfg.extras.includes(k)) };
  }

  function tHeaderOf(raw) {
    const { cells } = tTokenize(raw);
    const keys = cells.map(tHeaderKey);
    const known = keys.filter((k) => k && k !== 'index').length;
    if (known >= 2) return keys;
    return null;
  }

  function tolerantAll(text, cfg, opts) {
    opts = opts || {};
    const lines = String(text || '').replace(/^\uFEFF/, '').split(/\r\n|\n|\r/);
    const out = []; let header = null, hasHeader = false;
    const delims = new Set();
    lines.forEach((raw, i) => {
      const s = raw.trim();
      if (!s) return;
      const h = tHeaderOf(s);
      if (h) { header = h; hasHeader = true; return; }
      if (s.startsWith('#') && !/^#\s*\d/.test(s)) return;
      if (/^\|?\s*[:\-]+\s*(\|\s*[:\-]+\s*)+\|?$/.test(s)) return;
      const tok = tTokenize(s);
      delims.add(tok.d);
      out.push({ line: i + 1, text: raw, ...tolerantParse(s, cfg, { defSex: opts.defSex, header }) });
    });
    const names = { '\t': 'tabulador', ';': 'punto y coma', ',': 'coma', free: '· / |', libre: 'texto libre' };
    return { out, header: hasHeader, delims: [...delims].map((d) => names[d] || d) };
  }
  /* ===== Fin del analizador tolerante ===== */
  const T_CFG = { limits: ENG.LIMITS, def: DEF, legacy: ['height','weight','age','bodyFat','grip','legs','back','exp'], legacySkin: 8, extras: ['bodyFat','grip','legs','back','exp'], codeToFat: true };
  function parseBulk(text, opts) {
    const all = tolerantAll(text, T_CFG, opts || {});
    const ok = [], errors = [], warnings = [];
    all.out.forEach((p) => {
      if (p.errs.length) { errors.push({ line: p.line, raw: p.text, error: p.errs.join('; ') }); return; }
      ok.push(ENG.normalize(Object.assign({}, DEF, p.d)));
      if (p.warnings.length) warnings.push({ line: p.line, name: p.d.name, warning: p.warnings.join('; ') });
    });
    return { ok, errors, warnings, header: all.header, delims: all.delims };
  }

  return { parseBulk };
});