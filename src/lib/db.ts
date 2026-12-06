import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  startAfter,
  updateDoc,
  where,
  writeBatch,
  type DocumentData,
  type QueryDocumentSnapshot,
} from 'firebase/firestore';
import {
  BLUEPRINT_LIMITS,
  BOOTSTRAP_ADMIN_EMAIL,
  type AccountStatus,
  type AdminInvite,
  type GradePdf,
  type PdfStatus,
  type UserAccount,
  type UserRole,
} from '../types';
import { db, handleFirestoreError, OperationType } from './firebase';
import {
  deleteServerPdfFile,
  uploadLargePdfStream,
  type UploadProgressInfo,
} from './pdfStorage';

function clampString(val: string, max: number): string {
  return val.trim().slice(0, max);
}

export function sanitizeSubjects(subjects: string[]): string[] {
  return subjects
    .map((s) => clampString(s, BLUEPRINT_LIMITS.SUBJECT_ITEM_MAX))
    .filter((s) => s.length > 0)
    .slice(0, BLUEPRINT_LIMITS.SUBJECTS_MAX_COUNT);
}

export function sanitizeGrades(grades: number[]): number[] {
  const unique = Array.from(
    new Set(grades.filter((g) => Number.isInteger(g) && g >= 1 && g <= 12))
  ).sort((a, b) => a - b);
  return unique.slice(0, BLUEPRINT_LIMITS.GRADES_MAX_COUNT);
}

