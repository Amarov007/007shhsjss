// Velvet-smooth professional acoustic haptic tap via Web Audio API.
// Zero external audio files, ultra-smooth, warm, and sophisticated acoustic click.

const SOUND_PREF_KEY = 'alliance_dial_sound_enabled_v1';

let sharedAudioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;

  if (!sharedAudioCtx) {
    sharedAudioCtx = new Ctx();
  }
  if (sharedAudioCtx.state === 'suspended') {
    void sharedAudioCtx.resume().catch(() => {});
  }
  return sharedAudioCtx;
}

export function isDialSoundEnabled(): boolean {
  try {
    const saved = localStorage.getItem(SOUND_PREF_KEY);
    return saved === null ? true : saved === 'true';
  } catch {
    return true;
  }
}

export function setDialSoundEnabled(enabled: boolean): void {
  try {
    localStorage.setItem(SOUND_PREF_KEY, String(enabled));
  } catch {
    // ignore storage failures
  }
}

/**
 * Plays a gorgeous, luxurious velvet-smooth acoustic click (soft tactile acoustic tap).
 * @param pitchMultiplier Slightly modulates pitch for subtle haptic variety.
 */
export function playLuggageLockClick(pitchMultiplier = 1): void {
  if (!isDialSoundEnabled()) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    const now = ctx.currentTime;
    const safePitch = Math.max(0.85, Math.min(1.3, pitchMultiplier));

    // Layer 1: Warm soft acoustic sine tap (smooth bell-like wood/velvet tap)
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(680 * safePitch, now);
    osc.frequency.exponentialRampToValueAtTime(210 * safePitch, now + 0.024);

    const gainNode = ctx.createGain();
    gainNode.gain.setValueAtTime(0.001, now);
    gainNode.gain.linearRampToValueAtTime(0.12, now + 0.003);
    gainNode.gain.exponentialRampToValueAtTime(0.0001, now + 0.032);

    osc.connect(gainNode);
    gainNode.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.038);

    // Layer 2: Subtle harmonic overtone for pristine high-end clarity
    const overtone = ctx.createOscillator();
    overtone.type = 'triangle';
    overtone.frequency.setValueAtTime(1420 * safePitch, now);
    overtone.frequency.exponentialRampToValueAtTime(450 * safePitch, now + 0.015);

    const overGain = ctx.createGain();
    overGain.gain.setValueAtTime(0.001, now);
    overGain.gain.linearRampToValueAtTime(0.035, now + 0.0015);
    overGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.02);

    overtone.connect(overGain);
    overGain.connect(ctx.destination);
    overtone.start(now);
    overtone.stop(now + 0.022);
  } catch {
    // Ignore audio errors when browser blocks autoplay before gesture
  }
}

/**
 * Plays a pleasant acoustic alert chime when price hits or crosses a key Support / Resistance level.
 */
export function playSupportResistanceAlertSound(): void {
  if (!isDialSoundEnabled()) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    const now = ctx.currentTime;
    
    // Two harmonious bell tones for support/resistance breakthrough
    [523.25, 659.25, 783.99].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.08);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.001, now + idx * 0.08);
      gain.gain.linearRampToValueAtTime(0.08, now + idx * 0.08 + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.08 + 0.25);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.08);
      osc.stop(now + idx * 0.08 + 0.28);
    });
  } catch {
    // Ignore audio error
  }
}

