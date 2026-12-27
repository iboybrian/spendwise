import { DarkTheme, DefaultTheme, ThemeProvider } from '@react-navigation/native';
import { Stack, useRouter, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import 'react-native-reanimated';
import { useEffect, useCallback, useRef } from 'react';
import { useFonts } from 'expo-font';
import { AppState, Platform } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import * as Linking from 'expo-linking';
import { getStoredSession, supabase } from '@/lib/supabase';
import { useStore } from '@/store/useStore';
import { useTheme } from '@/lib/theme';
import { getPendingChangesCount, initDatabase } from '@/lib/database';
import { fetchProfile as loadProfile } from '@/lib/data';
import { checkIsOnline, startConnectivityListener, stopConnectivityListener } from '@/lib/connectivity';
import { registerServiceWorker } from '@/lib/service-worker';
import { syncPendingChanges } from '@/lib/sync';
import { ConnectionBanner } from '@/components/connection-banner';
import '@/lib/i18n';

// Google Play needs these reachable by anyone, signed in or not.
const PUBLIC_ROUTES = ['privacy', 'delete-account'];

export default function RootLayout() {
  const c = useTheme();
  const session = useStore((s) => s.session);
  const profile = useStore((s) => s.profile);
  const isInitialized = useStore((s) => s.isInitialized);
  const setSession = useStore((s) => s.setSession);
  const setProfile = useStore((s) => s.setProfile);
  const setInitialized = useStore((s) => s.setInitialized);
  const [fontsLoaded, fontError] = useFonts({
    'Poppins-Regular': require('@/assets/fonts/Poppins-Regular.ttf'),
    'Poppins-Medium': require('@/assets/fonts/Poppins-Medium.ttf'),
    'Poppins-SemiBold': require('@/assets/fonts/Poppins-SemiBold.ttf'),
  });
  // Web swaps the font in when it arrives; native can't restyle text already drawn.
  // A font that fails to load must never keep the app from opening.
  const fontsReady = Platform.OS === 'web' || fontsLoaded || !!fontError;
  const router = useRouter();
  const segments = useSegments();

  // Auth events (initial session, token refresh, app resume) can fire several
  // times in a row; one in-flight load is enough and two concurrent ones made
  // the navigation guard run on half-loaded state.
  const profileLoad = useRef<Promise<any> | null>(null);

  const fetchProfile = useCallback(async (userId: string) => {
    if (profileLoad.current) return profileLoad.current;
    // Goes through lib/data so an offline start falls back to the cached
    // profile instead of leaving the app with no profile at all.
    profileLoad.current = loadProfile(userId)
      .then((data) => {
        if (data) setProfile(data);
        return data;
      })
      .catch((e) => {
        console.log('Profile fetch error (may not exist yet):', e);
        return null;
      })
      .finally(() => {
        profileLoad.current = null;
        setInitialized(true);
      });
    return profileLoad.current;
  }, []);

  useEffect(() => {
    // Initialize local database
    initDatabase().catch(e => console.warn('DB init error:', e));

    registerServiceWorker();
    getPendingChangesCount().then(useStore.getState().setPendingChangesCount).catch(() => {});

    // Start connectivity listener
    startConnectivityListener();

    // Offline, open right away with what is on the device.
    (async () => {
      if (await checkIsOnline()) return;
      const stored = await getStoredSession();
      if (!stored) return;
      setSession(stored);
      fetchProfile(stored.user.id);
    })();

    // Initial session load. It can also reject: during a long refresh, another
    // caller may take supabase-js's lock away from it.
    supabase.auth.getSession().catch(() => ({ data: { session: null } })).then(async ({ data }) => {
      const session = data.session ?? await getStoredSession();
      setSession(session);
      if (session) fetchProfile(session.user.id);
      if (data.session) {
        // Drain whatever a previous session left queued. The subscription below
        // only fires on an offline→online edge, so a queue built up offline and
        // then reopened while online would otherwise never replay — leaving the
        // server row stale (e.g. onboarding_completed still false).
        syncPendingChanges().catch(e => console.warn('Startup sync error:', e));
      } else if (!session) {
        setInitialized(true);
      }
    });

    // Listen for auth state changes
    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      async (event, current) => {
        const session = current ?? (event === 'INITIAL_SESSION' ? await getStoredSession() : null);
        setSession(session);
        if (session) {
          fetchProfile(session.user.id);
        } else {
          setProfile(null);
          setInitialized(true);
        }
      }
    );

    return () => {
      subscription.unsubscribe();
      stopConnectivityListener();
    };
  }, []);

  // Sync pending changes when coming back online
  useEffect(() => {
    const unsub = useStore.subscribe((state, prev) => {
      if (state.isOnline && !prev.isOnline) {
        syncPendingChanges().catch(e => console.warn('Sync on reconnect error:', e))
      }
    })
    // Also on return to the app: a send can fail with the connection "on", and
    // then no offline→online edge comes to retry it.
    const appState = AppState.addEventListener('change', (state) => {
      if (state === 'active' && useStore.getState().isOnline) {
        syncPendingChanges().catch(e => console.warn('Sync on resume error:', e))
      }
    })
    return () => { unsub(); appState.remove() }
  }, [])

  // Deep link handler for Supabase email confirmation & magic links
  useEffect(() => {
    const handleDeepLink = async (event: { url: string }) => {
      const url = event.url;
      if (!url) return;

      try {
        // Supabase appends tokens as hash fragments: #access_token=...&refresh_token=...
        const hashIndex = url.indexOf('#');
        if (hashIndex === -1) return;

        const hashParams = new URLSearchParams(url.substring(hashIndex + 1));
        const accessToken = hashParams.get('access_token');
        const refreshToken = hashParams.get('refresh_token');

        if (accessToken && refreshToken) {
          // Set the session — this triggers onAuthStateChange above,
          // which updates Zustand and the navigation guard redirects automatically
          const { error } = await supabase.auth.setSession({
            access_token: accessToken,
            refresh_token: refreshToken,
          });
          if (error) {
            console.error('Deep link session error:', error.message);
          }
        }
      } catch (e) {
        console.error('Deep link handling error:', e);
      }
    };

    // Handle the URL that opened the app (cold start)
    Linking.getInitialURL().then((url) => {
      if (url) handleDeepLink({ url });
    });

    // Handle URLs while the app is already open (warm start)
    const subscription = Linking.addEventListener('url', handleDeepLink);

    return () => subscription.remove();
  }, []);

  // Navigation guard. `router.replace` is async, so the redirect target is
  // computed first and remembered: firing the same replace twice before
  // `segments` catches up interrupts the stack transition, which on web leaves
  // the incoming screen parked at a half-applied translate (the onboarding
  // screen showing up shifted sideways).
  const lastRedirect = useRef<string | null>(null);

  useEffect(() => {
    if (!isInitialized || !fontsReady) return;
    if (PUBLIC_ROUTES.includes(segments[0])) {
      lastRedirect.current = null;
      return;
    }

    const inAuthGroup = segments[0] === '(auth)';
    const inOnboarding = segments[0] === '(onboarding)';

    let target: string | null = null;
    if (!session) {
      if (!inAuthGroup) target = '/(auth)/login';
    } else if (!profile) {
      // Signed in, profile still loading — stay put rather than guess.
    } else if (!profile.onboarding_completed) {
      if (!inOnboarding) target = '/(onboarding)';
    } else if (inAuthGroup || inOnboarding) {
      target = '/(tabs)';
    }

    if (!target) {
      lastRedirect.current = null;
      return;
    }
    if (lastRedirect.current === target) return;
    lastRedirect.current = target;
    router.replace(target as any);
  }, [isInitialized, fontsReady, session, profile, segments]);

  if (!fontsReady) return null;

  const base = c.isDark ? DarkTheme : DefaultTheme;
  const navTheme = { ...base, colors: { ...base.colors, primary: c.accent, background: c.bg, card: c.card, text: c.text, border: c.border } };

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
    <ThemeProvider value={navTheme}>
      <ConnectionBanner />
      <Stack screenOptions={{ headerShown: false, animation: Platform.OS === 'web' ? 'none' : 'default' }}>
        <Stack.Screen name="(auth)" />
        <Stack.Screen name="(onboarding)" />
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="weekly-summary" options={{ presentation: 'modal' }} />
        <Stack.Screen name="balance" options={{ presentation: 'modal' }} />
        <Stack.Screen name="privacy" options={{ presentation: 'modal', headerShown: false }} />
        <Stack.Screen name="delete-account" options={{ presentation: 'modal', headerShown: false }} />
      </Stack>
      <StatusBar style="auto" />
    </ThemeProvider>
    </GestureHandlerRootView>
  );
}
