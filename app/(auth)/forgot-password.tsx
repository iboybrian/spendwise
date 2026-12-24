import React, { useState } from 'react';
import {
    View, Text, TouchableOpacity, StyleSheet,
    ActivityIndicator, KeyboardAvoidingView, Platform, Alert,
    ScrollView
} from 'react-native';
import { supabase } from '@/lib/supabase';
import { useRouter } from 'expo-router';
import { Field } from '@/components/field';
import { Screen } from '@/components/screen';
import { Spot } from '@/components/spot';
import { FONT, RADIUS, useTheme } from '@/lib/theme';
import { Mail, KeyRound } from 'lucide-react-native';

export default function ForgotPasswordScreen() {
    const [email, setEmail] = useState('');
    const [loading, setLoading] = useState(false);
    const c = useTheme();
    const router = useRouter();

    const showAlert = (title: string, message: string) => {
        if (Platform.OS === 'web') {
            window.alert(`${title}\n\n${message}`);
        } else {
            Alert.alert(title, message);
        }
    };

    const isValidEmail = (value: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);

    const handleSendResetLink = async () => {
        if (!email) {
            showAlert('Error', 'Please enter your email address.');
            return;
        }
        if (!isValidEmail(email)) {
            showAlert('Invalid Email', 'Please enter a valid email address.');
            return;
        }

        setLoading(true);
        try {
            const { error } = await supabase.auth.resetPasswordForEmail(email, {
                redirectTo: 'https://spendwise-topaz.vercel.app/reset',
            });
            if (error) {
                showAlert('Error', error.message);
            } else {
                showAlert('Check your email', 'If an account exists, a reset link has been sent.');
                router.replace('/(auth)/login');
            }
        } catch (e: any) {
            showAlert('Error', e.message || 'Something went wrong.');
        } finally {
            setLoading(false);
        }
    };

    return (
        <KeyboardAvoidingView
            style={[styles.container, { backgroundColor: c.header }]}
            behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        >
            <Screen title="SpendWise" onBack={() => (router.canGoBack() ? router.back() : router.replace('/(auth)/login'))}>
            <ScrollView contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
                <View style={styles.header}>
                    <View>
                        <Text style={[styles.title, { color: c.accent }]}>Forgot Password?</Text>
                        <Text style={[styles.subtitle, { color: c.text }]}>
                            Please enter your email so we can send you a link to troubleshoot.
                        </Text>
                    </View>
                    <Spot><KeyRound color={c.accent} size={44} /></Spot>
                </View>

                <View style={styles.form}>
                    <Field
                        left={<Mail color={c.muted} size={20} />}
                        placeholder="Email address"
                        value={email}
                        onChangeText={setEmail}
                        autoCapitalize="none"
                        keyboardType="email-address"
                        autoFocus
                    />

                    <TouchableOpacity
                        style={[styles.button, { backgroundColor: c.primary, opacity: loading ? 0.7 : 1 }]}
                        onPress={handleSendResetLink}
                        disabled={loading}
                    >
                        {loading ? (
                            <ActivityIndicator color="#FFF" />
                        ) : (
                            <Text style={styles.buttonText}>Send Reset Link</Text>
                        )}
                    </TouchableOpacity>

                    <TouchableOpacity style={styles.backToLogin} onPress={() => router.replace('/(auth)/login')}>
                        <Text style={[styles.backToLoginText, { color: c.muted }]}>
                            Back to <Text style={{ color: c.accent, fontFamily: FONT.semibold }}>Login</Text>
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
    form: { gap: 14 },
    button: { height: 52, borderRadius: RADIUS.card, justifyContent: 'center', alignItems: 'center', marginTop: 6 },
    buttonText: { color: '#FFFFFF', fontSize: 17, fontFamily: FONT.semibold },
    backToLogin: { padding: 16, alignItems: 'center' },
    backToLoginText: { fontFamily: FONT.regular, fontSize: 15 },
});
