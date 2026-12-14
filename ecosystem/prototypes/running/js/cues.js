// Sound cues (iPhone has no vibration for web pages). The audio is unlocked by the Start tap.
// The silent switch may mute these on an iPhone: TEST it. Words are spoken when the phone can.

let ctx = null;

export function unlockSound() {
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return false;
    ctx = ctx || new Ctx();
    if (ctx.state === 'suspended') ctx.resume().catch((err) => console.warn('Running mock: sound did not start.', err));
    // iPhone speaks later only if speech was first used inside a tap: say nothing, quietly.
    if ('speechSynthesis' in window) {
      const hush = new SpeechSynthesisUtterance(' ');
      hush.volume = 0;
      window.speechSynthesis.speak(hush);
    }
    return true;
  } catch (err) {
    console.warn('Running mock: sound is not available.', err);
    return false;
  }
}

function tone(freq, start, ms, gain = 0.18) {
  const osc = ctx.createOscillator();
  const amp = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.value = freq;
  amp.gain.setValueAtTime(0, start);
  amp.gain.linearRampToValueAtTime(gain, start + 0.02);
  amp.gain.linearRampToValueAtTime(0, start + ms / 1000);
  osc.connect(amp).connect(ctx.destination);
  osc.start(start);
  osc.stop(start + ms / 1000 + 0.05);
}

const PATTERNS = Object.freeze({
  passed: [[660, 0, 140], [880, 0.16, 200]],
  caught: [[440, 0, 220]],
  run: [[740, 0, 120], [740, 0.18, 120], [988, 0.36, 220]],
  walk: [[523, 0, 260]],
  done: [[523, 0, 160], [659, 0.18, 160], [784, 0.36, 300]],
});

const WORDS = Object.freeze({ passed: 'You passed your ghost', caught: 'Your ghost is ahead', run: 'Run now', walk: 'Walk now', done: 'Session done' });

export function cue(name, { speak = true } = {}) {
  if (ctx && PATTERNS[name]) {
    const now = ctx.currentTime + 0.02;
    PATTERNS[name].forEach(([f, at, ms]) => tone(f, now + at, ms));
  }
  if (speak && 'speechSynthesis' in window && WORDS[name]) {
    try {
      window.speechSynthesis.cancel();
      window.speechSynthesis.speak(new SpeechSynthesisUtterance(WORDS[name]));
    } catch (err) {
      console.warn('Running mock: speech is not available.', err);
    }
  }
}
