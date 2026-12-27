import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
    View, Text, StyleSheet, ScrollView, TouchableOpacity, ActivityIndicator,
    Modal, Pressable, Alert, Platform, KeyboardAvoidingView,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import {
    Briefcase, ChevronLeft, ChevronRight, FolderKanban, Plus, Users, Wallet, X,
} from 'lucide-react-native';
import { useStore } from '@/store/useStore';
import {
    fetchExpenses, fetchIncomes, fetchRecurringExpenses, insertIncome, updateIncome, deleteIncome,
    getCachedExpenses, getCachedIncomes, getCachedRecurringExpenses,
} from '@/lib/data';
import { incomesInMonth, monthBalance, monthRange, type Income } from '@/lib/balance';
import { toLocalDateStr } from '@/lib/dates';
import { appLocale, formatMoney } from '@/lib/format';
import * as haptics from '@/lib/haptics';
import { Field } from '@/components/field';
import { HeroCard } from '@/components/hero-card';
import { Screen } from '@/components/screen';
import { FONT, HERO, RADIUS, useTheme } from '@/lib/theme';

const CATEGORIES = ['Salary', 'Project', 'Client', 'Other'];
const ICONS: Record<string, typeof Wallet> = { Salary: Briefcase, Project: FolderKanban, Client: Users };

const showAlert = (title: string, message: string) => {
    if (Platform.OS === 'web') window.alert(`${title}\n\n${message}`);
    else Alert.alert(title, message);
};

const thisMonth = () => new Date(new Date().getFullYear(), new Date().getMonth(), 1);
const monthName = (d: Date) => d.toLocaleDateString(appLocale(), { month: 'long', year: 'numeric' });

