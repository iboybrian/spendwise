import { View, Text, StyleSheet } from 'react-native'
import { useStore } from '@/store/useStore'
import { useTranslation } from 'react-i18next'
import { CloudUpload, WifiOff } from 'lucide-react-native'
import { FONT, useTheme } from '@/lib/theme'

export function ConnectionBanner() {
  const c = useTheme()
  const { t } = useTranslation()
  const isOnline = useStore((s) => s.isOnline)
  const pendingChangesCount = useStore((s) => s.pendingChangesCount)
  const syncInProgress = useStore((s) => s.syncInProgress)

  if (isOnline && !pendingChangesCount) return null

  return (
    <View style={[styles.banner, { backgroundColor: isOnline ? c.primary : '#C2410C' }]}>
      {isOnline ? <CloudUpload color="#FFF" size={16} /> : <WifiOff color="#FFF" size={16} />}
      <Text style={styles.text}>
        {[
          !isOnline && t('offline.none'),
          pendingChangesCount > 0 && (syncInProgress ? t('offline.syncing') : t('offline.pending', { count: pendingChangesCount })),
        ].filter(Boolean).join(' · ')}
      </Text>
    </View>
  )
}

const styles = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 6,
    paddingHorizontal: 16,
    gap: 8,
  },
  text: {
    color: '#FFF',
    fontSize: 13,
    fontFamily: FONT.medium,
  },
})
