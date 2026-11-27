import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Platform } from 'react-native';
import { api, ApiError, setIdentity, type Catalog, type CatalogBook, type CatalogClass, type CatalogSubject } from './api';
import { STRINGS, type Strings, type UiLang } from './i18n';
import { storage, type Settings } from './storage';

export interface BookInfo {
  cls: CatalogClass;
  subject: CatalogSubject;
  book: CatalogBook;
}

interface Store {
  ready: boolean;
  settings: Settings;
  update(patch: Partial<Settings>): void;
  t: Strings;
  lang: UiLang;
  rtl: boolean;
  catalog: Catalog | null;
  catalogState: 'loading' | 'ready' | 'error';
  reloadCatalog(): void;
  findBook(id: string | null): BookInfo | null;
  /** "Class 5 · Science" (+ syllabus when the subject has more than one book) */
  bookLabel(info: BookInfo | null): string;
  /** "Class 5 Science" for sentences */
  bookName(info: BookInfo | null): string;
  offline: boolean;
  setOffline(v: boolean): void;
  update_: { available: boolean; url: string } | null;
}

const Ctx = createContext<Store | null>(null);

export function StoreProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [settings, setSettings] = useState<Settings>({ uiLang: 'en', bookId: null, classId: null, subjectId: null, teacherToken: null });
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [catalogState, setCatalogState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [offline, setOffline] = useState(false);
  const [updateInfo, setUpdateInfo] = useState<{ available: boolean; url: string } | null>(null);
  const deviceRef = useRef('');

  const loadCatalog = useCallback(async () => {
    setCatalogState((s) => (s === 'ready' ? s : 'loading'));
    try {
      const c = await api.catalog();
      setCatalog(c);
      setCatalogState('ready');
      setOffline(false);
      void storage.saveCatalog(c);
    } catch (e) {
      if (e instanceof ApiError && e.kind === 'offline') setOffline(true);
      setCatalogState((s) => (s === 'ready' ? s : 'error'));
    }
  }, []);

  useEffect(() => {
    let alive = true;
    (async () => {
      const [s, id, cached] = await Promise.all([storage.settings(), storage.deviceId(), storage.cachedCatalog()]);
      if (!alive) return;
      deviceRef.current = id;
      setIdentity(id, s.teacherToken);
      setSettings(s);
      if (cached) {
        setCatalog(cached);
        setCatalogState('ready');
      }
      setReady(true);
      void loadCatalog();
      api
        .appVersion()
        .then((v) => {
          if (v.updateAvailable) setUpdateInfo({ available: true, url: v.url });
        })
        .catch(() => undefined);
    })();
    return () => {
      alive = false;
    };
  }, [loadCatalog]);

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    // Only the language is set. Direction is handled by each screen (same as on Android),
    // so the browser must not flip the layout a second time.
    document.documentElement.lang = settings.uiLang;
  }, [settings.uiLang]);

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const on = () => {
      setOffline(false);
      void loadCatalog();
    };
    const off = () => setOffline(true);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, [loadCatalog]);

  const update = useCallback((patch: Partial<Settings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      if ('teacherToken' in patch) setIdentity(deviceRef.current, next.teacherToken);
      void storage.saveSettings(next);
      return next;
    });
  }, []);

  const value = useMemo<Store>(() => {
    const lang = settings.uiLang;
    const findBook = (id: string | null): BookInfo | null => {
      if (!id || !catalog) return null;
      for (const cls of catalog.classes)
        for (const subject of cls.subjects)
          for (const book of subject.books) if (book.id === id) return { cls, subject, book };
      return null;
    };
    return {
      ready,
      settings,
      update,
      t: STRINGS[lang],
      lang,
      rtl: lang === 'ur',
      catalog,
      catalogState,
      reloadCatalog: () => void loadCatalog(),
      findBook,
      bookLabel: (info) => {
        if (!info) return '';
        const base = `${info.cls.label[lang]} · ${info.subject.label[lang]}`;
        return info.subject.books.length > 1 && info.book.syllabus[lang] ? `${base} · ${info.book.syllabus[lang]}` : base;
      },
      bookName: (info) => (info ? `${info.cls.label[lang]} ${info.subject.label[lang]}` : ''),
      offline,
      setOffline,
      update_: updateInfo,
    };
  }, [ready, settings, update, catalog, catalogState, loadCatalog, offline, updateInfo]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useStore(): Store {
  const s = useContext(Ctx);
  if (!s) throw new Error('StoreProvider missing');
  return s;
}
