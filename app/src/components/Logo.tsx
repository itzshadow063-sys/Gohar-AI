import { Image, View } from 'react-native';
import { APP_NAME, colors } from '../lib/theme';
import { AppText } from './ui';

/**
 * Gohar AI logo tile (assets/logo.png, drawn by scripts/brand.mjs). The rounded
 * corners are part of the picture.
 */
export function Logo({ size = 72, showName = true }: { size?: number; showName?: boolean }) {
  return (
    <View style={{ alignItems: 'center', gap: 12 }}>
      <Image source={require('../../assets/logo.png')} style={{ width: size, height: size }} resizeMode="contain" accessibilityLabel={APP_NAME} />
      {showName ? (
        <AppText urdu={false} style={{ fontSize: 26, lineHeight: 32, fontWeight: '700', letterSpacing: 0.2, color: colors.ink }}>
          {APP_NAME}
        </AppText>
      ) : null}
    </View>
  );
}
