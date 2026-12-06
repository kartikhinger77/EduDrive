import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Download,
  Eye,
  FileText,
  Folder,
  FolderDown,
  LayoutGrid,
  Mic,
  RefreshCw,
  Search,
  Star,
  X,
} from 'lucide-react';
import { subscribePublishedPdfs } from '../lib/db';
import {
  downloadGradePdf,
  downloadPdfFolderZip,
  formatFileSize,
} from '../lib/pdfStorage';
import { GRADES, SUBJECT_OPTIONS, type GradePdf } from '../types';

interface StudentLibraryProps {
  selectedGrade: number | 'all';
  onSelectGrade: (grade: number | 'all') => void;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  selectedSubject: string;
  onSelectSubject: (subject: string) => void;
  onPreviewPdf: (pdf: GradePdf) => void;
  onOpenAccessibility: () => void;
  onOpenTeacherPortal: () => void;
}

type LibraryViewMode = 'files' | 'folders';

export const StudentLibrary: React.FC<StudentLibraryProps> = ({
  selectedGrade,
  onSelectGrade,
  searchQuery,
  onSearchChange,
  selectedSubject,
  onSelectSubject,
  onPreviewPdf,
  onOpenAccessibility,
  onOpenTeacherPortal,
}) => {
  const [pdfs, setPdfs] = useState<GradePdf[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [recentIds, setRecentIds] = useState<string[]>([]);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [downloadingFolderKey, setDownloadingFolderKey] = useState<string | null>(
    null
  );
  const [featuredOnly, setFeaturedOnly] = useState(false);
  const [viewMode, setViewMode] = useState<LibraryViewMode>('files');

  useEffect(() => {
    setLoading(true);
    setError(null);
    const unsub = subscribePublishedPdfs(
      selectedGrade,
      (items) => {
        setPdfs(items);
        setLoading(false);
      },
      (err) => {
        setError(err.message);
        setLoading(false);
      }
    );
    return unsub;
  }, [selectedGrade]);

  const availableSubjects = useMemo(() => {
    const found = new Set<string>(['All']);
    SUBJECT_OPTIONS.forEach((s) => found.add(s));
    pdfs.forEach((p) => {
      if (p.subject) found.add(p.subject);
    });
    return Array.from(found);
  }, [pdfs]);

  const libraryMetrics = useMemo(() => {
    let totalBytes = 0;
    let featuredCount = 0;
    const gradesSet = new Set<number>();
    const countsByGrade = new Map<number, number>();

    pdfs.forEach((p) => {
      totalBytes += p.fileSizeBytes || 0;
      if (p.featured) featuredCount += 1;
      gradesSet.add(p.grade);
      countsByGrade.set(p.grade, (countsByGrade.get(p.grade) || 0) + 1);
    });

    return {
      totalBytes,
      featuredCount,
      gradesCovered: gradesSet.size,
      countsByGrade,
    };
  }, [pdfs]);

  const filteredPdfs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return pdfs
      .filter((pdf) => {
        if (featuredOnly && !pdf.featured) return false;
        if (selectedSubject !== 'All' && pdf.subject !== selectedSubject) {
          return false;
        }
        if (!q) return true;
        return (
          pdf.title.toLowerCase().includes(q) ||
          pdf.subject.toLowerCase().includes(q) ||
          pdf.chapter.toLowerCase().includes(q) ||
          pdf.teacherName.toLowerCase().includes(q) ||
          pdf.description.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => Number(b.featured) - Number(a.featured));
  }, [pdfs, featuredOnly, selectedSubject, searchQuery]);

  const folderGroups = useMemo(() => {
    if (selectedGrade === 'all') {
      return GRADES.map((grade) => {
        const items = filteredPdfs.filter((p) => p.grade === grade);
        const totalBytes = items.reduce(
          (sum, p) => sum + (p.fileSizeBytes || 0),
          0
        );
        const subjects = Array.from(new Set(items.map((p) => p.subject)));
        return {
          key: `grade-${grade}`,
          title: `Grade ${String(grade).padStart(2, '0')} Folder`,
          subtitle:
            subjects.length > 0
              ? subjects.slice(0, 3).join(' · ')
              : 'No PDFs uploaded yet',
          zipName: `EduDrive-Grade-${String(grade).padStart(2, '0')}`,
          items,
          totalBytes,
          gradeFilter: grade as number | 'all',
          subjectFilter: null as string | null,
        };
      }).filter((g) => g.items.length > 0);
    }

    const bySubject = new Map<string, GradePdf[]>();
    filteredPdfs.forEach((p) => {
      const key = p.subject || 'General';
      const arr = bySubject.get(key) || [];
      arr.push(p);
      bySubject.set(key, arr);
    });

    return Array.from(bySubject.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([subject, items]) => ({
        key: `subject-${subject}`,
        title: `${subject} Folder`,
        subtitle: `Grade ${String(selectedGrade).padStart(2, '0')} · ${Array.from(
          new Set(items.map((i) => i.teacherName))
        )
          .slice(0, 2)
          .join(', ')}`,
        zipName: `EduDrive-Grade-${String(selectedGrade).padStart(2, '0')}-${subject.replace(/\s+/g, '-')}`,
        items,
        totalBytes: items.reduce((sum, p) => sum + (p.fileSizeBytes || 0), 0),
        gradeFilter: selectedGrade,
        subjectFilter: subject,
      }));
  }, [filteredPdfs, selectedGrade]);

  const trackRecentOpen = (id: string) => {
    setRecentIds((prev) => [id, ...prev.filter((x) => x !== id)].slice(0, 6));
  };

  const handleDownloadPdf = async (pdf: GradePdf) => {
    setDownloadingId(pdf.id);
    setError(null);
    try {
      await downloadGradePdf(pdf);
      trackRecentOpen(pdf.id);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to download this PDF.'
      );
    } finally {
      setDownloadingId(null);
    }
  };

  const handleDownloadFolder = async (
    items: GradePdf[],
    zipName: string,
    folderKey: string
  ) => {
    setDownloadingFolderKey(folderKey);
    setError(null);
    try {
      await downloadPdfFolderZip(items, zipName);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to prepare folder download.'
      );
    } finally {
      setDownloadingFolderKey(null);
    }
  };

  const currentFolderZipName = useMemo(() => {
    const gradePart =
      selectedGrade === 'all'
        ? 'Grades-01-12'
        : `Grade-${String(selectedGrade).padStart(2, '0')}`;
    const subjectPart =
      selectedSubject !== 'All'
        ? `-${selectedSubject.replace(/\s+/g, '-')}`
        : '';
    return `EduDrive-${gradePart}${subjectPart}`;
  }, [selectedGrade, selectedSubject]);

  const filteredTotalBytes = useMemo(
    () => filteredPdfs.reduce((sum, p) => sum + (p.fileSizeBytes || 0), 0),
    [filteredPdfs]
  );

  const hasActiveFilters =
    selectedGrade !== 'all' ||
    selectedSubject !== 'All' ||
    searchQuery.trim() !== '' ||
    featuredOnly;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 pt-6 sm:pt-9 pb-24 md:pb-16 space-y-8">
      <section className="surface-card rounded-2xl p-5 sm:p-8 lg:p-10 space-y-7">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-stretch">
          <div className="lg:col-span-7 flex flex-col justify-between space-y-5">
            <div className="space-y-3">
              <p className="text-xs sm:text-sm font-medium text-[var(--accent-primary)]">
                Public K–12 Curriculum Archive · Zero Student Sign-In
              </p>
              <h1 className="fluid-hero-title font-bold text-[var(--text-primary)]">
                Study PDFs for Grades 1 to 12, ready to stream and download.
              </h1>
              <p className="text-sm sm:text-base text-[var(--text-secondary)] max-w-xl leading-relaxed">
                Browse individual files or download whole Grade and Subject
                folders as a ZIP archive—or enable Voice, Hand Gesture, and Eye
                Control for hands-free navigation.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                onClick={onOpenAccessibility}
                data-voice-cmd="open controls"
                className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[44px] rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-sm font-medium text-[var(--text-primary)] hover:border-[var(--accent-primary)] transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <Mic className="w-4 h-4 text-[var(--accent-primary)]" />
                <span>Voice, Hand & Eye Control</span>
              </button>
              <button
                type="button"
                onClick={onOpenTeacherPortal}
                className="inline-flex items-center gap-2 px-5 py-2.5 min-h-[44px] rounded-xl bg-[var(--accent-primary)] text-white text-sm font-semibold hover:bg-[var(--accent-hover)] transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <span>Publish as Teacher</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="lg:col-span-5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-5 flex flex-col justify-between gap-4">
            <div className="flex items-center justify-between gap-3">
              <span className="text-xs font-semibold text-[var(--text-secondary)]">
                {selectedGrade === 'all'
                  ? 'Live Library Snapshot'
                  : `Grade ${String(selectedGrade).padStart(2, '0')} Snapshot`}
              </span>
              <button
                type="button"
                onClick={() => setFeaturedOnly((prev) => !prev)}
                className={`min-h-[34px] px-3 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  featuredOnly
                    ? 'border-amber-400 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300'
                    : 'border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Star className={`w-3.5 h-3.5 ${featuredOnly ? 'fill-current' : ''}`} />
                <span>{featuredOnly ? 'Featured Only' : 'All Guides'}</span>
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-3.5">
                <p className="text-xs text-[var(--text-muted)]">Study PDFs</p>
                <p className="font-mono-tabular text-xl sm:text-2xl font-bold text-[var(--text-primary)] mt-1">
                  {loading ? '—' : pdfs.length}
                </p>
              </div>
              <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-3.5">
                <p className="text-xs text-[var(--text-muted)]">Archive Volume</p>
                <p className="font-mono-tabular text-xl sm:text-2xl font-bold text-[var(--accent-primary)] mt-1">
                  {loading ? '—' : formatFileSize(libraryMetrics.totalBytes)}
                </p>
              </div>
              <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-3.5">
                <p className="text-xs text-[var(--text-muted)]">Active Grades</p>
                <p className="font-mono-tabular text-xl sm:text-2xl font-bold text-[var(--text-primary)] mt-1">
                  {loading ? '—' : `${libraryMetrics.gradesCovered} / 12`}
                </p>
              </div>
              <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-3.5">
                <p className="text-xs text-[var(--text-muted)]">Featured Sets</p>
                <p className="font-mono-tabular text-xl sm:text-2xl font-bold text-[var(--text-primary)] mt-1">
                  {loading ? '—' : libraryMetrics.featuredCount}
                </p>
              </div>
            </div>
          </div>
        </div>

        <div className="pt-6 border-t border-[var(--border-hairline)] space-y-3">
          <div className="flex items-center justify-between gap-4">
            <span className="text-xs font-semibold text-[var(--text-secondary)]">
              Select Grade Level (01–12)
            </span>
            <span className="text-xs text-[var(--text-muted)] hidden sm:inline">
              Primary 01–05 · Middle 06–08 · High School 09–12
            </span>
          </div>

          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar snap-x py-1 lg:grid lg:grid-cols-[repeat(13,minmax(0,1fr))]">
            <button
              type="button"
              onClick={() => onSelectGrade('all')}
              data-voice-cmd="all grades"
              className={`snap-start min-h-[44px] px-3.5 rounded-xl text-xs sm:text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer border ${
                selectedGrade === 'all'
                  ? 'bg-[var(--accent-primary)] text-white border-[var(--accent-primary)]'
                  : 'bg-[var(--bg-canvas)] text-[var(--text-secondary)] border-[var(--border-hairline)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]'
              }`}
            >
              All
            </button>

            {GRADES.map((g) => {
              const active = selectedGrade === g;
              const count = libraryMetrics.countsByGrade.get(g) || 0;
              return (
                <button
                  key={g}
                  type="button"
                  onClick={() => onSelectGrade(g)}
                  data-voice-cmd={`grade ${g}`}
                  title={
                    selectedGrade === 'all'
                      ? `Grade ${g} (${count} PDFs)`
                      : `Grade ${g}`
                  }
                  className={`snap-start min-h-[44px] min-w-[56px] lg:min-w-0 px-2.5 rounded-xl font-mono-tabular text-xs sm:text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer border flex flex-col items-center justify-center leading-tight ${
                    active
                      ? 'bg-[var(--accent-primary)] text-white border-[var(--accent-primary)]'
                      : 'bg-[var(--bg-canvas)] text-[var(--text-secondary)] border-[var(--border-hairline)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <span>G{String(g).padStart(2, '0')}</span>
                  {selectedGrade === 'all' && count > 0 && (
                    <span
                      className={`text-[10px] leading-none mt-0.5 ${
                        active ? 'text-white/85' : 'text-[var(--text-muted)]'
                      }`}
                    >
                      {count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </section>

      <section className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Search PDF title, chapter, subject, or teacher..."
            aria-label="Search PDFs"
            className="w-full min-h-[44px] pl-10 pr-10 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-primary)]"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => onSearchChange('')}
              aria-label="Clear search"
              className="absolute right-2 top-1/2 -translate-y-1/2 min-h-[32px] min-w-[32px] flex items-center justify-center rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-1">
          {availableSubjects.map((subject) => {
            const active = selectedSubject === subject;
            return (
              <button
                key={subject}
                type="button"
                onClick={() => onSelectSubject(subject)}
                data-voice-cmd={`subject ${subject.toLowerCase()}`}
                className={`min-h-[40px] px-3.5 rounded-lg text-xs sm:text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer border ${
                  active
                    ? 'bg-[var(--text-primary)] text-[var(--bg-canvas)] border-[var(--text-primary)]'
                    : 'bg-[var(--bg-surface)] text-[var(--text-secondary)] border-[var(--border-hairline)] hover:text-[var(--text-primary)]'
                }`}
              >
                {subject}
              </button>
            );
          })}
        </div>
      </section>

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs sm:text-sm text-[var(--text-muted)]">
        <div className="flex flex-wrap items-center gap-3">
          <p>
            Showing{' '}
            <span className="font-mono-tabular font-semibold text-[var(--text-primary)]">
              {filteredPdfs.length}
            </span>{' '}
            {filteredPdfs.length === 1 ? 'PDF resource' : 'PDF resources'}
            {selectedGrade !== 'all'
              ? ` for Grade ${String(selectedGrade).padStart(2, '0')}`
              : ' across Grades 01–12'}
          </p>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={() => {
                onSelectGrade('all');
                onSelectSubject('All');
                onSearchChange('');
                setFeaturedOnly(false);
              }}
              className="text-xs font-medium text-[var(--accent-primary)] hover:underline cursor-pointer whitespace-nowrap"
            >
              Clear filters
            </button>
          )}
          {recentIds.length > 0 && (
            <span className="font-mono-tabular">
              · {recentIds.length} opened
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div className="inline-flex items-center p-1 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)]">
            <button
              type="button"
              onClick={() => setViewMode('files')}
              className={`min-h-[36px] px-3 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                viewMode === 'files'
                  ? 'bg-[var(--text-primary)] text-[var(--bg-canvas)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              <span>Files</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('folders')}
              className={`min-h-[36px] px-3 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                viewMode === 'folders'
                  ? 'bg-[var(--text-primary)] text-[var(--bg-canvas)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Folder className="w-3.5 h-3.5" />
              <span>Folders ({folderGroups.length})</span>
            </button>
          </div>

          {!loading && filteredPdfs.length > 0 && (
            <button
              type="button"
              disabled={downloadingFolderKey === 'current-selection'}
              onClick={() =>
                handleDownloadFolder(
                  filteredPdfs,
                  currentFolderZipName,
                  'current-selection'
                )
              }
              className="min-h-[44px] px-4 rounded-xl border border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--accent-primary)] text-xs sm:text-sm font-semibold hover:bg-[var(--accent-primary)] hover:text-white transition-colors inline-flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-60"
            >
              {downloadingFolderKey === 'current-selection' ? (
                <RefreshCw className="w-4 h-4 animate-spin" />
              ) : (
                <FolderDown className="w-4 h-4" />
              )}
              <span>
                {downloadingFolderKey === 'current-selection'
                  ? 'Preparing Folder ZIP...'
                  : `Download Folder (${formatFileSize(filteredTotalBytes)})`}
              </span>
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="rounded-2xl border border-red-300 dark:border-red-900 bg-red-50 dark:bg-red-950/40 p-5 text-sm text-red-700 dark:text-red-300">
          Unable to load study PDFs right now: {error}
        </div>
      )}

      {loading && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div
              key={idx}
              className="surface-card rounded-2xl p-5 space-y-4 animate-pulse"
            >
              <div className="h-3.5 w-2/5 rounded bg-[var(--bg-subtle)]" />
              <div className="h-5 w-4/5 rounded bg-[var(--bg-subtle)]" />
              <div className="h-10 w-full rounded bg-[var(--bg-subtle)]" />
              <div className="h-11 w-full rounded-xl bg-[var(--bg-subtle)]" />
            </div>
          ))}
        </div>
      )}

      {!loading && !error && filteredPdfs.length === 0 && (
        <div className="surface-card rounded-2xl p-8 sm:p-12 text-center space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-[var(--bg-subtle)] mx-auto flex items-center justify-center text-[var(--text-muted)]">
            <BookOpen className="w-6 h-6" />
          </div>
          <div className="space-y-1.5 max-w-md mx-auto">
            <h2 className="text-base sm:text-lg font-semibold text-[var(--text-primary)]">
              No PDFs match this grade or filter yet
            </h2>
            <p className="text-sm text-[var(--text-secondary)]">
              Try switching to All Grades, clearing your search query, or sign
              in as a teacher to upload a PDF or folder from This PC.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
            {hasActiveFilters && (
              <button
                type="button"
                onClick={() => {
                  onSelectGrade('all');
                  onSelectSubject('All');
                  onSearchChange('');
                  setFeaturedOnly(false);
                }}
                className="px-4 py-2.5 min-h-[44px] rounded-xl border border-[var(--border-hairline)] text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] transition-colors cursor-pointer"
              >
                Reset Filters
              </button>
            )}
            <button
              type="button"
              onClick={onOpenTeacherPortal}
              className="px-5 py-2.5 min-h-[44px] rounded-xl bg-[var(--accent-primary)] text-white text-sm font-semibold hover:bg-[var(--accent-hover)] transition-colors cursor-pointer"
            >
              Add PDF as Teacher
            </button>
          </div>
        </div>
      )}

      {!loading && filteredPdfs.length > 0 && viewMode === 'folders' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
          {folderGroups.map((folder) => {
            const busy = downloadingFolderKey === folder.key;
            return (
              <article
                key={folder.key}
                className="card-interactive rounded-2xl p-5 flex flex-col justify-between gap-4"
              >
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-3">
                    <div className="w-10 h-10 rounded-xl bg-[var(--accent-soft)] text-[var(--accent-primary)] flex items-center justify-center shrink-0">
                      <Folder className="w-5 h-5" />
                    </div>
                    <span className="font-mono-tabular text-xs font-medium text-[var(--text-muted)]">
                      {folder.items.length}{' '}
                      {folder.items.length === 1 ? 'PDF' : 'PDFs'} ·{' '}
                      {formatFileSize(folder.totalBytes)}
                    </span>
                  </div>

                  <h3 className="text-base sm:text-lg font-bold text-[var(--text-primary)]">
                    {folder.title}
                  </h3>
                  <p className="text-xs sm:text-sm text-[var(--text-secondary)] truncate">
                    {folder.subtitle}
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-2 pt-3 border-t border-[var(--border-hairline)]">
                  <button
                    type="button"
                    onClick={() => {
                      if (folder.gradeFilter !== 'all') {
                        onSelectGrade(folder.gradeFilter);
                      }
                      if (folder.subjectFilter) {
                        onSelectSubject(folder.subjectFilter);
                      }
                      setViewMode('files');
                    }}
                    className="min-h-[44px] px-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-xs sm:text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] transition-colors cursor-pointer whitespace-nowrap"
                  >
                    Open Folder
                  </button>

                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      handleDownloadFolder(
                        folder.items,
                        folder.zipName,
                        folder.key
                      )
                    }
                    className="min-h-[44px] px-3 rounded-xl bg-[var(--accent-primary)] text-white text-xs sm:text-sm font-semibold hover:bg-[var(--accent-hover)] transition-colors inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap disabled:opacity-60"
                  >
                    {busy ? (
                      <RefreshCw className="w-4 h-4 animate-spin" />
                    ) : (
                      <FolderDown className="w-4 h-4" />
                    )}
                    <span>{busy ? 'Zipping...' : 'Download ZIP'}</span>
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {!loading && filteredPdfs.length > 0 && viewMode === 'files' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
          {filteredPdfs.map((pdf, index) => {
            const wasOpened = recentIds.includes(pdf.id);
            return (
              <article
                key={pdf.id}
                className="pdf-card-container card-interactive rounded-2xl p-5"
              >
                <div className="pdf-card-inner h-full justify-between">
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2 text-xs text-[var(--text-muted)]">
                      <div className="flex items-center gap-1.5 min-w-0 truncate">
                        <span className="font-mono-tabular font-semibold text-[var(--accent-primary)]">
                          Grade {String(pdf.grade).padStart(2, '0')}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="truncate font-medium text-[var(--text-secondary)]">
                          {pdf.subject}
                        </span>
                        {pdf.chapter ? (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="truncate">{pdf.chapter}</span>
                          </>
                        ) : null}
                      </div>
                      {pdf.featured && (
                        <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-400 font-semibold shrink-0">
                          <Star className="w-3.5 h-3.5 fill-current" />
                          <span>Featured</span>
                        </span>
                      )}
                    </div>

                    <h3 className="text-base sm:text-lg font-bold text-[var(--text-primary)] leading-snug line-clamp-2">
                      {pdf.title}
                    </h3>

                    {pdf.description ? (
                      <p className="text-sm text-[var(--text-secondary)] line-clamp-2 leading-relaxed">
                        {pdf.description}
                      </p>
                    ) : null}
                  </div>

                  <div className="space-y-3 pt-3 border-t border-[var(--border-hairline)]">
                    <div className="flex items-center justify-between gap-2 text-xs text-[var(--text-muted)]">
                      <span className="inline-flex items-center gap-1.5 truncate">
                        <FileText className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">
                          {pdf.teacherName}
                          {pdf.schoolName ? ` · ${pdf.schoolName}` : ''}
                        </span>
                      </span>
                      <span className="font-mono-tabular font-medium shrink-0 text-[var(--text-secondary)]">
                        {wasOpened
                          ? `Opened · ${formatFileSize(pdf.fileSizeBytes)}`
                          : formatFileSize(pdf.fileSizeBytes)}
                      </span>
                    </div>

                    <div className="pdf-card-actions">
                      <button
                        type="button"
                        onClick={() => {
                          trackRecentOpen(pdf.id);
                          onPreviewPdf(pdf);
                        }}
                        data-voice-cmd={
                          index === 0 ? 'preview first pdf' : undefined
                        }
                        className="min-h-[44px] px-3.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-sm font-medium text-[var(--text-primary)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-subtle)] transition-colors inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
                      >
                        <Eye className="w-4 h-4" />
                        <span>Preview</span>
                      </button>

                      <button
                        type="button"
                        disabled={downloadingId === pdf.id}
                        onClick={() => handleDownloadPdf(pdf)}
                        data-voice-cmd={
                          index === 0 ? 'open first pdf' : undefined
                        }
                        className="min-h-[44px] px-4 rounded-xl bg-[var(--accent-primary)] text-white text-sm font-semibold hover:bg-[var(--accent-hover)] transition-colors inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-60"
                      >
                        {downloadingId === pdf.id ? (
                          <RefreshCw className="w-4 h-4 animate-spin" />
                        ) : (
                          <Download className="w-4 h-4" />
                        )}
                        <span>
                          {downloadingId === pdf.id
                            ? 'Downloading...'
                            : 'Download PDF'}
                        </span>
                      </button>
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
