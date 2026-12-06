import React, { useState } from 'react';
import type { User } from 'firebase/auth';
import { Check, GraduationCap } from 'lucide-react';
import { registerPublicTeacherAccount } from '../lib/db';
import {
  BLUEPRINT_LIMITS,
  GRADES,
  SUBJECT_OPTIONS,
  type UserAccount,
} from '../types';

interface TeacherRegistrationCardProps {
  firebaseUser: User;
  onRegistered: (account: UserAccount) => void;
}

export const TeacherRegistrationCard: React.FC<TeacherRegistrationCardProps> = ({
  firebaseUser,
  onRegistered,
}) => {
  const [displayName, setDisplayName] = useState(
    firebaseUser.displayName || ''
  );
  const [schoolName, setSchoolName] = useState('');
  const [selectedSubjects, setSelectedSubjects] = useState<string[]>([
    'Mathematics',
  ]);
  const [selectedGrades, setSelectedGrades] = useState<number[]>([9, 10]);
  const [bio, setBio] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const toggleSubject = (subject: string) => {
    setSelectedSubjects((prev) => {
      if (prev.includes(subject)) {
        return prev.filter((s) => s !== subject);
      }
      if (prev.length >= BLUEPRINT_LIMITS.SUBJECTS_MAX_COUNT) return prev;
      return [...prev, subject];
    });
  };

  const toggleGrade = (grade: number) => {
    setSelectedGrades((prev) =>
      prev.includes(grade)
        ? prev.filter((g) => g !== grade)
        : [...prev, grade].sort((a, b) => a - b)
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (displayName.trim().length < BLUEPRINT_LIMITS.DISPLAY_NAME_MIN) {
      setError('Please enter your full name (at least 2 characters).');
      return;
    }

    setSubmitting(true);
    try {
      const account = await registerPublicTeacherAccount(firebaseUser, {
        displayName,
        schoolName,
        subjects: selectedSubjects,
        gradesTaught: selectedGrades,
        bio,
      });
      onRegistered(account);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Could not create teacher account.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-2xl mx-auto surface-card rounded-2xl p-6 sm:p-8 space-y-6">
      <div className="flex items-start gap-3.5">
        <div className="w-11 h-11 rounded-xl bg-[var(--accent-soft)] text-[var(--accent-primary)] flex items-center justify-center shrink-0">
          <GraduationCap className="w-6 h-6" />
        </div>
        <div>
          <h2 className="text-lg sm:text-xl font-bold text-[var(--text-primary)]">
            Create Your Public Teacher Account
          </h2>
          <p className="text-sm text-[var(--text-secondary)] mt-1">
            Signed in as{' '}
            <span className="font-medium text-[var(--text-primary)]">
              {firebaseUser.email}
            </span>
            . Complete your educator profile below to start uploading Grade
            1–12 study PDFs of any MB or GB size from This PC right away.
          </p>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-red-300 dark:border-red-900 bg-red-50 dark:bg-red-950/40 px-4 py-3 text-sm text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-5">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <label className="block space-y-1.5">
            <span className="text-xs font-semibold text-[var(--text-secondary)]">
              Teacher Display Name *
            </span>
            <input
              type="text"
              required
              minLength={BLUEPRINT_LIMITS.DISPLAY_NAME_MIN}
              maxLength={BLUEPRINT_LIMITS.DISPLAY_NAME_MAX}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="e.g. Prof. R. Verma"
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-sm text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-primary)]"
            />
          </label>

          <label className="block space-y-1.5">
            <span className="text-xs font-semibold text-[var(--text-secondary)]">
              School / Academy Name
            </span>
            <input
              type="text"
              maxLength={BLUEPRINT_LIMITS.SCHOOL_NAME_MAX}
              value={schoolName}
              onChange={(e) => setSchoolName(e.target.value)}
              placeholder="e.g. Oakridge High School"
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-sm text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-primary)]"
            />
          </label>
        </div>

        <div className="space-y-2">
          <span className="text-xs font-semibold text-[var(--text-secondary)] block">
            Grades You Teach (01–12)
          </span>
          <div className="grid grid-cols-6 sm:grid-cols-12 gap-1.5">
            {GRADES.map((g) => {
              const active = selectedGrades.includes(g);
              return (
                <button
                  key={g}
                  type="button"
                  onClick={() => toggleGrade(g)}
                  className={`min-h-[40px] rounded-lg font-mono-tabular text-xs font-medium border transition-colors cursor-pointer ${
                    active
                      ? 'bg-[var(--accent-primary)] text-white border-[var(--accent-primary)]'
                      : 'bg-[var(--bg-canvas)] text-[var(--text-secondary)] border-[var(--border-hairline)]'
                  }`}
                >
                  {String(g).padStart(2, '0')}
                </button>
              );
            })}
          </div>
        </div>

        <div className="space-y-2">
          <span className="text-xs font-semibold text-[var(--text-secondary)] block">
            Primary Subjects (up to {BLUEPRINT_LIMITS.SUBJECTS_MAX_COUNT})
          </span>
          <div className="flex flex-wrap gap-1.5">
            {SUBJECT_OPTIONS.map((subject) => {
              const active = selectedSubjects.includes(subject);
              return (
                <button
                  key={subject}
                  type="button"
                  onClick={() => toggleSubject(subject)}
                  className={`min-h-[38px] px-3 rounded-lg text-xs font-medium border inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                    active
                      ? 'bg-[var(--text-primary)] text-[var(--bg-canvas)] border-[var(--text-primary)]'
                      : 'bg-[var(--bg-canvas)] text-[var(--text-secondary)] border-[var(--border-hairline)]'
                  }`}
                >
                  {active && <Check className="w-3.5 h-3.5" />}
                  <span>{subject}</span>
                </button>
              );
            })}
          </div>
        </div>

        <label className="block space-y-1.5">
          <span className="text-xs font-semibold text-[var(--text-secondary)]">
            Short Educator Bio
          </span>
          <textarea
            rows={3}
            maxLength={BLUEPRINT_LIMITS.BIO_MAX}
            value={bio}
            onChange={(e) => setBio(e.target.value)}
            placeholder="Share your teaching focus or notes style for students..."
            className="w-full p-3.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-sm text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-primary)]"
          />
        </label>

        <div className="flex justify-end pt-2">
          <button
            type="submit"
            disabled={submitting}
            className="w-full sm:w-auto min-h-[44px] px-6 rounded-xl bg-[var(--accent-primary)] text-white text-sm font-semibold hover:bg-[var(--accent-hover)] transition-colors cursor-pointer disabled:opacity-60"
          >
            {submitting ? 'Creating Teacher Account...' : 'Activate Teacher Account'}
          </button>
        </div>
      </form>
    </div>
  );
};
