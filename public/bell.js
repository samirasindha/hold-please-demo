// The front desk bell, made from scratch in the browser, so there's no sound file.
// A bell is a few pure tones at once that fade at different speeds.
let ctx;
export function ding(loud = 0.35) {
  try {
    const Audio = window.AudioContext || window.webkitAudioContext;
    ctx ??= new Audio();
    ctx.resume?.();
    const at = ctx.currentTime + 0.01, out = ctx.createGain();
    out.gain.value = loud; out.connect(ctx.destination);
    for (const [hz, volume, fade] of [[2093, 0.5, 1.6], [4200, 0.25, 0.9], [5650, 0.14, 0.5], [8380, 0.07, 0.25]]) {
      const tone = ctx.createOscillator(), g = ctx.createGain();
      tone.frequency.value = hz;
      g.gain.setValueAtTime(0.0001, at);
      g.gain.exponentialRampToValueAtTime(volume, at + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0001, at + fade);
      tone.connect(g).connect(out); tone.start(at); tone.stop(at + fade + 0.05);
    }
  } catch { /* no sound on this device */ }
}
// Phones only allow sound after a tap, so get ready on the first one.
export function wake() { try { ctx ??= new (window.AudioContext || window.webkitAudioContext)(); ctx.resume?.(); } catch { /* no sound */ } }