export async function fetchUserAccount(uid: string): Promise<{
  account: UserAccount | null;
  isAdminDoc: boolean;
}> {
  try {
    const userRef = doc(db, 'users', uid);
    const adminRef = doc(db, 'admins', uid);
    const [userSnap, adminSnap] = await Promise.all([
      getDoc(userRef),
      getDoc(adminRef),
    ]);
    return {
      account: userSnap.exists() ? (userSnap.data() as UserAccount) : null,
      isAdminDoc: adminSnap.exists(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `users/${uid}`);
  }
}

export async function bootstrapAdminIfEligible(
  firebaseUser: User
): Promise<UserAccount | null> {
  if (!firebaseUser.emailVerified || !firebaseUser.email) {
    return null;
  }

  const emailLower = firebaseUser.email.toLowerCase();
  const isBootstrap = firebaseUser.email === BOOTSTRAP_ADMIN_EMAIL;
  let isInvited = false;

  if (!isBootstrap) {
    try {
      const inviteSnap = await getDoc(doc(db, 'adminInvites', emailLower));
      isInvited = inviteSnap.exists();
    } catch {
      isInvited = false;
    }
  }

  if (!isBootstrap && !isInvited) {
    return null;
  }

  const uid = firebaseUser.uid;
  const adminRef = doc(db, 'admins', uid);
  const userRef = doc(db, 'users', uid);

  try {
    const [adminSnap, userSnap] = await Promise.all([
      getDoc(adminRef),
      getDoc(userRef),
    ]);

    const batch = writeBatch(db);
    let wrote = false;

    if (!adminSnap.exists()) {
      batch.set(adminRef, {
        uid,
        email: clampString(firebaseUser.email, BLUEPRINT_LIMITS.EMAIL_MAX),
        grantedBy: isBootstrap ? 'bootstrap' : 'invite',
        createdAt: serverTimestamp(),
      });
      wrote = true;
    }

    if (!userSnap.exists()) {
      const displayName = clampString(
        firebaseUser.displayName || 'Platform Admin',
        BLUEPRINT_LIMITS.DISPLAY_NAME_MAX
      );
      batch.set(userRef, {
        uid,
        displayName:
          displayName.length >= BLUEPRINT_LIMITS.DISPLAY_NAME_MIN
            ? displayName
            : 'Platform Admin',
        email: clampString(firebaseUser.email, BLUEPRINT_LIMITS.EMAIL_MAX),
        photoURL: clampString(
          firebaseUser.photoURL || '',
          BLUEPRINT_LIMITS.PHOTO_URL_MAX
        ),
        role: 'admin' satisfies UserRole,
        status: 'active' satisfies AccountStatus,
        schoolName: 'EduDrive Administration',
        subjects: ['Administration'],
        gradesTaught: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
        bio: 'Platform administrator managing teacher accounts and K-12 curriculum PDFs.',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      wrote = true;
    } else if ((userSnap.data() as UserAccount).role !== 'admin') {
      batch.update(userRef, {
        role: 'admin' satisfies UserRole,
        updatedAt: serverTimestamp(),
      });
      wrote = true;
    }

    if (wrote) {
      await batch.commit();
    }

    const refreshed = await getDoc(userRef);
    return refreshed.exists() ? (refreshed.data() as UserAccount) : null;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `admins/${uid}`);
  }
}

export async function registerPublicTeacherAccount(
  firebaseUser: User,
  input: {
    displayName: string;
    schoolName: string;
    subjects: string[];
    gradesTaught: number[];
    bio: string;
  }
): Promise<UserAccount> {
  const uid = firebaseUser.uid;
  const email = clampString(
    firebaseUser.email || '',
    BLUEPRINT_LIMITS.EMAIL_MAX
  );
  if (!email) {
    throw new Error('Verified Google account email is required.');
  }

  const displayName = clampString(
    input.displayName,
    BLUEPRINT_LIMITS.DISPLAY_NAME_MAX
  );
  if (displayName.length < BLUEPRINT_LIMITS.DISPLAY_NAME_MIN) {
    throw new Error('Display name must be at least 2 characters.');
  }

  const isBootstrap =
    firebaseUser.emailVerified && email === BOOTSTRAP_ADMIN_EMAIL;

  const payload = {
    uid,
    displayName,
    email,
    photoURL: clampString(
      firebaseUser.photoURL || '',
      BLUEPRINT_LIMITS.PHOTO_URL_MAX
    ),
    role: (isBootstrap ? 'admin' : 'teacher') satisfies UserRole,
    status: 'active' satisfies AccountStatus,
    schoolName: clampString(
      input.schoolName,
      BLUEPRINT_LIMITS.SCHOOL_NAME_MAX
    ),
    subjects: sanitizeSubjects(input.subjects),
    gradesTaught: sanitizeGrades(input.gradesTaught),
    bio: clampString(input.bio, BLUEPRINT_LIMITS.BIO_MAX),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'users', uid), payload);
    const snap = await getDoc(doc(db, 'users', uid));
    return snap.data() as UserAccount;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `users/${uid}`);
  }
}