export default function BalanceScreen() {
    const { profile } = useStore();
    const router = useRouter();
    const { t } = useTranslation();
    const c = useTheme();

    const [month, setMonth] = useState(thisMonth);
    const [data, setData] = useState<{ incomes: Income[]; expenses: any[]; recurring: any[] } | null>(null);

    // Form. `editing` is null while adding.
    const [showForm, setShowForm] = useState(false);
    const [editing, setEditing] = useState<Income | null>(null);
    const [amount, setAmount] = useState('');
    const [description, setDescription] = useState('');
    const [category, setCategory] = useState('Salary');
    const [monthly, setMonthly] = useState(true);
    const [saving, setSaving] = useState(false);

    const userId = profile?.id;
    useEffect(() => {
        if (!userId) return;
        let cancelled = false;
        (async () => {
            try {
                // Cache first so the screen opens with numbers; the network then replaces them.
                const [cachedIncomes, cachedExpenses, cachedRecurring] = await Promise.all([
                    getCachedIncomes(userId), getCachedExpenses(userId), getCachedRecurringExpenses(userId),
                ]);
                if (!cancelled && cachedExpenses.length) {
                    setData({ incomes: cachedIncomes, expenses: cachedExpenses, recurring: cachedRecurring });
                }
                const [incomes, expenses, recurring] = await Promise.all([
                    fetchIncomes(userId), fetchExpenses(userId), fetchRecurringExpenses(userId),
                ]);
                if (!cancelled) setData({ incomes, expenses, recurring });
            } catch (err) {
                console.warn('Error loading balance', err);
                if (cancelled) return;
                setData(cur => cur ?? { incomes: [], expenses: [], recurring: [] });
                showAlert(t('common.error'), t('balance.loadFailed'));
            }
        })();
        return () => { cancelled = true; };
    }, [userId, t]);

    const reloadIncomes = useCallback(async () => {
        if (!userId) return;
        const incomes = await fetchIncomes(userId);
        setData(cur => cur && { ...cur, incomes });
    }, [userId]);

    const [monthStart, monthEnd] = monthRange(month);
    const isCurrent = monthStart === monthRange(new Date())[0];
    const summary = useMemo(
        () => data && monthBalance(data.incomes, data.expenses, data.recurring, month),
        [data, month],
    );
    const incomes = useMemo(() => (data ? incomesInMonth(data.incomes, month) : []), [data, month]);

    const formatCurrency = (n: number) => formatMoney(n, profile?.currency || 'USD');
    const label = (cat: string) => t(`balance.categories.${cat.toLowerCase()}`, { defaultValue: cat });

    // Budget and balance answer different questions, but they can contradict each other.
    const monthlyBudget = (Number(profile?.weekly_budget) || 0) * Number(monthEnd.slice(8)) / 7;
    const budgetTooHigh = isCurrent && !!summary && summary.income > 0 && monthlyBudget > summary.income;

    const changeMonth = (step: number) => {
        haptics.select();
        setMonth(cur => new Date(cur.getFullYear(), cur.getMonth() + step, 1));
    };

    const openAdd = () => {
        // The first income starts from the salary given during onboarding.
        const salary = data?.incomes.length === 0 ? Number(profile?.salary) || 0 : 0;
        setEditing(null);
        setAmount(salary > 0 ? String(salary) : '');
        setDescription('');
        setCategory('Salary');
        setMonthly(true);
        setShowForm(true);
    };

    const openEdit = (income: Income) => {
        haptics.tap();
        setEditing(income);
        setAmount(String(income.amount));
        setDescription(income.description || '');
        setCategory(income.category);
        setMonthly(!!income.is_recurring);
        setShowForm(true);
    };

    // Runs a write, then refreshes and closes the form. Keeps it open on failure.
    const commit = async (write: () => Promise<void>) => {
        setSaving(true);
        try {
            await write();
            await reloadIncomes();
            setShowForm(false);
        } catch (err) {
            console.warn('Income write failed', err);
            showAlert(t('common.error'), t('balance.saveFailed'));
        } finally {
            setSaving(false);
        }
    };

    // A recurring income that already counted in earlier months.
    const hasHistory = !!editing?.is_recurring && editing.date < monthStart;
    const dayBeforeMonth = toLocalDateStr(new Date(month.getFullYear(), month.getMonth(), 0));

    const save = () => {
        const value = Number(amount);
        if (!(value > 0)) {
            showAlert(t('common.error'), t('errors.invalidAmount'));
            return;
        }
        const fields = { amount: value, description: description.trim(), category };
        commit(async () => {
            if (!editing) {
                await insertIncome({
                    ...fields, user_id: userId, is_recurring: monthly, end_date: null,
                    date: isCurrent && !monthly ? toLocalDateStr() : monthStart,
                });
            } else if (hasHistory) {
                // A raise must not rewrite the past: the new version starts this
                // month and the old one ends the day before. Inserted first, so a
                // failure in between can never lose the income.
                await insertIncome({
                    ...fields, user_id: userId, is_recurring: true,
                    date: monthStart, end_date: editing.end_date ?? null,
                });
                await updateIncome(editing.id, { end_date: dayBeforeMonth });
            } else {
                await updateIncome(editing.id, fields);
            }
            haptics.success();
        });
    };

    const stop = () => commit(async () => {
        await updateIncome(editing!.id, { end_date: monthEnd });
        haptics.warn();
    });

    const remove = () => {
        const title = t('balance.deleteTitle');
        const message = t(editing!.is_recurring ? 'balance.deleteMonthly' : 'balance.deleteOnce');
        const run = () => commit(async () => { await deleteIncome(editing!.id); haptics.warn(); });
        if (Platform.OS === 'web') {
            if (window.confirm(`${title}\n${message}`)) run();
        } else {
            Alert.alert(title, message, [
                { text: t('common.cancel'), style: 'cancel' },
                { text: t('common.delete'), style: 'destructive', onPress: run },
            ]);
        }
    };

    const chip = (selected: boolean) => [
        styles.chip, { backgroundColor: selected ? c.primary : c.card, borderColor: selected ? c.primary : c.inputBorder },
    ];
    const chipText = (selected: boolean) => [styles.chipText, { color: selected ? '#FFF' : c.text }];

    const row = (name: string, value: string) => (
        <View style={styles.line}>
            <Text style={styles.lineLabel}>{name}</Text>
            <Text style={styles.lineValue}>{value}</Text>
        </View>
    );

    return (
        <Screen title={t('balance.title')} onBack={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)'))}>

            <ScrollView contentContainerStyle={styles.scrollContent}>
                <View style={styles.monthRow}>
                    <TouchableOpacity
                        style={styles.monthButton} onPress={() => changeMonth(-1)}
                        accessibilityRole="button" accessibilityLabel={t('balance.prevMonth')}
                    >
                        <ChevronLeft color={c.text} size={24} />
                    </TouchableOpacity>
                    <Text style={[styles.monthText, { color: c.text }]}>{monthName(month)}</Text>
                    <TouchableOpacity
                        style={[styles.monthButton, { opacity: isCurrent ? 0.3 : 1 }]}
                        onPress={() => changeMonth(1)} disabled={isCurrent}
                        accessibilityRole="button" accessibilityLabel={t('balance.nextMonth')}
                    >
                        <ChevronRight color={c.text} size={24} />
                    </TouchableOpacity>
                </View>

                {!summary ? (
                    <ActivityIndicator size="large" color={c.accent} style={{ marginTop: 60 }} />
                ) : (
                    <>
                        <HeroCard>
                            {summary.income > 0 ? (
                                <>
                                    <Text style={[styles.status, { color: summary.balance >= 0 ? HERO.positive : HERO.negative }]}>
                                        {t(`balance.${summary.balance >= 0 ? 'positive' : 'negative'}${isCurrent ? 'SoFar' : ''}`)}
                                    </Text>
                                    <Text
                                        style={[styles.total, { color: summary.balance >= 0 ? HERO.positive : HERO.negative }]}
                                        numberOfLines={1} adjustsFontSizeToFit
                                    >
                                        {summary.balance >= 0 ? '+' : '-'}{formatCurrency(Math.abs(summary.balance))}
                                    </Text>
                                </>
                            ) : (
                                <>
                                    <Text style={styles.emptyTitle}>{t('balance.noIncomeTitle')}</Text>
                                    <Text style={[styles.hint, { color: HERO.muted }]}>{t('balance.noIncomeHint')}</Text>
                                </>
                            )}
                            <View style={styles.lines}>
                                {row(t('balance.income'), formatCurrency(summary.income))}
                                {row(t('balance.spent'), `-${formatCurrency(summary.spent)}`)}
                                {summary.upcoming > 0 && row(t('balance.upcoming'), `-${formatCurrency(summary.upcoming)}`)}
                            </View>
                        </HeroCard>

                        {budgetTooHigh && (
                            <View style={[styles.warning, { backgroundColor: c.isDark ? '#3B2F12' : '#FFF3DC' }]}>
                                <Text style={[styles.warningText, { color: c.isDark ? '#FFD07A' : '#8A4B08' }]}>
                                    {t('balance.budgetWarning', { budget: formatCurrency(monthlyBudget) })}
                                </Text>
                            </View>
                        )}

                        <TouchableOpacity
                            style={[styles.button, { backgroundColor: c.primary }]}
                            onPress={openAdd} accessibilityRole="button"
                        >
                            <Plus color="#FFF" size={18} />
                            <Text style={styles.buttonText}>{t('balance.add')}</Text>
                        </TouchableOpacity>

                        {incomes.length > 0 && (
                            <Text style={[styles.sectionTitle, { color: c.muted }]}>{t('balance.incomes')}</Text>
                        )}
                        {incomes.map(income => {
                            const Icon = ICONS[income.category] ?? Wallet;
                            const detail = [
                                income.description ? label(income.category) : null,
                                t(income.is_recurring ? 'balance.monthly' : 'balance.once'),
                                income.end_date
                                    ? t('balance.until', { month: monthName(new Date(`${income.end_date}T12:00:00`)) }) : null,
                            ].filter(Boolean).join(' · ');
                            return (
                                <TouchableOpacity
                                    key={income.id}
                                    style={[styles.item, { borderBottomColor: c.border }]}
                                    onPress={() => openEdit(income)} activeOpacity={0.7} accessibilityRole="button"
                                >
                                    <View style={[styles.iconBox, { backgroundColor: c.primary }]}>
                                        <Icon color="#FFF" size={20} />
                                    </View>
                                    <View style={{ flex: 1 }}>
                                        <Text style={[styles.itemTitle, { color: c.text }]} numberOfLines={1}>
                                            {income.description || label(income.category)}
                                        </Text>
                                        <Text style={[styles.itemDetail, { color: c.muted }]}>{detail}</Text>
                                    </View>
                                    <Text style={[styles.itemAmount, { color: c.positive }]}>
                                        +{formatCurrency(Number(income.amount))}
                                    </Text>
                                </TouchableOpacity>
                            );
                        })}
                    </>
                )}
            </ScrollView>

            <Modal visible={showForm} transparent animationType="slide" onRequestClose={() => setShowForm(false)}>
                <Pressable style={styles.overlay} onPress={() => setShowForm(false)}>
                    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
                        <Pressable style={[styles.sheet, { backgroundColor: c.card }]} onPress={() => {}}>
                            <View style={styles.sheetHeader}>
                                <Text style={[styles.sheetTitle, { color: c.text }]}>
                                    {t(editing ? 'balance.editTitle' : 'balance.addTitle')}
                                </Text>
                                <TouchableOpacity hitSlop={12} onPress={() => setShowForm(false)} accessibilityLabel={t('common.cancel')}>
                                    <X color={c.muted} size={22} />
                                </TouchableOpacity>
                            </View>

                            <Text style={[styles.fieldLabel, { color: c.muted }]}>{t('common.amount')}</Text>
                            <Field
                                placeholder="0.00"
                                accessibilityLabel={t('common.amount')}
                                value={amount} keyboardType="decimal-pad" autoFocus={!editing}
                                onChangeText={text => {
                                    const clean = text.replace(/[^0-9.]/g, '');
                                    if (clean.split('.').length <= 2) setAmount(clean);
                                }}
                            />

                            <Text style={[styles.fieldLabel, { color: c.muted }]}>{t('common.category')}</Text>
                            <View style={styles.chips}>
                                {CATEGORIES.map(cat => (
                                    <TouchableOpacity
                                        key={cat} style={chip(category === cat)}
                                        accessibilityRole="radio" aria-checked={category === cat}
                                        onPress={() => {
                                            setCategory(cat);
                                            // Salaries usually repeat and the rest usually don't; adjustable below.
                                            if (!editing) setMonthly(cat === 'Salary');
                                        }}
                                    >
                                        <Text style={chipText(category === cat)}>{label(cat)}</Text>
                                    </TouchableOpacity>
                                ))}
                            </View>

                            {!editing && (
                                <View style={[styles.chips, { marginTop: 12 }]}>
                                    {[true, false].map(value => (
                                        <TouchableOpacity
                                            key={String(value)} style={[chip(monthly === value), { flex: 1 }]}
                                            onPress={() => setMonthly(value)}
                                            accessibilityRole="radio" aria-checked={monthly === value}
                                        >
                                            <Text style={chipText(monthly === value)}>
                                                {t(value ? 'balance.monthly' : 'balance.once')}
                                            </Text>
                                        </TouchableOpacity>
                                    ))}
                                </View>
                            )}

                            <Text style={[styles.fieldLabel, { color: c.muted }]}>{t('balance.descriptionOptional')}</Text>
                            <Field
                                placeholder={t('balance.descriptionPlaceholder')}
                                accessibilityLabel={t('balance.descriptionOptional')}
                                value={description} onChangeText={setDescription}
                            />

                            {hasHistory && (
                                <Text style={[styles.hint, { color: c.muted, marginTop: 12 }]}>
                                    {t('balance.changeFrom', { month: monthName(month) })}
                                </Text>
                            )}

                            <TouchableOpacity
                                style={[styles.button, styles.saveButton, { backgroundColor: c.primary, opacity: saving ? 0.7 : 1 }]}
                                onPress={save} disabled={saving} accessibilityRole="button"
                            >
                                {saving ? <ActivityIndicator color="#FFF" /> : <Text style={styles.buttonText}>{t('common.save')}</Text>}
                            </TouchableOpacity>

                            {editing && (
                                <View style={styles.sheetActions}>
                                    {!!editing.is_recurring && !editing.end_date && (
                                        <TouchableOpacity style={styles.textButton} onPress={stop} disabled={saving} accessibilityRole="button">
                                            <Text style={[styles.textButtonLabel, { color: c.text }]}>
                                                {t('balance.stop', { month: monthName(month) })}
                                            </Text>
                                        </TouchableOpacity>
                                    )}
                                    <TouchableOpacity style={styles.textButton} onPress={remove} disabled={saving} accessibilityRole="button">
                                        <Text style={[styles.textButtonLabel, { color: c.negative }]}>{t('common.delete')}</Text>
                                    </TouchableOpacity>
                                </View>
                            )}
                        </Pressable>
                    </KeyboardAvoidingView>
                </Pressable>
            </Modal>
        </Screen>
    );
}

