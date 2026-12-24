import React, { useState } from 'react';
import {
    View, Text, TouchableOpacity, StyleSheet,
    ActivityIndicator, KeyboardAvoidingView, Platform, Alert,
    ScrollView
} from 'react-native';
import { supabase } from '@/lib/supabase';
import { useStore } from '@/store/useStore';
import { useRouter } from 'expo-router';
import { Field } from '@/components/field';
import { Screen } from '@/components/screen';
import { Spot } from '@/components/spot';
import { FONT, RADIUS, useTheme } from '@/lib/theme';
import { Mail, Lock, Eye, EyeOff } from 'lucide-react-native';
import { Logo } from '@/components/logo';
import * as WebBrowser from 'expo-web-browser';
import { makeRedirectUri } from 'expo-auth-session';
import { useTranslation } from 'react-i18next';

export default function LoginScreen() {
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');
    const [fullName, setFullName] = useState('');
    const [loading, setLoading] = useState(false);
    const [googleLoading, setGoogleLoading] = useState(false);
    const [isLogin, setIsLogin] = useState(true);
    const [showPassword, setShowPassword] = useState(false);
    const c = useTheme();
    const router = useRouter();
    const { setSession, setProfile, setInitialized } = useStore();
    const { t } = useTranslation();

    const fetchProfileAndRedirect = async (userId: string, session: any) => {
        try {
            setSession(session);
            const { data } = await supabase.from('users').select('*').eq('id', userId).single();
            if (data) {
                setProfile(data);
                setInitialized(true);
                if (!data.onboarding_completed) {
                    router.replace('/(onboarding)');
                } else {
                    router.replace('/(tabs)');
                }
            } else {
                // New user, profile might not exist yet (trigger creates it)
                setInitialized(true);
                router.replace('/(onboarding)');
            }
        } catch (e) {
            console.log('Profile fetch after login error:', e);
            setInitialized(true);
        }
    };

    // Cross-platform alert: Alert.alert is a no-op on web
    const showAlert = (title: string, message: string) => {
        if (Platform.OS === 'web') {
            window.alert(`${title}\n\n${message}`);
        } else {
            Alert.alert(title, message);
        }
    };

    const handleAuth = async () => {
        if (!email || !password) {
            showAlert(t('common.error'), t('auth.emailPasswordRequired'));
            return;
        }

        setLoading(true);

        if (isLogin) {
            const { data, error } = await supabase.auth.signInWithPassword({ email, password });
            if (error) {
                showAlert('Authentication Error', error.message);
                setLoading(false);
                return;
            }
            // Directly handle session on mobile instead of relying on onAuthStateChange
            if (data.session) {
                await fetchProfileAndRedirect(data.session.user.id, data.session);
            }
        } else {
            if (!fullName) {
                showAlert(t('common.error'), t('auth.fullNameRequired'));
                setLoading(false);
                return;
            }
            if (password !== confirmPassword) {
                showAlert(t('common.error'), t('auth.passwordsDoNotMatch'));
                setLoading(false);
                return;
            }
            try {
                // Build redirect URL for deep linking (may fail on web)
                let redirectUrl: string | undefined;
                try {
                    redirectUrl = makeRedirectUri({ scheme: 'spendwise' });
                } catch {
                    // On web or unsupported platforms, skip the redirect
                }

                const { data, error } = await supabase.auth.signUp({
                    email,
                    password,
                    options: {
                        data: { full_name: fullName },
                        ...(redirectUrl ? { emailRedirectTo: redirectUrl } : {}),
                    }
                });
                if (error) {
                    showAlert('Authentication Error', error.message);
                    setLoading(false);
                    return;
                }
                // Check for duplicate account (Supabase returns user with empty identities)
                if (data?.user?.identities?.length === 0) {
                    showAlert(t('auth.accountExistsTitle'), t('auth.accountExistsMsg'));
                    setLoading(false);
                    return;
                }
                // If session exists, Supabase auto-confirmed → redirect
                if (data.session) {
                    await fetchProfileAndRedirect(data.session.user.id, data.session);
                } else {
                    // Email confirmation required — don't redirect or update store
                    showAlert(
                        t('auth.checkEmailTitle'),
                        t('auth.checkEmailMsg')
                    );
                }
            } catch (e: any) {
                showAlert('Sign Up Error', e.message || 'Something went wrong.');
            }
        }
        setLoading(false);
    };

    const handleGoogleSignIn = async () => {
        setGoogleLoading(true);
        try {
            const redirectUrl = makeRedirectUri({ scheme: 'spendwise' });
            const { data, error } = await supabase.auth.signInWithOAuth({
                provider: 'google',
                options: { redirectTo: redirectUrl, skipBrowserRedirect: true },
            });
            if (error) throw error;
            if (data?.url) {
                const result = await WebBrowser.openAuthSessionAsync(data.url, redirectUrl);
                if (result.type === 'success' && result.url) {
                    const url = new URL(result.url);
                    const params = new URLSearchParams(url.hash.replace('#', '?'));
                    const accessToken = params.get('access_token');
                    const refreshToken = params.get('refresh_token');
                    if (accessToken && refreshToken) {
                        const { data: sessionData } = await supabase.auth.setSession({
                            access_token: accessToken,
                            refresh_token: refreshToken,
                        });
                        if (sessionData?.session) {
                            await fetchProfileAndRedirect(sessionData.session.user.id, sessionData.session);
                        }
                    }
                }
            }
        } catch (err: any) {
                showAlert('Google Sign-In Error', err.message || 'Something went wrong.');
        } finally {
            setGoogleLoading(false);
        }
    };


    return (
        <KeyboardAvoidingView
            style={[styles.container, { backgroundColor: c.header }]}
            behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        >
            <Screen title={t(isLogin ? 'auth.logIn' : 'auth.createAccount')}>
            <ScrollView contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
                <View style={styles.header}>
                    <View>
                        <Text style={[styles.title, { color: c.accent }]}>SpendWise</Text>
                        <Text style={[styles.subtitle, { color: c.text }]}>
                            {isLogin ? t('auth.welcomeLogin') : t('auth.welcomeSignup')}
                        </Text>
                    </View>
                    <Spot><Logo size={64} /></Spot>
                </View>

                <TouchableOpacity
                    style={[styles.googleButton, { borderColor: c.inputBorder, backgroundColor: c.card }]}
                    onPress={handleGoogleSignIn}
                    disabled={googleLoading}
                >
                    {googleLoading ? (
                        <ActivityIndicator color={c.text} />
                    ) : (
                        <>
                            <Text style={styles.googleIcon}>G</Text>
                            <Text style={[styles.googleButtonText, { color: c.text }]}>{t('auth.continueGoogle')}</Text>
                        </>
                    )}
                </TouchableOpacity>

                <View style={styles.dividerContainer}>
                    <View style={[styles.dividerLine, { backgroundColor: c.border }]} />
                    <Text style={[styles.dividerText, { color: c.muted }]}>{t('auth.or')}</Text>
                    <View style={[styles.dividerLine, { backgroundColor: c.border }]} />
                </View>

                <View style={styles.form}>
                    {!isLogin && (
                        <Field
                            placeholder={t('auth.fullName')}
                            value={fullName}
                            onChangeText={setFullName}
                        />
                    )}

                    <Field
                        left={<Mail color={c.muted} size={20} />}
                        placeholder={t('auth.email')}
                        value={email}
                        onChangeText={setEmail}
                        autoCapitalize="none"
                        keyboardType="email-address"
                    />

                    <Field
                        left={<Lock color={c.muted} size={20} />}
                        placeholder={t('auth.password')}
                        value={password}
                        onChangeText={setPassword}
                        secureTextEntry={!showPassword}
                        right={
                            <TouchableOpacity onPress={() => setShowPassword(!showPassword)} style={styles.eyeButton}>
                                {showPassword ? <EyeOff color={c.muted} size={20} /> : <Eye color={c.muted} size={20} />}
                            </TouchableOpacity>
                        }
                    />

                    {!isLogin && (
                        <Field
                            left={<Lock color={c.muted} size={20} />}
                            placeholder={t('auth.confirmPassword')}
                            value={confirmPassword}
                            onChangeText={setConfirmPassword}
                            secureTextEntry={!showPassword}
                        />
                    )}

                    <TouchableOpacity
                        style={[styles.button, { backgroundColor: c.primary, opacity: loading ? 0.7 : 1 }]}
                        onPress={handleAuth}
                        disabled={loading}
                    >
                        {loading ? <ActivityIndicator color="#FFF" /> : <Text style={styles.buttonText}>{isLogin ? t('auth.logIn') : t('auth.createAccount')}</Text>}
                    </TouchableOpacity>

                    {isLogin && (
                        <TouchableOpacity style={styles.forgotButton} onPress={() => router.push('/(auth)/forgot-password')}>
                            <Text style={[styles.forgotButtonText, { color: c.accent }]}>{t('auth.forgotPassword')}</Text>
                        </TouchableOpacity>
                    )}

                    <TouchableOpacity style={styles.switchButton} onPress={() => setIsLogin(!isLogin)}>
                        <Text style={[styles.switchButtonText, { color: c.muted }]}>
                            {isLogin ? `${t('auth.noAccount')} ` : `${t('auth.haveAccount')} `}
                            <Text style={{ color: c.accent, fontFamily: FONT.semibold }}>{isLogin ? t('auth.signUp') : t('auth.logIn')}</Text>
                        </Text>
                    </TouchableOpacity>
                </View>
            </ScrollView>
            </Screen>
        </KeyboardAvoidingView>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1 },
    scrollContent: { flexGrow: 1, padding: 24, paddingBottom: 40 },
    header: { gap: 24, marginBottom: 28 },
    title: { fontFamily: FONT.semibold, fontSize: 24, lineHeight: 32 },
    subtitle: { fontFamily: FONT.regular, fontSize: 14, lineHeight: 20, marginTop: 4 },
    googleButton: {
        flexDirection: 'row', height: 52, borderRadius: RADIUS.card, borderWidth: 1,
        justifyContent: 'center', alignItems: 'center', marginBottom: 24,
    },
    googleIcon: { fontSize: 22, fontFamily: FONT.semibold, marginRight: 12, color: '#4285F4' },
    googleButtonText: { fontSize: 16, fontFamily: FONT.semibold },
    dividerContainer: { flexDirection: 'row', alignItems: 'center', marginBottom: 24 },
    dividerLine: { flex: 1, height: 1 },
    dividerText: { paddingHorizontal: 16, fontSize: 14, fontFamily: FONT.medium },
    form: { gap: 14 },
    eyeButton: { padding: 8 },
    button: { height: 52, borderRadius: RADIUS.card, justifyContent: 'center', alignItems: 'center', marginTop: 6 },
    buttonText: { fontFamily: FONT.semibold, fontSize: 16, color: '#FFFFFF' },
    forgotButton: { alignItems: 'flex-end', paddingTop: 4 },
    forgotButtonText: { fontSize: 14, fontFamily: FONT.semibold },
    switchButton: { padding: 16, alignItems: 'center' },
    switchButtonText: { textAlign: 'center', fontFamily: FONT.regular, fontSize: 15 },
});
