import React, { useState } from 'react';
import {
    View, Text, StyleSheet, TouchableOpacity, Switch, ScrollView,
    Alert, TextInput, Modal, Pressable, Platform, ActivityIndicator
} from 'react-native';
import { supabase } from '@/lib/supabase';
import { useStore } from '@/store/useStore';
import { updateProfileField, deleteAccount } from '@/lib/data';
import { checkIsOnline } from '@/lib/connectivity';
import { useRouter } from 'expo-router';
import { Field } from '@/components/field';
import { Screen } from '@/components/screen';
import { FONT, RADIUS, TINT, cardShadow, useTheme } from '@/lib/theme';
import { useTranslation } from 'react-i18next';
import {
    User, LogOut, Bell, DollarSign, Globe, Shield, ChevronRight,
    Check, Pencil, X, Trash2
} from 'lucide-react-native';

const CURRENCIES = [
    { code: 'USD', name: 'US Dollar', symbol: '$' },
    { code: 'GTQ', name: 'Guatemalan Quetzal', symbol: 'Q' },
    { code: 'CAD', name: 'Canadian Dollar', symbol: 'CA$' },
    { code: 'BRL', name: 'Brazilian Real', symbol: 'R$' },
    { code: 'HNL', name: 'Lempira (HN)', symbol: 'L' },
    { code: 'CRC', name: 'Costa Rican Colón', symbol: '₡' },
    { code: 'MXN', name: 'Mexican Peso', symbol: 'MX$' },
    { code: 'COP', name: 'Colombian Peso', symbol: 'COL$' },
    { code: 'PEN', name: 'Peruvian Sol', symbol: 'S/' },
    { code: 'ARS', name: 'Argentine Peso', symbol: 'AR$' },
    { code: 'EUR', name: 'Euro', symbol: '€' },
];

const LANGUAGES = [
    { code: 'en', name: 'English', flag: '🇺🇸' },
    { code: 'es', name: 'Español', flag: '🇪🇸' },
    { code: 'pt', name: 'Português', flag: '🇧🇷' },
];

