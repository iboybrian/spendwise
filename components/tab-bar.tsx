import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';

import * as haptics from '@/lib/haptics';
import { FONT, useTheme } from '@/lib/theme';

/** Icons only, except the current tab: a filled pill with its label. */
export function TabBar({ state, descriptors, navigation }: BottomTabBarProps) {
  const c = useTheme();
  const { bottom } = useSafeAreaInsets();

  return (
    <View
      role="tablist"
      style={[styles.bar, { backgroundColor: c.card, borderTopColor: c.border, paddingBottom: Math.max(bottom, 10) }]}
    >
      {state.routes.map((route, i) => {
        const { title, tabBarIcon } = descriptors[route.key].options;
        // Screens without an icon (add) are reachable but not listed.
        if (!tabBarIcon) return null;
        const focused = state.index === i;
        const color = focused ? '#FFFFFF' : c.muted;

        const onPress = () => {
          haptics.select();
          const event = navigation.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
          if (!focused && !event.defaultPrevented) navigation.navigate(route.name, route.params);
        };

        return (
          <Pressable
            key={route.key}
            role="tab"
            aria-selected={focused}
            aria-label={title}
            onPress={onPress}
            style={styles.tab}
          >
            <View style={[styles.pill, focused && { backgroundColor: c.primary }]}>
              {tabBarIcon({ focused, color, size: 22 })}
              {focused && <Text style={styles.label} numberOfLines={1}>{title}</Text>}
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', paddingTop: 10, borderTopWidth: StyleSheet.hairlineWidth },
  tab: { flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  pill: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    height: 40, paddingHorizontal: 16, borderRadius: 20,
  },
  label: { fontFamily: FONT.medium, fontSize: 13, lineHeight: 18, color: '#FFFFFF' },
});
