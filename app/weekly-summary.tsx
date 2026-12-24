import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, ActivityIndicator, Alert, Platform } from 'react-native';
import { useRouter } from 'expo-router';
import { supabase } from '@/lib/supabase';
import { useStore } from '@/store/useStore';
import { Screen } from '@/components/screen';
import { Spot } from '@/components/spot';
import { FONT, RADIUS, cardShadow, useTheme } from '@/lib/theme';
import { checkIsOnline } from '@/lib/connectivity';
import { toLocalDateStr, startOfWeek } from '@/lib/dates';
import { formatMoney, formatDay } from '@/lib/format';
import { useTranslation } from 'react-i18next';
import { Sparkles, TrendingUp, TrendingDown, Clock } from 'lucide-react-native';

type Week = 'this' | 'last';

// [Monday, today] for the current week, [Monday, Sunday] for the previous one.
// Same helpers as Home and Expenses, so the totals agree.
const weekRange = (week: Week): [string, string] => {
    const monday = startOfWeek();
    if (week === 'this') return [toLocalDateStr(monday), toLocalDateStr()];
    const day = (offset: number) =>
        toLocalDateStr(new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + offset));
    return [day(-7), day(-1)];
};

const showAlert = (title: string, message: string) => {
    if (Platform.OS === 'web') window.alert(`${title}\n\n${message}`);
    else Alert.alert(title, message);
};

export default function WeeklySummaryScreen() {
    const { profile } = useStore();
    const c = useTheme();
    const router = useRouter();

    const { t } = useTranslation();
    const [week, setWeek] = useState<Week>('this');
    // One slot per week, so a slow answer for one never lands under the other.
    const [reports, setReports] = useState<Partial<Record<Week, any>>>({});
    const [loading, setLoading] = useState(true);
    const [generating, setGenerating] = useState<Week | null>(null);
    const report = reports[week];

    const userId = profile?.id;
    useEffect(() => {
        if (!userId) return;
        let cancelled = false;
        const latest = async (w: Week) => {
            const { data, error } = await supabase
                .from('weekly_reports')
                .select('*')
                .eq('user_id', userId)
                .eq('week_start', weekRange(w)[0])
                .order('created_at', { ascending: false })
                .limit(1)
                .maybeSingle();
            if (error) throw error;
            return data;
        };
        (async () => {
            try {
                const [current, last] = await Promise.all([latest('this'), latest('last')]);
                if (!cancelled) setReports({ this: current, last });
            } catch (err) {
                console.warn('Error fetching report', err);
                if (!cancelled) showAlert(t('common.error'), t('summary.loadFailed'));
            } finally {
                if (!cancelled) setLoading(false);
            }
        })();
        return () => { cancelled = true; };
    }, [userId, t]);

    const generate = async () => {
        const target = week;
        setGenerating(target);
        try {
            if (!(await checkIsOnline())) {
                showAlert(t('common.error'), t('summary.offline'));
                return;
            }
            const [week_start, week_end] = weekRange(target);
            const { data, error } = await supabase.functions.invoke('weekly-summary', { body: { week_start, week_end } });
            if (error) {
                // On a non-2xx answer supabase-js puts the Response in `context`.
                const body = await error.context?.json?.().catch(() => null);
                if (body?.error !== 'no_expenses') console.warn('weekly-summary failed', error, body);
                showAlert(t('common.error'), t(body?.error === 'no_expenses' ? 'summary.noExpenses' : 'summary.failed'));
                return;
            }
            setReports(cur => ({ ...cur, [target]: data.report }));
        } catch (err) {
            console.warn('weekly-summary failed', err);
            showAlert(t('common.error'), t('summary.failed'));
        } finally {
            setGenerating(null);
        }
    };

    const formatCurrency = (amount: number) => formatMoney(amount, profile?.currency || 'USD');

    const currentBudget = profile?.weekly_budget || 0;
    const totalSpent = report ? Number(report.total_spent) : 0;
    const isOverBudget = currentBudget > 0 && totalSpent > currentBudget;

    const generateButton = (
        <TouchableOpacity
            style={[styles.button, styles.generateButton, { backgroundColor: c.primary, opacity: generating ? 0.6 : 1 }]}
            onPress={generate}
            disabled={generating !== null}
            accessibilityRole="button"
        >
            <Sparkles color="#FFF" size={18} />
            <Text style={[styles.buttonText, { color: '#FFF' }]}>
                {t(report ? 'summary.regenerate' : 'summary.generate')}
            </Text>
        </TouchableOpacity>
    );

    return (
        <Screen title={t('summary.title')} onBack={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)'))}>

            <ScrollView contentContainerStyle={styles.scrollContent}>
                <View style={[styles.weekTabs, { backgroundColor: c.soft }]}>
                    {(['this', 'last'] as const).map(w => (
                        <TouchableOpacity
                            key={w}
                            style={[styles.weekTab, week === w && { backgroundColor: c.primary }]}
                            onPress={() => setWeek(w)}
                            accessibilityRole="tab"
                            aria-selected={week === w}
                        >
                            <Text style={[styles.weekTabText, { color: week === w ? '#FFF' : c.muted }]}>
                                {t(w === 'this' ? 'summary.thisWeek' : 'summary.lastWeek')}
                            </Text>
                        </TouchableOpacity>
                    ))}
                </View>

                {loading || generating === week ? (
                    <View style={styles.centerBox}>
                        <ActivityIndicator size="large" color={c.accent} />
                        <Text style={[styles.loadingText, { color: c.muted }]}>
                            {generating === week ? t('summary.generating') : ''}
                        </Text>
                    </View>
                ) : !report ? (
                    <View style={styles.emptyState}>
                        <Spot><Clock color={c.accent} size={44} /></Spot>
                        <Text style={[styles.emptyTitle, { color: c.text }]}>
                            {t('summary.emptyTitle')}
                        </Text>
                        <Text style={[styles.emptySubtitle, { color: c.muted }]}>
                            {t('summary.emptySubtitle')}
                        </Text>
                        {generateButton}
                    </View>
                ) : (
                    <>
                        <View style={[styles.summaryCard, { backgroundColor: c.card }]}>
                            <View style={styles.cardHeader}>
                                <View style={[styles.iconBox, { backgroundColor: c.primary }]}>
                                    <Sparkles color="#FFF" size={20} />
                                </View>
                                <Text style={[styles.cardTitle, { color: c.text }]}>
                                    {t('summary.cardTitle')}
                                </Text>
                            </View>

                            <Text style={[styles.summaryText, { color: c.text }]}>
                                {report.summary_text}
                            </Text>

                            <Text style={[styles.dateRange, { color: c.muted }]}>
                                {t('summary.range', { start: formatDay(report.week_start), end: formatDay(report.week_end) })}
                            </Text>
                        </View>

                        <View style={styles.metricsRow}>
                            <View style={[styles.metricCard, { backgroundColor: c.card }]}>
                                <View style={styles.metricHeader}>
                                    <Text style={[styles.metricLabel, { color: c.muted }]}>{t('summary.totalSpent')}</Text>
                                    {isOverBudget ? (
                                        <TrendingUp color={c.negative} size={20} />
                                    ) : (
                                        <TrendingDown color={c.positive} size={20} />
                                    )}
                                </View>
                                <Text style={[styles.metricValue, { color: isOverBudget ? c.negative : c.text }]}>
                                    {formatCurrency(totalSpent)}
                                </Text>
                            </View>

                            <View style={[styles.metricCard, { backgroundColor: c.card }]}>
                                <Text style={[styles.metricLabel, { color: c.muted }]}>{t('summary.weeklyBudget')}</Text>
                                <Text style={[styles.metricValue, { color: c.text }]}>
                                    {formatCurrency(currentBudget)}
                                </Text>
                            </View>
                        </View>

                        {generateButton}

                        <TouchableOpacity
                            style={[styles.button, { backgroundColor: c.soft }]}
                            onPress={() => router.push('/(tabs)/expenses')}
                        >
                            <Text style={[styles.buttonText, { color: c.accent }]}>
                                {t('summary.seeHistory')}
                            </Text>
                        </TouchableOpacity>
                    </>
                )}
            </ScrollView>
        </Screen>
    );
}

