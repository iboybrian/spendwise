import { useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity } from 'react-native';
import { GoogleSignin } from '@react-native-google-signin/google-signin';
import { useTranslation } from 'react-i18next';
import { GOOGLE_WEB_CLIENT_ID, type GoogleButtonProps } from '@/lib/google';
import { FONT, RADIUS, useTheme } from '@/lib/theme';

GoogleSignin.configure({ webClientId: GOOGLE_WEB_CLIENT_ID });

/** Android: the phone's own account picker, no browser. */
export function GoogleButton({ onToken, onError }: GoogleButtonProps) {
  const c = useTheme();
  const { t } = useTranslation();
  const [loading, setLoading] = useState(false);

  const signIn = async () => {
    setLoading(true);
    try {
      await GoogleSignin.hasPlayServices();
      // Forget the last account, or it would sign in again without asking which one.
      await GoogleSignin.signOut();
      const result = await GoogleSignin.signIn();
      if (result.type !== 'success') return; // closed the picker
      if (!result.data.idToken) throw new Error('Google returned no ID token');
      await onToken(result.data.idToken);
    } catch (e: any) {
      console.warn('Google sign-in failed', e);
      onError(e.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <TouchableOpacity
      style={[styles.button, { borderColor: c.inputBorder, backgroundColor: c.card }]}
      onPress={signIn} disabled={loading} accessibilityRole="button"
    >
      {loading ? (
        <ActivityIndicator color={c.text} />
      ) : (
        <>
          <Text style={styles.icon}>G</Text>
          <Text style={[styles.text, { color: c.text }]}>{t('auth.continueGoogle')}</Text>
        </>
      )}
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  button: {
    flexDirection: 'row', height: 52, borderRadius: RADIUS.card, borderWidth: 1,
    justifyContent: 'center', alignItems: 'center', marginBottom: 24,
  },
  icon: { fontSize: 22, fontFamily: FONT.semibold, marginRight: 12, color: '#4285F4' },
  text: { fontSize: 16, fontFamily: FONT.semibold },
});
