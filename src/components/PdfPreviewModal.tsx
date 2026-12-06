import React, { useEffect, useState } from 'react';
import { Download, ExternalLink, RefreshCw, X } from 'lucide-react';
import {
  formatFileSize,
  getDirectStreamUrl,
  getSafePdfDownloadName,
  loadPdfViewerUrl,
} from '../lib/pdfStorage';
import type { GradePdf } from '../types';

interface PdfPreviewModalProps {
  pdf: GradePdf | null;
  onClose: () => void;
}

export const PdfPreviewModal: React.FC<PdfPreviewModalProps> = ({
  pdf,
  onClose,
}) => {
  const [viewerUrl, setViewerUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!pdf) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [pdf, onClose]);

  useEffect(() => {
    if (!pdf) {
      setViewerUrl(null);
      setError(null);
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError(null);
    setViewerUrl(null);

    loadPdfViewerUrl(pdf)
      .then((url) => {
        if (!cancelled) {
          setViewerUrl(url);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(
            err instanceof Error
              ? err.message
              : 'Unable to load this PDF preview.'
          );
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [pdf]);

  if (!pdf) return null;

  const downloadName = getSafePdfDownloadName(pdf);
  const downloadHref =
    pdf.chunkCount === 0 ? getDirectStreamUrl(pdf, true) : viewerUrl || '#';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="pdf-preview-title"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/65 backdrop-blur-sm sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-5xl h-[92dvh] sm:h-[88dvh] rounded-t-3xl sm:rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] flex flex-col overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sm:hidden pt-2.5 pb-1 flex justify-center">
          <div className="w-10 h-1 rounded-full bg-slate-300 dark:bg-slate-700" />
        </div>

        <div className="px-4 sm:px-6 py-3.5 border-b border-[var(--border-hairline)] flex items-start justify-between gap-4">
          <div className="min-w-0">
            <h2
              id="pdf-preview-title"
              className="text-base sm:text-lg font-bold text-[var(--text-primary)] truncate"
            >
              {pdf.title}
            </h2>
            <p className="text-xs sm:text-sm text-[var(--text-muted)] mt-0.5 truncate">
              <span className="font-mono-tabular font-semibold text-[var(--accent-primary)]">
                Grade {String(pdf.grade).padStart(2, '0')}
              </span>
              <span aria-hidden="true"> · </span>
              <span>{pdf.subject}</span>
              {pdf.chapter ? (
                <>
                  <span aria-hidden="true"> · </span>
                  <span>{pdf.chapter}</span>
                </>
              ) : null}
              <span aria-hidden="true"> · </span>
              <span>By {pdf.teacherName}</span>
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {viewerUrl && (
              <>
                <a
                  href={viewerUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="hidden sm:inline-flex items-center gap-1.5 px-3 py-2 min-h-[44px] rounded-xl border border-[var(--border-hairline)] text-xs sm:text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] transition-colors whitespace-nowrap"
                >
                  <span>Open Tab</span>
                  <ExternalLink className="w-4 h-4" />
                </a>
                <a
                  href={downloadHref}
                  download={downloadName}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[44px] rounded-xl bg-[var(--accent-primary)] text-white text-xs sm:text-sm font-medium hover:bg-[var(--accent-hover)] transition-colors whitespace-nowrap"
                >
                  <Download className="w-4 h-4" />
                  <span>Download PDF</span>
                </a>
              </>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close preview"
              data-voice-cmd="close preview"
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border border-[var(--border-hairline)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="flex-1 bg-[var(--bg-subtle)] relative flex items-center justify-center">
          {loading ? (
            <div className="flex flex-col items-center gap-2.5 text-sm text-[var(--text-secondary)]">
              <RefreshCw className="w-6 h-6 text-[var(--accent-primary)] animate-spin" />
              <span>Opening streamed PDF preview...</span>
            </div>
          ) : error ? (
            <div className="max-w-md mx-auto p-6 text-center text-sm text-red-600 dark:text-red-400">
              {error}
            </div>
          ) : viewerUrl ? (
            <iframe
              title={`PDF preview of ${pdf.title}`}
              src={viewerUrl}
              className="w-full h-full border-0"
            />
          ) : null}
        </div>

        <div className="px-4 sm:px-6 py-2.5 border-t border-[var(--border-hairline)] bg-[var(--bg-surface)] flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--text-muted)]">
          <span className="font-mono-tabular">
            {pdf.fileName} · {formatFileSize(pdf.fileSizeBytes)}
          </span>
          {pdf.schoolName ? <span>{pdf.schoolName}</span> : null}
        </div>
      </div>
    </div>
  );
};
