import Ionicons from '@expo/vector-icons/Ionicons';
import { NotoNastaliqUrdu_400Regular } from '@expo-google-fonts/noto-nastaliq-urdu/400Regular';
import * as Font from 'expo-font';
import type { ComponentProps, ReactNode } from 'react';
import { ActivityIndicator, Modal, Platform, Pressable, StyleSheet, Text, View, type StyleProp, type TextProps, type TextStyle, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { isUrduText } from '../lib/i18n';
import { useStore } from '../lib/store';
import { colors, fonts, radius, space, TAP, type } from '../lib/theme';

export type IconName = ComponentProps<typeof Ionicons>['name'];

export function Icon({ name, size = 22, color = colors.ink }: { name: IconName; size?: number; color?: string }) {
  return <Ionicons name={name} size={size} color={color} />;
}

let urduFontRequested = Platform.OS !== 'web';
/** Web only: download the Nastaliq font the first time Urdu text appears. */
function ensureUrduFont(): void {
  if (urduFontRequested) return;
  urduFontRequested = true;
  void Font.loadAsync({ [fonts.urdu]: NotoNastaliqUrdu_400Regular }).catch(() => undefined);
}

/**
 * All text in the app. Follows the phone's font size (up to 1.6x), and
 * switches to the Nastaliq font with taller lines for Urdu.
 */
export function AppText({
  style,
  children,
  urdu,
  ...rest
}: TextProps & { urdu?: boolean; children?: ReactNode; style?: StyleProp<TextStyle> }) {
  const { rtl } = useStore();
  const content = typeof children === 'string' ? children : '';
  const isUr = urdu ?? (content ? isUrduText(content) : rtl);
  if (isUr) ensureUrduFont();
  const flat = StyleSheet.flatten([type.body, { color: colors.ink }, style]) as TextStyle;
  const urduStyle: TextStyle | null = isUr
    ? {
        fontFamily: fonts.urdu,
        lineHeight: Math.round((flat.fontSize ?? 16) * type.urduLineHeight),
        fontWeight: 'normal',
        writingDirection: 'rtl',
        textAlign: flat.textAlign === 'center' ? 'center' : 'right',
      }
    : null;
  return (
    <Text maxFontSizeMultiplier={1.6} {...rest} style={[flat, urduStyle]}>
      {children}
    </Text>
  );
}

export function Button({
  label,
  onPress,
  variant = 'primary',
  icon,
  disabled,
  loading,
  style,
  testID,
}: {
  label: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'ghost';
  icon?: IconName;
  disabled?: boolean;
  loading?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}) {
  const { rtl } = useStore();
  const bg = variant === 'primary' ? colors.accent : variant === 'secondary' ? colors.surface : 'transparent';
  const fg = variant === 'primary' ? colors.onAccent : colors.ink;
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled || !!loading }}
      onPress={onPress}
      disabled={disabled || loading}
      style={({ pressed }) => [
        s.button,
        { backgroundColor: bg, flexDirection: rtl ? 'row-reverse' : 'row', opacity: disabled ? 0.45 : pressed ? 0.85 : 1 },
        style,
      ]}
    >
      {loading ? <ActivityIndicator color={fg} /> : icon ? <Icon name={icon} size={20} color={fg} /> : null}
      <AppText style={{ color: fg, fontWeight: '600', fontSize: 16 }}>{label}</AppText>
    </Pressable>
  );
}

export function IconButton({ name, label, onPress, color = colors.ink, testID, size = 24 }: { name: IconName; label: string; onPress: () => void; color?: string; testID?: string; size?: number }) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={6}
      onPress={onPress}
      style={({ pressed }) => [s.iconButton, pressed && { backgroundColor: colors.surface }]}
    >
      <Icon name={name} size={size} color={color} />
    </Pressable>
  );
}