export default function ProfileScreen() {
    const { profile, setProfile, clearSession, changeLanguage } = useStore();
    const c = useTheme();
    const router = useRouter();
    const { t } = useTranslation();

    const [notifications, setNotifications] = useState(true);
    const [deleting, setDeleting] = useState(false);

    // Editing states
    const [editingName, setEditingName] = useState(false);
    const [firstName, setFirstName] = useState(profile?.full_name?.split(' ')[0] || '');
    const [lastName, setLastName] = useState(profile?.full_name?.split(' ').slice(1).join(' ') || '');

    const [editingBudget, setEditingBudget] = useState(false);
    const [newBudget, setNewBudget] = useState(profile?.weekly_budget?.toString() || '');

    // Picker modals
    const [showCurrencyPicker, setShowCurrencyPicker] = useState(false);
    const [showLanguagePicker, setShowLanguagePicker] = useState(false);


    const performLogout = async () => {
        await supabase.auth.signOut();
        clearSession();
        router.replace('/(auth)/login');
    };

    const handleLogout = () => {
        if (Platform.OS === 'web') {
            if (window.confirm(t('account.logOutConfirm'))) {
                performLogout();
            }
        } else {
            Alert.alert(t('account.logOut'), t('account.logOutConfirm'), [
                { text: t('profile.cancel'), style: 'cancel' },
                { text: t('account.logOut'), style: 'destructive', onPress: performLogout }
            ]);
        }
    };

    // Alert.alert is a no-op on react-native-web.
    const notify = (message: string) => {
        if (Platform.OS === 'web') window.alert(message);
        else Alert.alert(t('account.deleteAccount'), message);
    };

    const performDelete = async () => {
        setDeleting(true);
        try {
            await deleteAccount(profile!.id);
            clearSession();
            router.replace('/(auth)/login');
            notify(t('account.deleteDone'));
        } catch (err) {
            console.warn('Delete account failed', err);
            notify(t('account.deleteFailed'));
        } finally {
            setDeleting(false);
        }
    };

    const handleDeleteAccount = async () => {
        if (!(await checkIsOnline())) {
            notify(t('account.deleteOffline'));
            return;
        }
        if (Platform.OS === 'web') {
            if (window.confirm(t('account.deleteConfirm'))) performDelete();
        } else {
            Alert.alert(t('account.deleteAccount'), t('account.deleteConfirm'), [
                { text: t('profile.cancel'), style: 'cancel' },
                { text: t('account.deleteAccount'), style: 'destructive', onPress: performDelete }
            ]);
        }
    };

    const saveField = async (field: string, value: any) => {
        try {
            // Optimistically update Zustand immediately so UI reflects the change
            if (profile) {
                setProfile({ ...profile, [field]: value } as any);
            }
            await updateProfileField(profile!.id, field, value);
        } catch (err: any) {
            Alert.alert(t('errors.generic'), err.message);
        }
    };

    const saveName = async () => {
        const name = `${firstName.trim()} ${lastName.trim()}`.trim();
        if (!name) {
            Alert.alert(t('errors.generic'), t('errors.enterName'));
            return;
        }
        await saveField('full_name', name);
        setEditingName(false);
    };

    const saveBudget = async () => {
        const budgetNum = parseFloat(newBudget);
        if (isNaN(budgetNum) || budgetNum <= 0) {
            Alert.alert(t('errors.generic'), t('errors.invalidNumber'));
            return;
        }
        await saveField('weekly_budget', budgetNum);
        setEditingBudget(false);
    };

    const selectCurrency = async (code: string) => {
        await saveField('currency', code);
        setShowCurrencyPicker(false);
    };

    const selectLanguage = async (code: string) => {
        await changeLanguage(code);
        setShowLanguagePicker(false);
    };

    const currentCurrency = CURRENCIES.find(c => c.code === profile?.currency) || CURRENCIES[0];
    const currentLanguage = LANGUAGES.find(l => l.code === profile?.language) || LANGUAGES[0];

    return (
        <Screen
            title={t('profile.title')}
            badge={
                <View style={[styles.avatar, { borderColor: c.bg }]}>
                    <Text style={styles.avatarText}>
                        {profile?.full_name?.charAt(0)?.toUpperCase() || profile?.email?.charAt(0)?.toUpperCase() || 'U'}
                    </Text>
                </View>
            }
        >
            {/* The avatar overlaps the sheet; scrolling starts below it. */}
            <ScrollView style={{ marginTop: 56 }} contentContainerStyle={styles.scrollContent}>
                <View style={styles.profileSection}>
                    {editingName ? (
                        <View style={styles.nameEditContainer}>
                            <Field
                                placeholder={t('profile.firstName')}
                                value={firstName}
                                onChangeText={setFirstName}
                                autoFocus
                            />
                            <Field
                                placeholder={t('profile.lastName')}
                                value={lastName}
                                onChangeText={setLastName}
                            />
                            <View style={styles.nameButtons}>
                                <TouchableOpacity style={styles.cancelBtn} onPress={() => setEditingName(false)}>
                                    <Text style={{ color: c.muted, fontFamily: FONT.semibold }}>{t('profile.cancel')}</Text>
                                </TouchableOpacity>
                                <TouchableOpacity style={[styles.saveBtn, { backgroundColor: c.primary }]} onPress={saveName}>
                                    <Text style={{ color: '#FFF', fontFamily: FONT.semibold }}>{t('profile.save')}</Text>
                                </TouchableOpacity>
                            </View>
                        </View>
                    ) : (
                        <TouchableOpacity onPress={() => setEditingName(true)} style={styles.nameRow}>
                            <Text style={[styles.name, { color: c.accent }]}>
                                {profile?.full_name || t('profile.tapToAddName')}
                            </Text>
                            <Pencil color={c.muted} size={16} style={{ marginLeft: 8 }} />
                        </TouchableOpacity>
                    )}
                    <Text style={[styles.email, { color: c.muted }]}>{profile?.email}</Text>
                </View>

                {/* Preferences */}
                <View style={styles.section}>
                    <Text style={[styles.sectionTitle, { color: c.muted }]}>{t('preferences.title')}</Text>
                    <View>

                        {/* Weekly Budget */}
                        <View style={[styles.row, { borderBottomColor: c.border, borderBottomWidth: 1 }]}>
                            <View style={styles.rowLeft}>
                                <View style={[styles.iconBox, { backgroundColor: c.primary }]}>
                                    <DollarSign color="#FFF" size={20} />
                                </View>
                                <Text style={[styles.rowLabel, { color: c.text }]}>{t('preferences.weeklyBudget')}</Text>
                            </View>
                            {editingBudget ? (
                                <View style={styles.editBudgetRow}>
                                    <TextInput
                                        style={[styles.budgetInput, { color: c.text, borderBottomColor: c.accent }]}
                                        value={newBudget}
                                        onChangeText={setNewBudget}
                                        keyboardType="numeric"
                                        autoFocus
                                    />
                                    <TouchableOpacity onPress={saveBudget}>
                                        <Text style={{ color: c.accent, fontFamily: FONT.semibold }}>{t('profile.save')}</Text>
                                    </TouchableOpacity>
                                </View>
                            ) : (
                                <TouchableOpacity onPress={() => setEditingBudget(true)}>
                                    <Text style={[styles.rowValue, { color: c.muted }]}>
                                        {currentCurrency.symbol}{profile?.weekly_budget}
                                    </Text>
                                </TouchableOpacity>
                            )}
                        </View>

                        {/* Currency */}
                        <TouchableOpacity
                            style={[styles.row, { borderBottomColor: c.border, borderBottomWidth: 1 }]}
                            onPress={() => setShowCurrencyPicker(true)}
                        >
                            <View style={styles.rowLeft}>
                                <View style={[styles.iconBox, { backgroundColor: TINT.green }]}>
                                    <DollarSign color="#FFF" size={20} />
                                </View>
                                <Text style={[styles.rowLabel, { color: c.text }]}>{t('preferences.currency')}</Text>
                            </View>
                            <View style={styles.rowRight}>
                                <Text style={[styles.rowValue, { color: c.muted }]}>{currentCurrency.code}</Text>
                                <ChevronRight color={c.muted} size={20} />
                            </View>
                        </TouchableOpacity>

                        {/* Language */}
                        <TouchableOpacity
                            style={[styles.row, { borderBottomColor: c.border, borderBottomWidth: 1 }]}
                            onPress={() => setShowLanguagePicker(true)}
                        >
                            <View style={styles.rowLeft}>
                                <View style={[styles.iconBox, { backgroundColor: TINT.orange }]}>
                                    <Globe color="#FFF" size={20} />
                                </View>
                                <Text style={[styles.rowLabel, { color: c.text }]}>{t('preferences.language')}</Text>
                            </View>
                            <View style={styles.rowRight}>
                                <Text style={[styles.rowValue, { color: c.muted }]}>
                                    {currentLanguage.flag} {currentLanguage.name}
                                </Text>
                                <ChevronRight color={c.muted} size={20} />
                            </View>
                        </TouchableOpacity>

                        {/* Notifications */}
                        <View style={styles.row}>
                            <View style={styles.rowLeft}>
                                <View style={[styles.iconBox, { backgroundColor: TINT.blue }]}>
                                    <Bell color="#FFF" size={20} />
                                </View>
                                <Text style={[styles.rowLabel, { color: c.text }]}>{t('preferences.weeklyReports')}</Text>
                            </View>
                            <Switch
                                value={notifications}
                                onValueChange={setNotifications}
                                trackColor={{ false: c.inputBorder, true: c.primary }}
                                thumbColor="#FFF"
                                {...(Platform.OS === 'web' && ({ activeThumbColor: '#FFF' } as any))}
                            />
                        </View>
                    </View>
                </View>

                {/* Account */}
                <View style={styles.section}>
                    <Text style={[styles.sectionTitle, { color: c.muted }]}>{t('account.title')}</Text>
                    <View>
                        <TouchableOpacity style={[styles.row, { borderBottomColor: c.border, borderBottomWidth: 1 }]} onPress={() => router.push('/privacy')}>
                            <View style={styles.rowLeft}>
                                <View style={[styles.iconBox, { backgroundColor: TINT.green }]}>
                                    <Shield color="#FFF" size={20} />
                                </View>
                                <Text style={[styles.rowLabel, { color: c.text }]}>{t('account.privacySecurity')}</Text>
                            </View>
                            <ChevronRight color={c.muted} size={20} />
                        </TouchableOpacity>

                        <TouchableOpacity style={[styles.row, { borderBottomColor: c.border, borderBottomWidth: 1 }]} onPress={handleLogout}>
                            <View style={styles.rowLeft}>
                                <View style={[styles.iconBox, { backgroundColor: TINT.red }]}>
                                    <LogOut color="#FFF" size={20} />
                                </View>
                                <Text style={[styles.rowLabel, { color: c.negative }]}>{t('account.logOut')}</Text>
                            </View>
                        </TouchableOpacity>

                        <TouchableOpacity style={styles.row} onPress={handleDeleteAccount} disabled={deleting} accessibilityRole="button">
                            <View style={styles.rowLeft}>
                                <View style={[styles.iconBox, { backgroundColor: TINT.red }]}>
                                    <Trash2 color="#FFF" size={20} />
                                </View>
                                <Text style={[styles.rowLabel, { color: c.negative }]}>{t('account.deleteAccount')}</Text>
                            </View>
                            {deleting && <ActivityIndicator color={c.negative} />}
                        </TouchableOpacity>
                    </View>
                </View>
            </ScrollView>

            {/* ===== Currency Picker Modal ===== */}
            <Modal visible={showCurrencyPicker} transparent animationType="fade" onRequestClose={() => setShowCurrencyPicker(false)}>
                <Pressable style={styles.modalOverlay} onPress={() => setShowCurrencyPicker(false)}>
                    <Pressable style={[styles.modalCard, { backgroundColor: c.card }]} onPress={() => { }}>
                        <View style={styles.modalHeader}>
                            <Text style={[styles.modalTitle, { color: c.text }]}>{t('modals.selectCurrency')}</Text>
                            <TouchableOpacity onPress={() => setShowCurrencyPicker(false)}>
                                <X color={c.muted} size={22} />
                            </TouchableOpacity>
                        </View>
                        <ScrollView style={{ maxHeight: 400 }}>
                            {CURRENCIES.map(cur => (
                                <TouchableOpacity
                                    key={cur.code}
                                    style={[
                                        styles.pickerItem,
                                        profile?.currency === cur.code && { backgroundColor: c.soft }
                                    ]}
                                    onPress={() => selectCurrency(cur.code)}
                                >
                                    <View>
                                        <Text style={[styles.pickerMain, { color: c.text }]}>{cur.symbol} — {cur.name}</Text>
                                        <Text style={[styles.pickerSub, { color: c.muted }]}>{cur.code}</Text>
                                    </View>
                                    {profile?.currency === cur.code && <Check color={c.accent} size={20} />}
                                </TouchableOpacity>
                            ))}
                        </ScrollView>
                    </Pressable>
                </Pressable>
            </Modal>

            {/* ===== Language Picker Modal ===== */}
            <Modal visible={showLanguagePicker} transparent animationType="fade" onRequestClose={() => setShowLanguagePicker(false)}>
                <Pressable style={styles.modalOverlay} onPress={() => setShowLanguagePicker(false)}>
                    <Pressable style={[styles.modalCard, { backgroundColor: c.card }]} onPress={() => { }}>
                        <View style={styles.modalHeader}>
                            <Text style={[styles.modalTitle, { color: c.text }]}>{t('modals.selectLanguage')}</Text>
                            <TouchableOpacity onPress={() => setShowLanguagePicker(false)}>
                                <X color={c.muted} size={22} />
                            </TouchableOpacity>
                        </View>
                        {LANGUAGES.map(l => (
                            <TouchableOpacity
                                key={l.code}
                                style={[
                                    styles.pickerItem,
                                    profile?.language === l.code && { backgroundColor: c.soft }
                                ]}
                                onPress={() => selectLanguage(l.code)}
                            >
                                <Text style={[styles.pickerMain, { color: c.text }]}>{l.flag}  {l.name}</Text>
                                {profile?.language === l.code && <Check color={c.accent} size={20} />}
                            </TouchableOpacity>
                        ))}
                    </Pressable>
                </Pressable>
            </Modal>
        </Screen>
    );
}