const styles = StyleSheet.create({
    scrollContent: { padding: 24, paddingBottom: 48 },

    monthRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 },
    monthButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
    monthText: { fontSize: 17, fontFamily: FONT.semibold },

    status: { fontFamily: FONT.medium, fontSize: 14, lineHeight: 20 },
    total: { fontFamily: FONT.semibold, fontSize: 30, lineHeight: 40, marginTop: 16 },
    emptyTitle: { fontFamily: FONT.semibold, fontSize: 18, lineHeight: 26, marginBottom: 6, marginRight: 72, color: HERO.text },
    hint: { fontFamily: FONT.regular, fontSize: 14, lineHeight: 20 },
    lines: { borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.2)', marginTop: 16, paddingTop: 16, gap: 10 },
    line: { flexDirection: 'row', justifyContent: 'space-between', gap: 12 },
    lineLabel: { flexShrink: 1, fontFamily: FONT.regular, fontSize: 14, color: HERO.muted },
    lineValue: { fontFamily: FONT.semibold, fontSize: 14, color: HERO.text },

    warning: { padding: 16, borderRadius: RADIUS.card, marginBottom: 16 },
    warningText: { fontFamily: FONT.regular, fontSize: 14, lineHeight: 20 },

    button: { height: 52, borderRadius: RADIUS.card, flexDirection: 'row', gap: 8, justifyContent: 'center', alignItems: 'center' },
    buttonText: { color: '#FFF', fontSize: 16, fontFamily: FONT.semibold },

    sectionTitle: { fontSize: 13, fontFamily: FONT.semibold, marginTop: 28, marginBottom: 10 },
    item: { flexDirection: 'row', alignItems: 'center', paddingVertical: 14, borderBottomWidth: 1 },
    iconBox: { width: 40, height: 40, borderRadius: RADIUS.icon, justifyContent: 'center', alignItems: 'center', marginRight: 12 },
    itemTitle: { fontSize: 15, fontFamily: FONT.semibold, marginBottom: 2 },
    itemDetail: { fontFamily: FONT.regular, fontSize: 13 },
    itemAmount: { fontSize: 16, fontFamily: FONT.semibold, marginLeft: 8 },

    overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
    sheet: { borderTopLeftRadius: RADIUS.sheet, borderTopRightRadius: RADIUS.sheet, padding: 24, paddingBottom: Platform.OS === 'ios' ? 40 : 24 },
    sheetHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
    sheetTitle: { fontSize: 20, fontFamily: FONT.semibold },
    fieldLabel: { fontSize: 12, fontFamily: FONT.semibold, marginTop: 16, marginBottom: 6 },
    chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    chip: { height: 44, paddingHorizontal: 16, borderRadius: RADIUS.card, borderWidth: 1, justifyContent: 'center', alignItems: 'center' },
    chipText: { fontSize: 14, fontFamily: FONT.semibold },
    saveButton: { marginTop: 20 },
    sheetActions: { marginTop: 8 },
    textButton: { height: 44, justifyContent: 'center', alignItems: 'center' },
    textButtonLabel: { fontSize: 15, fontFamily: FONT.semibold },
});
