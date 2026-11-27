import { useCallback, useEffect, useRef, useState } from 'react';
import { api, ApiError, streamChat, type DocKind } from './api';
import { STRINGS } from './i18n';
import { newId, storage, type ChatMessage, type ChatMeta } from './storage';
import { useStore } from './store';

const FLUSH_MS = 60;

export function useChat() {
  const { settings, setOffline, lang, update } = useStore();
  const bookId = settings.bookId;
  const [chatId, setChatId] = useState(() => newId());
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const msgsRef = useRef<ChatMessage[]>([]);
  msgsRef.current = messages;
  const abortRef = useRef<AbortController | null>(null);
  const busy = messages.some((m) => m.status === 'streaming');

  const patch = useCallback((id: string, p: Partial<ChatMessage> | ((m: ChatMessage) => Partial<ChatMessage>)) => {
    setMessages((list) => list.map((m) => (m.id === id ? { ...m, ...(typeof p === 'function' ? p(m) : p) } : m)));
  }, []);

  const persist = useCallback(
    (list: ChatMessage[]) => {
      if (!bookId) return;
      const firstUser = list.find((m) => m.role === 'user');
      if (!firstUser) return;
      const meta: ChatMeta = { id: chatId, bookId, title: firstUser.text.slice(0, 60), updatedAt: Date.now() };
      void storage.saveChat(meta, list);
    },
    [chatId, bookId],
  );

  // Save whenever nothing is streaming.
  useEffect(() => {
    if (!busy && messages.length) persist(messages);
  }, [busy, messages, persist]);

  // A different book starts a new chat.
  const lastBook = useRef(bookId);
  useEffect(() => {
    if (lastBook.current !== bookId) {
      lastBook.current = bookId;
      abortRef.current?.abort();
      setChatId(newId());
      setMessages([]);
    }
  }, [bookId]);

  const runAnswer = useCallback(
    async (question: string, assistantId: string, history: { role: 'user' | 'assistant'; text: string }[]) => {
      if (!bookId) return;
      let buffer = '';
      let timer: ReturnType<typeof setTimeout> | null = null;
      const flush = () => {
        timer = null;
        if (!buffer) return;
        const add = buffer;
        buffer = '';
        patch(assistantId, (m) => ({ text: m.text + add }));
      };
      const ctrl = new AbortController();
      abortRef.current = ctrl;
      try {
        await streamChat(
          { bookId, message: question, history, uiLang: lang },
          {
            onMeta: (source) => patch(assistantId, { source }),
            onDelta: (t) => {
              buffer += t;
              timer ??= setTimeout(flush, FLUSH_MS);
            },
            onReplace: (t) => {
              buffer = '';
              patch(assistantId, { text: t });
            },
            onSuggest: (items) => patch(assistantId, { suggestions: items }),
            onDone: (source, answerRef) => {
              if (timer) clearTimeout(timer);
              flush();
              patch(assistantId, { status: 'done', source, answerRef });
            },
          },
          ctrl.signal,
        );
        setOffline(false);
      } catch (e) {
        if (timer) clearTimeout(timer);
        flush();
        const kind = e instanceof ApiError && e.kind !== 'offline' ? 'server' : 'offline';
        if (kind === 'offline') setOffline(true);
        patch(assistantId, { status: 'error', error: kind });
      }
    },
    [bookId, lang, patch, setOffline],
  );

  const historyBefore = (list: ChatMessage[]) =>
    list
      .filter((m) => m.status === 'done' && !m.image && !m.document && m.text && !['limit', 'rate', 'blocked'].includes(m.source ?? ''))
      .slice(-4)
      .map((m) => ({ role: m.role, text: m.text }));

  const send = useCallback(
    (raw: string) => {
      const text = raw.trim();
      if (!text || !bookId || msgsRef.current.some((m) => m.status === 'streaming')) return;
      const history = historyBefore(msgsRef.current);
      const user: ChatMessage = { id: newId(), role: 'user', text, status: 'done', createdAt: Date.now() };
      const bot: ChatMessage = { id: newId(), role: 'assistant', text: '', status: 'streaming', question: text, createdAt: Date.now() };
      setMessages((l) => [...l, user, bot]);
      void runAnswer(text, bot.id, history);
    },
    [bookId, runAnswer],
  );

  /** Makes a picture or a teacher document into an existing assistant message. */
  const runJob = useCallback(
    async (assistantId: string, job: NonNullable<ChatMessage['job']>) => {
      if (!bookId) return;
      try {
        if (job.type === 'picture') {
          const r = await api.image({ bookId, prompt: job.prompt, uiLang: lang });
          patch(assistantId, { status: 'done', image: { url: api.imageUrl(r.url) }, text: job.prompt });
        } else {
          const r = await api.document({ bookId, chapter: job.chapter.number, kind: job.kind, lang });
          patch(assistantId, { status: 'done', document: r.document, text: r.document.title });
        }
        setOffline(false);
      } catch (e) {
        if (e instanceof ApiError && e.code === 'teacher_only') {
          update({ teacherToken: null });
          patch(assistantId, { status: 'done', source: 'blocked', text: STRINGS[lang].teacherExpired });
        } else if (e instanceof ApiError && e.kind === 'http' && typeof e.body.message === 'string') {
          patch(assistantId, { status: 'done', source: e.code === 'limit' || e.code === 'quota' ? 'limit' : 'blocked', text: e.body.message });
        } else {
          if (e instanceof ApiError && e.kind === 'offline') setOffline(true);
          patch(assistantId, { status: 'error', error: e instanceof ApiError && e.kind === 'offline' ? 'offline' : 'server' });
        }
      }
    },
    [bookId, lang, patch, setOffline, update],
  );

  const startJob = useCallback(
    (job: NonNullable<ChatMessage['job']>, userText: string) => {
      if (!bookId || msgsRef.current.some((m) => m.status === 'streaming')) return;
      const user: ChatMessage = { id: newId(), role: 'user', text: userText, status: 'done', createdAt: Date.now() };
      const bot: ChatMessage = {
        id: newId(),
        role: 'assistant',
        text: '',
        status: 'streaming',
        source: job.type,
        question: job.type === 'picture' ? job.prompt : job.chapter.title,
        job,
        createdAt: Date.now(),
      };
      setMessages((l) => [...l, user, bot]);
      void runJob(bot.id, job);
    },
    [bookId, runJob],
  );

  const makePicture = useCallback((prompt: string, label: string) => startJob({ type: 'picture', prompt }, `${label}: ${prompt}`), [startJob]);

  const makeDocument = useCallback(
    (kind: DocKind, chapter: { number: number; title: string }, label: string) => startJob({ type: 'document', kind, chapter }, `${label}: ${chapter.title}`),
    [startJob],
  );

  const retry = useCallback(
    (assistantId: string) => {
      const list = msgsRef.current;
      const idx = list.findIndex((m) => m.id === assistantId);
      const msg = list[idx];
      if (!msg || list.some((m) => m.status === 'streaming')) return;
      if (msg.job) {
        patch(assistantId, { text: '', status: 'streaming', error: undefined });
        void runJob(assistantId, msg.job);
        return;
      }
      if (!msg.question) return;
      patch(assistantId, { text: '', status: 'streaming', error: undefined, source: undefined, suggestions: undefined });
      void runAnswer(msg.question, assistantId, historyBefore(list.slice(0, Math.max(0, idx - 1))));
    },
    [patch, runAnswer, runJob],
  );

  const newChat = useCallback(() => {
    abortRef.current?.abort();
    setChatId(newId());
    setMessages([]);
  }, []);

  const loadChat = useCallback(async (meta: ChatMeta) => {
    abortRef.current?.abort();
    const list = await storage.chat(meta.id);
    lastBook.current = meta.bookId;
    setChatId(meta.id);
    setMessages(list);
  }, []);

  return { messages, busy, send, retry, makePicture, makeDocument, newChat, loadChat, chatId };
}
