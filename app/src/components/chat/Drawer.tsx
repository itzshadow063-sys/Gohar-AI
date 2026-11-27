import { useEffect, useRef, useState } from 'react';
import { Animated, Modal, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { APP_VERSION } from '../../lib/config';
import { storage, type ChatMeta } from '../../lib/storage';
import { useStore } from '../../lib/store';
import { colors, radius, space, TAP } from '../../lib/theme';
import { Logo } from '../Logo';
import { AppText, Icon, type IconName } from '../ui';

function Row({ icon, label, onPress, right, testID, active }: { icon: IconName; label: string; onPress(): void; right?: string; testID?: string; active?: boolean }) {
  const { rtl } = useStore();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [s.row, { flexDirection: rtl ? 'row-reverse' : 'row' }, (pressed || active) && { backgroundColor: colors.surface }]}
    >
      <Icon name={icon} size={20} color={colors.inkSoft} />
      <AppText style={{ flex: 1, fontSize: 16 }} numberOfLines={1}>
        {label}
      </AppText>
      {right ? <AppText style={{ color: colors.accent, fontWeight: '600', fontSize: 14 }}>{right}</AppText> : null}
    </Pressable>
  );
}

export function Drawer({
  open,
  onClose,
  onNewChat,
  onOpenChat,
  onChangeBook,
  onTeacher,
  onAbout,
  currentChatId,
}: {
  open: boolean;
  onClose(): void;
  onNewChat(): void;
  onOpenChat(c: ChatMeta): void;
  onChangeBook(): void;
  onTeacher(): void;
  onAbout(): void;
  currentChatId: string;
}) {
  const { t, rtl, settings, update, findBook, bookLabel } = useStore();
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const w = Math.min(320, Math.round(width * 0.84));
  const x = useRef(new Animated.Value(0)).current;
  const [chats, setChats] = useState<ChatMeta[]>([]);

  useEffect(() => {
    if (open) void storage.chats().then(setChats);
    Animated.timing(x, { toValue: open ? 1 : 0, duration: 180, useNativeDriver: true }).start();
  }, [open, x]);

  const translateX = x.interpolate({ inputRange: [0, 1], outputRange: [rtl ? w : -w, 0] });

  return (
    <Modal visible={open} transparent animationType="none" onRequestClose={onClose} statusBarTranslucent>
      <Pressable style={[StyleSheet.absoluteFill, { backgroundColor: colors.overlay }]} onPress={onClose} accessibilityLabel={t.close} />
      <Animated.View
        key={rtl ? 'rtl' : 'ltr'}
        testID="drawer"
        style={[
          s.panel,
          { width: w, paddingTop: insets.top + space.md, paddingBottom: insets.bottom + space.md, transform: [{ translateX }] },
          rtl ? { right: 0 } : { left: 0 },
        ]}
      >
        <View style={{ paddingHorizontal: space.lg, paddingBottom: space.md, alignItems: rtl ? 'flex-end' : 'flex-start' }}>
          <Logo size={36} showName={false} />
        </View>
        <Row testID="drawer-new" icon="add-circle-outline" label={t.newChat} onPress={onNewChat} />
        <Row testID="drawer-change" icon="swap-horizontal-outline" label={t.changeBook} onPress={onChangeBook} />

        <AppText style={s.section}>{t.recentChats}</AppText>
        <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingBottom: space.md }}>
          {chats.length === 0 ? <AppText style={[s.empty, rtl && { textAlign: 'right' }]}>{t.noChats}</AppText> : null}
          {chats.map((c) => (
            <Row key={c.id} testID="drawer-chat" icon="chatbubble-outline" label={c.title} right={findBook(c.bookId) ? undefined : ''} active={c.id === currentChatId} onPress={() => onOpenChat(c)} />
          ))}
        </ScrollView>

        <View style={s.footer}>
          <Row
            testID="drawer-lang"
            icon="language-outline"
            label={t.language}
            right={settings.uiLang === 'en' ? 'اردو' : 'English'}
            onPress={() => update({ uiLang: settings.uiLang === 'en' ? 'ur' : 'en' })}
          />
          <Row testID="drawer-teacher" icon="school-outline" label={settings.teacherToken ? t.teacherOn : t.teacherMode} onPress={onTeacher} />
          <Row testID="drawer-about" icon="information-circle-outline" label={t.about} onPress={onAbout} />
          <AppText style={s.version}>{`${bookLabel(findBook(settings.bookId))} · ${t.version} ${APP_VERSION}`}</AppText>
        </View>
      </Animated.View>
    </Modal>
  );
}

const s = StyleSheet.create({
  panel: { position: 'absolute', top: 0, bottom: 0, backgroundColor: colors.bg, borderRadius: 0 },
  row: { minHeight: TAP + 2, alignItems: 'center', gap: space.md, paddingHorizontal: space.lg, marginHorizontal: space.sm, borderRadius: radius.md },
  section: { fontSize: 13, color: colors.muted, marginTop: space.lg, marginBottom: space.xs, paddingHorizontal: space.xl },
  empty: { color: colors.muted, fontSize: 14, paddingHorizontal: space.xl, paddingVertical: space.sm },
  footer: { borderTopWidth: 1, borderTopColor: colors.line, paddingTop: space.sm },
  version: { fontSize: 12, color: colors.muted, paddingHorizontal: space.xl, paddingTop: space.sm, textAlign: 'center' },
});