const styles = StyleSheet.create({
    scrollContent: { paddingBottom: 40 },
    profileSection: { alignItems: 'center', paddingBottom: 24 },
    avatar: {
        width: 96, height: 96, borderRadius: 48, borderWidth: 4, backgroundColor: '#5655B9',
        justifyContent: 'center', alignItems: 'center',
    },
    avatarText: { fontSize: 36, lineHeight: 48, fontFamily: FONT.semibold, color: '#FFF' },
    nameRow: { flexDirection: 'row', alignItems: 'center' },
    name: { fontFamily: FONT.semibold, fontSize: 18, lineHeight: 26, flexShrink: 1 },
    email: { fontFamily: FONT.regular, fontSize: 14, lineHeight: 20 },
    nameEditContainer: { alignSelf: 'stretch', paddingHorizontal: 24, gap: 10, marginBottom: 8 },
    nameButtons: { flexDirection: 'row', justifyContent: 'flex-end', gap: 12, marginTop: 4 },
    cancelBtn: { paddingVertical: 8, paddingHorizontal: 16 },
    saveBtn: { paddingVertical: 8, paddingHorizontal: 20, borderRadius: RADIUS.icon },
    section: { paddingHorizontal: 24, marginBottom: 32 },
    sectionTitle: { fontSize: 13, fontFamily: FONT.semibold, marginBottom: 12 },
    row: {
        flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
        paddingVertical: 12, minHeight: 64,
    },
    rowLeft: { flexDirection: 'row', alignItems: 'center', flex: 1 },
    rowRight: { flexDirection: 'row', alignItems: 'center' },
    iconBox: {
        width: 40, height: 40, borderRadius: RADIUS.icon,
        justifyContent: 'center', alignItems: 'center', marginRight: 12,
    },
    rowLabel: { flexShrink: 1, fontSize: 16, fontFamily: FONT.medium },
    rowValue: { fontFamily: FONT.regular, fontSize: 14, marginRight: 8 },
    editBudgetRow: { flexDirection: 'row', alignItems: 'center' },
    budgetInput: { width: 80, borderBottomWidth: 1, marginRight: 12, fontFamily: FONT.regular, fontSize: 16, textAlign: 'right' },

    // Modal styles
    modalOverlay: {
        flex: 1, backgroundColor: 'rgba(0,0,0,0.5)',
        justifyContent: 'center', alignItems: 'center',
    },
    modalCard: {
        width: '90%', maxWidth: 400, borderRadius: RADIUS.card, padding: 24,
        ...cardShadow,
    },
    modalHeader: {
        flexDirection: 'row', justifyContent: 'space-between',
        alignItems: 'center', marginBottom: 16,
    },
    modalTitle: { fontSize: 20, fontFamily: FONT.semibold },
    pickerItem: {
        flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
        paddingVertical: 14, paddingHorizontal: 16, borderRadius: RADIUS.card, marginBottom: 2,
    },
    pickerMain: { fontSize: 16, fontFamily: FONT.medium },
    pickerSub: { fontFamily: FONT.regular, fontSize: 13, marginTop: 2 },
});
