import React, { useEffect, useMemo, useState } from 'react';
import {
  Ban,
  CheckCircle2,
  Download,
  Edit3,
  Eye,
  Search,
  Shield,
  ShieldOff,
  Star,
  Trash2,
  UserPlus,
} from 'lucide-react';
import {
  adminDeleteUserAccount,
  adminUpdateUserAccount,
  deleteGradePdf,
  grantAdminByEmail,
  revokeAdminInvite,
  subscribeAdminInvites,
  subscribeAllPdfsAdmin,
  subscribeAllUsersAdmin,
  updateGradePdf,
} from '../lib/db';
import { downloadGradePdf, formatFileSize } from '../lib/pdfStorage';
import {
  BLUEPRINT_LIMITS,
  BOOTSTRAP_ADMIN_EMAIL,
  GRADES,
  type AccountStatus,
  type AdminInvite,
  type GradePdf,
  type UserAccount,
  type UserRole,
} from '../types';
import { ConfirmDialog } from './ConfirmDialog';
import { PublishPdfModal } from './PublishPdfModal';

interface AdminConsoleProps {
  currentAdmin: UserAccount;
  onPreviewPdf: (pdf: GradePdf) => void;
  onNotify: (msg: string) => void;
}

type AdminTab = 'accounts' | 'pdfs' | 'coverage';

