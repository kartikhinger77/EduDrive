export type UserRole = 'teacher' | 'admin';
export type AccountStatus = 'active' | 'suspended';
export type PdfStatus = 'published' | 'archived';
export type PdfSourceType = 'pc_upload';

export type AppView = 'library' | 'teacher' | 'admin' | 'accessibility';

export const BOOTSTRAP_ADMIN_EMAIL = 'coder.hacker.12.8@gmail.com';

export const GRADES = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] as const;

export const SUBJECT_OPTIONS = [
  'Mathematics',
  'Science',
  'Physics',
  'Chemistry',
  'Biology',
  'English',
  'History',
  'Geography',
  'Computer Science',
  'Economics',
  'Social Studies',
  'Languages',
] as const;

// Synchronized verbatim with firebase-blueprint.json
export const BLUEPRINT_LIMITS = {
  DISPLAY_NAME_MIN: 2,
  DISPLAY_NAME_MAX: 80,
  EMAIL_MAX: 160,
  PHOTO_URL_MAX: 500,
  SCHOOL_NAME_MAX: 120,
  SUBJECTS_MAX_COUNT: 8,
  SUBJECT_ITEM_MAX: 40,
  GRADES_MAX_COUNT: 12,
  BIO_MAX: 400,
  PDF_TITLE_MIN: 2,
  PDF_TITLE_MAX: 140,
  PDF_DESC_MAX: 600,
  PDF_SUBJECT_MIN: 2,
  PDF_SUBJECT_MAX: 50,
  PDF_CHAPTER_MAX: 100,
  FILE_NAME_MAX: 180,
  STREAM_CHUNK_BYTES: 8 * 1024 * 1024,
  ID_PATTERN: /^[a-zA-Z0-9_\-]+$/,
} as const;

export interface UserAccount {
  uid: string;
  displayName: string;
  email: string;
  photoURL: string;
  role: UserRole;
  status: AccountStatus;
  schoolName: string;
  subjects: string[];
  gradesTaught: number[];
  bio: string;
  createdAt: unknown;
  updatedAt: unknown;
}

export interface AdminInvite {
  email: string;
  displayName: string;
  grantedByUid: string;
  createdAt: unknown;
}

export interface GradePdf {
  id: string;
  title: string;
  description: string;
  grade: number;
  subject: string;
  chapter: string;
  fileName: string;
  fileSizeBytes: number;
  chunkCount: number;
  uploadId: string;
  sourceType: PdfSourceType;
  teacherUid: string;
  teacherName: string;
  schoolName: string;
  status: PdfStatus;
  featured: boolean;
  viewCount: number;
  createdAt: unknown;
  updatedAt: unknown;
}

export interface AccessibilityConfig {
  voiceEnabled: boolean;
  handEnabled: boolean;
  eyeEnabled: boolean;
  dwellClickMs: number;
  audioFeedback: boolean;
}

export interface GazeCalibrationPoint {
  screenX: number;
  screenY: number;
  rawX: number;
  rawY: number;
}
