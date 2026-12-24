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

  function parseBulk(text, opts) {
    const lines = String(text || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    const ok = [], errors = [];
    const defSex = opts && opts.defSex === 'F' ? 'F' : 'M';
    lines.forEach((line, idx) => {
      const b = parseBulletLine(line, defSex);
      if (b) {
        if (b.error) errors.push({ line: idx + 1, raw: line, error: b.error });
        else ok.push(b.data);
        return;
      }
      const cells = split(line, delim(line));
      if (idx === 0 && isHeader(cells)) return;
      const r = parseCSVLine(cells, { defSex });
      if (r.error) errors.push({ line: idx + 1, raw: line, error: r.error });
      else ok.push(r.data);
    });
    return { ok, errors };
  }

  return { parseBulk };
});