/** A thin banner at the top: no internet, update available. */
export function Banner({ tone, text, action, onPress, testID }: { tone: 'warn' | 'info' | 'error'; text: string; action?: string; onPress?: () => void; testID?: string }) {
  const { rtl } = useStore();
  const bg = tone === 'warn' ? colors.warnBg : tone === 'error' ? colors.errorBg : colors.accentSoft;
  const fg = tone === 'warn' ? colors.warnInk : tone === 'error' ? colors.errorInk : colors.accent;
  return (
    <Pressable testID={testID} onPress={onPress} disabled={!onPress} accessibilityRole={onPress ? 'button' : undefined} style={[s.banner, { backgroundColor: bg, flexDirection: rtl ? 'row-reverse' : 'row' }]}>
      <Icon name={tone === 'info' ? 'arrow-down-circle-outline' : 'cloud-offline-outline'} size={18} color={fg} />
      <AppText style={{ color: fg, flex: 1, fontSize: 14, lineHeight: 20 }}>{text}</AppText>
      {action ? <AppText style={{ color: fg, fontWeight: '700', fontSize: 14 }}>{action}</AppText> : null}
    </Pressable>
  );
}

/** Bottom sheet used for "+" options, picture prompt, teacher code, etc. */
export function Sheet({ visible, onClose, title, children, testID }: { visible: boolean; onClose: () => void; title?: string; children: ReactNode; testID?: string }) {
  const insets = useSafeAreaInsets();
  const { t } = useStore();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <View style={s.sheetWrap}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel={t.close}>
          <View style={[StyleSheet.absoluteFill, { backgroundColor: colors.overlay }]} />
        </Pressable>
        <View testID={testID} style={[s.sheet, { paddingBottom: Math.max(insets.bottom, space.lg) }]}>
          <View style={s.grabber} />
          {title ? <AppText style={[type.heading, { marginBottom: space.md }]}>{title}</AppText> : null}
          {children}
        </View>
      </View>
    </Modal>
  );
}

export function SheetRow({ icon, label, onPress, testID }: { icon: IconName; label: string; onPress: () => void; testID?: string }) {
  const { rtl } = useStore();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [s.sheetRow, { flexDirection: rtl ? 'row-reverse' : 'row' }, pressed && { backgroundColor: colors.surface }]}
    >
      <View style={s.sheetIcon}>
        <Icon name={icon} size={20} color={colors.accent} />
      </View>
      <AppText style={{ fontSize: 16, flex: 1 }}>{label}</AppText>
    </Pressable>
  );
}

export function Centered({ children }: { children: ReactNode }) {
  return <View style={s.centered}>{children}</View>;
}

/** Full-page message with one action (errors, empty states). */
export function StateMessage({ icon, title, hint, action, onAction, testID }: { icon: IconName; title: string; hint?: string; action?: string; onAction?: () => void; testID?: string }) {
  return (
    <View style={s.state} testID={testID}>
      <View style={s.stateIcon}>
        <Icon name={icon} size={28} color={colors.muted} />
      </View>
      <AppText style={[type.heading, { textAlign: 'center' }]}>{title}</AppText>
      {hint ? <AppText style={{ color: colors.muted, textAlign: 'center' }}>{hint}</AppText> : null}
      {action && onAction ? <Button label={action} onPress={onAction} icon="refresh" style={{ marginTop: space.md, alignSelf: 'stretch' }} /> : null}
    </View>
  );
}

const s = StyleSheet.create({
  button: {
    minHeight: TAP + 4,
    paddingHorizontal: space.xl,
    borderRadius: radius.lg,
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.sm,
  },
  iconButton: { width: TAP, height: TAP, borderRadius: TAP / 2, alignItems: 'center', justifyContent: 'center' },
  banner: { minHeight: TAP, paddingHorizontal: space.lg, paddingVertical: space.sm, alignItems: 'center', gap: space.sm },
  sheetWrap: { flex: 1, justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: colors.bg,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    paddingHorizontal: space.lg,
    paddingTop: space.sm,
    maxWidth: 640,
    width: '100%',
    alignSelf: 'center',
  },
  grabber: { width: 40, height: 4, borderRadius: 2, backgroundColor: colors.line, alignSelf: 'center', marginBottom: space.md },
  sheetRow: { minHeight: TAP + 8, alignItems: 'center', gap: space.md, paddingHorizontal: space.sm, borderRadius: radius.md },
  sheetIcon: { width: 36, height: 36, borderRadius: 18, backgroundColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center' },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: space.xl },
  state: { alignItems: 'center', gap: space.sm, padding: space.xl, maxWidth: 420, alignSelf: 'center', width: '100%' },
  stateIcon: { width: 56, height: 56, borderRadius: 28, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center', marginBottom: space.sm },
});