const styles = StyleSheet.create({
    scrollContent: {
        padding: 24,
    },
    weekTabs: {
        flexDirection: 'row',
        borderRadius: RADIUS.card,
        padding: 4,
        marginBottom: 24,
    },
    weekTab: {
        flex: 1,
        height: 40,
        borderRadius: RADIUS.icon,
        justifyContent: 'center',
        alignItems: 'center',
    },
    weekTabText: {
        fontSize: 14,
        fontFamily: FONT.semibold,
    },
    generateButton: {
        flexDirection: 'row',
        alignSelf: 'stretch',
        gap: 8,
        marginBottom: 12,
    },
    centerBox: {
        alignItems: 'center',
        justifyContent: 'center',
        marginTop: 60,
    },
    loadingText: {
        marginTop: 16,
        fontFamily: FONT.regular, fontSize: 16,
    },
    emptyState: {
        alignItems: 'center',
        justifyContent: 'center',
        paddingVertical: 32, gap: 4,
    },
    emptyTitle: {
        fontSize: 24,
        fontFamily: FONT.semibold,
        marginBottom: 8,
    },
    emptySubtitle: {
        fontFamily: FONT.regular, fontSize: 16,
        textAlign: 'center',
        lineHeight: 24,
        maxWidth: '80%',
        marginBottom: 24,
    },
    summaryCard: {
        padding: 24,
        borderRadius: RADIUS.card,
        marginBottom: 24,
        ...cardShadow,
    },
    cardHeader: {
        flexDirection: 'row',
        alignItems: 'center',
        marginBottom: 16,
    },
    iconBox: {
        width: 40,
        height: 40,
        borderRadius: RADIUS.icon,
        justifyContent: 'center',
        alignItems: 'center',
        marginRight: 12,
    },
    cardTitle: {
        fontSize: 18,
        fontFamily: FONT.semibold,
    },
    summaryText: {
        fontFamily: FONT.regular, fontSize: 16,
        lineHeight: 26,
        marginBottom: 24,
    },
    dateRange: {
        fontFamily: FONT.regular, fontSize: 14,
    },
    metricsRow: {
        gap: 12,
        marginBottom: 24,
    },
    metricCard: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        justifyContent: 'space-between',
        alignItems: 'center',
        columnGap: 12,
        paddingVertical: 16,
        paddingHorizontal: 20,
        borderRadius: RADIUS.card,
        ...cardShadow,
    },
    metricHeader: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
    },
    metricLabel: {
        fontSize: 14,
        fontFamily: FONT.medium,
    },
    metricValue: {
        fontSize: 18,
        fontFamily: FONT.semibold,
    },
    button: {
        height: 56,
        borderRadius: RADIUS.card,
        justifyContent: 'center',
        alignItems: 'center',
    },
    buttonText: {
        fontSize: 16,
        fontFamily: FONT.semibold,
    },
});
