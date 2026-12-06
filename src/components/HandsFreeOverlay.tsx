import React from 'react';
import { Eye, Hand, Mic, MicOff, X } from 'lucide-react';
import type { AccessibilityConfig } from '../types';

interface HandsFreeOverlayProps {
  config: AccessibilityConfig;
  cursorActive: boolean;
  cursorElRef: React.RefObject<HTMLDivElement | null>;
  dwellRingRef: React.RefObject<SVGCircleElement | null>;
  lastTranscript: string;
  lastGestureLabel: string;
  calibrating: boolean;
  calibrationStep: number;
  calibrationPoints: Array<{ label: string; xPct: number; yPct: number }>;
  onCaptureCalibrationPoint: () => void;
  onCancelCalibration: () => void;
  onStopAll: () => void;
  onOpenHub: () => void;
}

export const CURSOR_RING_CIRCUMFERENCE = 2 * Math.PI * 18;

export const HandsFreeOverlay: React.FC<HandsFreeOverlayProps> = ({
  config,
  cursorActive,
  cursorElRef,
  dwellRingRef,
  lastTranscript,
  lastGestureLabel,
  calibrating,
  calibrationStep,
  calibrationPoints,
  onCaptureCalibrationPoint,
  onCancelCalibration,
  onStopAll,
  onOpenHub,
}) => {
  const anyActive =
    config.voiceEnabled || config.handEnabled || config.eyeEnabled;

  return (
    <>
      {/* Zero-rerender 60fps Virtual Accessibility Cursor (Hand or Eye) */}
      <div
        ref={cursorElRef}
        aria-hidden="true"
        className={`fixed top-0 left-0 z-70 pointer-events-none will-change-transform ${
          cursorActive && (config.handEnabled || config.eyeEnabled)
            ? 'opacity-100'
            : 'opacity-0'
        }`}
        style={{ transform: 'translate3d(-100px, -100px, 0)' }}
      >
        <svg width="44" height="44" viewBox="0 0 44 44">
          <circle
            cx="22"
            cy="22"
            r="18"
            fill="rgba(29, 78, 216, 0.14)"
            stroke="rgba(29, 78, 216, 0.45)"
            strokeWidth="2.5"
          />
          <circle
            ref={dwellRingRef}
            cx="22"
            cy="22"
            r="18"
            fill="none"
            stroke="#1d4ed8"
            strokeWidth="3.5"
            strokeLinecap="round"
            strokeDasharray={CURSOR_RING_CIRCUMFERENCE}
            strokeDashoffset={CURSOR_RING_CIRCUMFERENCE}
            transform="rotate(-90 22 22)"
          />
          <circle cx="22" cy="22" r="4.5" fill="#1d4ed8" />
        </svg>
      </div>

      {/* 5-Point Eye Calibration Overlay */}
      {calibrating && calibrationPoints[calibrationStep] && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-80 bg-slate-950/85 backdrop-blur-md flex flex-col items-center justify-center p-6 text-white"
        >
          <div className="max-w-md text-center space-y-2 mb-6">
            <p className="font-mono-tabular text-xs text-blue-300">
              Calibration Point {calibrationStep + 1} of{' '}
              {calibrationPoints.length}
            </p>
            <h2 className="text-xl font-bold">
              Look directly at the blue target (
              {calibrationPoints[calibrationStep].label})
            </h2>
            <p className="text-sm text-slate-300">
              Keep your head steady, focus on the blue dot, and tap Capture (or
              press Space).
            </p>
          </div>

          <button
            type="button"
            onClick={onCaptureCalibrationPoint}
            style={{
              left: `${calibrationPoints[calibrationStep].xPct}%`,
              top: `${calibrationPoints[calibrationStep].yPct}%`,
            }}
            className="fixed -translate-x-1/2 -translate-y-1/2 w-14 h-14 rounded-full bg-blue-600 hover:bg-blue-500 border-4 border-white shadow-2xl flex items-center justify-center text-xs font-bold cursor-pointer"
          >
            Look
          </button>

          <div className="fixed bottom-8 flex items-center gap-3">
            <button
              type="button"
              onClick={onCaptureCalibrationPoint}
              className="min-h-[44px] px-5 rounded-xl bg-blue-600 text-white text-sm font-semibold hover:bg-blue-500 cursor-pointer"
            >
              Capture Gaze Point
            </button>
            <button
              type="button"
              onClick={onCancelCalibration}
              className="min-h-[44px] px-4 rounded-xl border border-slate-600 text-slate-200 text-sm font-medium hover:bg-slate-800 cursor-pointer"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* Compact Floating Status Bar */}
      {anyActive && (
        <div className="fixed bottom-16 md:bottom-5 right-3 sm:right-5 z-45 max-w-[calc(100vw-24px)] sm:max-w-sm rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)]/95 backdrop-blur-md shadow-lg px-3.5 py-2.5 flex items-center gap-3">
          <button
            type="button"
            onClick={onOpenHub}
            className="flex items-center gap-2 min-w-0 text-left cursor-pointer"
          >
            <div className="flex items-center gap-1.5 text-[var(--accent-primary)] shrink-0">
              {config.voiceEnabled && <Mic className="w-4 h-4" />}
              {config.handEnabled && <Hand className="w-4 h-4" />}
              {config.eyeEnabled && <Eye className="w-4 h-4" />}
            </div>
            <div className="min-w-0">
              <p className="text-xs font-semibold text-[var(--text-primary)] truncate">
                Hands-Free Active
              </p>
              <p className="text-[11px] text-[var(--text-muted)] truncate">
                {lastGestureLabel ||
                  lastTranscript ||
                  'Say "Grade 8", pinch, or dwell'}
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={onStopAll}
            aria-label="Turn off hands-free controls"
            className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer shrink-0"
          >
            {config.voiceEnabled && !config.handEnabled && !config.eyeEnabled ? (
              <MicOff className="w-4 h-4" />
            ) : (
              <X className="w-4 h-4" />
            )}
          </button>
        </div>
      )}
    </>
  );
};
