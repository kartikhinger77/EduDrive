import React from 'react';
import {
  Camera,
  Crosshair,
  Eye,
  Hand,
  Mic,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { AccessibilityConfig } from '../types';

interface AccessibilityHubProps {
  config: AccessibilityConfig;
  onChangeConfig: (next: AccessibilityConfig) => void;
  cameraStatus: 'idle' | 'starting' | 'active' | 'error';
  cameraError: string | null;
  voiceSupported: boolean;
  voiceError: string | null;
  lastTranscript: string;
  lastGestureLabel: string;
  videoRef: React.RefObject<HTMLVideoElement | null>;
  onStartCalibration: () => void;
  onTestVoiceCommand: (phrase: string) => void;
}

const SAMPLE_VOICE_COMMANDS = [
  'Grade 8',
  'Grade 12',
  'All Grades',
  'Physics',
  'Mathematics',
  'Scroll down',
  'Preview first PDF',
  'Download PDF',
];

export const AccessibilityHub: React.FC<AccessibilityHubProps> = ({
  config,
  onChangeConfig,
  cameraStatus,
  cameraError,
  voiceSupported,
  voiceError,
  lastTranscript,
  lastGestureLabel,
  videoRef,
  onStartCalibration,
  onTestVoiceCommand,
}) => {
  const showCameraPreview = config.handEnabled || config.eyeEnabled;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 pt-6 sm:pt-10 pb-24 md:pb-14 space-y-6">
      <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 sm:p-8 space-y-3">
        <p className="text-xs font-medium text-[var(--text-muted)]">
          On-Device Assistive Suite · Privacy-First Browser Processing
        </p>
        <h1 className="fluid-section-title font-bold text-[var(--text-primary)]">
          Voice, Hand Gesture & Eye Control Hub
        </h1>
        <p className="text-sm sm:text-base text-[var(--text-secondary)] max-w-2xl leading-relaxed">
          Navigate Grades 1 to 12, filter subjects, preview PDFs, and download
          study materials completely hands-free. All webcam landmark tracking
          runs locally inside your browser—no video ever leaves your device.
        </p>
      </section>

      {/* Three Control Modality Cards */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-4 sm:gap-5">
        {/* Voice Control Card */}
        <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-4 flex flex-col justify-between">
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="w-10 h-10 rounded-xl bg-[var(--accent-soft)] text-[var(--accent-primary)] flex items-center justify-center">
                <Mic className="w-5 h-5" />
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={config.voiceEnabled}
                onClick={() =>
                  onChangeConfig({
                    ...config,
                    voiceEnabled: !config.voiceEnabled,
                  })
                }
                disabled={!voiceSupported}
                className={`min-h-[40px] px-4 rounded-xl text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50 ${
                  config.voiceEnabled
                    ? 'bg-[var(--accent-primary)] text-white'
                    : 'bg-[var(--bg-subtle)] text-[var(--text-primary)]'
                }`}
              >
                {config.voiceEnabled ? 'Voice On' : 'Enable Voice'}
              </button>
            </div>
            <h2 className="text-base font-bold text-[var(--text-primary)]">
              Voice Control
            </h2>
            <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
              Speak commands like “Grade 10”, “Physics”, “Scroll down”, or
              “Download PDF” via browser Speech Recognition.
            </p>
            {!voiceSupported && (
              <p className="text-xs text-amber-600 dark:text-amber-400">
                Web Speech Recognition is unavailable in this browser. Use the
                clickable quick commands below to test.
              </p>
            )}
            {voiceError && (
              <p className="text-xs text-red-600 dark:text-red-400">
                {voiceError}
              </p>
            )}
          </div>

          <div className="pt-3 border-t border-[var(--border-hairline)] flex items-center justify-between gap-2">
            <span className="text-xs text-[var(--text-muted)]">
              Spoken Feedback
            </span>
            <button
              type="button"
              onClick={() =>
                onChangeConfig({
                  ...config,
                  audioFeedback: !config.audioFeedback,
                })
              }
              className="min-h-[38px] px-3 rounded-lg border border-[var(--border-hairline)] text-xs font-medium text-[var(--text-primary)] inline-flex items-center gap-1.5 cursor-pointer"
            >
              {config.audioFeedback ? (
                <>
                  <Volume2 className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
                  <span>Audio On</span>
                </>
              ) : (
                <>
                  <VolumeX className="w-3.5 h-3.5 text-[var(--text-muted)]" />
                  <span>Muted</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Hand Gesture Control Card */}
        <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-4 flex flex-col justify-between">
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="w-10 h-10 rounded-xl bg-[var(--accent-soft)] text-[var(--accent-primary)] flex items-center justify-center">
                <Hand className="w-5 h-5" />
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={config.handEnabled}
                onClick={() =>
                  onChangeConfig({
                    ...config,
                    handEnabled: !config.handEnabled,
                  })
                }
                className={`min-h-[40px] px-4 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                  config.handEnabled
                    ? 'bg-[var(--accent-primary)] text-white'
                    : 'bg-[var(--bg-subtle)] text-[var(--text-primary)]'
                }`}
              >
                {config.handEnabled ? 'Hand On' : 'Enable Hand'}
              </button>
            </div>
            <h2 className="text-base font-bold text-[var(--text-primary)]">
              Webcam Hand Gestures
            </h2>
            <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
              Point with your index finger to steer the cursor, pinch thumb +
              index to click, or hold two fingers up to scroll smoothly.
            </p>
          </div>

          <div className="pt-3 border-t border-[var(--border-hairline)] text-xs text-[var(--text-muted)]">
            Pinch = Click · Two-Finger Move = Scroll · Swipe = Next/Prev Grade
          </div>
        </div>

        {/* Eye Gaze & Blink Control Card */}
        <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-4 flex flex-col justify-between">
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="w-10 h-10 rounded-xl bg-[var(--accent-soft)] text-[var(--accent-primary)] flex items-center justify-center">
                <Eye className="w-5 h-5" />
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={config.eyeEnabled}
                onClick={() =>
                  onChangeConfig({
                    ...config,
                    eyeEnabled: !config.eyeEnabled,
                  })
                }
                className={`min-h-[40px] px-4 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                  config.eyeEnabled
                    ? 'bg-[var(--accent-primary)] text-white'
                    : 'bg-[var(--bg-subtle)] text-[var(--text-primary)]'
                }`}
              >
                {config.eyeEnabled ? 'Eye On' : 'Enable Eye'}
              </button>
            </div>
            <h2 className="text-base font-bold text-[var(--text-primary)]">
              Eye Gaze & Blink Control
            </h2>
            <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
              Steer with iris tracking, dwell on any card or button to click, or
              hold a deliberate blink. Look near top/bottom edges to scroll.
            </p>
          </div>

          <div className="pt-3 border-t border-[var(--border-hairline)] flex items-center justify-between gap-2">
            <label className="text-xs text-[var(--text-muted)] flex items-center gap-2">
              <span>Dwell:</span>
              <span className="font-mono-tabular font-semibold text-[var(--text-primary)]">
                {config.dwellClickMs}ms
              </span>
            </label>
            <button
              type="button"
              onClick={onStartCalibration}
              disabled={!config.eyeEnabled}
              className="min-h-[38px] px-3 rounded-lg border border-[var(--border-hairline)] text-xs font-medium text-[var(--text-primary)] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-45"
            >
              <Crosshair className="w-3.5 h-3.5" />
              <span>5-Point Calibrate</span>
            </button>
          </div>
        </div>
      </section>

      {/* Dwell Sensitivity + Live Webcam Stage + Voice Test Runner */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Live Webcam Feed & Telemetry */}
        <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-base font-bold text-[var(--text-primary)]">
              Live Camera Tracking Feed
            </h2>
            <span className="text-xs font-medium text-[var(--text-muted)]">
              {cameraStatus === 'active'
                ? 'Camera Active'
                : cameraStatus === 'starting'
                  ? 'Loading MediaPipe Models...'
                  : cameraStatus === 'error'
                    ? 'Camera Unavailable'
                    : 'Camera Off'}
            </span>
          </div>

          {cameraError && (
            <div className="rounded-xl border border-red-300 dark:border-red-900 bg-red-50 dark:bg-red-950/40 p-3.5 text-xs sm:text-sm text-red-700 dark:text-red-300">
              {cameraError}
            </div>
          )}

          <div className="aspect-video rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)] overflow-hidden relative flex items-center justify-center">
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              className={`w-full h-full object-cover -scale-x-100 ${
                showCameraPreview && cameraStatus === 'active'
                  ? 'opacity-100'
                  : 'opacity-0 absolute pointer-events-none'
              }`}
            />
            {(!showCameraPreview || cameraStatus !== 'active') && (
              <div className="text-center px-6 space-y-2">
                <Camera className="w-8 h-8 text-[var(--text-muted)] mx-auto" />
                <p className="text-sm font-medium text-[var(--text-secondary)]">
                  {cameraStatus === 'starting'
                    ? 'Initializing on-device hand and iris tracking models...'
                    : 'Enable Hand Gestures or Eye Control above to start webcam tracking.'}
                </p>
              </div>
            )}
          </div>

          <div className="space-y-2 pt-1">
            <div className="flex items-center justify-between text-xs">
              <span className="text-[var(--text-secondary)] font-medium">
                Dwell Click Timing (ms)
              </span>
              <span className="font-mono-tabular font-semibold text-[var(--text-primary)]">
                {config.dwellClickMs} ms
              </span>
            </div>
            <input
              type="range"
              min={600}
              max={1500}
              step={50}
              value={config.dwellClickMs}
              onChange={(e) =>
                onChangeConfig({
                  ...config,
                  dwellClickMs: Number(e.target.value),
                })
              }
              aria-label="Dwell Click Timing in milliseconds"
              className="w-full accent-[var(--accent-primary)] cursor-pointer"
            />
            {lastGestureLabel && (
              <p className="text-xs text-[var(--accent-primary)] font-medium">
                Latest gesture event: {lastGestureLabel}
              </p>
            )}
          </div>
        </div>

        {/* Voice Command Simulator & Reference */}
        <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-bold text-[var(--text-primary)]">
              Voice Commands & Quick Test
            </h2>
            {lastTranscript && (
              <span className="text-xs text-[var(--accent-primary)] font-medium truncate max-w-[200px]">
                “{lastTranscript}”
              </span>
            )}
          </div>

          <p className="text-sm text-[var(--text-secondary)]">
            Speak any phrase below while Voice Control is active, or tap a
            command button to trigger it directly:
          </p>

          <div className="grid grid-cols-2 gap-2">
            {SAMPLE_VOICE_COMMANDS.map((phrase) => (
              <button
                key={phrase}
                type="button"
                onClick={() => onTestVoiceCommand(phrase)}
                className="min-h-[44px] px-3.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-xs sm:text-sm font-medium text-[var(--text-primary)] hover:border-[var(--accent-primary)] text-left transition-colors cursor-pointer"
              >
                “{phrase}”
              </button>
            ))}
          </div>

          <div className="rounded-xl bg-[var(--bg-subtle)] p-4 text-xs text-[var(--text-secondary)] space-y-1.5 leading-relaxed">
            <p className="font-semibold text-[var(--text-primary)]">
              Additional Supported Voice Phrases
            </p>
            <p>• “Grade 1” through “Grade 12” or “All grades”</p>
            <p>• “Search algebra” or “Find Newton laws”</p>
            <p>• “Teacher studio”, “Admin console”, “Scroll up”, “Dark mode”</p>
          </div>
        </div>
      </section>
    </div>
  );
};
