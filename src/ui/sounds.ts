// Short sounds made with Web Audio, so there are no files to load.
// Sounds only reward, never punish, and stay soft and rare: there is no sound for a wrong key.
// Under the Sounds setting: Fixed!, a new item mastered, a level up, and a chime when a round or
// test ends. Under the Key clicks setting (off by default): a quiet tick on each right key.

export type SoundId = 'fixed' | 'mastered' | 'level' | 'done' | 'click';

interface Sound {
  notes: number[];
  type: OscillatorType;
  /** Seconds between notes. */
  step: number;
  /** Seconds each note rings. */
  length: number;
  volume: number;
}

const SOUNDS: Record<SoundId, Sound> = {
  fixed: { notes: [660, 880], type: 'sine', step: 0.09, length: 0.18, volume: 0.08 },
  mastered: { notes: [880, 1175], type: 'sine', step: 0.09, length: 0.18, volume: 0.08 },
  level: { notes: [523, 659, 784, 1047], type: 'sine', step: 0.09, length: 0.18, volume: 0.08 },
  done: { notes: [587, 784, 988], type: 'sine', step: 0.12, length: 0.3, volume: 0.07 },
  click: { notes: [1400], type: 'triangle', step: 0, length: 0.03, volume: 0.035 },
};

let ctx: AudioContext | null = null;

function context(): AudioContext | null {
  const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AC) return null;
  ctx ??= new AC();
  if (ctx.state === 'suspended') void ctx.resume();
  return ctx;
}

/**
 * Call from a key press. Safari only lets audio start inside a user action, so this wakes the
 * audio early; sounds played later from a timer (the end-of-round chime) can then still play.
 */
export function primeSound() {
  try {
    context();
  } catch {
    // sound is never required
  }
}

export function playSound(id: SoundId) {
  try {
    const c = context();
    if (!c) return;
    const s = SOUNDS[id];
    const t0 = c.currentTime;
    s.notes.forEach((f, i) => {
      const osc = c.createOscillator();
      const gain = c.createGain();
      const t = t0 + i * s.step;
      osc.type = s.type;
      osc.frequency.setValueAtTime(f, t);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(s.volume, t + Math.min(0.015, s.length / 3));
      gain.gain.exponentialRampToValueAtTime(0.0001, t + s.length);
      osc.connect(gain).connect(c.destination);
      osc.start(t);
      osc.stop(t + s.length + 0.02);
    });
  } catch {
    // sound is never required
  }
}
