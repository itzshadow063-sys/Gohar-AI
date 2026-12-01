import { useEffect, useState } from 'react';
import { Linking, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { api } from '../../lib/api';
import { APP_VERSION, PRIVACY_URL } from '../../lib/config';
import type { ChatMessage } from '../../lib/storage';
import { useStore } from '../../lib/store';
import { APP_NAME, colors, radius, space, TAP, type } from '../../lib/theme';
import { AppText, Button, Sheet } from '../ui';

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

export type Panel = null | 'pageq' | 'about' | { report: ChatMessage };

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
        <Pressable
          testID="privacy-link"
          accessibilityRole="link"
          onPress={() => void Linking.openURL(PRIVACY_URL).catch(() => undefined)}
          style={{ minHeight: TAP, justifyContent: 'center' }}
        >
          <AppText style={{ color: colors.accent, fontWeight: '600', textDecorationLine: 'underline' }}>{t.privacyLink}</AppText>
        </Pressable>
        <AppText style={{ marginTop: space.xs, color: colors.muted, fontSize: 13 }}>{`${APP_NAME} · ${t.version} ${APP_VERSION}`}</AppText>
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
  closeRow: { minHeight: TAP, alignItems: 'center', justifyContent: 'center', marginTop: space.sm },
});
