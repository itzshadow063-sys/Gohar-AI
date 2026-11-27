import { router } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { FlatList, KeyboardAvoidingView, Linking, Platform, Pressable, StyleSheet, TextInput, View, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Drawer } from '../components/chat/Drawer';
import { MessageRow } from '../components/chat/MessageRow';
import { AboutSheet, ChapterSheet, PageQuestionSheet, type Panel, PictureSheet, PlusSheet, ReportSheet, TeacherSheet } from '../components/chat/Sheets';
import { AppText, Banner, Icon, IconButton, StateMessage } from '../components/ui';
import type { DocKind } from '../lib/api';
import type { ChatMessage, ChatMeta } from '../lib/storage';
import { useStore } from '../lib/store';
import { useChat } from '../lib/useChat';
import { colors, radius, space, TAP } from '../lib/theme';

export default function ChatScreen() {
  const insets = useSafeAreaInsets();
  const store = useStore();
  const { t, rtl, settings, findBook, bookLabel, bookName, offline, setOffline, catalog, catalogState, update, update_: updateInfo } = store;
  const info = findBook(settings.bookId);
  const chat = useChat();
  const [text, setText] = useState('');
  const [inputH, setInputH] = useState(TAP);
  const [panel, setPanel] = useState<Panel>(null);
  const [drawer, setDrawer] = useState(false);
  const listRef = useRef<FlatList<ChatMessage>>(null);
  const inputRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const atBottom = useRef(true);

  // No book chosen (or the saved book is gone): go and choose one.
  useEffect(() => {
    if (!settings.bookId) router.replace('/class');
    else if (catalog && catalogState === 'ready' && !info) {
      update({ bookId: null });
      router.replace('/class');
    }
  }, [settings.bookId, catalog, catalogState, info, update]);

  const send = useCallback(
    (value?: string) => {
      const v = (value ?? text).trim();
      if (!v || chat.busy) return;
      chat.send(v);
      if (value === undefined) setText('');
      atBottom.current = true;
    },
    [text, chat],
  );

  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { layoutMeasurement, contentOffset, contentSize } = e.nativeEvent;
    atBottom.current = contentOffset.y + layoutMeasurement.height >= contentSize.height - 80;
  };

  const lastFailed = [...chat.messages].reverse().find((m) => m.status === 'error');
  const retryNetwork = () => {
    setOffline(false);
    if (lastFailed) chat.retry(lastFailed.id);
    else store.reloadCatalog();
  };

  const pickPanel = (p: Panel) => {
    setPanel(null);
    // let the first sheet close before opening the next one
    setTimeout(() => setPanel(p), Platform.OS === 'web' ? 0 : 250);
  };

  const openUpdate = () => {
    if (Platform.OS === 'web') {
      if (typeof window !== 'undefined') window.location.reload();
    } else if (updateInfo?.url) void Linking.openURL(updateInfo.url);
  };

  const label = bookLabel(info);
  const name = bookName(info) || label;
  const empty = chat.messages.length === 0;
  const chapterKind: DocKind | null = panel && typeof panel === 'object' && 'chapterFor' in panel ? panel.chapterFor : null;
  const reportMsg = panel && typeof panel === 'object' && 'report' in panel ? panel.report : null;
  const canSend = text.trim().length > 0 && !chat.busy;

  return (
    <View style={[s.root, { paddingTop: insets.top }]} testID="screen-chat">
      {/* Header: menu · book chip · new chat */}
      <View style={[s.header, { flexDirection: rtl ? 'row-reverse' : 'row' }]}>
        <IconButton testID="menu" name="menu" label={t.menu} onPress={() => setDrawer(true)} />
        <View style={{ flex: 1, alignItems: 'center' }}>
          <Pressable testID="book-chip" accessibilityRole="button" accessibilityLabel={`${label}. ${t.changeBook}`} onPress={() => router.push('/class')} style={({ pressed }) => [s.chip, pressed && { backgroundColor: colors.surfaceStrong }]}>
            <AppText style={{ fontSize: 15, fontWeight: '600' }} numberOfLines={1}>
              {label || '…'}
            </AppText>
            <Icon name="chevron-down" size={16} color={colors.muted} />
          </Pressable>
        </View>
        <IconButton testID="new-chat" name="create-outline" label={t.newChat} onPress={chat.newChat} />
      </View>

      {offline ? <Banner testID="offline-banner" tone="warn" text={t.offline} action={t.retry} onPress={retryNetwork} /> : null}
      {updateInfo?.available ? <Banner testID="update-banner" tone="info" text={t.updateAvailable} onPress={openUpdate} /> : null}

      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        {empty ? (
          <View style={s.emptyWrap} testID="empty-chat">
            <View style={s.emptyInner}>
              {info ? (
                <>
                  <AppText style={[s.greeting, rtl && { textAlign: 'right' }]}>{t.greeting(name)}</AppText>
                  <View style={[s.suggestions, { flexDirection: rtl ? 'row-reverse' : 'row' }]}>
                    <Suggestion
                      testID="suggest-explain"
                      icon="bulb-outline"
                      label={t.suggestExplain}
                      onPress={() => {
                        setText(rtl ? '' : 'Explain ');
                        inputRef.current?.focus();
                      }}
                    />
                    <Suggestion testID="suggest-page" icon="bookmark-outline" label={t.suggestPage} onPress={() => setPanel('pageq')} />
                    <Suggestion testID="suggest-picture" icon="image-outline" label={t.suggestPicture} onPress={() => setPanel('picture')} />
                  </View>
                </>
              ) : catalogState === 'error' ? (
                <StateMessage icon="cloud-offline-outline" title={t.catalogError} action={t.retry} onAction={store.reloadCatalog} />
              ) : null}
            </View>
          </View>
        ) : (
          <FlatList
            ref={listRef}
            testID="messages"
            data={chat.messages}
            keyExtractor={(m) => m.id}
            renderItem={({ item }) => <MessageRow m={item} onRetry={chat.retry} onReport={(m) => setPanel({ report: m })} onSuggestion={(x) => send(x)} />}
            contentContainerStyle={s.list}
            onScroll={onScroll}
            scrollEventThrottle={64}
            onContentSizeChange={() => atBottom.current && listRef.current?.scrollToEnd({ animated: false })}
            keyboardShouldPersistTaps="handled"
            removeClippedSubviews={Platform.OS === 'android'}
            windowSize={9}
            initialNumToRender={12}
          />
        )}

        {/* Composer */}
        <View style={[s.composerWrap, { paddingBottom: Math.max(insets.bottom, space.sm) }]}>
          <View style={[s.composer, { flexDirection: rtl ? 'row-reverse' : 'row' }]}>
            <IconButton testID="plus" name="add" label={t.more} onPress={() => setPanel('plus')} color={colors.inkSoft} />
            <TextInput
              ref={inputRef}
              testID="composer-input"
              value={text}
              onChangeText={setText}
              placeholder={t.placeholder}
              placeholderTextColor={colors.muted}
              multiline
              numberOfLines={1}
              onContentSizeChange={(e) => setInputH(Math.min(132, Math.max(TAP, Math.ceil(e.nativeEvent.contentSize.height))))}
              maxLength={1000}
              maxFontSizeMultiplier={1.6}
              style={[s.input, { height: inputH, textAlign: rtl ? 'right' : 'left', writingDirection: rtl ? 'rtl' : 'ltr' }]}
              onKeyPress={(e) => {
                // Enter sends on web; Shift+Enter makes a new line.
                const ne = e.nativeEvent as unknown as { key: string; shiftKey?: boolean };
                if (Platform.OS === 'web' && ne.key === 'Enter' && !ne.shiftKey) {
                  (e as unknown as { preventDefault(): void }).preventDefault();
                  send();
                }
              }}
              accessibilityLabel={t.placeholder}
            />
            <Pressable
              testID="send"
              accessibilityRole="button"
              accessibilityLabel={t.send}
              accessibilityState={{ disabled: !canSend }}
              disabled={!canSend}
              onPress={() => send()}
              style={[s.send, { backgroundColor: canSend ? colors.accent : colors.surfaceStrong }]}
            >
              <Icon name="arrow-up" size={22} color={canSend ? colors.onAccent : colors.muted} />
            </Pressable>
          </View>
          <AppText style={s.disclaimer}>{t.disclaimer}</AppText>
        </View>
      </KeyboardAvoidingView>

      <PlusSheet visible={panel === 'plus'} onClose={() => setPanel(null)} onPick={pickPanel} />
      <PictureSheet
        visible={panel === 'picture'}
        onClose={() => setPanel(null)}
        onMake={(p) => {
          setPanel(null);
          atBottom.current = true;
          void chat.makePicture(p, t.picture);
        }}
      />
      <PageQuestionSheet
        visible={panel === 'pageq'}
        onClose={() => setPanel(null)}
        onGo={(v) => {
          setPanel(null);
          send(v);
        }}
      />
      <ChapterSheet
        kind={chapterKind}
        bookId={settings.bookId}
        onClose={() => setPanel(null)}
        onPick={(c) => {
          const kind = chapterKind;
          setPanel(null);
          if (kind) void chat.makeDocument(kind, c, kind === 'test' ? t.testPaper : kind === 'lesson_plan' ? t.lessonPlan : t.worksheet);
        }}
      />
      <TeacherSheet visible={panel === 'teacher'} onClose={() => setPanel(null)} />
      <AboutSheet visible={panel === 'about'} onClose={() => setPanel(null)} />
      <ReportSheet message={reportMsg} bookId={settings.bookId} onClose={() => setPanel(null)} />

      <Drawer
        open={drawer}
        currentChatId={chat.chatId}
        onClose={() => setDrawer(false)}
        onNewChat={() => {
          setDrawer(false);
          chat.newChat();
        }}
        onOpenChat={(c: ChatMeta) => {
          setDrawer(false);
          const other = findBook(c.bookId);
          void chat.loadChat(c).then(() => {
            if (other && c.bookId !== settings.bookId) update({ bookId: c.bookId, classId: other.cls.id, subjectId: other.subject.id });
          });
        }}
        onChangeBook={() => {
          setDrawer(false);
          router.push('/class');
        }}
        onTeacher={() => {
          setDrawer(false);
          setTimeout(() => setPanel('teacher'), 200);
        }}
        onAbout={() => {
          setDrawer(false);
          setTimeout(() => setPanel('about'), 200);
        }}
      />
    </View>
  );
}

