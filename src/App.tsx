import { useCallback, useEffect, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import { doc, onSnapshot } from 'firebase/firestore';
import { AccessibilityHub } from './components/AccessibilityHub';
import { AdminPortalView } from './components/AdminPortalView';
import { ErrorBoundary } from './components/ErrorBoundary';
import {
  CURSOR_RING_CIRCUMFERENCE,
  HandsFreeOverlay,
} from './components/HandsFreeOverlay';
import { MobileBottomNav } from './components/MobileBottomNav';
import { PdfPreviewModal } from './components/PdfPreviewModal';
import { StudentLibrary } from './components/StudentLibrary';
import { TeacherStudio } from './components/TeacherStudio';
import { TopBar } from './components/TopBar';
import { bootstrapAdminIfEligible, fetchUserAccount } from './lib/db';
import {
  db,
  signInWithGoogle,
  signOutAccount,
  subscribeAuthState,
  testConnection,
} from './lib/firebase';
import {
  analyzeFaceGaze,
  analyzeHandLandmarks,
  computeCalibrationBounds,
  DEFAULT_CALIBRATION_BOUNDS,
  getFaceLandmarker,
  getHandLandmarker,
  smoothCursorAdaptive,
  type CalibrationBounds,
} from './lib/visionTracker';
import { parseVoiceTranscript, speakFeedback } from './lib/voiceCommands';
import type {
  AccessibilityConfig,
  AppView,
  GazeCalibrationPoint,
  GradePdf,
  UserAccount,
} from './types';

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((e: SpeechRecognitionEventLike) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

const CALIBRATION_TARGETS = [
  { label: 'Center', xPct: 50, yPct: 50 },
  { label: 'Top Left', xPct: 16, yPct: 18 },
  { label: 'Top Right', xPct: 84, yPct: 18 },
  { label: 'Bottom Left', xPct: 16, yPct: 82 },
  { label: 'Bottom Right', xPct: 84, yPct: 82 },
];

function getSpeechRecognitionConstructor():
  | (new () => SpeechRecognitionLike)
  | null {
  const win = window as unknown as {
    SpeechRecognition?: new () => SpeechRecognitionLike;
    webkitSpeechRecognition?: new () => SpeechRecognitionLike;
  };
  return win.SpeechRecognition || win.webkitSpeechRecognition || null;
}

export default function App() {
  const [darkMode, setDarkMode] = useState(false);
  const [activeView, setActiveView] = useState<AppView>('library');
  const [selectedGrade, setSelectedGrade] = useState<number | 'all'>('all');
  const [selectedSubject, setSelectedSubject] = useState<string>('All');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [previewPdf, setPreviewPdf] = useState<GradePdf | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  // Firebase Auth & Account state
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [account, setAccount] = useState<UserAccount | null>(null);
  const [authLoading, setAuthLoading] = useState(true);

  // Hands-Free Accessibility State
  const [accessConfig, setAccessConfig] = useState<AccessibilityConfig>({
    voiceEnabled: false,
    handEnabled: false,
    eyeEnabled: false,
    dwellClickMs: 950,
    audioFeedback: false,
  });
  const [lastTranscript, setLastTranscript] = useState('');
  const [lastGestureLabel, setLastGestureLabel] = useState('');
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [cameraStatus, setCameraStatus] = useState<
    'idle' | 'starting' | 'active' | 'error'
  >('idle');
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [cursorActive, setCursorActive] = useState(false);

  // Calibration state
  const [calibrating, setCalibrating] = useState(false);
  const [calibrationStep, setCalibrationStep] = useState(0);
  const calibrationSamplesRef = useRef<GazeCalibrationPoint[]>([]);
  const calibrationBoundsRef = useRef<CalibrationBounds>(
    DEFAULT_CALIBRATION_BOUNDS
  );

  // Shared hidden processing video + optional preview + direct 60fps cursor DOM refs
  const trackerVideoRef = useRef<HTMLVideoElement | null>(null);
  const hubVideoPreviewRef = useRef<HTMLVideoElement | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const cursorElRef = useRef<HTMLDivElement | null>(null);
  const dwellRingRef = useRef<SVGCircleElement | null>(null);
  const cursorActiveRef = useRef(false);

  const rawEyeRef = useRef<{ x: number; y: number }>({ x: 0.5, y: 0.5 });
  const lastOpenGazeRef = useRef<{ x: number; y: number } | null>(null);
  const smoothedCursorRef = useRef<{ x: number; y: number }>({ x: 400, y: 300 });
  const hoveredElRef = useRef<HTMLElement | null>(null);
  const dwellStartRef = useRef<{ el: HTMLElement | null; time: number }>({
    el: null,
    time: 0,
  });
  const lastClickTimeRef = useRef<number>(0);
  const lastSwipeTimeRef = useRef<number>(0);
  const prevScrollYRef = useRef<number | null>(null);
  const prevRawHandXRef = useRef<{ x: number; time: number } | null>(null);
  const blinkStartRef = useRef<number | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 3400);
    return () => window.clearTimeout(timer);
  }, [toast]);

  // Sync Tailwind v4 dark mode class
  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
  }, [darkMode]);

  // Startup Firestore probe
  useEffect(() => {
    testConnection();
  }, []);

  // Auth listener + account/admin sync
  useEffect(() => {
    const unsubAuth = subscribeAuthState(async (user) => {
      setFirebaseUser(user);
      if (!user) {
        setAccount(null);
        setAuthLoading(false);
        return;
      }

      setAuthLoading(true);
      try {
        await bootstrapAdminIfEligible(user);
        const { account: fetched } = await fetchUserAccount(user.uid);
        setAccount(fetched);
      } catch {
        setAccount(null);
      } finally {
        setAuthLoading(false);
      }
    });
    return unsubAuth;
  }, []);

  // Live sync own user account (reflects immediate admin suspension/promotion)
  useEffect(() => {
    if (!firebaseUser) return;
    const unsub = onSnapshot(
      doc(db, 'users', firebaseUser.uid),
      (snap) => {
        if (snap.exists()) {
          setAccount(snap.data() as UserAccount);
        } else {
          setAccount(null);
        }
      },
      () => {
        // Ignore transient permission errors during sign-out
      }
    );
    return unsub;
  }, [firebaseUser]);

  const handleSignIn = useCallback(async () => {
    try {
      const user = await signInWithGoogle();
      await bootstrapAdminIfEligible(user);
      const { account: fetched } = await fetchUserAccount(user.uid);
      setAccount(fetched);
      setActiveView('teacher');
      if (!fetched) {
        showToast('Signed in! Complete your public Classes Teacher profile below.');
      } else {
        showToast(`Welcome back, ${fetched.displayName}.`);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Sign-in cancelled.';
      showToast(msg);
    }
  }, [showToast]);

  const handleAdminSignIn = useCallback(async () => {
    try {
      const user = await signInWithGoogle();
      await bootstrapAdminIfEligible(user);
      const { account: fetched } = await fetchUserAccount(user.uid);
      setAccount(fetched);
      setActiveView('admin');
      if (fetched?.role === 'admin') {
        showToast(`Signed in to Administration as ${fetched.displayName}.`);
      } else {
        showToast(
          `Signed in as ${user.email}. Admin authorization is required for Administration.`
        );
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Sign-in cancelled.';
      showToast(msg);
    }
  }, [showToast]);

  const handleSignOut = useCallback(async () => {
    await signOutAccount();
    setAccount(null);
    if (activeView === 'admin') {
      setActiveView('library');
    }
    showToast('Signed out.');
  }, [activeView, showToast]);

  // Click helper for virtual pointer (hand pinch / eye blink / eye dwell)
  const triggerClickAtPoint = useCallback((x: number, y: number, reason: string) => {
    const now = performance.now();
    if (now - lastClickTimeRef.current < 550) return;

    const el = document.elementFromPoint(x, y) as HTMLElement | null;
    const interactive = el?.closest(
      'button, a, input, select, textarea, label, [role="button"]'
    ) as HTMLElement | null;

    if (interactive) {
      lastClickTimeRef.current = now;
      interactive.click();
      interactive.focus({ preventScroll: true });
      setLastGestureLabel(reason);
    }
  }, []);

  // Execute parsed voice command
  const executeVoicePhrase = useCallback(
    (phrase: string) => {
      setLastTranscript(phrase);
      const action = parseVoiceTranscript(phrase);

      if (action.type === 'STOP_VOICE') {
        setAccessConfig((prev) => ({ ...prev, voiceEnabled: false }));
      } else if (
        action.type === 'SELECT_GRADE' &&
        action.grade !== undefined
      ) {
        setSelectedGrade(action.grade);
        setActiveView('library');
      } else if (action.type === 'SELECT_SUBJECT' && action.subject) {
        setSelectedSubject(action.subject);
        setActiveView('library');
      } else if (action.type === 'SEARCH' && action.query !== undefined) {
        setSearchQuery(action.query);
        setActiveView('library');
      } else if (action.type === 'NAVIGATE' && action.view) {
        setActiveView(action.view);
      } else if (action.type === 'SCROLL') {
        if (action.direction === 'down') {
          window.scrollBy({ top: 380, behavior: 'smooth' });
        } else if (action.direction === 'up') {
          window.scrollBy({ top: -380, behavior: 'smooth' });
        } else {
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }
      } else if (action.type === 'THEME') {
        setDarkMode(action.theme === 'dark');
      } else if (action.type === 'CLICK_CMD' && action.cmd) {
        const target = document.querySelector(
          `[data-voice-cmd="${action.cmd}"]`
        ) as HTMLElement | null;
        if (target) {
          target.click();
        }
      }

      if (action.feedback) {
        showToast(action.feedback);
        if (accessConfig.audioFeedback) {
          speakFeedback(action.feedback);
        }
      }
    },
    [accessConfig.audioFeedback, showToast]
  );

  // Voice Recognition lifecycle
  const voiceEnabledRef = useRef(accessConfig.voiceEnabled);
  voiceEnabledRef.current = accessConfig.voiceEnabled;
  const executeVoiceRef = useRef(executeVoicePhrase);
  executeVoiceRef.current = executeVoicePhrase;

  const voiceSupported = Boolean(getSpeechRecognitionConstructor());

  useEffect(() => {
    if (!accessConfig.voiceEnabled) {
      setVoiceError(null);
      return;
    }

    const SpeechRec = getSpeechRecognitionConstructor();
    if (!SpeechRec) {
      setVoiceError('Speech Recognition is not supported in this browser.');
      return;
    }

    setVoiceError(null);
    const recognition = new SpeechRec();
    recognition.continuous = true;
    recognition.interimResults = false;
    recognition.lang = 'en-US';

    recognition.onresult = (event) => {
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i];
        if (result.isFinal) {
          const transcript = result[0]?.transcript || '';
          if (transcript.trim()) {
            executeVoiceRef.current(transcript);
          }
        }
      }
    };

    recognition.onerror = (event) => {
      if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
        setVoiceError('Microphone permission denied. Allow mic access to use voice control.');
        setAccessConfig((prev) => ({ ...prev, voiceEnabled: false }));
      }
    };

    recognition.onend = () => {
      if (voiceEnabledRef.current) {
        try {
          recognition.start();
        } catch {
          // Ignore rapid restart conflict
        }
      }
    };

    try {
      recognition.start();
    } catch {
      setVoiceError('Unable to start microphone listener.');
    }

    return () => {
      recognition.onend = null;
      try {
        recognition.stop();
      } catch {
        // Ignore stop errors
      }
    };
  }, [accessConfig.voiceEnabled]);

  // Keep AccessibilityHub preview video synced with active camera stream
  useEffect(() => {
    if (
      hubVideoPreviewRef.current &&
      mediaStreamRef.current &&
      hubVideoPreviewRef.current.srcObject !== mediaStreamRef.current
    ) {
      hubVideoPreviewRef.current.srcObject = mediaStreamRef.current;
    }
  });

  // Webcam Hand + Eye Tracking Loop
  const dwellClickMsRef = useRef(accessConfig.dwellClickMs);
  dwellClickMsRef.current = accessConfig.dwellClickMs;

  useEffect(() => {
    const needCamera = accessConfig.handEnabled || accessConfig.eyeEnabled;

    if (!needCamera) {
      if (mediaStreamRef.current) {
        mediaStreamRef.current.getTracks().forEach((t) => t.stop());
        mediaStreamRef.current = null;
      }
      if (hoveredElRef.current) {
        hoveredElRef.current.removeAttribute('data-gaze-hover');
        hoveredElRef.current = null;
      }
      if (dwellRingRef.current) {
        dwellRingRef.current.style.strokeDashoffset = String(
          CURSOR_RING_CIRCUMFERENCE
        );
      }
      cursorActiveRef.current = false;
      lastOpenGazeRef.current = null;
      setCameraStatus('idle');
      setCameraError(null);
      setCursorActive(false);
      return;
    }

    let cancelled = false;
    let rafId = 0;

    async function startVisionPipeline() {
      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraStatus('error');
        setCameraError('Webcam API is unavailable in this browser.');
        return;
      }

      setCameraStatus('starting');
      setCameraError(null);

      try {
        if (!mediaStreamRef.current) {
          const stream = await navigator.mediaDevices.getUserMedia({
            video: {
              facingMode: 'user',
              width: { ideal: 640 },
              height: { ideal: 480 },
            },
            audio: false,
          });
          if (cancelled) {
            stream.getTracks().forEach((t) => t.stop());
            return;
          }
          mediaStreamRef.current = stream;
        }

        const video = trackerVideoRef.current;
        if (!video) return;
        if (video.srcObject !== mediaStreamRef.current) {
          video.srcObject = mediaStreamRef.current;
          await video.play();
        }
        if (hubVideoPreviewRef.current) {
          hubVideoPreviewRef.current.srcObject = mediaStreamRef.current;
        }

        const [handDetector, faceDetector] = await Promise.all([
          accessConfig.handEnabled ? getHandLandmarker() : Promise.resolve(null),
          accessConfig.eyeEnabled ? getFaceLandmarker() : Promise.resolve(null),
        ]);

        if (cancelled) return;
        setCameraStatus('active');

        let lastVideoTime = -1;

        const tick = () => {
          if (cancelled) return;
          const v = trackerVideoRef.current;
          if (!v || v.readyState < 2 || v.videoWidth === 0 || v.videoHeight === 0) {
            rafId = requestAnimationFrame(tick);
            return;
          }

          if (v.currentTime !== lastVideoTime) {
            lastVideoTime = v.currentTime;
            const now = performance.now();
            const vw = window.innerWidth;
            const vh = window.innerHeight;

            let nextTarget: {
              x: number;
              y: number;
              mode: 'hand' | 'eye';
            } | null = null;

            // 1. Hand Gesture Priority
            if (handDetector && accessConfig.handEnabled) {
              try {
                const handRes = handDetector.detectForVideo(v, now);
                const landmarks = handRes.landmarks?.[0];
                if (landmarks) {
                  const analysis = analyzeHandLandmarks(landmarks, vw, vh);
                  if (analysis) {
                    nextTarget = {
                      x: analysis.cursorX,
                      y: analysis.cursorY,
                      mode: 'hand',
                    };

                    if (analysis.isPinching) {
                      triggerClickAtPoint(
                        smoothedCursorRef.current.x,
                        smoothedCursorRef.current.y,
                        'Hand Pinch Click'
                      );
                    }

                    if (analysis.isScrollPose) {
                      if (prevScrollYRef.current !== null) {
                        const dy = analysis.rawHandY - prevScrollYRef.current;
                        if (Math.abs(dy) > 0.008) {
                          window.scrollBy({ top: dy * 900, behavior: 'auto' });
                          setLastGestureLabel('Two-Finger Scroll');
                        }
                      }
                      prevScrollYRef.current = analysis.rawHandY;
                    } else {
                      prevScrollYRef.current = null;
                    }

                    const prevX = prevRawHandXRef.current;
                    if (prevX && now - prevX.time < 320) {
                      const dx = analysis.rawHandX - prevX.x;
                      if (
                        Math.abs(dx) > 0.24 &&
                        now - lastSwipeTimeRef.current > 1000
                      ) {
                        lastSwipeTimeRef.current = now;
                        setSelectedGrade((curr) => {
                          if (curr === 'all') return dx > 0 ? 1 : 12;
                          const next = dx > 0 ? curr + 1 : curr - 1;
                          if (next < 1) return 12;
                          if (next > 12) return 1;
                          return next;
                        });
                        setLastGestureLabel(
                          dx > 0 ? 'Hand Swipe Next Grade' : 'Hand Swipe Prev Grade'
                        );
                      }
                    }
                    prevRawHandXRef.current = { x: analysis.rawHandX, time: now };
                  }
                }
              } catch {
                // Skip isolated video frame decode glitch
              }
            }

            // 2. Smooth Eye Gaze & Blink Tracking
            if (faceDetector && accessConfig.eyeEnabled) {
              try {
                const faceRes = faceDetector.detectForVideo(v, now);
                const landmarks = faceRes.faceLandmarks?.[0];
                const blendshapes = faceRes.faceBlendshapes?.[0]?.categories || [];
                const blinkLeft =
                  blendshapes.find((c) => c.categoryName === 'eyeBlinkLeft')
                    ?.score || 0;
                const blinkRight =
                  blendshapes.find((c) => c.categoryName === 'eyeBlinkRight')
                    ?.score || 0;
                const avgBlink = (blinkLeft + blinkRight) / 2;

                if (landmarks) {
                  const gaze = analyzeFaceGaze(
                    landmarks,
                    avgBlink,
                    calibrationBoundsRef.current,
                    vw,
                    vh
                  );
                  if (gaze) {
                    if (gaze.eyeOpen) {
                      rawEyeRef.current = { x: gaze.rawX, y: gaze.rawY };
                      lastOpenGazeRef.current = {
                        x: gaze.screenX,
                        y: gaze.screenY,
                      };
                    }

                    // Freeze target during blinks so lid drop never yanks the cursor
                    const gazePoint = gaze.eyeOpen
                      ? { x: gaze.screenX, y: gaze.screenY }
                      : lastOpenGazeRef.current;

                    if (!nextTarget && gazePoint) {
                      nextTarget = {
                        x: gazePoint.x,
                        y: gazePoint.y,
                        mode: 'eye',
                      };
                    }

                    // Intentional blink click (180ms - 650ms)
                    if (avgBlink > 0.56) {
                      if (blinkStartRef.current === null) {
                        blinkStartRef.current = now;
                      }
                    } else if (blinkStartRef.current !== null) {
                      const dur = now - blinkStartRef.current;
                      blinkStartRef.current = null;
                      if (dur >= 180 && dur <= 650) {
                        triggerClickAtPoint(
                          smoothedCursorRef.current.x,
                          smoothedCursorRef.current.y,
                          'Eye Blink Click'
                        );
                      }
                    }

                    // Smooth edge gaze auto-scroll when eyes are open
                    if (!calibrating && gaze.eyeOpen) {
                      if (gaze.screenY < vh * 0.08) {
                        window.scrollBy({ top: -5, behavior: 'auto' });
                      } else if (gaze.screenY > vh * 0.92) {
                        window.scrollBy({ top: 5, behavior: 'auto' });
                      }
                    }
                  }
                }
              } catch {
                // Skip isolated video frame decode glitch
              }
            }

            if (nextTarget) {
              if (!cursorActiveRef.current) {
                cursorActiveRef.current = true;
                setCursorActive(true);
              }

              // Subtle magnetic pull toward interactive element center in eye mode
              let aimX = nextTarget.x;
              let aimY = nextTarget.y;
              if (nextTarget.mode === 'eye' && !calibrating) {
                const candidateEl = document.elementFromPoint(
                  aimX,
                  aimY
                ) as HTMLElement | null;
                const magnet = candidateEl?.closest(
                  'button, a, input, select, [role="button"]'
                ) as HTMLElement | null;
                if (magnet) {
                  const rect = magnet.getBoundingClientRect();
                  const cx = rect.left + rect.width / 2;
                  const cy = rect.top + rect.height / 2;
                  aimX = aimX * 0.86 + cx * 0.14;
                  aimY = aimY * 0.86 + cy * 0.14;
                }
              }

              const smoothed = smoothCursorAdaptive(
                smoothedCursorRef.current.x,
                smoothedCursorRef.current.y,
                aimX,
                aimY,
                nextTarget.mode
              );
              smoothedCursorRef.current = smoothed;

              if (cursorElRef.current) {
                cursorElRef.current.style.transform = `translate3d(${smoothed.x - 22}px, ${smoothed.y - 22}px, 0)`;
              }

              // Highlight interactive target + Dwell-to-Click via direct SVG stroke mutation
              const el = document.elementFromPoint(
                smoothed.x,
                smoothed.y
              ) as HTMLElement | null;
              const interactive = el?.closest(
                'button, a, input, select, [role="button"]'
              ) as HTMLElement | null;

              if (hoveredElRef.current && hoveredElRef.current !== interactive) {
                hoveredElRef.current.removeAttribute('data-gaze-hover');
              }
              hoveredElRef.current = interactive;

              let ringPct = 0;
              if (interactive) {
                interactive.setAttribute('data-gaze-hover', 'true');
                if (dwellStartRef.current.el !== interactive) {
                  dwellStartRef.current = { el: interactive, time: now };
                } else if (nextTarget.mode === 'eye' && !calibrating) {
                  const elapsed = now - dwellStartRef.current.time;
                  const pct = elapsed / dwellClickMsRef.current;
                  ringPct = Math.max(0, Math.min(1, pct));
                  if (pct >= 1) {
                    dwellStartRef.current = { el: interactive, time: now + 900 };
                    ringPct = 0;
                    triggerClickAtPoint(
                      smoothed.x,
                      smoothed.y,
                      'Eye Dwell Click'
                    );
                  }
                }
              } else {
                dwellStartRef.current = { el: null, time: now };
              }

              if (dwellRingRef.current) {
                dwellRingRef.current.style.strokeDashoffset = String(
                  CURSOR_RING_CIRCUMFERENCE * (1 - ringPct)
                );
              }
            }
          }

          rafId = requestAnimationFrame(tick);
        };

        rafId = requestAnimationFrame(tick);
      } catch (err) {
        if (!cancelled) {
          setCameraStatus('error');
          setCameraError(
            err instanceof Error
              ? err.message
              : 'Camera permission denied or webcam unavailable.'
          );
        }
      }
    }

    startVisionPipeline();

    return () => {
      cancelled = true;
      cancelAnimationFrame(rafId);
    };
  }, [
    accessConfig.handEnabled,
    accessConfig.eyeEnabled,
    calibrating,
    triggerClickAtPoint,
  ]);

  const handleStartCalibration = () => {
    calibrationSamplesRef.current = [];
    setCalibrationStep(0);
    setCalibrating(true);
  };

  const handleCaptureCalibrationPoint = useCallback(() => {
    const target = CALIBRATION_TARGETS[calibrationStep];
    if (!target) return;

    calibrationSamplesRef.current.push({
      screenX: target.xPct / 100,
      screenY: target.yPct / 100,
      rawX: rawEyeRef.current.x,
      rawY: rawEyeRef.current.y,
    });

    if (calibrationStep + 1 < CALIBRATION_TARGETS.length) {
      setCalibrationStep((prev) => prev + 1);
    } else {
      calibrationBoundsRef.current = computeCalibrationBounds(
        calibrationSamplesRef.current
      );
      setCalibrating(false);
      showToast('5-Point Eye Calibration saved.');
    }
  }, [calibrationStep, showToast]);

  // Allow Space key to capture calibration points hands-free
  useEffect(() => {
    if (!calibrating) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        e.preventDefault();
        handleCaptureCalibrationPoint();
      } else if (e.key === 'Escape') {
        setCalibrating(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [calibrating, handleCaptureCalibrationPoint]);

  return (
    <ErrorBoundary>
      <div className="min-h-dvh flex flex-col bg-[var(--bg-canvas)] text-[var(--text-primary)]">
        {/* Hidden shared video element used by MediaPipe across all views */}
        <video
          ref={trackerVideoRef}
          playsInline
          muted
          className="sr-only pointer-events-none"
        />

        <TopBar
          activeView={activeView}
          onNavigate={setActiveView}
          account={account}
          isSignedIn={Boolean(firebaseUser)}
          onSignInClick={handleSignIn}
          onSignOutClick={handleSignOut}
          darkMode={darkMode}
          onToggleDarkMode={() => setDarkMode((prev) => !prev)}
        />

        <main className="flex-1">
          {activeView === 'library' && (
            <StudentLibrary
              selectedGrade={selectedGrade}
              onSelectGrade={setSelectedGrade}
              searchQuery={searchQuery}
              onSearchChange={setSearchQuery}
              selectedSubject={selectedSubject}
              onSelectSubject={setSelectedSubject}
              onPreviewPdf={setPreviewPdf}
              onOpenAccessibility={() => setActiveView('accessibility')}
              onOpenTeacherPortal={() => setActiveView('teacher')}
            />
          )}

          {activeView === 'teacher' && (
            <TeacherStudio
              firebaseUser={firebaseUser}
              account={account}
              authLoading={authLoading}
              onSignIn={handleSignIn}
              onAccountUpdated={setAccount}
              onPreviewPdf={setPreviewPdf}
              onNotify={showToast}
            />
          )}

          {activeView === 'admin' && (
            <AdminPortalView
              firebaseUser={firebaseUser}
              account={account}
              authLoading={authLoading}
              onAdminSignIn={handleAdminSignIn}
              onSwitchToClasses={() => setActiveView('teacher')}
              onPreviewPdf={setPreviewPdf}
              onNotify={showToast}
            />
          )}

          {activeView === 'accessibility' && (
            <AccessibilityHub
              config={accessConfig}
              onChangeConfig={setAccessConfig}
              cameraStatus={cameraStatus}
              cameraError={cameraError}
              voiceSupported={voiceSupported}
              voiceError={voiceError}
              lastTranscript={lastTranscript}
              lastGestureLabel={lastGestureLabel}
              videoRef={hubVideoPreviewRef}
              onStartCalibration={handleStartCalibration}
              onTestVoiceCommand={executeVoicePhrase}
            />
          )}
        </main>

        <footer className="hidden md:block border-t border-[var(--border-hairline)] bg-[var(--bg-surface)] py-5 px-6">
          <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-4 text-xs text-[var(--text-muted)]">
            <span>
              EduDrive K-12 · Grades 01–12 Public Study PDF Library
            </span>
            <span>
              No Student Account Needed · Unlimited MB/GB Upload from This PC ·
              Voice, Hand & Eye Control
            </span>
          </div>
        </footer>

        <MobileBottomNav
          activeView={activeView}
          onNavigate={setActiveView}
        />

        <PdfPreviewModal
          pdf={previewPdf}
          onClose={() => setPreviewPdf(null)}
        />

        <HandsFreeOverlay
          config={accessConfig}
          cursorActive={cursorActive}
          cursorElRef={cursorElRef}
          dwellRingRef={dwellRingRef}
          lastTranscript={lastTranscript}
          lastGestureLabel={lastGestureLabel}
          calibrating={calibrating}
          calibrationStep={calibrationStep}
          calibrationPoints={CALIBRATION_TARGETS}
          onCaptureCalibrationPoint={handleCaptureCalibrationPoint}
          onCancelCalibration={() => setCalibrating(false)}
          onStopAll={() =>
            setAccessConfig((prev) => ({
              ...prev,
              voiceEnabled: false,
              handEnabled: false,
              eyeEnabled: false,
            }))
          }
          onOpenHub={() => setActiveView('accessibility')}
        />

        {toast && (
          <div
            role="status"
            aria-live="polite"
            className="fixed top-16 sm:top-20 right-4 z-60 max-w-sm rounded-xl border border-[var(--border-hairline)] bg-[var(--text-primary)] text-[var(--bg-canvas)] px-4 py-2.5 text-xs sm:text-sm font-medium shadow-lg"
          >
            {toast}
          </div>
        )}
      </div>
    </ErrorBoundary>
  );
}
