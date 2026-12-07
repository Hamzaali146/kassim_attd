import * as faceapi from '@vladmandic/face-api';

let modelsLoadedPromise = null;

export function loadFaceModels() {
  if (!modelsLoadedPromise) {
    modelsLoadedPromise = Promise.all([
      faceapi.nets.tinyFaceDetector.loadFromUri('/models'),
      faceapi.nets.faceLandmark68TinyNet.loadFromUri('/models'),
      faceapi.nets.faceRecognitionNet.loadFromUri('/models'),
    ]).catch((err) => {
      modelsLoadedPromise = null;
      throw err;
    });
  }
  return modelsLoadedPromise;
}

const TINY_OPTIONS = new faceapi.TinyFaceDetectorOptions({
  inputSize: 320,
  scoreThreshold: 0.45,
});

function ptDist(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

// Eye Aspect Ratio (EAR) from 6 eye points: drops noticeably during a blink
function eyeAspectRatio(eye) {
  const v1 = ptDist(eye[1], eye[5]);
  const v2 = ptDist(eye[2], eye[4]);
  const h = ptDist(eye[0], eye[3]);
  if (h < 1e-4) return 0.3;
  return (v1 + v2) / (2.0 * h);
}

export function computeFaceMetrics(landmarks) {
  const leftEye = landmarks.getLeftEye();
  const rightEye = landmarks.getRightEye();
  const nose = landmarks.getNose();
  const jaw = landmarks.getJawOutline();

  const earLeft = eyeAspectRatio(leftEye);
  const earRight = eyeAspectRatio(rightEye);
  const ear = (earLeft + earRight) / 2;

  // Yaw ratio: nose tip x relative to left-most and right-most jaw edges
  // ~0.5 when facing straight; < 0.38 or > 0.62 when head turned
  const noseTip = nose[3] || nose[Math.floor(nose.length / 2)];
  const jawLeft = jaw[0];
  const jawRight = jaw[jaw.length - 1];
  const jawWidth = Math.max(1, jawRight.x - jawLeft.x);
  const yawRatio = (noseTip.x - jawLeft.x) / jawWidth;

  return { ear, yawRatio };
}

export async function detectFaceQuick(videoEl) {
  await loadFaceModels();
  const result = await faceapi
    .detectSingleFace(videoEl, TINY_OPTIONS)
    .withFaceLandmarks(true);
  if (!result) return null;
  const metrics = computeFaceMetrics(result.landmarks);
  return {
    box: result.detection.box,
    score: result.detection.score,
    landmarks: result.landmarks,
    metrics,
  };
}

export async function extractFaceDescriptor(inputEl) {
  await loadFaceModels();
  const result = await faceapi
    .detectSingleFace(inputEl, TINY_OPTIONS)
    .withFaceLandmarks(true)
    .withFaceDescriptor();
  if (!result) return null;
  return {
    descriptor: Array.from(result.descriptor),
    score: result.detection.score,
    box: result.detection.box,
  };
}

export function captureVideoSnapshot(videoEl, maxWidth = 320) {
  const vw = videoEl.videoWidth || 640;
  const vh = videoEl.videoHeight || 480;
  const scale = Math.min(1, maxWidth / vw);
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(vw * scale);
  canvas.height = Math.round(vh * scale);
  const ctx = canvas.getContext('2d');
  // Mirror horizontally to match front-facing preview
  ctx.translate(canvas.width, 0);
  ctx.scale(-1, 1);
  ctx.drawImage(videoEl, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', 0.68);
}

export const LIVENESS_CHALLENGES = [
  {
    id: 'blink',
    instruction: 'Blink your eyes naturally',
    shortLabel: 'Blink once',
  },
  {
    id: 'turn_head',
    instruction: 'Turn your head slightly left or right, then look straight',
    shortLabel: 'Turn head slightly',
  },
];

export function pickRandomChallenge() {
  return LIVENESS_CHALLENGES[Math.floor(Math.random() * LIVENESS_CHALLENGES.length)];
}
