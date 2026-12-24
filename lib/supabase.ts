import 'react-native-url-polyfill/auto'
import { AppState, Platform } from 'react-native'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { createClient, type Session } from '@supabase/supabase-js'

const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL || 'https://YOUR_SUPABASE_URL.supabase.co'
const supabaseAnonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY || 'YOUR_SUPABASE_ANON_KEY'

// supabase-js's own default, spelled out so getStoredSession can read it.
// Changing it signs everyone out.
const storageKey = `sb-${new URL(supabaseUrl).hostname.split('.')[0]}-auth-token`

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
    auth: {
        storage: AsyncStorage,
        storageKey,
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: false,
    },
})

/**
 * The session on this device, even if its token has expired. Without a
 * connection an expired token can't refresh, and getSession() then answers
 * "no session" after some 30 s of retries, although it only deletes the stored
 * one when the server rejects it. Use it to decide who is signed in, not to
 * authorize requests.
 */
export async function getStoredSession(): Promise<Session | null> {
    try {
        const raw = await AsyncStorage.getItem(storageKey)
        const session = raw ? JSON.parse(raw) : null
        return session?.user?.id ? session : null
    } catch {
        return null
    }
}

// Tells Supabase Auth to continuously refresh the session automatically
// if the app is in the foreground. When this is added, you will continue
// to receive `onAuthStateChange` events with the `TOKEN_REFRESHED` or
// `SIGNED_OUT` event if the user's session is terminated. This should
// only be registered once.
AppState.addEventListener('change', (state) => {
    if (state === 'active') {
        supabase.auth.startAutoRefresh()
    } else {
        supabase.auth.stopAutoRefresh()
    }
})