export const AdminConsole: React.FC<AdminConsoleProps> = ({
  currentAdmin,
  onPreviewPdf,
  onNotify,
}) => {
  const [activeTab, setActiveTab] = useState<AdminTab>('accounts');
  const [users, setUsers] = useState<UserAccount[]>([]);
  const [pdfs, setPdfs] = useState<GradePdf[]>([]);
  const [adminInvites, setAdminInvites] = useState<AdminInvite[]>([]);
  const [loading, setLoading] = useState(true);

  const [grantEmail, setGrantEmail] = useState('');
  const [grantName, setGrantName] = useState('');
  const [grantBusy, setGrantBusy] = useState(false);
  const [grantError, setGrantError] = useState<string | null>(null);

  const [userSearch, setUserSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<'all' | UserRole>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | AccountStatus>('all');

  const [pdfSearch, setPdfSearch] = useState('');
  const [pdfGradeFilter, setPdfGradeFilter] = useState<number | 'all'>('all');

  const [editingUser, setEditingUser] = useState<UserAccount | null>(null);
  const [editName, setEditName] = useState('');
  const [editSchool, setEditSchool] = useState('');
  const [editBio, setEditBio] = useState('');
  const [editRole, setEditRole] = useState<UserRole>('teacher');
  const [editStatus, setEditStatus] = useState<AccountStatus>('active');
  const [editGrades, setEditGrades] = useState<number[]>([]);
  const [savingUser, setSavingUser] = useState(false);

  const [pendingAction, setPendingAction] = useState<
    | { type: 'toggle_status'; user: UserAccount }
    | { type: 'toggle_role'; user: UserAccount }
    | { type: 'delete_user'; user: UserAccount; deletePdfs: boolean }
    | { type: 'delete_pdf'; pdf: GradePdf }
    | null
  >(null);
  const [actionBusy, setActionBusy] = useState(false);

  const [editingPdf, setEditingPdf] = useState<GradePdf | null>(null);

  useEffect(() => {
    setLoading(true);
    let loadedUsers = false;
    let loadedPdfs = false;
    const markDone = () => {
      if (loadedUsers && loadedPdfs) setLoading(false);
    };

    const unsubUsers = subscribeAllUsersAdmin(
      (list) => {
        setUsers(list);
        loadedUsers = true;
        markDone();
      },
      () => {
        loadedUsers = true;
        markDone();
      }
    );
    const unsubPdfs = subscribeAllPdfsAdmin(
      (list) => {
        setPdfs(list);
        loadedPdfs = true;
        markDone();
      },
      () => {
        loadedPdfs = true;
        markDone();
      }
    );
    const unsubInvites = subscribeAdminInvites(
      (list) => {
        setAdminInvites(list);
      },
      () => {
        // Ignore transient invite subscription errors
      }
    );

    return () => {
      unsubUsers();
      unsubPdfs();
      unsubInvites();
    };
  }, []);

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    return users.filter((u) => {
      if (roleFilter !== 'all' && u.role !== roleFilter) return false;
      if (statusFilter !== 'all' && u.status !== statusFilter) return false;
      if (!q) return true;
      return (
        u.displayName.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        u.schoolName.toLowerCase().includes(q)
      );
    });
  }, [users, userSearch, roleFilter, statusFilter]);

  const filteredPdfs = useMemo(() => {
    const q = pdfSearch.trim().toLowerCase();
    return pdfs.filter((p) => {
      if (pdfGradeFilter !== 'all' && p.grade !== pdfGradeFilter) return false;
      if (!q) return true;
      return (
        p.title.toLowerCase().includes(q) ||
        p.subject.toLowerCase().includes(q) ||
        p.teacherName.toLowerCase().includes(q) ||
        p.chapter.toLowerCase().includes(q)
      );
    });
  }, [pdfs, pdfSearch, pdfGradeFilter]);

  const pdfCountByTeacher = useMemo(() => {
    const map = new Map<string, number>();
    pdfs.forEach((p) => {
      map.set(p.teacherUid, (map.get(p.teacherUid) || 0) + 1);
    });
    return map;
  }, [pdfs]);

  const activeTeachersCount = useMemo(
    () =>
      users.filter((u) => u.role === 'teacher' && u.status === 'active').length,
    [users]
  );
  const suspendedCount = useMemo(
    () => users.filter((u) => u.status === 'suspended').length,
    [users]
  );

  const pendingInvites = useMemo(
    () =>
      adminInvites.filter(
        (inv) =>
          !users.some(
            (u) =>
              u.email.toLowerCase() === inv.email.toLowerCase() &&
              u.role === 'admin'
          )
      ),
    [adminInvites, users]
  );

  const handleGrantAdminSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setGrantError(null);
    setGrantBusy(true);
    try {
      const normalized = grantEmail.trim().toLowerCase();
      const existingUser =
        users.find((u) => u.email.toLowerCase() === normalized) || null;
      const result = await grantAdminByEmail({
        email: normalized,
        displayName: grantName.trim(),
        grantedByUid: currentAdmin.uid,
        existingUser,
      });
      setGrantEmail('');
      setGrantName('');
      onNotify(
        result === 'promoted'
          ? `Promoted ${existingUser?.displayName || normalized} to Administrator.`
          : `Admin account pre-authorized for ${normalized}. They gain Admin access on sign-in.`
      );
    } catch (err) {
      setGrantError(
        err instanceof Error ? err.message : 'Unable to grant admin account.'
      );
    } finally {
      setGrantBusy(false);
    }
  };

  const handleRevokeInvite = async (invite: AdminInvite) => {
    await revokeAdminInvite(invite.email.toLowerCase());
    onNotify(`Revoked pending admin invite for ${invite.email}.`);
  };

  const openEditUserModal = (u: UserAccount) => {
    setEditingUser(u);
    setEditName(u.displayName);
    setEditSchool(u.schoolName);
    setEditBio(u.bio);
    setEditRole(u.role);
    setEditStatus(u.status);
    setEditGrades(u.gradesTaught || []);
  };

  const handleSaveUserEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUser) return;
    setSavingUser(true);
    try {
      const isSelf = editingUser.uid === currentAdmin.uid;
      const isBootstrap = editingUser.email === BOOTSTRAP_ADMIN_EMAIL;
      const safeRole: UserRole =
        isSelf || isBootstrap ? editingUser.role : editRole;
      const safeStatus: AccountStatus =
        isSelf || isBootstrap ? editingUser.status : editStatus;

      await adminUpdateUserAccount(editingUser, currentAdmin.uid, {
        displayName: editName,
        schoolName: editSchool,
        subjects: editingUser.subjects,
        gradesTaught: editGrades,
        bio: editBio,
        role: safeRole,
        status: safeStatus,
      });
      setEditingUser(null);
      onNotify(`Updated account for ${editName}.`);
    } finally {
      setSavingUser(false);
    }
  };

  const handleExecutePendingAction = async () => {
    if (!pendingAction) return;
    setActionBusy(true);
    try {
      if (pendingAction.type === 'toggle_status') {
        const u = pendingAction.user;
        const nextStatus: AccountStatus =
          u.status === 'active' ? 'suspended' : 'active';
        await adminUpdateUserAccount(u, currentAdmin.uid, {
          displayName: u.displayName,
          schoolName: u.schoolName,
          subjects: u.subjects,
          gradesTaught: u.gradesTaught,
          bio: u.bio,
          role: u.role,
          status: nextStatus,
        });
        onNotify(
          `${u.displayName} is now ${nextStatus === 'active' ? 'active' : 'suspended'}.`
        );
      } else if (pendingAction.type === 'toggle_role') {
        const u = pendingAction.user;
        const nextRole: UserRole = u.role === 'admin' ? 'teacher' : 'admin';
        await adminUpdateUserAccount(u, currentAdmin.uid, {
          displayName: u.displayName,
          schoolName: u.schoolName,
          subjects: u.subjects,
          gradesTaught: u.gradesTaught,
          bio: u.bio,
          role: nextRole,
          status: u.status,
        });
        onNotify(
          `${u.displayName} role updated to ${nextRole === 'admin' ? 'Administrator' : 'Teacher'}.`
        );
      } else if (pendingAction.type === 'delete_user') {
        await adminDeleteUserAccount(
          pendingAction.user,
          pendingAction.deletePdfs
        );
        onNotify(`Deleted account ${pendingAction.user.displayName}.`);
      } else if (pendingAction.type === 'delete_pdf') {
        await deleteGradePdf(pendingAction.pdf.id, {
          uploadId: pendingAction.pdf.uploadId,
          chunkCount: pendingAction.pdf.chunkCount,
        });
        onNotify(`Deleted PDF "${pendingAction.pdf.title}".`);
      }
      setPendingAction(null);
    } finally {
      setActionBusy(false);
    }
  };

  const handleToggleFeaturedPdf = async (pdf: GradePdf) => {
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
        status: pdf.status,
        featured: !pdf.featured,
      },
      true
    );
    onNotify(
      !pdf.featured
        ? `"${pdf.title}" marked as featured.`
        : `Removed featured status from "${pdf.title}".`
    );
  };

  const confirmDetails = (() => {
    if (!pendingAction) return null;
    if (pendingAction.type === 'toggle_status') {
      const suspending = pendingAction.user.status === 'active';
      return {
        title: suspending
          ? `Suspend ${pendingAction.user.displayName}?`
          : `Reactivate ${pendingAction.user.displayName}?`,
        description: suspending
          ? 'Suspending this account immediately blocks them from uploading, editing, or deleting Grade 1–12 PDFs in Firestore.'
          : 'Reactivating restores full Teacher Studio publishing privileges.',
        confirmLabel: suspending ? 'Suspend Account' : 'Reactivate Account',
        destructive: suspending,
      };
    }
    if (pendingAction.type === 'toggle_role') {
      const promoting = pendingAction.user.role === 'teacher';
      return {
        title: promoting
          ? `Promote ${pendingAction.user.displayName} to Administrator?`
          : `Demote ${pendingAction.user.displayName} to Teacher?`,
        description: promoting
          ? 'Administrators can manage every user account and moderate all Grade 1–12 PDFs across the platform.'
          : 'They will retain standard Teacher Studio access without Admin Console controls.',
        confirmLabel: promoting ? 'Promote to Admin' : 'Demote to Teacher',
        destructive: !promoting,
      };
    }
    if (pendingAction.type === 'delete_user') {
      return {
        title: `Delete account for ${pendingAction.user.displayName}?`,
        description: pendingAction.deletePdfs
          ? 'This permanently removes their account record and all study PDFs they published from the library.'
          : 'This permanently removes their account record while preserving their existing published PDFs.',
        confirmLabel: 'Delete Account',
        destructive: true,
      };
    }
    return {
      title: `Delete "${pendingAction.pdf.title}"?`,
      description:
        'This permanently removes the uploaded study PDF and its stored pages from the public Grade 1–12 library.',
      confirmLabel: 'Delete PDF',
      destructive: true,
    };
  })();

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 pt-6 sm:pt-10 pb-24 md:pb-14 space-y-6">
      <section className="surface-card rounded-2xl p-5 sm:p-7 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-[var(--text-muted)]">
            Administrator Command Center · Full Account & Curriculum Control
          </p>
          <h1 className="fluid-section-title font-bold text-[var(--text-primary)] mt-1">
            Platform Governance
          </h1>
        </div>

        <div className="flex items-center gap-1 p-1 rounded-xl bg-[var(--bg-subtle)] self-start sm:self-auto">
          {(
            [
              { id: 'accounts', label: `Accounts (${users.length})` },
              { id: 'pdfs', label: `All PDFs (${pdfs.length})` },
              { id: 'coverage', label: 'Grades 01–12' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`min-h-[40px] px-3.5 rounded-lg text-xs sm:text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
                activeTab === tab.id
                  ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </section>

      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="surface-card rounded-xl p-4">
          <p className="text-xs text-[var(--text-muted)]">Total Accounts</p>
          <p className="font-mono-tabular text-2xl font-bold text-[var(--text-primary)] mt-1">
            {users.length}
          </p>
        </div>
        <div className="surface-card rounded-xl p-4">
          <p className="text-xs text-[var(--text-muted)]">Active Teachers</p>
          <p className="font-mono-tabular text-2xl font-bold text-emerald-600 dark:text-emerald-400 mt-1">
            {activeTeachersCount}
          </p>
        </div>
        <div className="surface-card rounded-xl p-4">
          <p className="text-xs text-[var(--text-muted)]">Suspended Accounts</p>
          <p className="font-mono-tabular text-2xl font-bold text-red-600 dark:text-red-400 mt-1">
            {suspendedCount}
          </p>
        </div>
        <div className="surface-card rounded-xl p-4">
          <p className="text-xs text-[var(--text-muted)]">Library Volume</p>
          <p className="font-mono-tabular text-2xl font-bold text-[var(--accent-primary)] mt-1">
            {formatFileSize(pdfs.reduce((sum, p) => sum + (p.fileSizeBytes || 0), 0))}
          </p>
        </div>
      </section>

      {loading ? (
        <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-8 text-center text-sm text-[var(--text-muted)]">
          Loading accounts and Grade 1–12 PDF records...
        </div>
      ) : activeTab === 'accounts' ? (
        <section className="space-y-4">
          {/* Give Admin Account Card */}
          <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-[var(--accent-soft)] text-[var(--accent-primary)] flex items-center justify-center shrink-0">
                  <UserPlus className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-sm sm:text-base font-bold text-[var(--text-primary)]">
                    Give Admin Account
                  </h2>
                  <p className="text-xs text-[var(--text-muted)]">
                    Promote an existing educator immediately or pre-authorize a
                    Google email for Administration login.
                  </p>
                </div>
              </div>
            </div>

            {grantError && (
              <div className="rounded-xl border border-red-300 dark:border-red-900 bg-red-50 dark:bg-red-950/40 px-3.5 py-2.5 text-xs text-red-700 dark:text-red-300">
                {grantError}
              </div>
            )}

            <form
              onSubmit={handleGrantAdminSubmit}
              className="grid grid-cols-1 sm:grid-cols-12 gap-3"
            >
              <input
                type="email"
                required
                value={grantEmail}
                onChange={(e) => setGrantEmail(e.target.value)}
                placeholder="Google email (e.g. principal@school.edu)"
                aria-label="Administrator Google Email"
                className="sm:col-span-5 min-h-[44px] px-3.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-sm text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-primary)]"
              />
              <input
                type="text"
                required
                minLength={BLUEPRINT_LIMITS.DISPLAY_NAME_MIN}
                maxLength={BLUEPRINT_LIMITS.DISPLAY_NAME_MAX}
                value={grantName}
                onChange={(e) => setGrantName(e.target.value)}
                placeholder="Admin full name"
                aria-label="Administrator Full Name"
                className="sm:col-span-4 min-h-[44px] px-3.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-sm text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-primary)]"
              />
              <button
                type="submit"
                disabled={grantBusy}
                className="sm:col-span-3 min-h-[44px] px-4 rounded-xl bg-[var(--accent-primary)] text-white text-xs sm:text-sm font-semibold hover:bg-[var(--accent-hover)] transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50"
              >
                {grantBusy ? 'Granting...' : 'Give Admin Account'}
              </button>
            </form>

            {pendingInvites.length > 0 && (
              <div className="pt-3 border-t border-[var(--border-hairline)] space-y-2">
                <p className="text-xs font-semibold text-[var(--text-secondary)]">
                  Pre-Authorized Admin Emails ({pendingInvites.length})
                </p>
                <div className="flex flex-wrap gap-2">
                  {pendingInvites.map((invite) => (
                    <div
                      key={invite.email}
                      className="inline-flex items-center gap-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-1.5 text-xs"
                    >
                      <span className="font-medium text-[var(--text-primary)]">
                        {invite.displayName}
                      </span>
                      <span className="text-[var(--text-muted)]">
                        ({invite.email})
                      </span>
                      <button
                        type="button"
                        onClick={() => handleRevokeInvite(invite)}
                        className="text-red-600 dark:text-red-400 hover:underline font-medium cursor-pointer"
                      >
                        Revoke
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Account Filters */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={userSearch}
                onChange={(e) => setUserSearch(e.target.value)}
                placeholder="Search teacher or admin by name, email, school..."
                className="w-full min-h-[44px] pl-10 pr-4 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-sm text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-primary)]"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Filter by role"
                value={roleFilter}
                onChange={(e) =>
                  setRoleFilter(e.target.value as 'all' | UserRole)
                }
                className="min-h-[44px] px-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-xs sm:text-sm text-[var(--text-primary)]"
              >
                <option value="all">All Roles</option>
                <option value="teacher">Teachers Only</option>
                <option value="admin">Admins Only</option>
              </select>

              <select
                aria-label="Filter by status"
                value={statusFilter}
                onChange={(e) =>
                  setStatusFilter(e.target.value as 'all' | AccountStatus)
                }
                className="min-h-[44px] px-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-xs sm:text-sm text-[var(--text-primary)]"
              >
                <option value="all">All Statuses</option>
                <option value="active">Active</option>
                <option value="suspended">Suspended</option>
              </select>
            </div>
          </div>

          {/* Account Directory List */}
          <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] divide-y divide-[var(--border-hairline)]">
            {filteredUsers.length === 0 ? (
              <div className="p-8 text-center text-sm text-[var(--text-muted)]">
                No accounts match your filter.
              </div>
            ) : (
              filteredUsers.map((u) => {
                const isSelf = u.uid === currentAdmin.uid;
                const isBootstrap = u.email === BOOTSTRAP_ADMIN_EMAIL;
                const lockedRoleOrDelete = isSelf || isBootstrap;
                const pdfTotal = pdfCountByTeacher.get(u.uid) || 0;

                return (
                  <div
                    key={u.uid}
                    className="p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span
                          className={`font-semibold ${
                            u.role === 'admin'
                              ? 'text-[var(--accent-primary)]'
                              : 'text-[var(--text-secondary)]'
                          }`}
                        >
                          {u.role === 'admin' ? 'Administrator' : 'Teacher'}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span
                          className={
                            u.status === 'active'
                              ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
                              : 'text-red-600 dark:text-red-400 font-semibold'
                          }
                        >
                          {u.status === 'active' ? 'Active' : 'Suspended'}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono-tabular text-[var(--text-muted)]">
                          {pdfTotal} {pdfTotal === 1 ? 'PDF' : 'PDFs'}
                        </span>
                        {isSelf && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-[var(--text-muted)]">
                              Your Account
                            </span>
                          </>
                        )}
                      </div>

                      <h3 className="text-base font-bold text-[var(--text-primary)] truncate">
                        {u.displayName}
                      </h3>
                      <p className="text-xs sm:text-sm text-[var(--text-secondary)] truncate">
                        {u.email}
                        {u.schoolName ? ` · ${u.schoolName}` : ''}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => openEditUserModal(u)}
                        className="min-h-[40px] px-3 rounded-lg border border-[var(--border-hairline)] text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        <span>Edit</span>
                      </button>

                      <button
                        type="button"
                        disabled={lockedRoleOrDelete}
                        onClick={() =>
                          setPendingAction({ type: 'toggle_status', user: u })
                        }
                        className={`min-h-[40px] px-3 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                          u.status === 'active'
                            ? 'border-amber-300 dark:border-amber-800 text-amber-700 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/40'
                            : 'border-emerald-300 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/40'
                        }`}
                      >
                        {u.status === 'active' ? (
                          <>
                            <Ban className="w-3.5 h-3.5" />
                            <span>Suspend</span>
                          </>
                        ) : (
                          <>
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>Activate</span>
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        disabled={lockedRoleOrDelete}
                        onClick={() =>
                          setPendingAction({ type: 'toggle_role', user: u })
                        }
                        className="min-h-[40px] px-3 rounded-lg border border-[var(--border-hairline)] text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                      >
                        {u.role === 'admin' ? (
                          <>
                            <ShieldOff className="w-3.5 h-3.5" />
                            <span>Make Teacher</span>
                          </>
                        ) : (
                          <>
                            <Shield className="w-3.5 h-3.5" />
                            <span>Make Admin</span>
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        disabled={lockedRoleOrDelete}
                        onClick={() =>
                          setPendingAction({
                            type: 'delete_user',
                            user: u,
                            deletePdfs: true,
                          })
                        }
                        aria-label={`Delete account ${u.displayName}`}
                        className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg border border-red-200 dark:border-red-900/60 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </section>
      ) : activeTab === 'pdfs' ? (
        <section className="space-y-4">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={pdfSearch}
                onChange={(e) => setPdfSearch(e.target.value)}
                placeholder="Search any PDF across Grades 1–12..."
                className="w-full min-h-[44px] pl-10 pr-4 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-sm text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-primary)]"
              />
            </div>

            <select
              aria-label="Filter PDFs by grade"
              value={pdfGradeFilter}
              onChange={(e) =>
                setPdfGradeFilter(
                  e.target.value === 'all' ? 'all' : Number(e.target.value)
                )
              }
              className="min-h-[44px] px-3.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-xs sm:text-sm text-[var(--text-primary)]"
            >
              <option value="all">All Grades (01–12)</option>
              {GRADES.map((g) => (
                <option key={g} value={g}>
                  Grade {String(g).padStart(2, '0')}
                </option>
              ))}
            </select>
          </div>

          <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] divide-y divide-[var(--border-hairline)]">
            {filteredPdfs.length === 0 ? (
              <div className="p-8 text-center text-sm text-[var(--text-muted)]">
                No PDFs match this filter.
              </div>
            ) : (
              filteredPdfs.map((pdf) => (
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
                      <span aria-hidden="true">·</span>
                      <span>By {pdf.teacherName}</span>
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
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleToggleFeaturedPdf(pdf)}
                      className={`min-h-[40px] px-3 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer ${
                        pdf.featured
                          ? 'border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 text-amber-700 dark:text-amber-300'
                          : 'border-[var(--border-hairline)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      <Star
                        className={`w-3.5 h-3.5 ${pdf.featured ? 'fill-current' : ''}`}
                      />
                      <span>{pdf.featured ? 'Featured' : 'Feature'}</span>
                    </button>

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
                      onClick={() => setEditingPdf(pdf)}
                      className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg border border-[var(--border-hairline)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
                      aria-label={`Edit ${pdf.title}`}
                    >
                      <Edit3 className="w-4 h-4" />
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        setPendingAction({ type: 'delete_pdf', pdf })
                      }
                      aria-label={`Delete ${pdf.title}`}
                      className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg border border-red-200 dark:border-red-900/60 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </section>
      ) : (
        <section className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4">
          {GRADES.map((g) => {
            const total = pdfs.filter(
              (p) => p.grade === g && p.status === 'published'
            ).length;
            return (
              <div
                key={g}
                className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 flex items-center justify-between gap-3"
              >
                <div>
                  <p className="font-mono-tabular text-xs font-semibold text-[var(--text-muted)]">
                    Grade {String(g).padStart(2, '0')}
                  </p>
                  <p className="text-lg font-bold font-mono-tabular text-[var(--text-primary)] mt-0.5">
                    {total} {total === 1 ? 'PDF' : 'PDFs'}
                  </p>
                </div>
                <span
                  className={`text-xs font-medium ${
                    total > 0
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-[var(--text-muted)]'
                  }`}
                >
                  {total > 0 ? 'Covered' : 'Empty'}
                </span>
              </div>
            );
          })}
        </section>
      )}

      {/* Edit User Account Modal */}
      {editingUser && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-sm p-4"
          onClick={() => !savingUser && setEditingUser(null)}
        >
          <form
            onSubmit={handleSaveUserEdit}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg max-h-[90dvh] overflow-y-auto rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6 space-y-4 shadow-xl"
          >
            <h3 className="text-lg font-bold text-[var(--text-primary)]">
              Manage Account: {editingUser.displayName}
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block space-y-1">
                <span className="text-xs font-semibold text-[var(--text-secondary)]">
                  Display Name
                </span>
                <input
                  type="text"
                  required
                  minLength={BLUEPRINT_LIMITS.DISPLAY_NAME_MIN}
                  maxLength={BLUEPRINT_LIMITS.DISPLAY_NAME_MAX}
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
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
                  value={editSchool}
                  onChange={(e) => setEditSchool(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-sm text-[var(--text-primary)]"
                />
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block space-y-1">
                <span className="text-xs font-semibold text-[var(--text-secondary)]">
                  Account Role
                </span>
                <select
                  disabled={
                    editingUser.uid === currentAdmin.uid ||
                    editingUser.email === BOOTSTRAP_ADMIN_EMAIL
                  }
                  value={editRole}
                  onChange={(e) => setEditRole(e.target.value as UserRole)}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-sm text-[var(--text-primary)] disabled:opacity-50"
                >
                  <option value="teacher">Teacher</option>
                  <option value="admin">Administrator</option>
                </select>
              </label>

              <label className="block space-y-1">
                <span className="text-xs font-semibold text-[var(--text-secondary)]">
                  Account Status
                </span>
                <select
                  disabled={
                    editingUser.uid === currentAdmin.uid ||
                    editingUser.email === BOOTSTRAP_ADMIN_EMAIL
                  }
                  value={editStatus}
                  onChange={(e) =>
                    setEditStatus(e.target.value as AccountStatus)
                  }
                  className="w-full min-h-[44px] px-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-sm text-[var(--text-primary)] disabled:opacity-50"
                >
                  <option value="active">Active</option>
                  <option value="suspended">Suspended</option>
                </select>
              </label>
            </div>

            <div className="space-y-1.5">
              <span className="text-xs font-semibold text-[var(--text-secondary)] block">
                Assigned Grades (01–12)
              </span>
              <div className="grid grid-cols-6 gap-1.5">
                {GRADES.map((g) => {
                  const active = editGrades.includes(g);
                  return (
                    <button
                      key={g}
                      type="button"
                      onClick={() =>
                        setEditGrades((prev) =>
                          prev.includes(g)
                            ? prev.filter((x) => x !== g)
                            : [...prev, g].sort((a, b) => a - b)
                        )
                      }
                      className={`min-h-[38px] rounded-lg font-mono-tabular text-xs font-semibold border cursor-pointer ${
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

            <label className="block space-y-1">
              <span className="text-xs font-semibold text-[var(--text-secondary)]">
                Educator Bio
              </span>
              <textarea
                rows={2}
                maxLength={BLUEPRINT_LIMITS.BIO_MAX}
                value={editBio}
                onChange={(e) => setEditBio(e.target.value)}
                className="w-full p-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-sm text-[var(--text-primary)]"
              />
            </label>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={savingUser}
                onClick={() => setEditingUser(null)}
                className="min-h-[44px] px-4 rounded-xl border border-[var(--border-hairline)] text-sm font-medium text-[var(--text-primary)] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingUser}
                className="min-h-[44px] px-5 rounded-xl bg-[var(--accent-primary)] text-white text-sm font-semibold cursor-pointer"
              >
                {savingUser ? 'Saving...' : 'Save Account'}
              </button>
            </div>
          </form>
        </div>
      )}

      <PublishPdfModal
        open={Boolean(editingPdf)}
        editingPdf={editingPdf}
        account={currentAdmin}
        onClose={() => setEditingPdf(null)}
        onSaved={(msg) => onNotify(msg)}
      />

      <ConfirmDialog
        open={Boolean(pendingAction)}
        title={confirmDetails?.title || ''}
        description={confirmDetails?.description || ''}
        confirmLabel={confirmDetails?.confirmLabel || 'Confirm'}
        destructive={confirmDetails?.destructive}
        busy={actionBusy}
        onConfirm={handleExecutePendingAction}
        onCancel={() => setPendingAction(null)}
      />
    </div>
  );
};
