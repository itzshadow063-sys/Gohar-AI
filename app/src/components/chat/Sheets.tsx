import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { api, ApiError, type DocKind } from '../../lib/api';
import { APP_VERSION } from '../../lib/config';
import type { ChatMessage } from '../../lib/storage';
import { useStore } from '../../lib/store';
import { APP_NAME, colors, radius, space, TAP, type } from '../../lib/theme';
import { AppText, Button, Sheet, SheetRow } from '../ui';

function Field(props: React.ComponentProps<typeof TextInput> & { label: string }) {
  const { rtl } = useStore();
  const { label, style, ...rest } = props;
  return (
    <View style={{ gap: space.xs, flex: 1 }}>
      <AppText style={{ fontSize: 14, color: colors.muted }}>{label}</AppText>
      <TextInput
        placeholderTextColor={colors.muted}
        maxFontSizeMultiplier={1.6}
        {...rest}
        style={[s.input, { textAlign: rtl ? 'right' : 'left' }, style]}
      />
    </View>
  );
}

export type Panel = null | 'plus' | 'picture' | 'pageq' | 'about' | 'teacher' | { chapterFor: DocKind } | { report: ChatMessage };

export function PlusSheet({ visible, onClose, onPick }: { visible: boolean; onClose(): void; onPick(p: Panel): void }) {
  const { t, settings } = useStore();
  const teacher = !!settings.teacherToken;
  return (
    <Sheet visible={visible} onClose={onClose} testID="plus-sheet">
      <SheetRow testID="plus-picture" icon="image-outline" label={t.makePicture} onPress={() => onPick('picture')} />
      <SheetRow testID="plus-pageq" icon="bookmark-outline" label={t.goToPage} onPress={() => onPick('pageq')} />
      {teacher ? (
        <>
          <View style={s.divider} />
          <SheetRow testID="plus-worksheet" icon="create-outline" label={t.worksheet} onPress={() => onPick({ chapterFor: 'worksheet' })} />
          <SheetRow testID="plus-test" icon="document-text-outline" label={t.testPaper} onPress={() => onPick({ chapterFor: 'test' })} />
          <SheetRow testID="plus-plan" icon="clipboard-outline" label={t.lessonPlan} onPress={() => onPick({ chapterFor: 'lesson_plan' })} />
        </>
      ) : null}
    </Sheet>
  );
}

export function PictureSheet({ visible, onClose, onMake }: { visible: boolean; onClose(): void; onMake(prompt: string): void }) {
  const { t } = useStore();
  const [text, setText] = useState('');
  useEffect(() => {
    if (visible) setText('');
  }, [visible]);
  const ok = text.trim().length >= 3;
  return (
    <Sheet visible={visible} onClose={onClose} title={t.makePicture} testID="picture-sheet">
      <Field testID="picture-input" label={t.pictureHint} value={text} onChangeText={setText} maxLength={300} autoFocus returnKeyType="done" onSubmitEditing={() => ok && onMake(text.trim())} />
      <Button testID="picture-make" label={t.makePicture} icon="sparkles-outline" disabled={!ok} onPress={() => onMake(text.trim())} style={{ marginTop: space.lg }} />
    </Sheet>
  );
}

export function PageQuestionSheet({ visible, onClose, onGo }: { visible: boolean; onClose(): void; onGo(text: string): void }) {
  const { t, rtl } = useStore();
  const [page, setPage] = useState('');
  const [q, setQ] = useState('');
  useEffect(() => {
    if (visible) {
      setPage('');
      setQ('');
    }
  }, [visible]);
  const digits = (v: string) => v.replace(/[^0-9۰-۹٠-٩]/g, '').slice(0, 4);
  const ok = page.length > 0 && q.length > 0;
  return (
    <Sheet visible={visible} onClose={onClose} title={t.goToPage} testID="pageq-sheet">
      <View style={{ flexDirection: rtl ? 'row-reverse' : 'row', gap: space.md }}>
        <Field testID="pageq-page" label={t.page} value={page} onChangeText={(v) => setPage(digits(v))} keyboardType="number-pad" autoFocus placeholder="63" />
        <Field testID="pageq-question" label={t.question} value={q} onChangeText={(v) => setQ(v.replace(/[^0-9a-zA-Z۰-۹٠-٩()]/g, '').slice(0, 6))} placeholder="2" onSubmitEditing={() => ok && onGo(t.pageQuestion(page, q))} />
      </View>
      <Button testID="pageq-go" label={t.go} icon="arrow-forward" disabled={!ok} onPress={() => onGo(t.pageQuestion(page, q))} style={{ marginTop: space.lg }} />
    </Sheet>
  );
}

