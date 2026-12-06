import {
  FaceLandmarker,
  FilesetResolver,
  HandLandmarker,
  type NormalizedLandmark,
} from '@mediapipe/tasks-vision';
import type { GazeCalibrationPoint } from '../types';

export interface CalibrationBounds {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

export const DEFAULT_CALIBRATION_BOUNDS: CalibrationBounds = {
  minX: 0.36,
  maxX: 0.64,
  minY: 0.38,
  maxY: 0.62,
};

export function computeCalibrationBounds(
  samples: GazeCalibrationPoint[]
): CalibrationBounds {
  if (samples.length < 4) return DEFAULT_CALIBRATION_BOUNDS;
  const xs = samples.map((s) => s.rawX);
  const ys = samples.map((s) => s.rawY);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);

  return {
    minX: maxX - minX > 0.04 ? minX : DEFAULT_CALIBRATION_BOUNDS.minX,
    maxX: maxX - minX > 0.04 ? maxX : DEFAULT_CALIBRATION_BOUNDS.maxX,
    minY: maxY - minY > 0.04 ? minY : DEFAULT_CALIBRATION_BOUNDS.minY,
    maxY: maxY - minY > 0.04 ? maxY : DEFAULT_CALIBRATION_BOUNDS.maxY,
  };
}

let handLandmarkerPromise: Promise<HandLandmarker> | null = null;
let faceLandmarkerPromise: Promise<FaceLandmarker> | null = null;
let tfliteLogFilterInstalled = false;

const TFLITE_STDERR_INFO_RE =
  /^(INFO:|WARNING:|I\d{4}\s|W\d{4}\s|Graph successfully|GL version)/;

function installTfliteLogFilter() {
  if (tfliteLogFilterInstalled || typeof console === 'undefined') return;
  tfliteLogFilterInstalled = true;
  const origError = console.error.bind(console);
  const origWarn = console.warn.bind(console);
  console.error = (...args: unknown[]) => {
    const first = args[0];
    if (typeof first === 'string' && TFLITE_STDERR_INFO_RE.test(first.trim())) {
      return;
    }
    origError(...args);
  };
  console.warn = (...args: unknown[]) => {
    const first = args[0];
    if (typeof first === 'string' && TFLITE_STDERR_INFO_RE.test(first.trim())) {
      return;
    }
    origWarn(...args);
  };
}

async function getVisionFileset() {
  installTfliteLogFilter();
  try {
    return await FilesetResolver.forVisionTasks('/mediapipe/wasm');
  } catch {
    return await FilesetResolver.forVisionTasks(
      'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.3.0/wasm'
    );
  }
}

export async function getHandLandmarker(): Promise<HandLandmarker> {
  if (!handLandmarkerPromise) {
    handLandmarkerPromise = (async () => {
      const vision = await getVisionFileset();
      try {
        return await HandLandmarker.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath:
              'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task',
            delegate: 'GPU',
          },
          runningMode: 'VIDEO',
          numHands: 1,
          minHandDetectionConfidence: 0.55,
          minHandPresenceConfidence: 0.55,
          minTrackingConfidence: 0.55,
        });
      } catch {
        return await HandLandmarker.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath:
              'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task',
            delegate: 'CPU',
          },
          runningMode: 'VIDEO',
          numHands: 1,
          minHandDetectionConfidence: 0.55,
          minHandPresenceConfidence: 0.55,
          minTrackingConfidence: 0.55,
        });
      }
    })().catch((err) => {
      handLandmarkerPromise = null;
      throw err;
    });
  }
  return handLandmarkerPromise;
}

export async function getFaceLandmarker(): Promise<FaceLandmarker> {
  if (!faceLandmarkerPromise) {
    faceLandmarkerPromise = (async () => {
      const vision = await getVisionFileset();
      try {
        return await FaceLandmarker.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath:
              'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task',
            delegate: 'GPU',
          },
          runningMode: 'VIDEO',
          numFaces: 1,
          outputFaceBlendshapes: true,
          minFaceDetectionConfidence: 0.55,
          minFacePresenceConfidence: 0.55,
          minTrackingConfidence: 0.55,
        });
      } catch {
        return await FaceLandmarker.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath:
              'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task',
            delegate: 'CPU',
          },
          runningMode: 'VIDEO',
          numFaces: 1,
          outputFaceBlendshapes: true,
          minFaceDetectionConfidence: 0.55,
          minFacePresenceConfidence: 0.55,
          minTrackingConfidence: 0.55,
        });
      }
    })().catch((err) => {
      faceLandmarkerPromise = null;
      throw err;
    });
  }
  return faceLandmarkerPromise;
}

export interface HandAnalysisResult {
  cursorX: number;
  cursorY: number;
  isPinching: boolean;
  isScrollPose: boolean;
  rawHandX: number;
  rawHandY: number;
}

