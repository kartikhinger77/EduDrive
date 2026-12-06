import React, { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  FileText,
  FolderUp,
  HardDriveUpload,
  RefreshCw,
  UploadCloud,
  X,
} from 'lucide-react';
import { createGradePdf, updateGradePdf } from '../lib/db';
import {
  formatFileSize,
  formatTransferSpeed,
  type UploadProgressInfo,
} from '../lib/pdfStorage';
import {
  BLUEPRINT_LIMITS,
  GRADES,
  SUBJECT_OPTIONS,
  type GradePdf,
  type PdfStatus,
  type UserAccount,
} from '../types';

interface PublishPdfModalProps {
  open: boolean;
  editingPdf: GradePdf | null;
  account: UserAccount;
  onClose: () => void;
  onSaved: (message: string) => void;
}

type UploadMode = 'single' | 'folder';

function formatEta(seconds: number | null): string {
  if (seconds === null || !Number.isFinite(seconds)) return 'Calculating...';
  if (seconds <= 1) return 'Finishing...';
  if (seconds < 60) return `~${seconds}s left`;
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `~${mins}m ${secs}s left`;
}

function getSubfolderChapter(file: File, fallbackChapter: string): string {
  if (fallbackChapter.trim()) return fallbackChapter.trim();
  const rel = (file as File & { webkitRelativePath?: string }).webkitRelativePath;
  if (!rel) return '';
  const parts = rel.split('/').filter(Boolean);
  if (parts.length >= 3) {
    return parts.slice(1, -1).join(' / ').slice(0, BLUEPRINT_LIMITS.PDF_CHAPTER_MAX);
  }
  return '';
}

