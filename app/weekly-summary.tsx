import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, ActivityIndicator, Alert, Platform } from 'react-native';
import { useRouter } from 'expo-router';
import { supabase } from '@/lib/supabase';
import { useStore } from '@/store/useStore';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { checkIsOnline } from '@/lib/connectivity';
import { toLocalDateStr, startOfWeek } from '@/lib/dates';
import { formatMoney, formatDay } from '@/lib/format';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, Sparkles, TrendingUp, TrendingDown, Clock } from 'lucide-react-native';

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
    const colorScheme = useColorScheme();
    const router = useRouter();

    const { t } = useTranslation();
    const [week, setWeek] = useState<Week>('this');
    // One slot per week, so a slow answer for one never lands under the other.
    const [reports, setReports] = useState<Partial<Record<Week, any>>>({});
    const [loading, setLoading] = useState(true);
    const [generating, setGenerating] = useState<Week | null>(null);
    const report = reports[week];

    const isDark = colorScheme === 'dark';
    const bgColor = isDark ? '#121212' : '#F9FAFB';
    const cardBg = isDark ? '#1E1E1E' : '#FFFFFF';
    const textColor = isDark ? '#FFFFFF' : '#111827';
    const secondaryText = isDark ? '#9CA3AF' : '#6B7280';
    const primaryColor = '#4F46E5';
    const borderColor = isDark ? '#333333' : '#E0E0E0';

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
            style={[styles.button, styles.generateButton, { backgroundColor: primaryColor, opacity: generating ? 0.6 : 1 }]}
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
        <View style={[styles.container, { backgroundColor: bgColor }]}>
            <View style={[styles.header, { backgroundColor: cardBg, borderBottomColor: borderColor }]}>
                <TouchableOpacity style={styles.backButton} onPress={() => router.back()}>
                    <ArrowLeft color={textColor} size={24} />
                </TouchableOpacity>
                <Text style={[styles.headerTitle, { color: textColor }]}>{t('summary.title')}</Text>
                <View style={{ width: 40 }} />
            </View>

            <ScrollView contentContainerStyle={styles.scrollContent}>
                <View style={[styles.weekTabs, { backgroundColor: isDark ? '#1E1E1E' : '#E5E7EB' }]}>
                    {(['this', 'last'] as const).map(w => (
                        <TouchableOpacity
                            key={w}
                            style={[styles.weekTab, week === w && { backgroundColor: primaryColor }]}
                            onPress={() => setWeek(w)}
                            accessibilityRole="tab"
                            aria-selected={week === w}
                        >
                            <Text style={[styles.weekTabText, { color: week === w ? '#FFF' : secondaryText }]}>
                                {t(w === 'this' ? 'summary.thisWeek' : 'summary.lastWeek')}
                            </Text>
                        </TouchableOpacity>
                    ))}
                </View>

                {loading || generating === week ? (
                    <View style={styles.centerBox}>
                        <ActivityIndicator size="large" color={primaryColor} />
                        <Text style={[styles.loadingText, { color: secondaryText }]}>
                            {generating === week ? t('summary.generating') : ''}
                        </Text>
                    </View>
                ) : !report ? (
                    <View style={styles.emptyState}>
                        <View style={[styles.iconBoxLg, { backgroundColor: '#E0E7FF' }]}>
                            <Clock color={primaryColor} size={48} />
                        </View>
                        <Text style={[styles.emptyTitle, { color: textColor }]}>
                            {t('summary.emptyTitle')}
                        </Text>
                        <Text style={[styles.emptySubtitle, { color: secondaryText }]}>
                            {t('summary.emptySubtitle')}
                        </Text>
                        {generateButton}
                    </View>
                ) : (
                    <>
                        <View style={[styles.summaryCard, { backgroundColor: cardBg }]}>
                            <View style={styles.cardHeader}>
                                <View style={[styles.iconBox, { backgroundColor: '#E0E7FF' }]}>
                                    <Sparkles color={primaryColor} size={20} />
                                </View>
                                <Text style={[styles.cardTitle, { color: textColor }]}>
                                    {t('summary.cardTitle')}
                                </Text>
                            </View>

                            <Text style={[styles.summaryText, { color: textColor }]}>
                                {report.summary_text}
                            </Text>

                            <Text style={[styles.dateRange, { color: secondaryText }]}>
                                {t('summary.range', { start: formatDay(report.week_start), end: formatDay(report.week_end) })}
                            </Text>
                        </View>

                        <View style={styles.metricsRow}>
                            <View style={[styles.metricCard, { backgroundColor: cardBg }]}>
                                <View style={styles.metricHeader}>
                                    <Text style={[styles.metricLabel, { color: secondaryText }]}>{t('summary.totalSpent')}</Text>
                                    {isOverBudget ? (
                                        <TrendingUp color="#EF4444" size={20} />
                                    ) : (
                                        <TrendingDown color="#10B981" size={20} />
                                    )}
                                </View>
                                <Text style={[styles.metricValue, { color: isOverBudget ? '#EF4444' : textColor }]}>
                                    {formatCurrency(totalSpent)}
                                </Text>
                            </View>

                            <View style={[styles.metricCard, { backgroundColor: cardBg }]}>
                                <Text style={[styles.metricLabel, { color: secondaryText }]}>{t('summary.weeklyBudget')}</Text>
                                <Text style={[styles.metricValue, { color: textColor }]}>
                                    {formatCurrency(currentBudget)}
                                </Text>
                            </View>
                        </View>

                        {generateButton}

                        <TouchableOpacity
                            style={[styles.button, { backgroundColor: isDark ? '#333' : '#F3F4F6' }]}
                            onPress={() => router.push('/(tabs)/expenses')}
                        >
                            <Text style={[styles.buttonText, { color: primaryColor }]}>
                                {t('summary.seeHistory')}
                            </Text>
                        </TouchableOpacity>
                    </>
                )}
            </ScrollView>
        </View>
    );
}

