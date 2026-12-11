/**
 * GradGuard AI Welcome Sound
 * A warm D major 9 acoustic swell layered with an energetic tech startup chord,
 * synthesised entirely via the Web Audio API — no external files required.
 */

export function playWelcomeSound(): void {
  if (typeof window === "undefined") return;
  try {
    const ctx = new (window.AudioContext || (window as any).webkitAudioContext)();

    const master = ctx.createGain();
    master.gain.setValueAtTime(0, ctx.currentTime);
    master.gain.linearRampToValueAtTime(0.18, ctx.currentTime + 0.08);
    master.gain.linearRampToValueAtTime(0.14, ctx.currentTime + 1.2);
    master.gain.linearRampToValueAtTime(0, ctx.currentTime + 2.4);
    master.connect(ctx.destination);

    // D major 9 chord: D3 F#3 A3 C#4 E4
    const freqs = [146.83, 185.0, 220.0, 277.18, 329.63];
    const delays = [0, 0.06, 0.12, 0.18, 0.26];

    freqs.forEach((freq, i) => {
      // Sine oscillator for warm tone
      const osc = ctx.createOscillator();
      osc.type = "sine";
      osc.frequency.value = freq;

      // Triangle layer for body
      const osc2 = ctx.createOscillator();
      osc2.type = "triangle";
      osc2.frequency.value = freq * 2;

      const g = ctx.createGain();
      g.gain.setValueAtTime(0, ctx.currentTime + delays[i]);
      g.gain.linearRampToValueAtTime(0.9, ctx.currentTime + delays[i] + 0.12);
      g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 2.2);

      osc.connect(g);
      osc2.connect(g);
      g.connect(master);

      osc.start(ctx.currentTime + delays[i]);
      osc.stop(ctx.currentTime + 2.4);
      osc2.start(ctx.currentTime + delays[i]);
      osc2.stop(ctx.currentTime + 2.4);
    });

    // Tech startup chord: quick bright stab at 0.3s — E5 B5
    const techFreqs = [659.25, 987.77];
    techFreqs.forEach((freq) => {
      const osc = ctx.createOscillator();
      osc.type = "square";
      osc.frequency.value = freq;

      const g = ctx.createGain();
      g.gain.setValueAtTime(0, ctx.currentTime + 0.3);
      g.gain.linearRampToValueAtTime(0.07, ctx.currentTime + 0.34);
      g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.9);
      osc.connect(g);
      g.connect(master);
      osc.start(ctx.currentTime + 0.3);
      osc.stop(ctx.currentTime + 1.0);
    });

    // Auto-close context after sound finishes
    setTimeout(() => ctx.close(), 2800);
  } catch {
    // Audio not supported — silently ignore
  }
}
