import React, { useEffect, useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  Ban,
  Download,
  Edit3,
  Eye,
  Plus,
  Trash2,
  UserCheck,
} from 'lucide-react';
import {
  deleteGradePdf,
  subscribeTeacherPdfs,
  updateGradePdf,
  updateOwnTeacherProfile,
} from '../lib/db';
import { downloadGradePdf, formatFileSize } from '../lib/pdfStorage';
import {
  BLUEPRINT_LIMITS,
  GRADES,
  type GradePdf,
  type UserAccount,
} from '../types';
import { ConfirmDialog } from './ConfirmDialog';
import { GoogleSignInButton } from './GoogleSignInButton';
import { PublishPdfModal } from './PublishPdfModal';
import { TeacherRegistrationCard } from './TeacherRegistrationCard';

interface TeacherStudioProps {
  firebaseUser: User | null;
  account: UserAccount | null;
  authLoading: boolean;
  onSignIn: () => void;
  onAccountUpdated: (account: UserAccount) => void;
  onPreviewPdf: (pdf: GradePdf) => void;
  onNotify: (msg: string) => void;
}

export const TeacherStudio: React.FC<TeacherStudioProps> = ({
  firebaseUser,
  account,
  authLoading,
  onSignIn,
  onAccountUpdated,
  onPreviewPdf,
  onNotify,
}) => {
  const [pdfs, setPdfs] = useState<GradePdf[]>([]);
  const [loadingPdfs, setLoadingPdfs] = useState(false);
  const [gradeFilter, setGradeFilter] = useState<number | 'all'>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingPdf, setEditingPdf] = useState<GradePdf | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<GradePdf | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [editingProfile, setEditingProfile] = useState(false);
  const [profileName, setProfileName] = useState('');
  const [profileSchool, setProfileSchool] = useState('');
  const [profileBio, setProfileBio] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);

  useEffect(() => {
    if (!account) {
      setPdfs([]);
      return;
    }
    setLoadingPdfs(true);
    const unsub = subscribeTeacherPdfs(
      account.uid,
      (items) => {
        setPdfs(items);
        setLoadingPdfs(false);
      },
      () => setLoadingPdfs(false)
    );
    return unsub;
  }, [account]);

  const filteredPdfs = useMemo(() => {
    if (gradeFilter === 'all') return pdfs;
    return pdfs.filter((p) => p.grade === gradeFilter);
  }, [pdfs, gradeFilter]);

  const publishedCount = useMemo(
    () => pdfs.filter((p) => p.status === 'published').length,
    [pdfs]
  );

  if (authLoading) {
    return (
      <div className="max-w-5xl mx-auto px-4 sm:px-6 py-14 text-center text-sm text-[var(--text-muted)]">
        Checking account status...
      </div>
    );
  }

  if (!firebaseUser) {
    return (
      <div className="max-w-3xl mx-auto px-4 sm:px-6 pt-10 pb-24">
        <div className="surface-card rounded-2xl p-6 sm:p-10 text-center space-y-5">
          <div className="w-12 h-12 rounded-2xl bg-[var(--accent-soft)] text-[var(--accent-primary)] mx-auto flex items-center justify-center">
            <UserCheck className="w-6 h-6" />
          </div>
          <div className="space-y-2 max-w-lg mx-auto">
            <h1 className="fluid-section-title font-bold text-[var(--text-primary)]">
              Public Teacher Account Sign In
            </h1>
            <p className="text-sm sm:text-base text-[var(--text-secondary)] leading-relaxed">
              Students never need an account. Anyone who teaches can sign in
              with Google to create a public Teacher Account and upload Grade
              1–12 PDFs of any MB or GB size directly from This PC.
            </p>
          </div>
          <div className="pt-1 flex justify-center">
            <GoogleSignInButton
              onClick={onSignIn}
              label="Continue with Google as Teacher"
            />
          </div>
        </div>
      </div>
    );
  }

  if (!account) {
    return (
      <div className="px-4 sm:px-6 pt-8 pb-24">
        <TeacherRegistrationCard
          firebaseUser={firebaseUser}
          onRegistered={(created) => {
            onAccountUpdated(created);
            onNotify('Teacher account activated.');
          }}
        />
      </div>
    );
  }

  const isSuspended = account.status === 'suspended';

  const handleToggleStatus = async (pdf: GradePdf) => {
    if (isSuspended) return;
    const nextStatus = pdf.status === 'published' ? 'archived' : 'published';
    await updateGradePdf(
      pdf.id,
      {
        title: pdf.title,
        description: pdf.description,
        grade: pdf.grade,
        subject: pdf.subject,
        chapter: pdf.chapter,
        fileName: pdf.fileName,
        fileSizeBytes: pdf.fileSizeBytes,
        chunkCount: pdf.chunkCount,
        uploadId: pdf.uploadId,
        teacherName: pdf.teacherName,
        schoolName: pdf.schoolName,
        status: nextStatus,
      },
      account.role === 'admin'
    );
    onNotify(
      nextStatus === 'published'
        ? 'PDF is now live for students.'
        : 'PDF moved to archive.'
    );
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deleteGradePdf(deleteTarget.id, {
        uploadId: deleteTarget.uploadId,
        chunkCount: deleteTarget.chunkCount,
      });
      onNotify('Study PDF removed from library.');
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  };

  const handleOpenProfileEdit = () => {
    setProfileName(account.displayName);
    setProfileSchool(account.schoolName);
    setProfileBio(account.bio);
    setEditingProfile(true);
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      await updateOwnTeacherProfile(account.uid, {
        displayName: profileName,
        schoolName: profileSchool,
        subjects: account.subjects,
        gradesTaught: account.gradesTaught,
        bio: profileBio,
      });
      onAccountUpdated({
        ...account,
        displayName: profileName.trim(),
        schoolName: profileSchool.trim(),
        bio: profileBio.trim(),
      });
      setEditingProfile(false);
      onNotify('Teacher profile updated.');
    } finally {
      setSavingProfile(false);
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 pt-6 sm:pt-10 pb-24 md:pb-14 space-y-6">
      {isSuspended && (
        <div className="rounded-2xl border border-red-300 dark:border-red-900 bg-red-50 dark:bg-red-950/40 p-5 flex items-start gap-3">
          <Ban className="w-5 h-5 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <h2 className="text-sm sm:text-base font-bold text-red-800 dark:text-red-300">
              Account Suspended by Administrator
            </h2>
            <p className="text-xs sm:text-sm text-red-700 dark:text-red-300/90">
              Your teacher publishing privileges are currently paused. Contact
              a platform administrator to reactivate your account.
            </p>
          </div>
        </div>
      )}

      {/* Teacher Header */}
      <section className="surface-card rounded-2xl p-5 sm:p-7 flex flex-col md:flex-row md:items-center justify-between gap-5">
        <div className="space-y-1.5">
          <p className="text-xs font-medium text-[var(--text-muted)]">
            {account.role === 'admin' ? 'Administrator & Educator' : 'Public Teacher Account'}
            <span aria-hidden="true"> · </span>
            <span
              className={
                isSuspended
                  ? 'text-red-600 dark:text-red-400 font-semibold'
                  : 'text-emerald-600 dark:text-emerald-400 font-semibold'
              }
            >
              {isSuspended ? 'Suspended' : 'Active'}
            </span>
          </p>
          <h1 className="fluid-section-title font-bold text-[var(--text-primary)]">
            {account.displayName}
          </h1>
          <p className="text-sm text-[var(--text-secondary)]">
            {account.schoolName || account.email}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={handleOpenProfileEdit}
            className="min-h-[44px] px-4 rounded-xl border border-[var(--border-hairline)] text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] transition-colors cursor-pointer whitespace-nowrap"
          >
            Edit Profile
          </button>
          <button
            type="button"
            disabled={isSuspended}
            onClick={() => {
              setEditingPdf(null);
              setModalOpen(true);
            }}
            data-voice-cmd="add pdf"
            className="min-h-[44px] px-5 rounded-xl bg-[var(--accent-primary)] text-white text-sm font-semibold hover:bg-[var(--accent-hover)] transition-colors inline-flex items-center gap-2 cursor-pointer whitespace-nowrap disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <Plus className="w-4 h-4" />
            <span>Add Grade PDF</span>
          </button>
        </div>
      </section>

      {/* Metrics Strip */}
      <section className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4">
        <div className="surface-card rounded-xl p-4">
          <p className="text-xs text-[var(--text-muted)]">Total PDFs</p>
          <p className="font-mono-tabular text-2xl font-bold text-[var(--text-primary)] mt-1">
            {pdfs.length}
          </p>
        </div>
        <div className="surface-card rounded-xl p-4">
          <p className="text-xs text-[var(--text-muted)]">Live for Students</p>
          <p className="font-mono-tabular text-2xl font-bold text-emerald-600 dark:text-emerald-400 mt-1">
            {publishedCount}
          </p>
        </div>
        <div className="surface-card rounded-xl p-4">
          <p className="text-xs text-[var(--text-muted)]">Total Uploaded</p>
          <p className="font-mono-tabular text-2xl font-bold text-[var(--accent-primary)] mt-1">
            {formatFileSize(pdfs.reduce((sum, p) => sum + (p.fileSizeBytes || 0), 0))}
          </p>
        </div>
        <div className="surface-card rounded-xl p-4">
          <p className="text-xs text-[var(--text-muted)]">Grades Covered</p>
          <p className="font-mono-tabular text-2xl font-bold text-[var(--text-primary)] mt-1">
            {new Set(pdfs.map((p) => p.grade)).size}
          </p>
        </div>
      </section>

      {/* Grade Filter */}
      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar py-1">
        <button
          type="button"
          onClick={() => setGradeFilter('all')}
          className={`min-h-[40px] px-3.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer border ${
            gradeFilter === 'all'
              ? 'bg-[var(--text-primary)] text-[var(--bg-canvas)] border-[var(--text-primary)]'
              : 'bg-[var(--bg-surface)] text-[var(--text-secondary)] border-[var(--border-hairline)]'
          }`}
        >
          All Grades ({pdfs.length})
        </button>
        {GRADES.map((g) => {
          const count = pdfs.filter((p) => p.grade === g).length;
          if (count === 0) return null;
          return (
            <button
              key={g}
              type="button"
              onClick={() => setGradeFilter(g)}
              className={`min-h-[40px] px-3 rounded-lg font-mono-tabular text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer border ${
                gradeFilter === g
                  ? 'bg-[var(--text-primary)] text-[var(--bg-canvas)] border-[var(--text-primary)]'
                  : 'bg-[var(--bg-surface)] text-[var(--text-secondary)] border-[var(--border-hairline)]'
              }`}
            >
              G{String(g).padStart(2, '0')} ({count})
            </button>
          );
        })}
      </div>

      {/* Teacher's PDF List */}
      {loadingPdfs ? (
        <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-8 text-center text-sm text-[var(--text-muted)]">
          Loading your uploaded study PDFs...
        </div>
      ) : filteredPdfs.length === 0 ? (
        <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-8 sm:p-12 text-center space-y-3">
          <h2 className="text-base sm:text-lg font-semibold text-[var(--text-primary)]">
            No study PDFs published here yet
          </h2>
          <p className="text-sm text-[var(--text-secondary)] max-w-md mx-auto">
            Upload a PDF directly from This PC and assign it to Grades 1–12.
          </p>
          {!isSuspended && (
            <button
              type="button"
              onClick={() => {
                setEditingPdf(null);
                setModalOpen(true);
              }}
              className="mt-2 min-h-[44px] px-5 rounded-xl bg-[var(--accent-primary)] text-white text-sm font-medium hover:bg-[var(--accent-hover)] transition-colors cursor-pointer"
            >
              Publish First Grade PDF
            </button>
          )}
        </div>
      ) : (
        <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] divide-y divide-[var(--border-hairline)]">
          {filteredPdfs.map((pdf) => (
            <div
              key={pdf.id}
              className="p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
            >
              <div className="space-y-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--text-muted)]">
                  <span className="font-mono-tabular font-semibold text-[var(--accent-primary)]">
                    Grade {String(pdf.grade).padStart(2, '0')}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{pdf.subject}</span>
                  {pdf.chapter ? (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>{pdf.chapter}</span>
                    </>
                  ) : null}
                  <span aria-hidden="true">·</span>
                  <span
                    className={
                      pdf.status === 'published'
                        ? 'text-emerald-600 dark:text-emerald-400 font-medium'
                        : 'text-amber-600 dark:text-amber-400 font-medium'
                    }
                  >
                    {pdf.status === 'published' ? 'Published' : 'Archived'}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono-tabular">
                    {formatFileSize(pdf.fileSizeBytes)}
                  </span>
                </div>
                <h3 className="text-base font-bold text-[var(--text-primary)] truncate">
                  {pdf.title}
                </h3>
                {pdf.description ? (
                  <p className="text-sm text-[var(--text-secondary)] line-clamp-1">
                    {pdf.description}
                  </p>
                ) : null}
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => onPreviewPdf(pdf)}
                  className="min-h-[40px] px-3 rounded-lg border border-[var(--border-hairline)] text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>Preview</span>
                </button>
                <button
                  type="button"
                  onClick={() => downloadGradePdf(pdf)}
                  className="min-h-[40px] px-3 rounded-lg border border-[var(--border-hairline)] text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download</span>
                </button>
                <button
                  type="button"
                  disabled={isSuspended}
                  onClick={() => handleToggleStatus(pdf)}
                  className="min-h-[40px] px-3 rounded-lg border border-[var(--border-hairline)] text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer disabled:opacity-50"
                >
                  {pdf.status === 'published' ? 'Archive' : 'Publish'}
                </button>
                <button
                  type="button"
                  disabled={isSuspended}
                  onClick={() => {
                    setEditingPdf(pdf);
                    setModalOpen(true);
                  }}
                  aria-label={`Edit ${pdf.title}`}
                  className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg border border-[var(--border-hairline)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer disabled:opacity-50"
                >
                  <Edit3 className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  disabled={isSuspended}
                  onClick={() => setDeleteTarget(pdf)}
                  aria-label={`Delete ${pdf.title}`}
                  className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg border border-red-200 dark:border-red-900/60 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer disabled:opacity-50"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <PublishPdfModal
        open={modalOpen}
        editingPdf={editingPdf}
        account={account}
        onClose={() => setModalOpen(false)}
        onSaved={(msg) => onNotify(msg)}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Remove PDF from Grade Library?"
        description={`"${deleteTarget?.title || ''}" will be permanently removed from the Grade 1–12 library.`}
        confirmLabel="Remove PDF"
        destructive
        busy={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />

      {editingProfile && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-sm p-4"
          onClick={() => !savingProfile && setEditingProfile(false)}
        >
          <form
            onSubmit={handleSaveProfile}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6 space-y-4 shadow-xl"
          >
            <h3 className="text-lg font-bold text-[var(--text-primary)]">
              Edit Teacher Profile
            </h3>
            <label className="block space-y-1">
              <span className="text-xs font-semibold text-[var(--text-secondary)]">
                Display Name
              </span>
              <input
                type="text"
                required
                minLength={BLUEPRINT_LIMITS.DISPLAY_NAME_MIN}
                maxLength={BLUEPRINT_LIMITS.DISPLAY_NAME_MAX}
                value={profileName}
                onChange={(e) => setProfileName(e.target.value)}
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-sm text-[var(--text-primary)]"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-semibold text-[var(--text-secondary)]">
                School / Academy
              </span>
              <input
                type="text"
                maxLength={BLUEPRINT_LIMITS.SCHOOL_NAME_MAX}
                value={profileSchool}
                onChange={(e) => setProfileSchool(e.target.value)}
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-sm text-[var(--text-primary)]"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-semibold text-[var(--text-secondary)]">
                Bio
              </span>
              <textarea
                rows={3}
                maxLength={BLUEPRINT_LIMITS.BIO_MAX}
                value={profileBio}
                onChange={(e) => setProfileBio(e.target.value)}
                className="w-full p-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-sm text-[var(--text-primary)]"
              />
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingProfile(false)}
                className="min-h-[44px] px-4 rounded-xl border border-[var(--border-hairline)] text-sm font-medium text-[var(--text-primary)] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingProfile}
                className="min-h-[44px] px-5 rounded-xl bg-[var(--accent-primary)] text-white text-sm font-semibold cursor-pointer"
              >
                {savingProfile ? 'Saving...' : 'Save Profile'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
