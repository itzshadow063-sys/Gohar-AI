import AsyncStorage from '@react-native-async-storage/async-storage';
import { getRandomBytes } from 'expo-crypto';
import type { Catalog, DocBody, DocKind } from './api';
import type { UiLang } from './i18n';

/** Everything here stays on the phone. */

export interface Settings {
  uiLang: UiLang;
  bookId: string | null;
  classId: string | null;
  subjectId: string | null;
  teacherToken: string | null;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  status: 'streaming' | 'done' | 'error';
  source?: string;
  answerRef?: number | null;
  suggestions?: string[];
  error?: 'offline' | 'server';
  /** The question this answer belongs to (for retry and report). */
  question?: string;
  image?: { url: string };
  document?: DocBody;
  /** For pictures and documents: what to make again when the student taps Try again. */
  job?: { type: 'picture'; prompt: string } | { type: 'document'; kind: DocKind; chapter: { number: number; title: string } };
  createdAt: number;
}

export interface ChatMeta {
  id: string;
  bookId: string;
  title: string;
  updatedAt: number;
}

const K = {
  settings: 'gohar:settings:v1',
  device: 'gohar:device:v1',
  catalog: 'gohar:catalog:v1',
  chats: 'gohar:chats:v1',
  chat: (id: string) => `gohar:chat:v1:${id}`,
};

const MAX_CHATS = 30;
const MAX_MESSAGES = 100;

const DEFAULT_SETTINGS: Settings = { uiLang: 'en', bookId: null, classId: null, subjectId: null, teacherToken: null };

async function getJson<T>(key: string): Promise<T | null> {
  try {
    const v = await AsyncStorage.getItem(key);
    return v ? (JSON.parse(v) as T) : null;
  } catch {
    return null;
  }
}

async function setJson(key: string, value: unknown): Promise<void> {
  try {
    await AsyncStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage full or blocked: the app keeps working without saving */
  }
}

export const storage = {
  async settings(): Promise<Settings> {
    return { ...DEFAULT_SETTINGS, ...((await getJson<Partial<Settings>>(K.settings)) ?? {}) };
  },
  saveSettings: (s: Settings) => setJson(K.settings, s),

  /** A random id made on this phone. It is not linked to any person. */
  async deviceId(): Promise<string> {
    const existing = await AsyncStorage.getItem(K.device).catch(() => null);
    if (existing && /^[A-Za-z0-9_-]{16,64}$/.test(existing)) return existing;
    const bytes = getRandomBytes(18);
    let s = '';
    for (const b of bytes) s += String.fromCharCode(b);
    const id = btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    await AsyncStorage.setItem(K.device, id).catch(() => undefined);
    return id;
  },

  cachedCatalog: () => getJson<Catalog>(K.catalog),
  saveCatalog: (c: Catalog) => setJson(K.catalog, c),

  async chats(): Promise<ChatMeta[]> {
    return (await getJson<ChatMeta[]>(K.chats)) ?? [];
  },
  async chat(id: string): Promise<ChatMessage[]> {
    return (await getJson<ChatMessage[]>(K.chat(id))) ?? [];
  },
  async saveChat(meta: ChatMeta, messages: ChatMessage[]): Promise<void> {
    const kept = messages.filter((m) => m.status !== 'streaming').slice(-MAX_MESSAGES);
    if (!kept.some((m) => m.role === 'user')) return;
    await setJson(K.chat(meta.id), kept);
    const list = (await storage.chats()).filter((c) => c.id !== meta.id);
    list.unshift(meta);
    const removed = list.splice(MAX_CHATS);
    await setJson(K.chats, list);
    for (const r of removed) await AsyncStorage.removeItem(K.chat(r.id)).catch(() => undefined);
  },
};

export function newId(): string {
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}
