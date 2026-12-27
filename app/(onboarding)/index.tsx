import React, { useState } from 'react';
import {
    View, Text, TextInput, TouchableOpacity, StyleSheet,
    KeyboardAvoidingView, Platform, Alert, ScrollView, useWindowDimensions
} from 'react-native';
import { useStore } from '@/store/useStore';
import { updateProfile, insertRecurringExpense } from '@/lib/data';
import { Field } from '@/components/field';
import { Screen } from '@/components/screen';
import { Spot } from '@/components/spot';
import { FONT, RADIUS, useTheme } from '@/lib/theme';
import { useTranslation } from 'react-i18next';
import { DollarSign, PieChart, ArrowRight, Check, Plus, Receipt, Trash2 } from 'lucide-react-native';

interface MonthlyCost {
    description: string;
    amount: string;
}

export default function OnboardingScreen() {
    const [step, setStep] = useState(1);
    const [income, setIncome] = useState('');
    const [budget, setBudget] = useState('');
    const [saving, setSaving] = useState(false);
    const c = useTheme();
    const { profile, setProfile } = useStore();
    const { t } = useTranslation();

    // Monthly costs state
    const [monthlyCosts, setMonthlyCosts] = useState<MonthlyCost[]>([]);
    const [costDescription, setCostDescription] = useState('');
    const [costAmount, setCostAmount] = useState('');

    const { width: windowWidth } = useWindowDimensions();

    // Responsive horizontal padding — tighter on small screens to avoid overflow
    const horizontalPadding = windowWidth < 380 ? 16 : 24;

    const TOTAL_STEPS = 4;

    const handleNext = () => {
        if (step === 2 && !income) {
            Alert.alert(t('onboarding.incomeRequired'), t('onboarding.incomeRequiredMsg'));
            return;
        }

        if (step === 2 && income) {
            const parsedIncome = parseFloat(income);
            if (!isNaN(parsedIncome)) {
                setBudget((parsedIncome * 0.25).toFixed(0));
            }
        }

        if (step === 3 && !budget) {
            Alert.alert(t('onboarding.budgetRequired'), t('onboarding.budgetRequiredMsg'));
            return;
        }

        if (step < TOTAL_STEPS) {
            setStep(step + 1);
        } else {
            handleFinish();
        }
    };

    const addMonthlyCost = () => {
        if (!costDescription.trim()) {
            Alert.alert(t('errors.generic'), t('onboarding.needDescription'));
            return;
        }
        const parsed = parseFloat(costAmount);
        if (!costAmount || isNaN(parsed) || parsed <= 0) {
            Alert.alert(t('errors.generic'), t('onboarding.invalidAmount'));
            return;
        }
        setMonthlyCosts([...monthlyCosts, { description: costDescription.trim(), amount: costAmount }]);
        setCostDescription('');
        setCostAmount('');
    };

    const removeMonthlyCost = (index: number) => {
        setMonthlyCosts(monthlyCosts.filter((_, i) => i !== index));
    };

    const handleFinish = async () => {
        setSaving(true);
        try {
            const parsedIncome = parseFloat(income);
            const parsedBudget = parseFloat(budget);

            const updatedProfile = {
                ...profile!,
                salary: parsedIncome,
                weekly_budget: parsedBudget,
                onboarding_completed: true,
            };

            await updateProfile(updatedProfile);
            setProfile(updatedProfile);

            // Save monthly costs into recurring_expenses table
            if (monthlyCosts.length > 0 && profile?.id) {
                for (const cost of monthlyCosts) {
                    await insertRecurringExpense({
                        user_id: profile.id,
                        description: cost.description,
                        amount: parseFloat(cost.amount),
                        category: 'Home',
                    });
                }
            }

            // No router.replace here: setProfile above flips onboarding_completed,
            // and the guard in app/_layout.tsx does the redirect. Doing both fired
            // two navigations at once and left the transition half-applied.

        } catch (error: any) {
            Alert.alert(t('errors.generic'), error.message || 'Failed to save settings.');
        } finally {
            setSaving(false);
        }
    };

    const handleSkipCosts = async () => {
        await handleFinish();
    };

    return (
        <KeyboardAvoidingView
            style={[styles.container, { backgroundColor: c.header }]}
            behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        >
            <Screen title="SpendWise" onBack={step > 1 && !saving ? () => setStep(step - 1) : undefined}>
            <ScrollView
                style={{ flex: 1 }}
                contentContainerStyle={[styles.scrollContent, { paddingHorizontal: horizontalPadding }]}
                keyboardShouldPersistTaps="handled"
                showsHorizontalScrollIndicator={false}
                showsVerticalScrollIndicator={false}
            >

                {step === 1 && (
                    <View style={styles.stepContainer}>
                        <Spot><PieChart color={c.accent} size={44} /></Spot>
                        <Text style={[styles.title, { color: c.accent }]}>{t('onboarding.welcomeTitle')}</Text>
                        <Text style={[styles.subtitle, { color: c.text }]}>
                            {t('onboarding.welcomeSubtitle')}
                        </Text>
                    </View>
                )}

                {step === 2 && (
                    <View style={styles.stepContainer}>
                        <Spot><DollarSign color={c.accent} size={44} /></Spot>
                        <Text style={[styles.title, { color: c.accent }]}>{t('onboarding.incomeTitle')}</Text>
                        <Text style={[styles.subtitle, { color: c.text }]}>
                            {t('onboarding.incomeSubtitle')}
                        </Text>

                        <View style={[styles.inputContainer, { backgroundColor: c.card, borderColor: c.inputBorder, alignSelf: 'center', width: '90%' }]}>
                            <Text style={[styles.currencySymbol, { color: c.text }]}>$</Text>
                            <TextInput
                                style={[styles.largeInput, { color: c.text }]}
                                placeholder="0.00"
                                placeholderTextColor={c.muted}
                                value={income}
                                onChangeText={setIncome}
                                keyboardType="numeric"
                                autoFocus
                            />
                        </View>
                    </View>
                )}

                {step === 3 && (
                    <View style={styles.stepContainer}>
                        <Spot><Check color={c.accent} size={44} /></Spot>
                        <Text style={[styles.title, { color: c.accent }]}>{t('onboarding.budgetTitle')}</Text>
                        <Text style={[styles.subtitle, { color: c.text }]}>
                            {t('onboarding.budgetSubtitle')}
                        </Text>

                        <View style={[styles.inputContainer, { backgroundColor: c.card, borderColor: c.inputBorder, alignSelf: 'center', width: '90%' }]}>
                            <Text style={[styles.currencySymbol, { color: c.text }]}>$</Text>
                            <TextInput
                                style={[styles.largeInput, { color: c.text }]}
                                placeholder="0.00"
                                placeholderTextColor={c.muted}
                                value={budget}
                                onChangeText={setBudget}
                                keyboardType="numeric"
                                autoFocus
                            />
                        </View>
                    </View>
                )}

                {step === 4 && (
                    <View style={styles.stepContainer}>
                        <Spot><Receipt color={c.accent} size={44} /></Spot>
                        <Text style={[styles.title, { color: c.accent }]}>{t('onboarding.monthlyCostsTitle')}</Text>
                        <Text style={[styles.subtitle, { color: c.text }]}>
                            {t('onboarding.monthlyCostsSubtitle')}
                        </Text>

                        {/* Add cost form */}
                        <View style={[styles.costForm, { alignSelf: 'center', width: '90%' }]}>
                            <Field
                                placeholder={t('onboarding.costDescription')}
                                value={costDescription}
                                onChangeText={setCostDescription}
                            />
                            <View style={styles.costAmountRow}>
                                <Field
                                    style={styles.costAmountInput}
                                    placeholder={t('onboarding.costAmount')}
                                    value={costAmount}
                                    onChangeText={setCostAmount}
                                    keyboardType="numeric"
                                />
                                <TouchableOpacity
                                    style={[styles.addCostBtn, { backgroundColor: c.primary }]}
                                    onPress={addMonthlyCost}
                                >
                                    <Plus color="#FFF" size={20} />
                                    <Text style={styles.addCostBtnText}>{t('onboarding.addCost')}</Text>
                                </TouchableOpacity>
                            </View>
                        </View>

                        {/* Cost list */}
                        {monthlyCosts.length === 0 ? (
                            <Text style={[styles.noCosts, { color: c.muted }]}>
                                {t('onboarding.noCostsYet')}
                            </Text>
                        ) : (
                            <View style={[styles.costList, { alignSelf: 'center', width: '90%' }]}>
                                {monthlyCosts.map((cost, index) => (
                                    <View key={index} style={[styles.costItem, { borderBottomColor: c.border }]}>
                                        <View style={styles.costItemLeft}>
                                            <Text style={[styles.costItemDesc, { color: c.text }]}>{cost.description}</Text>
                                            <Text style={[styles.costItemAmount, { color: c.accent }]}>${cost.amount}</Text>
                                        </View>
                                        <TouchableOpacity onPress={() => removeMonthlyCost(index)} style={styles.deleteCostBtn}>
                                            <Trash2 color={c.negative} size={18} />
                                        </TouchableOpacity>
                                    </View>
                                ))}
                            </View>
                        )}
                    </View>
                )}

            </ScrollView>

            <View style={[styles.footer, { paddingHorizontal: horizontalPadding }]}>
                <View style={styles.progressContainer}>
                    {[1, 2, 3, 4].map((val) => (
                        <View
                            key={val}
                            style={[
                                styles.progressDot,
                                { backgroundColor: val <= step ? c.accent : c.border }
                            ]}
                        />
                    ))}
                </View>

                {step === 4 ? (
                    <View style={styles.step4Buttons}>
                        <TouchableOpacity
                            style={[styles.button, { backgroundColor: c.primary, opacity: saving ? 0.7 : 1 }]}
                            onPress={handleNext}
                            disabled={saving}
                        >
                            <Text style={styles.buttonText}>
                                {monthlyCosts.length > 0 ? t('onboarding.saveCosts') : t('onboarding.getStarted')}
                            </Text>
                        </TouchableOpacity>
                        <TouchableOpacity onPress={handleSkipCosts} style={styles.skipButton}>
                            <Text style={[styles.skipText, { color: c.muted }]}>
                                {t('onboarding.skip')}
                            </Text>
                        </TouchableOpacity>
                    </View>
                ) : (
                    <TouchableOpacity
                        style={[styles.button, { backgroundColor: c.primary, opacity: saving ? 0.7 : 1 }]}
                        onPress={handleNext}
                        disabled={saving}
                    >
                        <Text style={styles.buttonText}>{t('onboarding.next')}</Text>
                        <ArrowRight color="#FFF" size={20} style={{ marginLeft: 8 }} />
                    </TouchableOpacity>
                )}
            </View>
            </Screen>
        </KeyboardAvoidingView>
    );
}

