import { Image, View } from 'react-native';
import { APP_NAME, colors } from '../lib/theme';
import { AppText } from './ui';

/**
 * Gohar logo. Uses assets/logo.png. Replace that file with Gohar's real logo
 * (transparent PNG, about 512 px wide) and nothing else needs to change.
 */
export function Logo({ size = 72, showName = true }: { size?: number; showName?: boolean }) {
  return (
    <View style={{ alignItems: 'center', gap: 12 }}>
      <Image source={require('../../assets/logo.png')} style={{ width: size, height: size, borderRadius: size * 0.22 }} resizeMode="contain" accessibilityLabel={APP_NAME} />
      {showName ? (
        <AppText urdu={false} style={{ fontSize: 26, lineHeight: 32, fontWeight: '700', letterSpacing: 0.2, color: colors.ink }}>
          {APP_NAME}
        </AppText>
      ) : null}
    </View>
  );
}