export const PublishPdfModal: React.FC<PublishPdfModalProps> = ({
  open,
  editingPdf,
  account,
  onClose,
  onSaved,
}) => {
  const [uploadMode, setUploadMode] = useState<UploadMode>('single');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [grade, setGrade] = useState<number>(8);
  const [subject, setSubject] = useState<string>('Mathematics');
  const [chapter, setChapter] = useState('');
  const [status, setStatus] = useState<PdfStatus>('published');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [folderFiles, setFolderFiles] = useState<File[]>([]);
  const [batchIndex, setBatchIndex] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [progress, setProgress] = useState<UploadProgressInfo | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setSelectedFile(null);
    setFolderFiles([]);
    setBatchIndex(0);
    setProgress(null);
    setIsDragging(false);
    setUploadMode('single');

    if (editingPdf) {
      setTitle(editingPdf.title);
      setDescription(editingPdf.description);
      setGrade(editingPdf.grade);
      setSubject(editingPdf.subject);
      setChapter(editingPdf.chapter);
      setStatus(editingPdf.status);
    } else {
      setTitle('');
      setDescription('');
      setGrade(account.gradesTaught[0] ?? 8);
      setSubject(account.subjects[0] ?? 'Mathematics');
      setChapter('');
      setStatus('published');
    }
  }, [open, editingPdf, account]);

  if (!open) return null;

  const isPdfFile = (file: File) =>
    file.size > 0 &&
    (file.type === 'application/pdf' ||
      file.name.toLowerCase().endsWith('.pdf'));

  const handleSelectLocalFile = (file: File | undefined) => {
    if (!file) return;
    setError(null);

    if (!isPdfFile(file)) {
      setError('Please select a valid non-empty PDF file (.pdf) from This PC.');
      return;
    }

    setSelectedFile(file);
    if (!title.trim()) {
      setTitle(
        file.name.replace(/\.pdf$/i, '').slice(0, BLUEPRINT_LIMITS.PDF_TITLE_MAX)
      );
    }
  };

  const handleSelectFolderFiles = (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setError(null);
    const pdfs = Array.from(fileList).filter(isPdfFile);
    if (pdfs.length === 0) {
      setError('No valid .pdf files were found inside the selected folder.');
      return;
    }
    setFolderFiles(pdfs);
  };

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (uploadMode === 'folder') {
      handleSelectFolderFiles(e.target.files);
    } else {
      handleSelectLocalFile(e.target.files?.[0]);
    }
    e.target.value = '';
  };

  const handleDrop = (e: React.DragEvent<HTMLLabelElement>) => {
    e.preventDefault();
    setIsDragging(false);
    if (saving) return;
    if (uploadMode === 'folder') {
      handleSelectFolderFiles(e.dataTransfer.files);
    } else {
      handleSelectLocalFile(e.dataTransfer.files?.[0]);
    }
  };

  const handleCancelUpload = () => {
    if (saving && abortControllerRef.current) {
      abortControllerRef.current.abort();
      return;
    }
    onClose();
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!editingPdf && uploadMode === 'single' && !selectedFile) {
      setError('Please choose a PDF file from This PC to upload.');
      return;
    }

    if (!editingPdf && uploadMode === 'folder' && folderFiles.length === 0) {
      setError('Please select a folder containing .pdf files from This PC.');
      return;
    }

    const controller = new AbortController();
    abortControllerRef.current = controller;
    setSaving(true);

    try {
      if (editingPdf) {
        if (selectedFile) {
          setProgress({
            percent: 1,
            loadedBytes: 0,
            totalBytes: selectedFile.size,
            speedBps: 0,
            etaSeconds: null,
          });
        }
        await updateGradePdf(
          editingPdf.id,
          {
            title,
            description,
            grade,
            subject,
            chapter,
            fileName: editingPdf.fileName,
            fileSizeBytes: editingPdf.fileSizeBytes,
            chunkCount: editingPdf.chunkCount,
            uploadId: editingPdf.uploadId,
            teacherName: editingPdf.teacherName || account.displayName,
            schoolName: editingPdf.schoolName || account.schoolName,
            status,
            replacementFile: selectedFile,
            onProgress: (info) => setProgress(info),
            abortSignal: controller.signal,
          },
          account.role === 'admin'
        );
        onSaved('Study PDF updated successfully.');
      } else if (uploadMode === 'folder') {
        let totalUploadedBytes = 0;
        for (let i = 0; i < folderFiles.length; i++) {
          if (controller.signal.aborted) {
            throw new Error('Upload cancelled.');
          }
          const file = folderFiles[i];
          setBatchIndex(i + 1);
          setProgress({
            percent: 1,
            loadedBytes: 0,
            totalBytes: file.size,
            speedBps: 0,
            etaSeconds: null,
          });

          const fileTitle =
            file.name
              .replace(/\.pdf$/i, '')
              .replace(/[_-]+/g, ' ')
              .trim()
              .slice(0, BLUEPRINT_LIMITS.PDF_TITLE_MAX) || 'Study Document';

          await createGradePdf({
            title: fileTitle.length >= 2 ? fileTitle : `${fileTitle} PDF`,
            description,
            grade,
            subject,
            chapter: getSubfolderChapter(file, chapter),
            file,
            teacherUid: account.uid,
            teacherName: account.displayName,
            schoolName: account.schoolName,
            onProgress: (info) => setProgress(info),
            abortSignal: controller.signal,
          });
          totalUploadedBytes += file.size;
        }
        onSaved(
          `Uploaded folder (${folderFiles.length} PDFs · ${formatFileSize(totalUploadedBytes)}) to Grade ${String(grade).padStart(2, '0')}.`
        );
      } else if (selectedFile) {
        setProgress({
          percent: 1,
          loadedBytes: 0,
          totalBytes: selectedFile.size,
          speedBps: 0,
          etaSeconds: null,
        });
        await createGradePdf({
          title,
          description,
          grade,
          subject,
          chapter,
          file: selectedFile,
          teacherUid: account.uid,
          teacherName: account.displayName,
          schoolName: account.schoolName,
          onProgress: (info) => setProgress(info),
          abortSignal: controller.signal,
        });
        onSaved(
          `Uploaded (${formatFileSize(selectedFile.size)}) & published to Grade ${String(grade).padStart(2, '0')}.`
        );
      }
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to upload study PDF.'
      );
    } finally {
      abortControllerRef.current = null;
      setSaving(false);
    }
  };

  const pct = progress?.percent ?? 0;
  const folderTotalBytes = folderFiles.reduce((s, f) => s + f.size, 0);
  const folderInputProps =
    uploadMode === 'folder'
      ? ({
          multiple: true,
          webkitdirectory: '',
          directory: '',
        } as React.InputHTMLAttributes<HTMLInputElement>)
      : {};

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="publish-pdf-title"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-sm sm:p-4"
      onClick={() => !saving && onClose()}
    >
      <div
        className="w-full sm:max-w-2xl max-h-[92dvh] rounded-t-3xl sm:rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] flex flex-col overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 sm:px-6 py-4 border-b border-[var(--border-hairline)] flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[var(--accent-soft)] text-[var(--accent-primary)] flex items-center justify-center shrink-0">
              {uploadMode === 'folder' ? (
                <FolderUp className="w-4 h-4" />
              ) : (
                <HardDriveUpload className="w-4 h-4" />
              )}
            </div>
            <div className="min-w-0">
              <h2
                id="publish-pdf-title"
                className="text-base sm:text-lg font-bold text-[var(--text-primary)] truncate"
              >
                {editingPdf
                  ? 'Edit Grade 1–12 Study PDF'
                  : 'Upload PDF or Folder from This PC'}
              </h2>
              <p className="text-xs text-[var(--text-muted)] truncate">
                Streaming chunked upload · Supports unlimited MB & multi-GB files
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            aria-label="Close modal"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] transition-colors cursor-pointer disabled:opacity-40"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form
          onSubmit={handleSave}
          className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-5"
        >
          {error && (
            <div className="rounded-xl border border-red-300 dark:border-red-900 bg-red-50 dark:bg-red-950/40 px-4 py-3 text-sm text-red-700 dark:text-red-300">
              {error}
            </div>
          )}

          {!editingPdf && (
            <div className="flex items-center gap-1 p-1 rounded-xl bg-[var(--bg-subtle)] w-fit">
              <button
                type="button"
                disabled={saving}
                onClick={() => {
                  setUploadMode('single');
                  setError(null);
                }}
                className={`min-h-[38px] px-3.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  uploadMode === 'single'
                    ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                Single PDF
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => {
                  setUploadMode('folder');
                  setError(null);
                }}
                className={`min-h-[38px] px-3.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  uploadMode === 'folder'
                    ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                Upload Folder
              </button>
            </div>
          )}

          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[var(--text-secondary)]">
                {uploadMode === 'folder'
                  ? '1. Choose a Folder of PDFs from This PC (Unlimited MB / GB) *'
                  : '1. Choose PDF from This PC (Unlimited MB / GB) *'}
              </span>
              <span className="text-xs font-mono-tabular text-[var(--accent-primary)] font-medium">
                8 MB streaming chunks
              </span>
            </div>

            <label
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={handleDrop}
              className={`block rounded-2xl border-2 border-dashed p-5 sm:p-6 text-center transition-colors cursor-pointer ${
                isDragging
                  ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)]'
                  : 'border-[var(--border-hairline)] bg-[var(--bg-canvas)] hover:border-[var(--accent-primary)]'
              }`}
            >
              <input
                type="file"
                accept="application/pdf,.pdf"
                disabled={saving}
                onChange={handleFileInputChange}
                className="sr-only"
                {...folderInputProps}
              />
              <div className="flex flex-col items-center gap-2">
                {saving ? (
                  <RefreshCw className="w-7 h-7 text-[var(--accent-primary)] animate-spin" />
                ) : uploadMode === 'folder' ? (
                  <FolderUp className="w-7 h-7 text-[var(--accent-primary)]" />
                ) : (
                  <UploadCloud className="w-7 h-7 text-[var(--accent-primary)]" />
                )}
                <div className="space-y-0.5">
                  <p className="text-sm font-semibold text-[var(--text-primary)]">
                    {saving
                      ? uploadMode === 'folder'
                        ? `Uploading file ${batchIndex} of ${folderFiles.length} (${pct}%)...`
                        : `Streaming to library (${pct}%)...`
                      : editingPdf
                        ? 'Select a replacement PDF from This PC (optional)'
                        : uploadMode === 'folder'
                          ? 'Click to select a folder of PDFs from This PC'
                          : 'Select any size PDF from This PC or drag & drop'}
                  </p>
                  <p className="text-xs text-[var(--text-muted)]">
                    {uploadMode === 'folder'
                      ? 'Automatically imports every .pdf file inside the folder and subfolders'
                      : 'Works smoothly for small worksheets, 500 MB textbooks, and multi-GB archives'}
                  </p>
                </div>
              </div>

              {saving && progress && (
                <div className="mt-4 max-w-md mx-auto space-y-2 text-left">
                  <div className="h-2.5 w-full rounded-full bg-[var(--bg-subtle)] overflow-hidden">
                    <div
                      className="h-full bg-[var(--accent-primary)] transition-all duration-150"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono-tabular text-[var(--text-secondary)]">
                    <span>
                      {formatFileSize(progress.loadedBytes)} /{' '}
                      {formatFileSize(progress.totalBytes)}
                    </span>
                    <span>
                      {formatTransferSpeed(progress.speedBps)} ·{' '}
                      {formatEta(progress.etaSeconds)}
                    </span>
                  </div>
                </div>
              )}
            </label>

            {uploadMode === 'folder' && folderFiles.length > 0 ? (
              <div className="rounded-xl border border-emerald-300 dark:border-emerald-900/70 bg-emerald-50/70 dark:bg-emerald-950/30 px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs sm:text-sm">
                <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-300 min-w-0">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span className="truncate font-medium">
                    {folderFiles.length} PDF files ready from folder
                  </span>
                </div>
                <span className="font-mono-tabular text-xs font-semibold text-emerald-700 dark:text-emerald-300 shrink-0">
                  {formatFileSize(folderTotalBytes)}
                </span>
              </div>
            ) : selectedFile ? (
              <div className="rounded-xl border border-emerald-300 dark:border-emerald-900/70 bg-emerald-50/70 dark:bg-emerald-950/30 px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs sm:text-sm">
                <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-300 min-w-0">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span className="truncate font-medium">
                    {selectedFile.name}
                  </span>
                </div>
                <span className="font-mono-tabular text-xs font-semibold text-emerald-700 dark:text-emerald-300 shrink-0">
                  {formatFileSize(selectedFile.size)}
                </span>
              </div>
            ) : editingPdf ? (
              <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs sm:text-sm">
                <div className="flex items-center gap-2 text-[var(--text-primary)] min-w-0">
                  <FileText className="w-4 h-4 text-[var(--accent-primary)] shrink-0" />
                  <span className="truncate font-medium">
                    {editingPdf.fileName}
                  </span>
                </div>
                <span className="font-mono-tabular text-xs text-[var(--text-muted)] shrink-0">
                  {formatFileSize(editingPdf.fileSizeBytes)}
                </span>
              </div>
            ) : null}
          </div>

          <div className="space-y-2">
            <span className="text-xs font-semibold text-[var(--text-secondary)] block">
              2. Target Grade Level (01–12) *
            </span>
            <div className="grid grid-cols-6 sm:grid-cols-12 gap-1.5">
              {GRADES.map((g) => (
                <button
                  key={g}
                  type="button"
                  disabled={saving}
                  onClick={() => setGrade(g)}
                  className={`min-h-[40px] rounded-lg font-mono-tabular text-xs font-semibold border transition-colors cursor-pointer disabled:opacity-60 ${
                    grade === g
                      ? 'bg-[var(--accent-primary)] text-white border-[var(--accent-primary)]'
                      : 'bg-[var(--bg-canvas)] text-[var(--text-secondary)] border-[var(--border-hairline)] hover:border-[var(--border-strong)]'
                  }`}
                >
                  {String(g).padStart(2, '0')}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {uploadMode === 'single' ? (
              <label className="block space-y-1.5">
                <span className="text-xs font-semibold text-[var(--text-secondary)]">
                  PDF Title *
                </span>
                <input
                  type="text"
                  required
                  disabled={saving}
                  minLength={BLUEPRINT_LIMITS.PDF_TITLE_MIN}
                  maxLength={BLUEPRINT_LIMITS.PDF_TITLE_MAX}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Complete Physics Textbook & Labs"
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-sm text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-primary)]"
                />
              </label>
            ) : (
              <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3.5 py-2.5 flex flex-col justify-center">
                <span className="text-xs font-semibold text-[var(--text-secondary)]">
                  Titles & Subfolders
                </span>
                <span className="text-xs text-[var(--text-muted)] mt-0.5">
                  Each PDF uses its filename as title and subfolder as chapter
                </span>
              </div>
            )}

            <label className="block space-y-1.5">
              <span className="text-xs font-semibold text-[var(--text-secondary)]">
                Subject *
              </span>
              <select
                disabled={saving}
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-sm text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-primary)]"
              >
                {SUBJECT_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="block space-y-1.5">
              <span className="text-xs font-semibold text-[var(--text-secondary)]">
                Chapter / Unit (Optional)
              </span>
              <input
                type="text"
                disabled={saving}
                maxLength={BLUEPRINT_LIMITS.PDF_CHAPTER_MAX}
                value={chapter}
                onChange={(e) => setChapter(e.target.value)}
                placeholder="e.g. Units 1–8 Complete"
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-sm text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-primary)]"
              />
            </label>

            {editingPdf && (
              <label className="block space-y-1.5">
                <span className="text-xs font-semibold text-[var(--text-secondary)]">
                  Visibility Status
                </span>
                <select
                  disabled={saving}
                  value={status}
                  onChange={(e) => setStatus(e.target.value as PdfStatus)}
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-sm text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-primary)]"
                >
                  <option value="published">
                    Published (Visible to Students)
                  </option>
                  <option value="archived">Archived (Hidden)</option>
                </select>
              </label>
            )}
          </div>

          <label className="block space-y-1.5">
            <span className="text-xs font-semibold text-[var(--text-secondary)]">
              Summary / Study Notes Description
            </span>
            <textarea
              rows={3}
              disabled={saving}
              maxLength={BLUEPRINT_LIMITS.PDF_DESC_MAX}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Key chapters, solved problems, and reference diagrams included..."
              className="w-full p-3.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-sm text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-primary)]"
            />
          </label>

          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={handleCancelUpload}
              className="min-h-[44px] px-4 rounded-xl border border-[var(--border-hairline)] text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] transition-colors cursor-pointer whitespace-nowrap"
            >
              {saving ? 'Abort Upload' : 'Cancel'}
            </button>
            <button
              type="submit"
              disabled={saving}
              className="min-h-[44px] px-6 rounded-xl bg-[var(--accent-primary)] text-white text-sm font-semibold hover:bg-[var(--accent-hover)] transition-colors cursor-pointer whitespace-nowrap disabled:opacity-60"
            >
              {saving
                ? `Uploading (${pct}%)...`
                : editingPdf
                  ? 'Save Changes'
                  : uploadMode === 'folder'
                    ? `Upload Folder to Grade ${String(grade).padStart(2, '0')}`
                    : `Upload & Publish to Grade ${String(grade).padStart(2, '0')}`}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
