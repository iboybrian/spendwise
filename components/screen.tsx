import type { ReactNode } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import { StatusBar } from 'expo-status-bar';
import { ChevronLeft } from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { FONT, RADIUS, useTheme } from '@/lib/theme';

interface ScreenProps {
  title: string;
  onBack?: () => void;
  /** Sits centered on the seam between the header and the sheet. */
  badge?: ReactNode;
  children: ReactNode;
}

/** Indigo header with the content on a rounded sheet below it. */
export function Screen({ title, onBack, badge, children }: ScreenProps) {
  const c = useTheme();
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const isFocused = useIsFocused();

  return (
    <View style={[styles.container, { backgroundColor: c.header }]}>
      {isFocused && <StatusBar style="light" />}
      <View style={[styles.header, { paddingTop: insets.top + 20 }]}>
        {onBack && (
          <TouchableOpacity
            style={styles.back} onPress={onBack}
            accessibilityRole="button" accessibilityLabel={t('common.back')}
          >
            <ChevronLeft color="#FFF" size={26} />
          </TouchableOpacity>
        )}
        <Text style={styles.title} numberOfLines={1} accessibilityRole="header">{title}</Text>
      </View>
      {badge && <View style={styles.badge}>{badge}</View>}
      <View style={[styles.sheet, { backgroundColor: c.bg }]}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', minHeight: 44, paddingHorizontal: 24, paddingBottom: 16 },
  back: { width: 44, height: 44, marginLeft: -12, alignItems: 'center', justifyContent: 'center' },
  title: { flexShrink: 1, fontFamily: FONT.semibold, fontSize: 20, lineHeight: 28, paddingVertical: 8, color: '#FFF' },
  badge: { alignItems: 'center', zIndex: 1, marginBottom: -48 },
  sheet: { flex: 1, borderTopLeftRadius: RADIUS.sheet, borderTopRightRadius: RADIUS.sheet, overflow: 'hidden' },
});
