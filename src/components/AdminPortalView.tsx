import React from 'react';
import type { User } from 'firebase/auth';
import { ArrowRight, ShieldCheck } from 'lucide-react';
import type { GradePdf, UserAccount } from '../types';
import { AdminConsole } from './AdminConsole';
import { GoogleSignInButton } from './GoogleSignInButton';

interface AdminPortalViewProps {
  firebaseUser: User | null;
  account: UserAccount | null;
  authLoading: boolean;
  onAdminSignIn: () => void;
  onSwitchToClasses: () => void;
  onPreviewPdf: (pdf: GradePdf) => void;
  onNotify: (msg: string) => void;
}

export const AdminPortalView: React.FC<AdminPortalViewProps> = ({
  firebaseUser,
  account,
  authLoading,
  onAdminSignIn,
  onSwitchToClasses,
  onPreviewPdf,
  onNotify,
}) => {
  if (authLoading) {
    return (
      <div className="max-w-5xl mx-auto px-4 sm:px-6 py-14 text-center text-sm text-[var(--text-muted)]">
        Verifying administration credentials...
      </div>
    );
  }

  if (!firebaseUser) {
    return (
      <div className="max-w-3xl mx-auto px-4 sm:px-6 pt-10 pb-24">
        <div className="surface-card rounded-2xl p-6 sm:p-10 text-center space-y-5">
          <div className="w-12 h-12 rounded-2xl bg-[var(--accent-soft)] text-[var(--accent-primary)] mx-auto flex items-center justify-center">
            <ShieldCheck className="w-6 h-6" />
          </div>
          <div className="space-y-2 max-w-lg mx-auto">
            <p className="text-xs font-medium text-[var(--text-muted)]">
              Administration Portal
            </p>
            <h1 className="fluid-section-title font-bold text-[var(--text-primary)]">
              Admin Account Login
            </h1>
            <p className="text-sm sm:text-base text-[var(--text-secondary)] leading-relaxed">
              Sign in with an authorized Administrator Google account to manage
              teacher accounts, grant new admin accounts, and moderate Grade
              1–12 study PDFs.
            </p>
          </div>
          <div className="pt-1 flex flex-col sm:flex-row items-center justify-center gap-3">
            <GoogleSignInButton
              onClick={onAdminSignIn}
              label="Sign in to Administration"
            />
            <button
              type="button"
              onClick={onSwitchToClasses}
              className="min-h-[44px] px-4 rounded-xl border border-[var(--border-hairline)] text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] inline-flex items-center gap-1.5 cursor-pointer"
            >
              <span>Go to Classes Login</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (account?.role !== 'admin') {
    return (
      <div className="max-w-3xl mx-auto px-4 sm:px-6 pt-10 pb-24">
        <div className="surface-card rounded-2xl p-6 sm:p-10 text-center space-y-5">
          <div className="w-12 h-12 rounded-2xl bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 mx-auto flex items-center justify-center">
            <ShieldCheck className="w-6 h-6" />
          </div>
          <div className="space-y-2 max-w-lg mx-auto">
            <h1 className="fluid-section-title font-bold text-[var(--text-primary)]">
              Administration Authorization Required
            </h1>
            <p className="text-sm sm:text-base text-[var(--text-secondary)] leading-relaxed">
              You are currently signed in as{' '}
              <span className="font-semibold text-[var(--text-primary)]">
                {firebaseUser.email}
              </span>{' '}
              ({account ? 'Teacher account' : 'unregistered account'}). Ask an
              existing Administrator to grant your email an Admin account inside
              Administration, or sign in with an authorized Admin Google
              account.
            </p>
          </div>
          <div className="pt-1 flex flex-col sm:flex-row items-center justify-center gap-3">
            <GoogleSignInButton
              onClick={onAdminSignIn}
              label="Sign in with Admin Google Account"
            />
            <button
              type="button"
              onClick={onSwitchToClasses}
              className="min-h-[44px] px-4 rounded-xl border border-[var(--border-hairline)] text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
            >
              Open Classes / Teacher Studio
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <AdminConsole
      currentAdmin={account}
      onPreviewPdf={onPreviewPdf}
      onNotify={onNotify}
    />
  );
};
