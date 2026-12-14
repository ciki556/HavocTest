// The real camera and MediaPipe Pose Landmarker. Everything runs on this device:
// the video never leaves the page, and no picture or point is sent anywhere.
// Pinned to 0.10.35: the 1.x builds send usage numbers to Google (research-pose.md 1.3).
// For the real app these files should be self-hosted (Council decision 15).

export const MP_VERSION = '0.10.35';
const CDN = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MP_VERSION}`;
export const MODEL_URL = 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task';
const DELEGATE_KEY = 'bs-delegate';
// Set while the GPU model starts and runs its first frames. If it is still set on the next
// visit, the page crashed or reloaded on the GPU (iOS GPU-process crashes), so start on CPU.
const TRYING_KEY = 'bs-delegate-trying';
const HEALTHY_FRAMES = 60;

let visionModule = null;
let fileset = null;
const cache = {};

// Can this page use the camera at all? One plain line for the screen when not.
export function cameraSupport() {
  if (typeof window === 'undefined') return { ok: false, reason: 'No browser.' };
  if (!window.isSecureContext) {
    return { ok: false, reason: `The camera needs a secure page (HTTPS or localhost). This page is ${location.origin}. Use Simulate to try it here.` };
  }
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    return { ok: false, reason: 'This browser has no camera access. Use Simulate, or type your reps in.' };
  }
  if (!hasWebGL()) {
    return { ok: false, reason: 'This browser has WebGL turned off, and the pose model needs it. Use Simulate, or type your reps in.' };
  }
  return { ok: true, reason: '' };
}

// MediaPipe needs WebGL to read the video frames, on GPU and on CPU. Checked once per page.
let webgl = null;
function hasWebGL() {
  if (webgl !== null) return webgl;
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    webgl = Boolean(gl);
    const lose = gl && gl.getExtension('WEBGL_lose_context');
    if (lose) lose.loseContext();      // give the context back: Safari allows only a few
  } catch (e) {
    console.warn('Could not check for WebGL', e);
    webgl = false;
  }
  return webgl;
}

// Read once when the page loads, before anything can clear it.
const crashedOnGpu = (() => {
  try { return localStorage.getItem(TRYING_KEY) === 'GPU'; } catch (e) { return false; }
})();

export function preferredDelegate() {
  try {
    if (crashedOnGpu) {
      console.warn('The GPU pose model did not finish last time; using CPU on this device.');
      localStorage.setItem(DELEGATE_KEY, 'CPU');
      return 'CPU';
    }
    return localStorage.getItem(DELEGATE_KEY) === 'CPU' ? 'CPU' : 'GPU';
  } catch (e) { return 'GPU'; }
}

function setTrying(delegate) {
  try {
    if (delegate) localStorage.setItem(TRYING_KEY, delegate); else localStorage.removeItem(TRYING_KEY);
  } catch (e) { console.warn('Could not save the delegate check', e); }
}

// Called on every clean stop or leave. A crash never gets here, so the marker survives it.
export const cleanExit = () => setTrying(null);

// Keeps the screen on during a set (the phone lies on the floor, nobody touches it).
// Must follow a tap. Returns the lock or null; screens/camera.js releases it on leaving.
export async function keepAwake() {
  if (!('wakeLock' in navigator)) return null;
  try { return await navigator.wakeLock.request('screen'); } catch (e) {
    console.warn('Screen wake lock refused', e);
    return null;
  }
}

function remember(delegate) {
  try { localStorage.setItem(DELEGATE_KEY, delegate); } catch (e) { console.warn('Could not save the delegate choice', e); }
}

async function create(delegate) {
  if (cache[delegate]) return cache[delegate];
  if (!visionModule) visionModule = await import(`${CDN}/vision_bundle.mjs`);
  if (!fileset) fileset = await visionModule.FilesetResolver.forVisionTasks(`${CDN}/wasm`);
  const landmarker = await visionModule.PoseLandmarker.createFromOptions(fileset, {
    baseOptions: { modelAssetPath: MODEL_URL, delegate },
    runningMode: 'VIDEO',
    numPoses: 2,                     // only to notice a second person
    minPoseDetectionConfidence: 0.5,
    minPosePresenceConfidence: 0.5,
    minTrackingConfidence: 0.5
  });
  cache[delegate] = landmarker;
  return landmarker;
}

// GPU first, CPU if that fails. Returns { landmarker, delegate }.
export async function loadPose(prefer = preferredDelegate()) {
  const order = prefer === 'CPU' ? ['CPU', 'GPU'] : ['GPU', 'CPU'];
  let lastError = null;
  for (const delegate of order) {
    try {
      if (delegate === 'GPU') setTrying('GPU');
      const landmarker = await create(delegate);
      remember(delegate);
      if (delegate !== 'GPU') setTrying(null);
      return { landmarker, delegate };
    } catch (e) {
      setTrying(null);
      console.warn(`Pose model on ${delegate} failed, trying the next one.`, e);
      lastError = e;
    }
  }
  throw lastError || new Error('The pose model did not load.');
}

export async function openCamera(video) {
  const stream = await navigator.mediaDevices.getUserMedia({
    video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 30 } },
    audio: false
  });
  video.srcObject = stream;
  video.muted = true;
  video.setAttribute('playsinline', '');
  await video.play();
  return stream;
}

export function stopCamera(stream, video) {
  if (stream) stream.getTracks().forEach((t) => t.stop());
  if (video) video.srcObject = null;
}

// The detection loop: one detection per new video frame, skipped while the last one is busy.
// onFrame(frame) gets { t, poses, world, aspect }. onFps(fps) every second.
const MAX_FAILS = 20;   // this many failed frames in a row: stop and say so (no endless errors)

export function createLoop(video, landmarker, { onFrame, onFps, onFail }) {
  let running = true, busy = false, count = 0, windowStart = performance.now(), lastVideoTime = -1, fails = 0, healthy = 0;
  const hasRvfc = typeof video.requestVideoFrameCallback === 'function';

  function step() {
    if (!running) return;
    const now = performance.now();
    if (!busy && video.readyState >= 2 && video.currentTime !== lastVideoTime) {
      busy = true;
      lastVideoTime = video.currentTime;
      try {
        const r = landmarker.detectForVideo(video, now);
        count += 1;
        fails = 0;
        healthy += 1;
        if (healthy === HEALTHY_FRAMES) setTrying(null);   // the GPU ran fine: no crash marker
        onFrame({ t: now, poses: r.landmarks || [], world: r.worldLandmarks || [], aspect: (video.videoWidth || 4) / (video.videoHeight || 3) });
      } catch (e) {
        fails += 1;
        if (fails === 1) console.warn('Pose detection failed on a frame', e);
        if (fails >= MAX_FAILS) {
          running = false;
          console.warn('Pose detection keeps failing on this device; stopping the camera loop (shown on screen).', e);
          if (onFail) onFail(e);
          return;
        }
      }
      busy = false;
    }
    if (now - windowStart >= 1000) {
      onFps(Math.round((count * 1000) / (now - windowStart)));
      count = 0; windowStart = now;
    }
    if (hasRvfc) video.requestVideoFrameCallback(step); else requestAnimationFrame(step);
  }
  if (hasRvfc) video.requestVideoFrameCallback(step); else requestAnimationFrame(step);
  return { stop() { running = false; } };
}
