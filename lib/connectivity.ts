import NetInfo, { NetInfoState } from '@react-native-community/netinfo'
import { Platform } from 'react-native'
import { useStore } from '@/store/useStore'

let unsubscribe: (() => void) | null = null

export function startConnectivityListener() {
  const setOnline = useStore.getState().setOnline

  const handler = (state: NetInfoState) => {
    const online = Platform.OS === 'web'
      ? (navigator as any).onLine ?? true
      : state.isConnected ?? true
    setOnline(online)
  }

  NetInfo.fetch().then(handler)
  const stop = NetInfo.addEventListener(handler)
  // Where navigator.connection exists (Chrome), NetInfo listens only to it, and
  // it doesn't reliably report going offline or coming back.
  const onChange = () => setOnline(navigator.onLine)
  if (Platform.OS === 'web') {
    window.addEventListener('online', onChange)
    window.addEventListener('offline', onChange)
  }
  unsubscribe = () => {
    stop()
    if (Platform.OS === 'web') {
      window.removeEventListener('online', onChange)
      window.removeEventListener('offline', onChange)
    }
  }
}

export function stopConnectivityListener() {
  unsubscribe?.()
  unsubscribe = null
}

export async function checkIsOnline(): Promise<boolean> {
  if (Platform.OS === 'web') {
    return (navigator as any).onLine ?? true
  }
  const state = await NetInfo.fetch()
  return state.isConnected ?? true
}