export async function updateOwnTeacherProfile(
  uid: string,
  input: {
    displayName: string;
    schoolName: string;
    subjects: string[];
    gradesTaught: number[];
    bio: string;
  }
): Promise<void> {
  const displayName = clampString(
    input.displayName,
    BLUEPRINT_LIMITS.DISPLAY_NAME_MAX
  );
  if (displayName.length < BLUEPRINT_LIMITS.DISPLAY_NAME_MIN) {
    throw new Error('Display name must be at least 2 characters.');
  }

  try {
    await updateDoc(doc(db, 'users', uid), {
      displayName,
      schoolName: clampString(
        input.schoolName,
        BLUEPRINT_LIMITS.SCHOOL_NAME_MAX
      ),
      subjects: sanitizeSubjects(input.subjects),
      gradesTaught: sanitizeGrades(input.gradesTaught),
      bio: clampString(input.bio, BLUEPRINT_LIMITS.BIO_MAX),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${uid}`);
  }
}

export async function fetchPublishedPdfsPage(options: {
  grade: number | 'all';
  subject: string;
  pageSize?: number;
  cursor?: QueryDocumentSnapshot<DocumentData> | null;
}): Promise<{
  items: GradePdf[];
  lastDoc: QueryDocumentSnapshot<DocumentData> | null;
  hasMore: boolean;
}> {
  const pageSize = options.pageSize ?? 24;
  try {
    const constraints = [where('status', '==', 'published')];
    if (options.grade !== 'all') {
      constraints.push(where('grade', '==', options.grade));
    }
    if (options.subject && options.subject !== 'All') {
      constraints.push(where('subject', '==', options.subject));
    }

    const q = options.cursor
      ? query(
          collection(db, 'pdfs'),
          ...constraints,
          orderBy('createdAt', 'desc'),
          startAfter(options.cursor),
          limit(pageSize)
        )
      : query(
          collection(db, 'pdfs'),
          ...constraints,
          orderBy('createdAt', 'desc'),
          limit(pageSize)
        );

    const snapshot = await getDocs(q);
    const items: GradePdf[] = snapshot.docs.map((d) => ({
      ...(d.data() as Omit<GradePdf, 'id'>),
      id: d.id,
    }));

    return {
      items,
      lastDoc:
        snapshot.docs.length > 0
          ? snapshot.docs[snapshot.docs.length - 1]
          : null,
      hasMore: snapshot.docs.length === pageSize,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'pdfs');
  }
}

export function subscribePublishedPdfs(
  grade: number | 'all',
  onData: (pdfs: GradePdf[]) => void,
  onError: (err: Error) => void
): () => void {
  const constraints = [where('status', '==', 'published')];
  if (grade !== 'all') {
    constraints.push(where('grade', '==', grade));
  }

  const q = query(
    collection(db, 'pdfs'),
    ...constraints,
    orderBy('createdAt', 'desc'),
    limit(60)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs.map((d) => ({
        ...(d.data() as Omit<GradePdf, 'id'>),
        id: d.id,
      }));
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, 'pdfs');
      } catch (wrapped) {
        onError(wrapped as Error);
      }
    }
  );
}

export function subscribeTeacherPdfs(
  teacherUid: string,
  onData: (pdfs: GradePdf[]) => void,
  onError: (err: Error) => void
): () => void {
  const q = query(
    collection(db, 'pdfs'),
    where('teacherUid', '==', teacherUid),
    orderBy('createdAt', 'desc'),
    limit(100)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs.map((d) => ({
        ...(d.data() as Omit<GradePdf, 'id'>),
        id: d.id,
      }));
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, 'pdfs');
      } catch (wrapped) {
        onError(wrapped as Error);
      }
    }
  );
}

async function deleteChunksForPdf(
  pdfId: string,
  onlyUploadId?: string
): Promise<void> {
  const snap = await getDocs(collection(db, 'pdfs', pdfId, 'chunks'));
  const targets = onlyUploadId
    ? snap.docs.filter((d) => (d.data() as { uploadId?: string }).uploadId === onlyUploadId)
    : snap.docs;

  for (let i = 0; i < targets.length; i += 200) {
    const batch = writeBatch(db);
    targets.slice(i, i + 200).forEach((d) => batch.delete(d.ref));
    await batch.commit();
  }
}

export async function createGradePdf(input: {
  title: string;
  description: string;
  grade: number;
  subject: string;
  chapter: string;
  file: File;
  teacherUid: string;
  teacherName: string;
  schoolName: string;
  onProgress?: (info: UploadProgressInfo) => void;
  abortSignal?: AbortSignal;
}): Promise<string> {
  const title = clampString(input.title, BLUEPRINT_LIMITS.PDF_TITLE_MAX);
  const subject = clampString(input.subject, BLUEPRINT_LIMITS.PDF_SUBJECT_MAX);
  const teacherName = clampString(
    input.teacherName,
    BLUEPRINT_LIMITS.DISPLAY_NAME_MAX
  );

  if (title.length < BLUEPRINT_LIMITS.PDF_TITLE_MIN) {
    throw new Error('PDF title must be at least 2 characters.');
  }
  if (!Number.isInteger(input.grade) || input.grade < 1 || input.grade > 12) {
    throw new Error('Grade must be between 1 and 12.');
  }
  if (subject.length < BLUEPRINT_LIMITS.PDF_SUBJECT_MIN) {
    throw new Error('Subject must be at least 2 characters.');
  }

  const uploaded = await uploadLargePdfStream(
    input.file,
    input.onProgress,
    input.abortSignal
  );

  const pdfRef = doc(collection(db, 'pdfs'));
  const payload = {
    title,
    description: clampString(input.description, BLUEPRINT_LIMITS.PDF_DESC_MAX),
    grade: input.grade,
    subject,
    chapter: clampString(input.chapter, BLUEPRINT_LIMITS.PDF_CHAPTER_MAX),
    fileName: uploaded.fileName,
    fileSizeBytes: uploaded.fileSizeBytes,
    chunkCount: 0,
    uploadId: uploaded.uploadId,
    sourceType: 'pc_upload' as const,
    teacherUid: input.teacherUid,
    teacherName:
      teacherName.length >= BLUEPRINT_LIMITS.DISPLAY_NAME_MIN
        ? teacherName
        : 'Educator',
    schoolName: clampString(input.schoolName, BLUEPRINT_LIMITS.SCHOOL_NAME_MAX),
    status: 'published' satisfies PdfStatus,
    featured: false,
    viewCount: 0,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(pdfRef, payload);
    input.onProgress?.({
      percent: 100,
      loadedBytes: uploaded.fileSizeBytes,
      totalBytes: uploaded.fileSizeBytes,
      speedBps: 0,
      etaSeconds: 0,
    });
    return pdfRef.id;
  } catch (error) {
    await deleteServerPdfFile(uploaded.uploadId).catch(() => undefined);
    handleFirestoreError(error, OperationType.CREATE, `pdfs/${pdfRef.id}`);
  }
}

export async function updateGradePdf(
  pdfId: string,
  updates: {
    title: string;
    description: string;
    grade: number;
    subject: string;
    chapter: string;
    fileName: string;
    fileSizeBytes: number;
    chunkCount: number;
    uploadId: string;
    teacherName: string;
    schoolName: string;
    status: PdfStatus;
    featured?: boolean;
    replacementFile?: File | null;
    onProgress?: (info: UploadProgressInfo) => void;
    abortSignal?: AbortSignal;
  },
  isAdminActor: boolean
): Promise<void> {
  let nextFileName = clampString(updates.fileName, BLUEPRINT_LIMITS.FILE_NAME_MAX);
  let nextFileSize = updates.fileSizeBytes;
  let nextChunkCount = updates.chunkCount;
  let nextUploadId = updates.uploadId;
  const previousUploadId = updates.uploadId;
  const previousChunkCount = updates.chunkCount;

  if (updates.replacementFile) {
    const uploaded = await uploadLargePdfStream(
      updates.replacementFile,
      updates.onProgress,
      updates.abortSignal
    );
    nextFileName = uploaded.fileName;
    nextFileSize = uploaded.fileSizeBytes;
    nextChunkCount = 0;
    nextUploadId = uploaded.uploadId;
  }

  const payload: Record<string, unknown> = {
    title: clampString(updates.title, BLUEPRINT_LIMITS.PDF_TITLE_MAX),
    description: clampString(updates.description, BLUEPRINT_LIMITS.PDF_DESC_MAX),
    grade: updates.grade,
    subject: clampString(updates.subject, BLUEPRINT_LIMITS.PDF_SUBJECT_MAX),
    chapter: clampString(updates.chapter, BLUEPRINT_LIMITS.PDF_CHAPTER_MAX),
    fileName: nextFileName,
    fileSizeBytes: nextFileSize,
    chunkCount: nextChunkCount,
    uploadId: nextUploadId,
    sourceType: 'pc_upload',
    teacherName: clampString(
      updates.teacherName,
      BLUEPRINT_LIMITS.DISPLAY_NAME_MAX
    ),
    schoolName: clampString(
      updates.schoolName,
      BLUEPRINT_LIMITS.SCHOOL_NAME_MAX
    ),
    status: updates.status,
    updatedAt: serverTimestamp(),
  };

  if (isAdminActor && typeof updates.featured === 'boolean') {
    payload.featured = updates.featured;
  }

  try {
    await updateDoc(doc(db, 'pdfs', pdfId), payload);
    if (updates.replacementFile && previousUploadId !== nextUploadId) {
      if (previousChunkCount === 0) {
        await deleteServerPdfFile(previousUploadId, pdfId).catch(() => undefined);
      } else {
        await deleteChunksForPdf(pdfId, previousUploadId).catch(() => undefined);
      }
    }
    updates.onProgress?.({
      percent: 100,
      loadedBytes: nextFileSize,
      totalBytes: nextFileSize,
      speedBps: 0,
      etaSeconds: 0,
    });
  } catch (error) {
    if (updates.replacementFile && nextUploadId !== previousUploadId) {
      await deleteServerPdfFile(nextUploadId).catch(() => undefined);
    }
    handleFirestoreError(error, OperationType.UPDATE, `pdfs/${pdfId}`);
  }
}

export async function deleteGradePdf(
  pdfId: string,
  meta?: { uploadId?: string; chunkCount?: number }
): Promise<void> {
  try {
    let uploadId = meta?.uploadId;
    let chunkCount = meta?.chunkCount;

    if (uploadId === undefined || chunkCount === undefined) {
      const snap = await getDoc(doc(db, 'pdfs', pdfId));
      if (snap.exists()) {
        const data = snap.data() as Partial<GradePdf>;
        uploadId = data.uploadId;
        chunkCount = data.chunkCount;
      }
    }

    if (uploadId && chunkCount === 0) {
      await deleteServerPdfFile(uploadId, pdfId);
    } else {
      await deleteChunksForPdf(pdfId);
    }

    await deleteDoc(doc(db, 'pdfs', pdfId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `pdfs/${pdfId}`);
  }
}

// Admin Operations
export function subscribeAllUsersAdmin(
  onData: (users: UserAccount[]) => void,
  onError: (err: Error) => void
): () => void {
  const q = query(
    collection(db, 'users'),
    orderBy('createdAt', 'desc'),
    limit(150)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      onData(snapshot.docs.map((d) => d.data() as UserAccount));
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, 'users');
      } catch (wrapped) {
        onError(wrapped as Error);
      }
    }
  );
}

export function subscribeAllPdfsAdmin(
  onData: (pdfs: GradePdf[]) => void,
  onError: (err: Error) => void
): () => void {
  const q = query(
    collection(db, 'pdfs'),
    orderBy('createdAt', 'desc'),
    limit(200)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      onData(
        snapshot.docs.map((d) => ({
          ...(d.data() as Omit<GradePdf, 'id'>),
          id: d.id,
        }))
      );
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, 'pdfs');
      } catch (wrapped) {
        onError(wrapped as Error);
      }
    }
  );
}

export async function adminUpdateUserAccount(
  targetUser: UserAccount,
  actorUid: string,
  updates: {
    displayName: string;
    schoolName: string;
    subjects: string[];
    gradesTaught: number[];
    bio: string;
    role: UserRole;
    status: AccountStatus;
  }
): Promise<void> {
  const batch = writeBatch(db);
  const userRef = doc(db, 'users', targetUser.uid);
  const adminRef = doc(db, 'admins', targetUser.uid);

  batch.update(userRef, {
    displayName: clampString(
      updates.displayName,
      BLUEPRINT_LIMITS.DISPLAY_NAME_MAX
    ),
    schoolName: clampString(
      updates.schoolName,
      BLUEPRINT_LIMITS.SCHOOL_NAME_MAX
    ),
    subjects: sanitizeSubjects(updates.subjects),
    gradesTaught: sanitizeGrades(updates.gradesTaught),
    bio: clampString(updates.bio, BLUEPRINT_LIMITS.BIO_MAX),
    role: updates.role,
    status: updates.status,
    updatedAt: serverTimestamp(),
  });

  if (targetUser.role !== updates.role) {
    if (updates.role === 'admin') {
      batch.set(adminRef, {
        uid: targetUser.uid,
        email: targetUser.email,
        grantedBy: actorUid,
        createdAt: serverTimestamp(),
      });
    } else if (targetUser.uid !== actorUid) {
      batch.delete(adminRef);
    }
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${targetUser.uid}`);
  }
}

export async function adminDeleteUserAccount(
  targetUser: UserAccount,
  removeAssociatedPdfs: boolean
): Promise<void> {
  try {
    if (removeAssociatedPdfs) {
      const pdfSnap = await getDocs(
        query(
          collection(db, 'pdfs'),
          where('teacherUid', '==', targetUser.uid),
          limit(100)
        )
      );
      for (const pdfDoc of pdfSnap.docs) {
        const data = pdfDoc.data() as Partial<GradePdf>;
        if (data.uploadId && data.chunkCount === 0) {
          await deleteServerPdfFile(data.uploadId, pdfDoc.id);
        } else {
          await deleteChunksForPdf(pdfDoc.id);
        }
      }
      const batch = writeBatch(db);
      pdfSnap.docs.forEach((d) => batch.delete(d.ref));
      batch.delete(doc(db, 'users', targetUser.uid));
      if (targetUser.role === 'admin') {
        batch.delete(doc(db, 'admins', targetUser.uid));
      }
      await batch.commit();
      return;
    }

    const batch = writeBatch(db);
    batch.delete(doc(db, 'users', targetUser.uid));
    if (targetUser.role === 'admin') {
      batch.delete(doc(db, 'admins', targetUser.uid));
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `users/${targetUser.uid}`);
  }
}

export function subscribeAdminInvites(
  onData: (invites: AdminInvite[]) => void,
  onError: (err: Error) => void
): () => void {
  const q = query(
    collection(db, 'adminInvites'),
    orderBy('createdAt', 'desc'),
    limit(100)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      onData(snapshot.docs.map((d) => d.data() as AdminInvite));
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, 'adminInvites');
      } catch (wrapped) {
        onError(wrapped as Error);
      }
    }
  );
}

