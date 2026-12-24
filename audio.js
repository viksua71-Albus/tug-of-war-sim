/* Sogatira Sim 1v1 v1.2 — Audio Web Audio sutil y locutor en español solo de salida (sin micrófono). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.TAudio = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  let ctx = null, sfxOn = true, voiceOn = false;
  function ensure() {
    if (!sfxOn) return null;
    if (!ctx && typeof window !== 'undefined') {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) ctx = new AC();
    }
    if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => {});
    return ctx;
  }
  function tone(freq, dur, type, vol, freqEnd) {
    const c = ensure();
    if (!c) return;
    try {
      const osc = c.createOscillator(), g = c.createGain();
      osc.type = type || 'sine';
      osc.frequency.setValueAtTime(freq, c.currentTime);
      if (freqEnd) osc.frequency.exponentialRampToValueAtTime(freqEnd, c.currentTime + dur);
      g.gain.setValueAtTime(0.0001, c.currentTime);
      g.gain.linearRampToValueAtTime(vol || 0.08, c.currentTime + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + dur);
      osc.connect(g); g.connect(c.destination); osc.start(); osc.stop(c.currentTime + dur + 0.02);
    } catch (_) {}
  }
  function playWhistle() { tone(2650, 0.24, 'sine', 0.07, 2780); setTimeout(() => tone(2720, 0.32, 'sine', 0.08, 2560), 260); }
  function playRopeCreak() { tone(145, 0.14, 'triangle', 0.04, 108); }
  function playRopeSlip() { tone(880, 0.18, 'sawtooth', 0.05, 240); }
  function playReviewBeep() { tone(660, 0.12, 'sine', 0.05); setTimeout(() => tone(880, 0.16, 'sine', 0.05), 140); }
  function playFoul() { tone(320, 0.18, 'sawtooth', 0.06, 210); setTimeout(() => tone(220, 0.22, 'sawtooth', 0.06, 170), 190); }
  function playWin() { tone(523.25, 0.16, 'triangle', 0.08); setTimeout(() => tone(659.25, 0.16, 'triangle', 0.08), 140); setTimeout(() => tone(783.99, 0.38, 'triangle', 0.09), 280); }
  function speak(text) {
    if (!voiceOn || typeof window === 'undefined' || !window.speechSynthesis) return;
    try { window.speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(String(text || '')); u.lang = 'es-ES'; u.rate = 1.05; window.speechSynthesis.speak(u); } catch (_) {}
  }
  return {
    setSfx: (v) => { sfxOn = !!v; }, isSfx: () => sfxOn,
    setVoice: (v) => { voiceOn = !!v; if (!voiceOn && typeof window !== 'undefined' && window.speechSynthesis) window.speechSynthesis.cancel(); },
    isVoice: () => voiceOn, playWhistle, playRopeCreak, playRopeSlip, playReviewBeep, playFoul, playWin, speak
  };
});