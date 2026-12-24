import { FONT, useTheme } from '@/lib/theme';
import { View, Image, StyleSheet, Text } from 'react-native';

interface LogoProps {
  size?: number;
  showText?: boolean;
}

export function Logo({ size = 72, showText = false }: LogoProps) {
  const c = useTheme();
  return (
    <View style={styles.container}>
      <Image
        source={require('@/assets/images/spendwise.png')}
        style={{ width: size, height: size, borderRadius: size * 0.28 }}
        resizeMode="contain"
      />
      {showText && (
        <Text style={[styles.title, { color: c.accent, fontSize: Math.min(size * 0.45, 34) }]}>SpendWise</Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontFamily: FONT.semibold,
    marginTop: 12,
  },
});