export async function grantAdminByEmail(input: {
  email: string;
  displayName: string;
  grantedByUid: string;
  existingUser?: UserAccount | null;
}): Promise<'promoted' | 'invited'> {
  const emailLower = clampString(
    input.email.toLowerCase(),
    BLUEPRINT_LIMITS.EMAIL_MAX
  );
  const emailRegex = /^[a-zA-Z0-9_.+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,}$/;
  if (!emailRegex.test(emailLower)) {
    throw new Error('Please enter a valid Google email address.');
  }

  const displayName = clampString(
    input.displayName,
    BLUEPRINT_LIMITS.DISPLAY_NAME_MAX
  );
  if (displayName.length < BLUEPRINT_LIMITS.DISPLAY_NAME_MIN) {
    throw new Error('Admin name must be at least 2 characters.');
  }

  if (input.existingUser) {
    await adminUpdateUserAccount(input.existingUser, input.grantedByUid, {
      displayName: input.existingUser.displayName || displayName,
      schoolName: input.existingUser.schoolName,
      subjects: input.existingUser.subjects,
      gradesTaught: input.existingUser.gradesTaught,
      bio: input.existingUser.bio,
      role: 'admin',
      status: 'active',
    });
    return 'promoted';
  }

  try {
    await setDoc(doc(db, 'adminInvites', emailLower), {
      email: emailLower,
      displayName,
      grantedByUid: input.grantedByUid,
      createdAt: serverTimestamp(),
    });
    return 'invited';
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.CREATE,
      `adminInvites/${emailLower}`
    );
  }
}

export async function revokeAdminInvite(emailKey: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'adminInvites', emailKey));
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.DELETE,
      `adminInvites/${emailKey}`
    );
  }
}

