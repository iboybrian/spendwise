import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { HERO, RADIUS, cardShadow, useTheme } from '@/lib/theme';

/** The dark "bank card". Color its text with `HERO`, not with the theme. */
export function HeroCard({ children }: { children: ReactNode }) {
  const c = useTheme();
  return (
    <View style={styles.shadow}>
      <View style={[styles.card, { backgroundColor: c.hero }]}>
        {/* Kept to the corner: white text doesn't read on the light circle. */}
        <View style={[styles.circle, styles.big]} />
        <View style={[styles.circle, styles.small]} />
        {children}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  shadow: { ...cardShadow, shadowOpacity: 0.25, borderRadius: RADIUS.card, marginBottom: 16 },
  card: { padding: 20, borderRadius: RADIUS.card, overflow: 'hidden' },
  circle: { position: 'absolute', borderRadius: 999 },
  big: { width: 150, height: 150, top: -88, right: -50, backgroundColor: HERO.circle },
  small: { width: 94, height: 94, top: -50, right: -34, backgroundColor: HERO.circleLight },
});