export function analyzeHandLandmarks(
  landmarks: NormalizedLandmark[],
  viewportW: number,
  viewportH: number
): HandAnalysisResult | null {
  if (landmarks.length < 21) return null;

  const thumbTip = landmarks[4];
  const indexTip = landmarks[8];
  const indexPip = landmarks[6];
  const middleTip = landmarks[12];
  const middlePip = landmarks[10];
  const ringTip = landmarks[16];
  const ringPip = landmarks[14];

  const mirroredX = 1 - indexTip.x;
  const clampedX = Math.max(0.02, Math.min(0.98, (mirroredX - 0.12) / 0.76));
  const clampedY = Math.max(0.02, Math.min(0.98, (indexTip.y - 0.12) / 0.76));

  const pinchDistance = Math.hypot(
    thumbTip.x - indexTip.x,
    thumbTip.y - indexTip.y
  );
  const isPinching = pinchDistance < 0.055;

  const indexExtended = indexTip.y < indexPip.y;
  const middleExtended = middleTip.y < middlePip.y;
  const ringFolded = ringTip.y > ringPip.y;
  const isScrollPose =
    indexExtended && middleExtended && ringFolded && !isPinching;

  return {
    cursorX: clampedX * viewportW,
    cursorY: clampedY * viewportH,
    isPinching,
    isScrollPose,
    rawHandX: mirroredX,
    rawHandY: indexTip.y,
  };
}

export interface EyeAnalysisResult {
  rawX: number;
  rawY: number;
  screenX: number;
  screenY: number;
  blinkScore: number;
  eyeOpen: boolean;
}

export function analyzeFaceGaze(
  landmarks: NormalizedLandmark[],
  blinkScore: number,
  bounds: CalibrationBounds,
  viewportW: number,
  viewportH: number
): EyeAnalysisResult | null {
  if (landmarks.length < 474) return null;

  const leftOuter = landmarks[33];
  const leftInner = landmarks[133];
  const leftIris = landmarks[468];

  const rightInner = landmarks[362];
  const rightOuter = landmarks[263];
  const rightIris = landmarks[473];

  const noseTip = landmarks[1];

  const leftSpanX = Math.abs(leftInner.x - leftOuter.x);
  const rightSpanX = Math.abs(rightOuter.x - rightInner.x);
  if (leftSpanX < 0.012 || rightSpanX < 0.012) return null;

  const leftRatioX = (leftIris.x - leftOuter.x) / leftSpanX;
  const rightRatioX = (rightIris.x - rightInner.x) / rightSpanX;

  const irisX = 1 - (leftRatioX + rightRatioX) / 2;
  const headX = 1 - noseTip.x;
  const rawX = irisX * 0.62 + headX * 0.38;

  const leftLidTop = landmarks[159];
  const leftLidBot = landmarks[145];
  const rightLidTop = landmarks[386];
  const rightLidBot = landmarks[374];

  const leftSpanY = Math.max(0.006, Math.abs(leftLidBot.y - leftLidTop.y));
  const rightSpanY = Math.max(0.006, Math.abs(rightLidBot.y - rightLidTop.y));

  const leftIrisY = (leftIris.y - leftLidTop.y) / leftSpanY;
  const rightIrisY = (rightIris.y - rightLidTop.y) / rightSpanY;
  const irisY = (leftIrisY + rightIrisY) / 2;
  const rawY = irisY * 0.45 + noseTip.y * 0.55;

  const normX = Math.max(
    0,
    Math.min(1, (rawX - bounds.minX) / Math.max(0.02, bounds.maxX - bounds.minX))
  );
  const normY = Math.max(
    0,
    Math.min(1, (rawY - bounds.minY) / Math.max(0.02, bounds.maxY - bounds.minY))
  );

  return {
    rawX,
    rawY,
    screenX: normX * viewportW,
    screenY: normY * viewportH,
    blinkScore,
    eyeOpen: blinkScore < 0.36,
  };
}

// Adaptive velocity smoothing: rock-steady when fixated, snappy on saccades
export function smoothCursorAdaptive(
  prevX: number,
  prevY: number,
  targetX: number,
  targetY: number,
  mode: 'hand' | 'eye'
): { x: number; y: number } {
  const dist = Math.hypot(targetX - prevX, targetY - prevY);
  if (mode === 'eye' && dist < 3.5) {
    // Micro-jitter deadzone keeps cursor completely steady on buttons
    return { x: prevX, y: prevY };
  }
  const baseMin = mode === 'hand' ? 0.24 : 0.085;
  const baseMax = mode === 'hand' ? 0.62 : 0.48;
  const velocityFactor = Math.min(1, dist / 65);
  const alpha = baseMin + (baseMax - baseMin) * velocityFactor;

  return {
    x: prevX + (targetX - prevX) * alpha,
    y: prevY + (targetY - prevY) * alpha,
  };
}
