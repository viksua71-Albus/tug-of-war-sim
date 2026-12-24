/* Sogatira Sim 1v1 v1.0 — Retratos SVG procedurales para fichas y Face-Off. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.TFaces = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const SKINS = ['#fde4cf', '#f3cfa9', '#dda87d', '#b87d52', '#825132', '#52301d'];
  const HAIRS = ['#18181b', '#3f2718', '#78350f', '#b45309', '#52525b', '#d4d4d8'];
  function hash(str) {
    let h = 2166136261;
    const s = String(str || '');
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }
  function avatarSVG(fighter, corner) {
    const f = fighter || {};
    const h = hash(f.name || 'competidor');
    const skin = SKINS[Math.min(5, Math.max(0, Number(f.skin != null ? f.skin : 2)))];
    const hair = HAIRS[h % HAIRS.length];
    const shirt = corner === 0 ? '#dc2626' : corner === 1 ? '#0284c7' : '#334155';
    const isF = f.sex === 'F';
    const hairShape = isF
      ? '<path d="M18 46 Q20 12 44 12 Q68 12 70 46 Q68 62 62 66 L60 44 Q44 36 28 44 L26 66 Q20 62 18 46 Z" fill="' + hair + '"/>'
      : '<path d="M22 36 Q24 14 44 14 Q64 14 66 36 Q56 26 44 26 Q32 26 22 36 Z" fill="' + hair + '"/>';
    const beard = (!isF && (h % 3 === 0))
      ? '<path d="M28 46 Q44 64 60 46 Q56 58 44 58 Q32 58 28 46 Z" fill="' + hair + '" opacity="0.65"/>' : '';
    return '<svg viewBox="0 0 88 88" class="avatar-svg" aria-hidden="true">' +
      '<rect width="88" height="88" rx="14" fill="#0f172a"/>' +
      '<path d="M12 88 Q16 62 44 62 Q72 62 76 88 Z" fill="' + shirt + '"/>' +
      '<rect x="37" y="54" width="14" height="14" rx="5" fill="' + skin + '"/>' +
      '<ellipse cx="44" cy="40" rx="19" ry="22" fill="' + skin + '"/>' +
      hairShape +
      '<circle cx="37" cy="39" r="2.2" fill="#0f172a"/>' +
      '<circle cx="51" cy="39" r="2.2" fill="#0f172a"/>' +
      '<path d="M38 49 Q44 52 50 49" fill="none" stroke="#7f1d1d" stroke-width="2" stroke-linecap="round"/>' +
      beard + '</svg>';
  }
  return { avatarSVG };
});