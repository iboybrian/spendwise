import { Platform } from 'react-native'

/** Web only: lets the app open without a connection after one online visit. See public/sw.js. */
export async function registerServiceWorker(): Promise<void> {
  if (Platform.OS !== 'web' || __DEV__ || !('serviceWorker' in navigator)) return
  try {
    await navigator.serviceWorker.register('/sw.js')
    await navigator.serviceWorker.ready
    // Fonts and images loaded before the worker took over. Same cache as in sw.js.
    const loaded = performance.getEntriesByType('resource')
      .map((r) => new URL(r.name))
      .filter((u) => u.origin === location.origin && u.pathname.startsWith('/assets/'))
    await (await caches.open('app')).addAll([...new Set(loaded.map((u) => u.pathname))])
  } catch (e) {
    console.warn('Offline mode unavailable', e)
  }
}