const styles = StyleSheet.create({
    container: {
        flex: 1,
    },
    header: {
        paddingTop: 60,
        paddingBottom: 16,
        paddingHorizontal: 20,
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        borderBottomWidth: 1,
    },
    backButton: {
        width: 40,
        height: 40,
        justifyContent: 'center',
    },
    headerTitle: {
        fontSize: 18,
        fontWeight: '700',
    },
    scrollContent: {
        padding: 24,
    },
    weekTabs: {
        flexDirection: 'row',
        borderRadius: 14,
        padding: 4,
        marginBottom: 24,
    },
    weekTab: {
        flex: 1,
        height: 40,
        borderRadius: 10,
        justifyContent: 'center',
        alignItems: 'center',
    },
    weekTabText: {
        fontSize: 14,
        fontWeight: '600',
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
        fontSize: 16,
    },
    emptyState: {
        alignItems: 'center',
        justifyContent: 'center',
        paddingVertical: 60,
    },
    iconBoxLg: {
        width: 96,
        height: 96,
        borderRadius: 48,
        justifyContent: 'center',
        alignItems: 'center',
        marginBottom: 24,
    },
    emptyTitle: {
        fontSize: 24,
        fontWeight: '800',
        marginBottom: 8,
    },
    emptySubtitle: {
        fontSize: 16,
        textAlign: 'center',
        lineHeight: 24,
        maxWidth: '80%',
        marginBottom: 24,
    },
    summaryCard: {
        padding: 24,
        borderRadius: 24,
        marginBottom: 24,
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.05,
        shadowRadius: 8,
        elevation: 2,
    },
    cardHeader: {
        flexDirection: 'row',
        alignItems: 'center',
        marginBottom: 16,
    },
    iconBox: {
        width: 40,
        height: 40,
        borderRadius: 12,
        justifyContent: 'center',
        alignItems: 'center',
        marginRight: 12,
    },
    cardTitle: {
        fontSize: 18,
        fontWeight: '700',
    },
    summaryText: {
        fontSize: 16,
        lineHeight: 26,
        marginBottom: 24,
    },
    dateRange: {
        fontSize: 14,
        fontStyle: 'italic',
    },
    metricsRow: {
        flexDirection: 'row',
        marginBottom: 32,
        gap: 16,
    },
    metricCard: {
        flex: 1,
        padding: 20,
        borderRadius: 20,
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.05,
        shadowRadius: 8,
        elevation: 2,
    },
    metricHeader: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        marginBottom: 8,
    },
    metricLabel: {
        fontSize: 14,
        fontWeight: '500',
    },
    metricValue: {
        fontSize: 24,
        fontWeight: '800',
    },
    button: {
        height: 56,
        borderRadius: 16,
        justifyContent: 'center',
        alignItems: 'center',
    },
    buttonText: {
        fontSize: 16,
        fontWeight: '600',
    },
});
