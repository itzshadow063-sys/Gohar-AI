import * as Clipboard from 'expo-clipboard';
import { memo, useEffect, useRef, useState } from 'react';
import { Animated, Image, Pressable, StyleSheet, View } from 'react-native';
import type { DocBody } from '../../lib/api';
import { docToHtml } from '../../lib/docs';
import { printHtml, saveImage, shareHtmlAsPdf, shareImage } from '../../lib/files';
import { isUrduText } from '../../lib/i18n';
import type { ChatMessage } from '../../lib/storage';
import { useStore } from '../../lib/store';
import { colors, PUBLISHER, radius, space, TAP } from '../../lib/theme';
import { Markdown } from '../Markdown';
import { AppText, Icon, type IconName } from '../ui';

const FIXED_SOURCES = new Set(['smalltalk', 'not_in_book', 'blocked', 'limit', 'rate', 'clarify']);

function Dots() {
  const a = useRef(new Animated.Value(0.3)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(a, { toValue: 1, duration: 500, useNativeDriver: true }),
        Animated.timing(a, { toValue: 0.3, duration: 500, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [a]);
  return (
    <View style={{ flexDirection: 'row', gap: 6, paddingVertical: space.sm }} accessibilityLabel="…">
      {[0, 1, 2].map((i) => (
        <Animated.View key={i} style={[s.dot, { opacity: a }]} />
      ))}
    </View>
  );
}

function Action({ icon, label, onPress, testID }: { icon: IconName; label: string; onPress: () => void; testID?: string }) {
  return (
    <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={({ pressed }) => [s.action, pressed && { backgroundColor: colors.surface }]}>
      <Icon name={icon} size={17} color={colors.muted} />
      <AppText style={s.actionText}>{label}</AppText>
    </Pressable>
  );
}

function ImageCard({ url, caption }: { url: string; caption: string }) {
  const { t, rtl } = useStore();
  const [state, setState] = useState<'loading' | 'ok' | 'error'>('loading');
  const name = `gohar-picture-${Date.now()}.jpg`;
  return (
    <View style={s.card} testID="image-card">
      <View style={s.imageBox}>
        <Image source={{ uri: url }} style={s.image} resizeMode="cover" onLoad={() => setState('ok')} onError={() => setState('error')} accessibilityLabel={caption} />
        {state !== 'ok' ? (
          <View style={[StyleSheet.absoluteFill, s.imageOverlay]}>
            <Icon name={state === 'error' ? 'image-outline' : 'hourglass-outline'} size={28} color={colors.muted} />
          </View>
        ) : null}
      </View>
      <AppText style={s.caption} numberOfLines={2}>
        {caption}
      </AppText>
      <View style={[s.cardActions, { flexDirection: rtl ? 'row-reverse' : 'row' }]}>
        <Action icon="download-outline" label={t.save} onPress={() => void saveImage(url, name).catch(() => undefined)} testID="image-save" />
        <Action icon="share-social-outline" label={t.share} onPress={() => void shareImage(url, name).catch(() => undefined)} testID="image-share" />
      </View>
    </View>
  );
}

function DocCard({ doc }: { doc: DocBody }) {
  const { t, rtl } = useStore();
  const html = () => docToHtml(doc, t, PUBLISHER);
  const icon: IconName = doc.kind === 'lesson_plan' ? 'clipboard-outline' : doc.kind === 'test' ? 'document-text-outline' : 'create-outline';
  return (
    <View style={s.card} testID="doc-card">
      <View style={{ flexDirection: rtl ? 'row-reverse' : 'row', gap: space.md, alignItems: 'center' }}>
        <View style={s.docIcon}>
          <Icon name={icon} size={22} color={colors.accent} />
        </View>
        <View style={{ flex: 1 }}>
          <AppText style={{ fontWeight: '600' }}>{doc.title}</AppText>
          <AppText style={s.caption}>{`${doc.subtitle} · ${doc.sections.length} × ${doc.sections[0]?.heading ?? ''}`.slice(0, 90)}</AppText>
        </View>
      </View>
      <View style={[s.cardActions, { flexDirection: rtl ? 'row-reverse' : 'row' }]}>
        <Action icon="open-outline" label={t.open} onPress={() => void printHtml(html()).catch(() => undefined)} testID="doc-open" />
        <Action icon="download-outline" label={t.save} onPress={() => void printHtml(html()).catch(() => undefined)} />
        <Action icon="share-social-outline" label={t.share} onPress={() => void shareHtmlAsPdf(html(), doc.title.replace(/[^\w؀-ۿ -]/g, '')).catch(() => undefined)} />
      </View>
    </View>
  );
}

export interface RowProps {
  m: ChatMessage;
  onRetry(id: string): void;
  onReport(m: ChatMessage): void;
  onSuggestion(text: string): void;
}

export const MessageRow = memo(function MessageRow({ m, onRetry, onReport, onSuggestion }: RowProps) {
  const { t, rtl } = useStore();
  const [copied, setCopied] = useState(false);

  if (m.role === 'user') {
    const ur = isUrduText(m.text);
    return (
      <View style={[s.userWrap, { alignItems: rtl ? 'flex-start' : 'flex-end' }]} testID="msg-user">
        <View style={s.userBubble}>
          <AppText urdu={ur} selectable>
            {m.text}
          </AppText>
        </View>
      </View>
    );
  }

  const notice = m.source === 'limit' || m.source === 'rate';
  const streamingEmpty = m.status === 'streaming' && !m.text;
  const showActions = m.status === 'done' && !!m.text && !m.image && !m.document && !FIXED_SOURCES.has(m.source ?? '');

  return (
    <View style={s.botWrap} testID="msg-assistant">
      {streamingEmpty ? (
        m.source === 'picture' || m.source === 'document' ? (
          <View style={[s.making, { flexDirection: rtl ? 'row-reverse' : 'row' }]}>
            <Dots />
            <AppText style={{ color: colors.muted }}>{m.source === 'picture' ? t.pictureMaking : t.making}</AppText>
          </View>
        ) : (
          <Dots />
        )
      ) : null}

      {m.image ? <ImageCard url={m.image.url} caption={m.text} /> : null}
      {m.document ? <DocCard doc={m.document} /> : null}

      {!m.image && !m.document && m.text ? (
        notice ? (
          <View style={[s.notice, { flexDirection: rtl ? 'row-reverse' : 'row' }]} testID="notice">
            <Icon name="time-outline" size={20} color={colors.warnInk} />
            <AppText style={{ flex: 1, color: colors.warnInk }}>{m.text}</AppText>
          </View>
        ) : (
          <View testID="answer-text">
            <Markdown text={m.text} />
          </View>
        )
      ) : null}

      {m.status === 'error' ? (
        <View style={[s.errorBox, { flexDirection: rtl ? 'row-reverse' : 'row' }]} testID="msg-error">
          <Icon name={m.error === 'offline' ? 'cloud-offline-outline' : 'alert-circle-outline'} size={20} color={colors.errorInk} />
          <AppText style={{ flex: 1, color: colors.errorInk }}>{m.text ? t.stopped : m.error === 'offline' ? t.offline : t.serverError}</AppText>
          <Pressable testID="retry" accessibilityRole="button" onPress={() => onRetry(m.id)} style={s.retry}>
            <AppText style={{ color: colors.errorInk, fontWeight: '700' }}>{t.retry}</AppText>
          </Pressable>
        </View>
      ) : null}

      {m.suggestions?.length && m.status === 'done' ? (
        <View style={[s.suggestions, { flexDirection: rtl ? 'row-reverse' : 'row' }]}>
          {m.suggestions.map((x) => (
            <Pressable key={x} testID="suggestion" accessibilityRole="button" onPress={() => onSuggestion(x)} style={({ pressed }) => [s.chip, pressed && { backgroundColor: colors.surface }]}>
              <AppText style={{ fontSize: 15 }}>{x}</AppText>
            </Pressable>
          ))}
        </View>
      ) : null}

      {showActions ? (
        <View style={[s.actions, { flexDirection: rtl ? 'row-reverse' : 'row' }]}>
          <Action
            testID="copy"
            icon={copied ? 'checkmark' : 'copy-outline'}
            label={copied ? t.copied : t.copy}
            onPress={() => {
              void Clipboard.setStringAsync(m.text).then(() => {
                setCopied(true);
                setTimeout(() => setCopied(false), 1500);
              });
            }}
          />
          <Action testID="report" icon="flag-outline" label={t.report} onPress={() => onReport(m)} />
        </View>
      ) : null}
    </View>
  );
});

const s = StyleSheet.create({
  userWrap: { paddingHorizontal: space.lg, marginVertical: space.sm },
  userBubble: { backgroundColor: colors.userBubble, borderRadius: radius.xl, paddingHorizontal: space.lg, paddingVertical: space.md, maxWidth: '86%' },
  botWrap: { paddingHorizontal: space.lg, marginVertical: space.sm, gap: space.sm },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.muted },
  making: { alignItems: 'center', gap: space.sm },
  actions: { gap: space.xs, marginTop: -space.xs },
  action: { minHeight: TAP - 8, minWidth: TAP, paddingHorizontal: space.sm, borderRadius: radius.sm, flexDirection: 'row', alignItems: 'center', gap: 6 },
  actionText: { fontSize: 14, color: colors.muted },
  notice: { backgroundColor: colors.warnBg, borderRadius: radius.md, padding: space.md, gap: space.sm, alignItems: 'flex-start' },
  errorBox: { backgroundColor: colors.errorBg, borderRadius: radius.md, paddingHorizontal: space.md, paddingVertical: space.xs, gap: space.sm, alignItems: 'center' },
  retry: { minHeight: TAP, justifyContent: 'center', paddingHorizontal: space.sm },
  suggestions: { flexWrap: 'wrap', gap: space.sm },
  chip: { minHeight: TAP - 4, paddingHorizontal: space.lg, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.line, justifyContent: 'center' },
  card: { borderWidth: 1, borderColor: colors.line, borderRadius: radius.lg, padding: space.md, gap: space.sm, maxWidth: 380 },
  imageBox: { width: '100%', aspectRatio: 1, borderRadius: radius.md, overflow: 'hidden', backgroundColor: colors.surface },
  image: { width: '100%', height: '100%' },
  imageOverlay: { alignItems: 'center', justifyContent: 'center' },
  caption: { fontSize: 14, color: colors.muted },
  cardActions: { gap: space.xs, flexWrap: 'wrap' },
  docIcon: { width: 44, height: 44, borderRadius: 12, backgroundColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center' },
});
