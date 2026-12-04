// Plays the alarm on a loop: your own sound if you picked one, otherwise a
// chime generated with the Web Audio API (so no audio file has to ship).
// Used by the offscreen alarm page and by the dashboard's ▶ preview button.
//
//   const stop = await playAlarm();   ...   stop();

import { getSound } from './sound-store.js';

export async function playAlarm() {
  let saved = null;
  try { saved = await getSound(); } catch { /* fall back to the chime */ }

  if (saved) {
    const url = URL.createObjectURL(saved.blob);
    const audio = new Audio(url);
    audio.loop = true;
    try {
      await audio.play();
      return () => { audio.pause(); URL.revokeObjectURL(url); };
    } catch {
      URL.revokeObjectURL(url); // couldn't decode it: use the chime instead
    }
  }
  return playChime();
}

// Two quick rising tones, repeated three times, then a pause: like a phone timer.
function playChime() {
  const ctx = new AudioContext();
  const beep = (at, freq) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(0.35, at + 0.02); // quick fade in...
    gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.25); // ...and out, so it doesn't click
    osc.connect(gain).connect(ctx.destination);
    osc.start(at);
    osc.stop(at + 0.3);
  };
  const ring = () => {
    const t = ctx.currentTime + 0.05;
    for (let i = 0; i < 3; i++) {
      beep(t + i * 0.4, 880);
      beep(t + i * 0.4 + 0.15, 1175);
    }
  };
  ring();
  const id = setInterval(ring, 2000);
  return () => { clearInterval(id); ctx.close(); };
}
