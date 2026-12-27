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
import { Lock, Eye, EyeOff, ShieldCheck } from 'lucide-react-native';

export default function ResetPasswordScreen() {
    const [newPassword, setNewPassword] = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');
    const [loading, setLoading] = useState(false);
    const [showPassword, setShowPassword] = useState(false);
    const c = useTheme();
    const router = useRouter();

    const showAlert = (title: string, message: string) => {
        if (Platform.OS === 'web') {
            window.alert(`${title}\n\n${message}`);
        } else {
            Alert.alert(title, message);
        }
    };

    const handleUpdatePassword = async () => {
        if (!newPassword) {
            showAlert('Error', 'Please enter a new password.');
            return;
        }
        if (newPassword.length < 6) {
            showAlert('Error', 'Password must be at least 6 characters.');
            return;
        }
        if (newPassword !== confirmPassword) {
            showAlert('Error', 'Passwords do not match. Please try again.');
            return;
        }

        setLoading(true);
        try {
            const { error } = await supabase.auth.updateUser({ password: newPassword });
            if (error) {
                showAlert('Error', error.message);
            } else {
                showAlert('Success', 'Your password has been updated successfully!');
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
            <Screen title="SpendWise">
            <ScrollView contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
                <View style={styles.header}>
                    <View>
                        <Text style={[styles.title, { color: c.accent }]}>Reset Password</Text>
                        <Text style={[styles.subtitle, { color: c.text }]}>
                            Enter your new password below to update your account.
                        </Text>
                    </View>
                    <Spot><ShieldCheck color={c.accent} size={44} /></Spot>
                </View>

                <View style={styles.form}>
                    <Field
                        left={<Lock color={c.muted} size={20} />}
                        placeholder="New Password"
                        value={newPassword}
                        onChangeText={setNewPassword}
                        secureTextEntry={!showPassword}
                        autoFocus
                        right={
                            <TouchableOpacity onPress={() => setShowPassword(!showPassword)} style={styles.eyeButton}>
                                {showPassword ? <EyeOff color={c.muted} size={20} /> : <Eye color={c.muted} size={20} />}
                            </TouchableOpacity>
                        }
                    />

                    <Field
                        left={<Lock color={c.muted} size={20} />}
                        placeholder="Confirm New Password"
                        value={confirmPassword}
                        onChangeText={setConfirmPassword}
                        secureTextEntry={!showPassword}
                    />

                    <TouchableOpacity
                        style={[styles.button, { backgroundColor: c.primary, opacity: loading ? 0.7 : 1 }]}
                        onPress={handleUpdatePassword}
                        disabled={loading}
                    >
                        {loading ? (
                            <ActivityIndicator color="#FFF" />
                        ) : (
                            <Text style={styles.buttonText}>Update Password</Text>
                        )}
                    </TouchableOpacity>

                    <TouchableOpacity style={styles.backButton} onPress={() => router.replace('/(auth)/login')}>
                        <Text style={[styles.backButtonText, { color: c.muted }]}>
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
    eyeButton: { padding: 8 },
    button: { height: 52, borderRadius: RADIUS.card, justifyContent: 'center', alignItems: 'center', marginTop: 6 },
    buttonText: { color: '#FFFFFF', fontSize: 17, fontFamily: FONT.semibold },
    backButton: { padding: 16, alignItems: 'center' },
    backButtonText: { fontFamily: FONT.regular, fontSize: 15 },
});
