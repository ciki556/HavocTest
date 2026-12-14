// A simple liveness prompt before sending ("Raise your left hand"). Pure, no DOM.
// It makes a replayed video a little harder to use. It is not proof of anything.
// Left and right are the person's own sides (MediaPipe labels), so a mirrored preview is fine.

import { LM, vis } from './geometry.js';

export const PROMPTS = Object.freeze([
  { id: 'left-hand', text: 'Raise your left hand above your head', wrist: LM.leftWrist, other: LM.rightWrist },
  { id: 'right-hand', text: 'Raise your right hand above your head', wrist: LM.rightWrist, other: LM.leftWrist }
]);

export const LIVENESS = Object.freeze({ holdMs: 500, timeoutMs: 8000, minVis: 0.5 });

export function pickPrompt(random = Math.random) {
  return PROMPTS[Math.floor(random() * PROMPTS.length) % PROMPTS.length];
}

function handUp(pose, idx) {
  const wrist = pose[idx], nose = pose[LM.nose];
  if (!wrist || !nose || vis(wrist) < LIVENESS.minVis || vis(nose) < LIVENESS.minVis) return false;
  return wrist.y < nose.y - 0.02;
}

// push(frame) -> 'waiting' | 'pass' | 'fail'. Only the asked hand up, held for half a second.
export function createLivenessCheck(prompt, options = {}) {
  const holdMs = options.holdMs ?? LIVENESS.holdMs;
  const timeoutMs = options.timeoutMs ?? LIVENESS.timeoutMs;
  let start = null, since = null, result = 'waiting';

  function push(frame) {
    if (result !== 'waiting') return result;
    const t = Number(frame && frame.t);
    if (!Number.isFinite(t)) return result;
    if (start === null) start = t;
    const poses = (frame.poses || []);
    const pose = poses.length === 1 ? poses[0] : null;   // two people: wait
    const ok = pose && handUp(pose, prompt.wrist) && !handUp(pose, prompt.other);
    if (ok) {
      if (since === null) since = t;
      if (t - since >= holdMs) result = 'pass';
    } else {
      since = null;
    }
    if (result === 'waiting' && t - start > timeoutMs) result = 'fail';
    return result;
  }

  return { push, prompt, get result() { return result; } };
}