export function ChapterSheet({ kind, bookId, onClose, onPick }: { kind: DocKind | null; bookId: string | null; onClose(): void; onPick(c: { number: number; title: string }): void }) {
  const { t } = useStore();
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [chapters, setChapters] = useState<{ number: number; title: string }[]>([]);
  const load = () => {
    if (!bookId) return;
    setState('loading');
    api
      .chapters(bookId)
      .then((r) => {
        setChapters(r.chapters);
        setState('ready');
      })
      .catch(() => setState('error'));
  };
  useEffect(() => {
    if (kind) load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kind, bookId]);
  const title = kind === 'test' ? t.testPaper : kind === 'lesson_plan' ? t.lessonPlan : t.worksheet;
  return (
    <Sheet visible={!!kind} onClose={onClose} title={`${title} · ${t.chooseChapter}`} testID="chapter-sheet">
      {state === 'loading' ? <ActivityIndicator color={colors.accent} style={{ margin: space.xl }} /> : null}
      {state === 'error' ? <Button label={t.retry} icon="refresh" variant="secondary" onPress={load} /> : null}
      <ScrollView style={{ maxHeight: 420 }}>
        {chapters.map((c) => (
          <SheetRow key={c.number} testID={`chapter-${c.number}`} icon="book-outline" label={`${t.chapter} ${c.number}: ${c.title}`} onPress={() => onPick(c)} />
        ))}
      </ScrollView>
    </Sheet>
  );
}

export function TeacherSheet({ visible, onClose }: { visible: boolean; onClose(): void }) {
  const { t, settings, update } = useStore();
  const [code, setCode] = useState('');
  const [msg, setMsg] = useState<{ tone: 'error' | 'ok'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (visible) {
      setCode('');
      setMsg(null);
    }
  }, [visible]);

  const submit = async () => {
    setBusy(true);
    setMsg(null);
    try {
      const r = await api.unlockTeacher(code.trim());
      update({ teacherToken: r.token });
      setMsg({ tone: 'ok', text: t.teacherUnlocked });
      setTimeout(onClose, 900);
    } catch (e) {
      if (e instanceof ApiError && e.code === 'wrong_code') setMsg({ tone: 'error', text: t.wrongCode(Number(e.body.triesLeft ?? 0)) });
      else if (e instanceof ApiError && e.code === 'too_many_tries') setMsg({ tone: 'error', text: t.tooManyTries(Math.max(1, Math.ceil(Number(e.body.retryAfter ?? 3600) / 60))) });
      else if (e instanceof ApiError && e.kind === 'offline') setMsg({ tone: 'error', text: t.offline });
      else setMsg({ tone: 'error', text: t.serverError });
    } finally {
      setBusy(false);
    }
  };

  if (settings.teacherToken) {
    return (
      <Sheet visible={visible} onClose={onClose} title={t.teacherOn} testID="teacher-sheet">
        <AppText style={{ color: colors.muted, marginBottom: space.lg }}>{t.teacherCodeHint}</AppText>
        <Button
          testID="teacher-off"
          label={t.teacherOff}
          variant="secondary"
          onPress={() => {
            update({ teacherToken: null });
            onClose();
          }}
        />
      </Sheet>
    );
  }
  return (
    <Sheet visible={visible} onClose={onClose} title={t.teacherCodeTitle} testID="teacher-sheet">
      <AppText style={{ color: colors.muted, marginBottom: space.md }}>{t.teacherCodeHint}</AppText>
      <Field testID="teacher-code" label={t.teacherCode} value={code} onChangeText={setCode} autoCapitalize="characters" autoCorrect={false} maxLength={40} secureTextEntry={false} onSubmitEditing={() => code.trim().length >= 4 && void submit()} />
      {msg ? (
        <AppText testID="teacher-msg" style={{ marginTop: space.sm, color: msg.tone === 'error' ? colors.errorInk : colors.accent }}>
          {msg.text}
        </AppText>
      ) : null}
      <Button testID="teacher-unlock" label={t.unlock} icon="key-outline" disabled={code.trim().length < 4} loading={busy} onPress={() => void submit()} style={{ marginTop: space.lg }} />
    </Sheet>
  );
}

