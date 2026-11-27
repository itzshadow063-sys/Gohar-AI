export interface Env {
  DB: D1Database;
  AI: Ai;
  ENVIRONMENT: string;
  ALLOWED_ORIGINS: string;
  ARL_URL: string;
  /** Secrets */
  DEVICE_SALT: string;
  TOKEN_SECRET: string;
  ADMIN_TOKEN: string;
  ARL_KEY?: string;
  /** R2 bucket with the Android APK files (optional). */
  FILES?: R2Bucket;
  /** Development only: use the built-in fake model so the app works offline. */
  AI_FAKE?: string;
}

export type Lang = 'en' | 'ur' | 'roman';
export type Role = 'student' | 'teacher';

export interface Book {
  id: string;
  classId: string;
  subjectId: string;
  syllabus: string;
  titleEn: string;
  titleUr: string;
  language: 'en' | 'ur';
  textVersion: number;
  /** "Class 5 Science" */
  labelEn: string;
  /** "جماعت 5 سائنس" */
  labelUr: string;
}

export interface HistoryItem {
  role: 'user' | 'assistant';
  text: string;
}