function Suggestion({ icon, label, onPress, testID }: { icon: React.ComponentProps<typeof Icon>['name']; label: string; onPress(): void; testID: string }) {
  const { rtl } = useStore();
  return (
    <Pressable testID={testID} accessibilityRole="button" onPress={onPress} style={({ pressed }) => [s.suggestion, { flexDirection: rtl ? 'row-reverse' : 'row' }, pressed && { backgroundColor: colors.surface }]}>
      <Icon name={icon} size={18} color={colors.accent} />
      <AppText style={{ fontSize: 15 }}>{label}</AppText>
    </Pressable>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  header: { height: TAP + space.md, alignItems: 'center', paddingHorizontal: space.xs, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  chip: { minHeight: TAP - 8, maxWidth: 260, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: space.md, borderRadius: radius.pill, backgroundColor: colors.surface },
  list: { paddingVertical: space.md, maxWidth: 760, width: '100%', alignSelf: 'center' },
  emptyWrap: { flex: 1, justifyContent: 'center' },
  emptyInner: { paddingHorizontal: space.xl, maxWidth: 640, width: '100%', alignSelf: 'center', gap: space.xl },
  greeting: { fontSize: 20, lineHeight: 30, fontWeight: '500', color: colors.ink },
  suggestions: { flexWrap: 'wrap', gap: space.sm },
  suggestion: { minHeight: TAP, alignItems: 'center', gap: space.sm, paddingHorizontal: space.lg, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.line },
  composerWrap: { paddingHorizontal: space.md, paddingTop: space.sm, maxWidth: 760, width: '100%', alignSelf: 'center' },
  composer: { alignItems: 'center', gap: space.xs, borderWidth: 1, borderColor: colors.line, borderRadius: radius.xl, paddingHorizontal: space.xs, paddingVertical: space.xs, backgroundColor: colors.bg },
  input: { flex: 1, minHeight: TAP, maxHeight: 132, fontSize: 17, lineHeight: 24, color: colors.ink, paddingHorizontal: space.sm, paddingTop: 12, paddingBottom: 12 },
  send: { width: TAP - 4, height: TAP - 4, borderRadius: (TAP - 4) / 2, alignItems: 'center', justifyContent: 'center', margin: 2 },
  disclaimer: { fontSize: 12, lineHeight: 18, color: colors.muted, textAlign: 'center', paddingTop: space.sm },
});