const styles = StyleSheet.create({
    container: {
        flex: 1,
        overflow: 'hidden' as const,
    },
    scrollContent: {
        flexGrow: 1,
        paddingVertical: 24,
        justifyContent: 'center',
        alignItems: 'center',
    },
    stepContainer: {
        alignItems: 'center',
        alignSelf: 'stretch',
        gap: 16,
    },
    title: {
        fontSize: 24,
        lineHeight: 32,
        fontFamily: FONT.semibold,
        textAlign: 'center',
    },
    subtitle: {
        fontFamily: FONT.regular, fontSize: 16,
        textAlign: 'center',
        lineHeight: 24,
        marginBottom: 12,
        paddingHorizontal: 8,
    },
    inputContainer: {
        flexDirection: 'row',
        alignItems: 'center',
        alignSelf: 'center',
        width: '90%',
        height: 72,
        borderWidth: 1,
        borderRadius: RADIUS.card,
        paddingHorizontal: 24,
    },
    currencySymbol: {
        fontSize: 32,
        fontFamily: FONT.semibold,
        marginRight: 12,
    },
    largeInput: {
        flex: 1,
        fontSize: 32,
        minWidth: 0,
        fontFamily: FONT.semibold,
        height: '100%',
        ...(Platform.OS === 'web' && ({ outlineStyle: 'none' } as any)),
    },
    // Monthly costs styles
    costForm: {
        gap: 12,
        marginBottom: 16,
    },
    costAmountRow: {
        flexDirection: 'row',
        gap: 10,
    },
    costAmountInput: {
        flex: 1,
    },
    addCostBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        paddingHorizontal: 16,
        borderRadius: RADIUS.card,
        gap: 6,
    },
    addCostBtnText: {
        color: '#FFF',
        fontSize: 14,
        fontFamily: FONT.semibold,
    },
    noCosts: {
        textAlign: 'center',
        fontFamily: FONT.regular, fontSize: 15,
        marginTop: 8,
    },
    costList: {
        gap: 8,
        marginTop: 8,
    },
    costItem: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingVertical: 14,
        borderBottomWidth: 1,
    },
    costItemLeft: {
        flex: 1,
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        marginRight: 12,
    },
    costItemDesc: {
        fontSize: 16,
        fontFamily: FONT.medium,
    },
    costItemAmount: {
        fontSize: 16,
        fontFamily: FONT.semibold,
    },
    deleteCostBtn: {
        padding: 6,
    },
    footer: {
        paddingVertical: 24,
        gap: 24,
        paddingBottom: Platform.OS === 'ios' ? 40 : 24,
    },
    progressContainer: {
        flexDirection: 'row',
        justifyContent: 'center',
        gap: 8,
    },
    progressDot: {
        width: 24,
        height: 6,
        borderRadius: RADIUS.icon,
    },
    button: {
        flexDirection: 'row',
        height: 52,
        borderRadius: RADIUS.card,
        justifyContent: 'center',
        alignItems: 'center',
    },
    buttonText: {
        color: '#FFFFFF',
        fontSize: 16,
        fontFamily: FONT.semibold,
    },
    step4Buttons: {
        gap: 12,
    },
    skipButton: {
        alignItems: 'center',
        paddingVertical: 12,
    },
    skipText: {
        fontSize: 16,
        fontFamily: FONT.medium,
    },
});
