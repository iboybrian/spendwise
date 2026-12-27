import { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { GOOGLE_WEB_CLIENT_ID, type GoogleButtonProps } from '@/lib/google';
import { FONT, useTheme } from '@/lib/theme';

let googleScript: Promise<any> | undefined;
function loadGoogle(language: string): Promise<any> {
  googleScript ??= new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = `https://accounts.google.com/gsi/client?hl=${language}`;
    script.async = true;
    script.onload = () => resolve((window as any).google);
    script.onerror = () => {
      googleScript = undefined; // so the next visit to the screen tries again
      reject(new Error('Google script did not load'));
    };
    document.head.appendChild(script);
  });
  return googleScript;
}

async function sha256Hex(text: string): Promise<string> {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Web: Google draws the button itself; it gives ID tokens to no other kind. */
export function GoogleButton({ onToken, onError }: GoogleButtonProps) {
  const c = useTheme();
  const { t, i18n } = useTranslation();
  const box = useRef<View>(null);
  const [failed, setFailed] = useState(false);
  const handlers = useRef({ onToken, onError });
  useEffect(() => { handlers.current = { onToken, onError }; });

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        // Google signs the hash into the token and Supabase checks it against the
        // raw value, so a stolen token can't be used to sign in elsewhere.
        const nonce = crypto.randomUUID();
        const [google, hashedNonce] = await Promise.all([loadGoogle(i18n.language), sha256Hex(nonce)]);
        const element = box.current as unknown as HTMLElement | null;
        if (cancelled || !element) return;
        google.accounts.id.initialize({
          client_id: GOOGLE_WEB_CLIENT_ID,
          nonce: hashedNonce,
          callback: ({ credential }: { credential: string }) =>
            handlers.current.onToken(credential, nonce).catch((e) => handlers.current.onError(e.message)),
        });
        google.accounts.id.renderButton(element, {
          theme: c.isDark ? 'filled_black' : 'outline',
          size: 'large',
          text: 'continue_with',
          logo_alignment: 'center',
          width: Math.min(400, element.offsetWidth), // 400 is Google's limit
          locale: i18n.language,
        });
      } catch (e) {
        console.warn('Google button failed', e);
        if (!cancelled) setFailed(true);
      }
    })();
    return () => { cancelled = true; };
  }, [c.isDark, i18n.language]);

  if (failed) return <Text style={[styles.failed, { color: c.muted }]}>{t('auth.googleUnavailable')}</Text>;
  return <View ref={box} style={styles.box} />;
}

const styles = StyleSheet.create({
  box: { minHeight: 44, alignItems: 'center', marginBottom: 24 },
  failed: { fontFamily: FONT.regular, fontSize: 14, textAlign: 'center', marginBottom: 24 },
});
