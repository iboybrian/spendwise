import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { TINT, useTheme } from '@/lib/theme';

// Confetti around the circle: [color, diameter, left, top], in a 200x140 box.
const DOTS: [string, number, number, number][] = [
  [TINT.red, 18, 168, 14], [TINT.yellow, 14, 36, 104], [TINT.blue, 8, 160, 108],
  [TINT.green, 8, 14, 48], ['#5655B9', 8, 62, 2],
];

/** An icon or logo on a soft circle, for screens that open on a message. */
export function Spot({ children }: { children: ReactNode }) {
  const c = useTheme();
  return (
    <View style={styles.box}>
      <View style={[styles.circle, { backgroundColor: c.soft }]}>{children}</View>
      {DOTS.map(([backgroundColor, size, left, top]) => (
        <View
          key={`${left}`}
          style={{ position: 'absolute', left, top, width: size, height: size, borderRadius: size / 2, backgroundColor }}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { width: 200, height: 140, alignSelf: 'center', alignItems: 'center', justifyContent: 'center' },
  circle: { width: 124, height: 124, borderRadius: 62, alignItems: 'center', justifyContent: 'center' },
});