export function ReportSheet({ message, bookId, onClose }: { message: ChatMessage | null; bookId: string | null; onClose(): void }) {
  const { t } = useStore();
  const [reason, setReason] = useState('');
  const [state, setState] = useState<'idle' | 'busy' | 'done' | 'error'>('idle');
  useEffect(() => {
    if (message) {
      setReason('');
      setState('idle');
    }
  }, [message]);
  const send = async () => {
    if (!message || !bookId) return;
    setState('busy');
    try {
      await api.report({ bookId, answerRef: message.answerRef ?? null, question: message.question ?? '', answer: message.text, reason: reason.trim() });
      setState('done');
      setTimeout(onClose, 1200);
    } catch {
      setState('error');
    }
  };
  return (
    <Sheet visible={!!message} onClose={onClose} title={t.reportTitle} testID="report-sheet">
      {state === 'done' ? (
        <AppText testID="report-thanks" style={{ color: colors.accent, marginBottom: space.md }}>
          {t.reportThanks}
        </AppText>
      ) : (
        <>
          <Field testID="report-reason" label={t.reportHint} value={reason} onChangeText={setReason} maxLength={300} multiline style={{ minHeight: 80, textAlignVertical: 'top' }} />
          {state === 'error' ? <AppText style={{ color: colors.errorInk, marginTop: space.sm }}>{t.serverError}</AppText> : null}
          <Button testID="report-send" label={t.reportSend} loading={state === 'busy'} onPress={() => void send()} style={{ marginTop: space.lg }} />
        </>
      )}
    </Sheet>
  );
}

export function AboutSheet({ visible, onClose }: { visible: boolean; onClose(): void }) {
  const { t } = useStore();
  return (
    <Sheet visible={visible} onClose={onClose} title={t.aboutTitle} testID="about-sheet">
      <ScrollView style={{ maxHeight: 480 }}>
        <AppText style={{ marginBottom: space.lg }}>{t.aboutBody}</AppText>
        <AppText style={[type.heading, { fontSize: 17, marginBottom: space.sm }]}>{t.privacyTitle}</AppText>
        {t.privacyBody.map((p) => (
          <AppText key={p} style={{ marginBottom: space.sm, color: colors.inkSoft }}>
            {`• ${p}`}
          </AppText>
        ))}
        <AppText style={{ marginTop: space.md, color: colors.muted, fontSize: 13 }}>{`${APP_NAME} · ${t.version} ${APP_VERSION}`}</AppText>
      </ScrollView>
      <Pressable onPress={onClose} accessibilityRole="button" style={s.closeRow}>
        <AppText style={{ color: colors.accent, fontWeight: '600' }}>{t.close}</AppText>
      </Pressable>
    </Sheet>
  );
}

const s = StyleSheet.create({
  input: {
    minHeight: TAP + 4,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius.md,
    paddingHorizontal: space.md,
    fontSize: 17,
    color: colors.ink,
    backgroundColor: colors.bg,
  },
  divider: { height: 1, backgroundColor: colors.line, marginVertical: space.sm },
  closeRow: { minHeight: TAP, alignItems: 'center', justifyContent: 'center', marginTop: space.sm },
});
