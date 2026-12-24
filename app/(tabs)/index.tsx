import React, { useState, useCallback, useEffect, useMemo, useRef } from 'react';
import {
  View, Text, StyleSheet, ScrollView,
  ActivityIndicator, Modal, TextInput, Alert, Pressable,
  KeyboardAvoidingView, Platform, TouchableOpacity, RefreshControl
} from 'react-native';
import { useRouter } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useStore } from '@/store/useStore';
import {
  fetchExpenses, getCachedExpenses, insertExpense,
  fetchIncomes, getCachedIncomes, fetchRecurringExpenses, getCachedRecurringExpenses,
} from '@/lib/data';
import { monthBalance } from '@/lib/balance';
import { formatMoney, appLocale, categoryLabel } from '@/lib/format';
import { SkeletonRows } from '@/components/skeleton';
import * as haptics from '@/lib/haptics';
import { supabase } from '@/lib/supabase';
import { checkIsOnline } from '@/lib/connectivity';
import { canDictate, listen, speechLang, parseAmount } from '@/lib/speech';
import { toLocalDateStr, startOfWeek } from '@/lib/dates';
import {
  Plus, Coffee, Car, Film, Heart, ShoppingBag,
  Home as HomeIcon, Book, Package, X, ChevronDown, ChevronRight, Check, Mic, Wallet
} from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { useFocusEffect, useIsFocused } from '@react-navigation/native';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FONT, HERO, RADIUS, cardShadow, useTheme } from '@/lib/theme';
import { MotiView } from 'moti';
import Animated, {
  useSharedValue, useAnimatedStyle, withSpring, interpolate, useReducedMotion
} from 'react-native-reanimated';

const CATEGORIES = ['Food', 'Transport', 'Entertainment', 'Health', 'Shopping', 'Home', 'Education', 'Other'];

const CURRENCY_SYMBOLS: Record<string, string> = {
  USD: '$', GTQ: 'Q', CAD: 'CA$', BRL: 'R$', HNL: 'L',
  CRC: '₡', MXN: 'MX$', COP: 'COL$', PEN: 'S/', ARS: 'AR$', EUR: '€',
};

const CATEGORY_COLORS: Record<string, string> = {
  Food: '#F97316', Transport: '#3B82F6', Entertainment: '#A855F7',
  Health: '#EF4444', Shopping: '#EC4899', Home: '#14B8A6',
  Education: '#6366F1', Other: '#6B7280',
};

const COLOR_PRESETS = [
  '#F97316', '#3B82F6', '#A855F7', '#EF4444', '#EC4899',
  '#14B8A6', '#6366F1', '#F59E0B', '#10B981', '#8B5CF6',
  '#06B6D4', '#E11D48', '#84CC16', '#F43F5E', '#0EA5E9',
];

const getCategoryIcon = (category: string, color: string, size = 24) => {
  switch (category) {
    case 'Food': return <Coffee color={color} size={size} />;
    case 'Transport': return <Car color={color} size={size} />;
    case 'Entertainment': return <Film color={color} size={size} />;
    case 'Health': return <Heart color={color} size={size} />;
    case 'Shopping': return <ShoppingBag color={color} size={size} />;
    case 'Home': return <HomeIcon color={color} size={size} />;
    case 'Education': return <Book color={color} size={size} />;
    default: return <Package color={color} size={size} />;
  }
};

/* ─── Animated Pressable Button ─── */
function AnimatedPressable({ children, style, onPress, disabled, ...rest }: any) {
  const scale = useSharedValue(1);
  const animStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
    opacity: interpolate(scale.value, [0.95, 1], [0.85, 1]),
  }));

  return (
    <Animated.View style={animStyle}>
      <Pressable
        onPressIn={() => { haptics.tap(); scale.value = withSpring(0.95, { damping: 15, stiffness: 200 }); }}
        onPressOut={() => { scale.value = withSpring(1, { damping: 15, stiffness: 200 }); }}
        onPress={onPress}
        disabled={disabled}
        style={style}
        {...rest}
      >
        {children}
      </Pressable>
    </Animated.View>
  );
}

export default function HomeScreen() {
  const { profile } = useStore();
  const router = useRouter();
  const c = useTheme();
  const insets = useSafeAreaInsets();
  const isFocused = useIsFocused();

  // null until the first load (cache or network) lands; drives the skeleton.
  const [allExpenses, setAllExpenses] = useState<any[] | null>(null);
  const [incomes, setIncomes] = useState<any[]>([]);
  const [recurring, setRecurring] = useState<any[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const loadedFromNetwork = useRef(false);
  const loading = allExpenses === null;

  const { todaySpent, weeklySpent, categoryBreakdown, expenses } = useMemo(() => {
    const todayStr = toLocalDateStr();
    const weekStartStr = toLocalDateStr(startOfWeek());
    let todaySpent = 0;
    let weeklySpent = 0;
    const categoryBreakdown: Record<string, number> = {};
    for (const e of allExpenses ?? []) {
      const amount = Number(e.amount);
      if (e.date === todayStr) todaySpent += amount;
      if (e.date >= weekStartStr && e.date <= todayStr) {
        weeklySpent += amount;
        const cat = e.category || 'Other';
        categoryBreakdown[cat] = (categoryBreakdown[cat] || 0) + amount;
      }
    }
    return { todaySpent, weeklySpent, categoryBreakdown, expenses: (allExpenses ?? []).slice(0, 5) };
  }, [allExpenses]);

  const month = useMemo(
    () => monthBalance(incomes, allExpenses ?? [], recurring, new Date()),
    [incomes, allExpenses, recurring],
  );

  // Quick-add modal state
  const [showQuickAdd, setShowQuickAdd] = useState(false);
  const [listening, setListening] = useState(false);
  const [dictationHint, setDictationHint] = useState('');
  const [quickAmount, setQuickAmount] = useState('');
  const [quickDescription, setQuickDescription] = useState('');
  const [quickCategory, setQuickCategory] = useState('Other');
  const [showCategoryPicker, setShowCategoryPicker] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  // Custom categories state
  const [customCategories, setCustomCategories] = useState<string[]>([]);
  const [customCatInput, setCustomCatInput] = useState('');
  const [showAddCustomCat, setShowAddCustomCat] = useState(false);
  const [customCategoryColors, setCustomCategoryColors] = useState<Record<string, string>>({});
  const [selectedCustomColor, setSelectedCustomColor] = useState(COLOR_PRESETS[0]);

  useEffect(() => {
    const loadCats = async () => {
      if (profile?.id) {
        const saved = await AsyncStorage.getItem(`@custom_cats_${profile.id}`);
        if (saved) setCustomCategories(JSON.parse(saved));
        const savedColors = await AsyncStorage.getItem(`@custom_cat_colors_${profile.id}`);
        if (savedColors) setCustomCategoryColors(JSON.parse(savedColors));
      }
    };
    loadCats();
  }, [profile?.id]);

  const handleAddCustomCategory = async () => {
    if (!customCatInput.trim()) return;
    const newCats = [...customCategories, customCatInput.trim()];
    setCustomCategories(newCats);
    const newColors = { ...customCategoryColors, [customCatInput.trim()]: selectedCustomColor };
    setCustomCategoryColors(newColors);
    setCustomCatInput('');
    setShowAddCustomCat(false);
    setSelectedCustomColor(COLOR_PRESETS[0]);
    if (profile?.id) {
        await AsyncStorage.setItem(`@custom_cats_${profile.id}`, JSON.stringify(newCats));
        await AsyncStorage.setItem(`@custom_cat_colors_${profile.id}`, JSON.stringify(newColors));
    }
  };

  const getCatColor = (cat: string) => CATEGORY_COLORS[cat] || customCategoryColors[cat] || '#6B7280';

  const CategoryPickerContent = ({ value, onChange, show, setShow }: any) => {
      const allCats = [...CATEGORIES, ...customCategories];
      return (
      <>
          <TouchableOpacity
              style={[styles.modalInput, styles.categoryDropdown, { backgroundColor: inputBgColor, borderColor }]}
              onPress={() => setShow(!show)}
          >
              <View style={styles.categoryDropdownRow}>
                  {getCategoryIcon(value, c.accent)}
                  <Text style={[styles.categoryDropdownText, { color: textColor }]}>{t(`categories.${value.toLowerCase()}`, { defaultValue: value })}</Text>
              </View>
              <ChevronDown color={secondaryText} size={20} />
          </TouchableOpacity>
          {show && (
              <View style={[styles.pickerList, { backgroundColor: inputBgColor, borderColor, zIndex: 9999 }]}>
                  <ScrollView style={{ maxHeight: 220 }} nestedScrollEnabled>
                      {allCats.map(cat => (
                          <TouchableOpacity
                              key={cat}
                              style={[styles.pickerItem, value === cat && { backgroundColor: c.soft }]}
                              onPress={() => { onChange(cat); setShow(false); setShowAddCustomCat(false); }}
                          >
                              <View style={styles.categoryDropdownRow}>
                                  {getCategoryIcon(cat, value === cat ? c.accent : secondaryText)}
                                  <Text style={[styles.pickerItemText, { color: value === cat ? c.accent : textColor }]}>{t(`categories.${cat.toLowerCase()}`, { defaultValue: cat })}</Text>
                              </View>
                              {value === cat && <Check color={c.accent} size={16} />}
                          </TouchableOpacity>
                      ))}
                      {!showAddCustomCat ? (
                          <TouchableOpacity
                              style={[styles.pickerItem, { marginTop: 8, borderTopWidth: 1, borderTopColor: borderColor }]}
                              onPress={() => setShowAddCustomCat(true)}
                          >
                              <View style={styles.categoryDropdownRow}>
                                  <Plus color={c.accent} size={20} />
                                  <Text style={[styles.pickerItemText, { color: c.accent }]}>{t('common.addCustom', { defaultValue: 'Agregar Personalizado'})}</Text>
                              </View>
                          </TouchableOpacity>
                      ) : (
                          <View style={[styles.pickerItem, { flexDirection: 'column', alignItems: 'stretch', marginTop: 8, borderTopWidth: 1, borderTopColor: borderColor }]}>
                              <TextInput
                                  style={{ color: textColor, fontFamily: FONT.regular, height: 40, borderWidth: 1, borderColor, borderRadius: 8, paddingHorizontal: 8, marginBottom: 8 }}
                                  placeholder={t('common.newCategory', { defaultValue: 'Nueva Categoría' })}
                                  placeholderTextColor={secondaryText}
                                  value={customCatInput}
                                  onChangeText={setCustomCatInput}
                                  autoFocus
                              />
                              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 10 }}>
                                  {COLOR_PRESETS.map(color => (
                                      <TouchableOpacity
                                          key={color}
                                          onPress={() => setSelectedCustomColor(color)}
                                          style={{
                                              width: 28, height: 28, borderRadius: 14,
                                              backgroundColor: color,
                                              borderWidth: selectedCustomColor === color ? 3 : 0,
                                              borderColor: '#FFF',
                                              shadowColor: selectedCustomColor === color ? color : 'transparent',
                                              shadowOffset: { width: 0, height: 0 },
                                              shadowOpacity: 0.6,
                                              shadowRadius: 4,
                                              elevation: selectedCustomColor === color ? 4 : 0,
                                          }}
                                      />
                                  ))}
                              </View>
                              <TouchableOpacity style={{ backgroundColor: c.primary, borderRadius: RADIUS.icon, padding: 10, alignItems: 'center' }} onPress={handleAddCustomCategory}>
                                  <Text style={{ color: '#fff', fontFamily: FONT.semibold }}>{t('common.save')}</Text>
                              </TouchableOpacity>
                          </View>
                      )}
                  </ScrollView>
              </View>
          )}
      </>
      );
  };

  const { t, i18n } = useTranslation();
  const cardBg = c.card;
  const textColor = c.text;
  const secondaryText = c.muted;
  const inputBgColor = c.card;
  const borderColor = c.border;

  const fetchDashboardData = useCallback(async () => {
    if (!profile?.id) return;
    try {
      // First paint comes from the local cache so the screen is never blank or
      // spinning; the network result replaces it a moment later.
      if (!loadedFromNetwork.current) {
        const [cached, cachedIncomes, cachedRecurring] = await Promise.all([
          getCachedExpenses(profile.id), getCachedIncomes(profile.id), getCachedRecurringExpenses(profile.id),
        ]);
        setIncomes(cachedIncomes);
        setRecurring(cachedRecurring);
        if (cached.length) setAllExpenses((prev) => prev ?? cached);
      }
      const [expenseRows, incomeRows, recurringRows] = await Promise.all([
        fetchExpenses(profile.id), fetchIncomes(profile.id), fetchRecurringExpenses(profile.id),
      ]);
      setAllExpenses(expenseRows);
      setIncomes(incomeRows);
      setRecurring(recurringRows);
      loadedFromNetwork.current = true;
    } catch (error) {
      console.error('Error fetching dashboard data:', error);
    } finally {
      setAllExpenses((prev) => prev ?? []);
    }
  }, [profile?.id]);

  // Re-fetch every time this tab is focused (picks up edits/deletes from Expenses tab).
  // Refreshes in place: the current numbers stay on screen until new ones arrive.
  useFocusEffect(
    useCallback(() => {
      fetchDashboardData();
    }, [fetchDashboardData])
  );

  const onRefresh = async () => {
    setRefreshing(true);
    await fetchDashboardData();
    setRefreshing(false);
  };

  const handleQuickSave = async () => {
    if (!quickAmount || isNaN(Number(quickAmount))) {
      Alert.alert(t('common.error'), t('errors.invalidAmount'));
      return;
    }
    if (!quickDescription.trim()) {
      Alert.alert(t('common.error'), t('errors.needDescription'));
      return;
    }
    setIsSaving(true);
    try {
      await insertExpense({
        user_id: profile?.id,
        amount: parseFloat(quickAmount),
        description: quickDescription.trim(),
        category: quickCategory,
        category_confidence: 1,
        date: toLocalDateStr(),
      });
      haptics.success();
      setQuickAmount(''); setQuickDescription(''); setQuickCategory('Other');
      setShowQuickAdd(false);
      fetchDashboardData();
    } catch (err: any) {
      Alert.alert(t('common.error'), err.message || 'Failed to save expense.');
    } finally {
      setIsSaving(false);
    }
  };

  // "coca cola 3 pesos" → amount, short description, category. Offline: regex amount only.
  const parseExpenseText = async (text: string) => {
    let amount = parseAmount(text);
    let description: string | null = null;
    let category = 'Other';
    if (await checkIsOnline()) {
      const { data, error } = await supabase.functions.invoke('categorize-expense', { body: { text } });
      if (error) console.warn('categorize-expense failed', error);
      if (data?.category) category = data.category;
      if (typeof data?.amount === 'number') amount = data.amount;
      if (data?.description) description = data.description;
    }
    return { amount, description, category };
  };

  const dictate = async (lang: string) => {
    const text = await listen(lang);
    return text ? { text, ...(await parseExpenseText(text)) } : null;
  };

  // Dictate → prefill the Quick-Add modal → user just confirms with Save.
  // Speech recognition hears one language per attempt: app language first; a result with
  // no amount is usually the wrong language, so ask once more in the other one.
  const handleDictate = async () => {
    setListening(true);
    try {
      const other = i18n.language === 'en' ? 'es' : 'en';
      let result = await dictate(speechLang(i18n.language));
      if (result && result.amount == null) {
        setDictationHint(t(other === 'en' ? 'dictation.retryEn' : 'dictation.retryEs'));
        try {
          const retry = await dictate(speechLang(other));
          if (retry?.amount != null) result = retry;
        } catch {
          // ponytail: Android Chrome may refuse start() without a fresh tap; keep the first result.
        }
      }
      if (!result) return;

      const { text, amount, description, category } = result;
      setQuickAmount(amount != null ? String(amount) : '');
      setQuickDescription(description ?? text.charAt(0).toUpperCase() + text.slice(1));
      setQuickCategory(category);
      setShowQuickAdd(true);
    } catch (err: any) {
      Alert.alert(t('common.error'), err?.message === 'not-allowed' ? t('dictation.micDenied') : t('dictation.failed'));
    } finally {
      setListening(false);
      setDictationHint('');
    }
  };

  // Typed or keyboard-dictated sentence in Description: split it like the mic does,
  // without overwriting an amount or category the user already set.
  const handleDescriptionBlur = async () => {
    const text = quickDescription.trim();
    if (text.length < 3) return;
    try {
      const { amount, description, category } = await parseExpenseText(text);
      if (!quickAmount && amount != null) {
        setQuickAmount(String(amount));
        if (description) setQuickDescription(description);
      }
      if (quickCategory === 'Other') setQuickCategory(category);
    } catch (err) {
      console.warn('parse description failed', err);
    }
  };

  const closeQuickAdd = () => {
    setShowQuickAdd(false);
    setQuickAmount(''); setQuickDescription(''); setQuickCategory('Other');
    setShowCategoryPicker(false);
  };

  const currentBudget = profile?.weekly_budget || 0;
  const totalRatio = weeklySpent / (currentBudget || 1);
  const isOverBudget = totalRatio > 1;

  const numberOfBars = Math.max(1, Math.ceil(totalRatio));
  const overflowBars: { ratio: number; label: string }[] = [];
  for (let i = 0; i < numberOfBars; i++) {
    const barRatio = Math.min(Math.max(totalRatio - i, 0), 1);
    if (i === 0) {
      overflowBars.push({ 
        ratio: barRatio, 
        label: isOverBudget 
          ? t('home.overBudgetBar') 
          : t('home.budgetUsedBar', { percent: Math.round(totalRatio * 100) }) 
      });
    } else {
      overflowBars.push({ 
        ratio: barRatio, 
        label: t('home.overflowBar', { percent: Math.round((totalRatio - i) * 100), week: i + 1 }) 
      });
    }
  }

  const formatCurrency = (amount: number) => formatMoney(amount, profile?.currency || 'USD');

  // What's left of the week's budget, spread over the days remaining (today included).
  const daysLeftInWeek = 7 - ((new Date().getDay() + 6) % 7);
  const leftPerDay = Math.max(0, currentBudget - weeklySpent) / daysLeftInWeek;

  // Motion only conveys state here: short, and off entirely under Reduce Motion.
  const reduceMotion = useReducedMotion();
  const timing = (duration: number, delay = 0) =>
    ({ type: 'timing' as const, duration: reduceMotion ? 0 : duration, delay: reduceMotion ? 0 : delay });

  const firstName = profile?.full_name?.split(' ')[0] || 'User';
  const dateString = new Date().toLocaleDateString(appLocale(), { weekday: 'long', month: 'long', day: 'numeric' });

  return (
    <View style={[styles.container, { backgroundColor: c.header }]}>
      {isFocused && <StatusBar style="light" />}

      <View style={[styles.header, { paddingTop: insets.top + 24 }]}>
        <View style={{ flexShrink: 1 }}>
          <Text style={styles.greeting} numberOfLines={1}>{t('home.greeting', { name: firstName })}</Text>
          <Text style={[styles.date, { color: c.onHeaderMuted }]}>{dateString}</Text>
        </View>
        <AnimatedPressable
          style={styles.summaryButton}
          onPress={() => router.push('/weekly-summary')}
          accessibilityRole="button"
          accessibilityLabel={t('summary.title')}
        >
          <Book color="#FFF" size={22} />
        </AnimatedPressable>
      </View>

      <View style={[styles.sheet, { backgroundColor: c.bg }]}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={c.accent} colors={[c.primary]} />}
      >

        {/* ─── Hero: the week against its budget ─── */}
        <MotiView
          from={{ opacity: 0, translateY: 20 }}
          animate={{ opacity: 1, translateY: 0 }}
          transition={timing(250, 50)}
          style={styles.heroShadow}
        >
          <View style={[styles.hero, { backgroundColor: c.hero }]}>
            {/* Kept to the corner: white text doesn't read on the light circle. */}
            <View style={[styles.circle, styles.circleBig]} />
            <View style={[styles.circle, styles.circleSmall]} />
            <Text style={styles.heroTitle}>{t('home.weeklyBudget')}</Text>
            <View style={styles.budgetRow}>
              <Text
                style={[styles.budgetAmount, isOverBudget && { color: HERO.negative }]}
                numberOfLines={1}
                adjustsFontSizeToFit
              >
                {formatCurrency(weeklySpent)}
              </Text>
              <Text style={styles.budgetTotal} numberOfLines={1} adjustsFontSizeToFit>
                / {formatCurrency(currentBudget)}
              </Text>
            </View>

            {/* Multi-bar overflow — category colors */}
            {overflowBars.map((bar, barIndex) => {
              const barFloor = currentBudget * barIndex;
              const barCeil = currentBudget * (barIndex + 1);
              let runningTotal = 0;
              const barSegments: { cat: string; width: number }[] = [];

              Object.entries(categoryBreakdown).forEach(([cat, amount]) => {
                const catStart = runningTotal;
                const catEnd = runningTotal + amount;
                runningTotal = catEnd;
                const overlapStart = Math.max(catStart, barFloor);
                const overlapEnd = Math.min(catEnd, barCeil);
                const overlap = Math.max(0, overlapEnd - overlapStart);
                if (overlap > 0 && currentBudget > 0) {
                  barSegments.push({ cat, width: (overlap / currentBudget) * 100 });
                }
              });

              return (
                <View key={barIndex} style={{ marginBottom: barIndex < overflowBars.length - 1 ? 10 : 0 }}>
                  <View style={styles.progressBarBg}>
                    {barSegments.map((seg, i) => (
                      <MotiView
                        key={`${seg.cat}-${i}`}
                        from={{ width: '0%' as any }}
                        animate={{ width: `${seg.width}%` as any }}
                        transition={timing(450, 100 + barIndex * 100)}
                        style={[styles.progressSegment, { backgroundColor: getCatColor(seg.cat) }]}
                      />
                    ))}
                  </View>
                  <Text style={[
                    styles.progressText,
                    isOverBudget && { color: HERO.negative, fontFamily: FONT.semibold },
                  ]}>
                    {bar.label}
                  </Text>
                </View>
              );
            })}

            {/* Category legend */}
            {Object.keys(categoryBreakdown).length > 0 && (
              <View style={styles.legendContainer}>
                {Object.entries(categoryBreakdown).map(([cat, amount]) => (
                  <View key={cat} style={styles.legendItem}>
                    <View style={[styles.legendDot, { backgroundColor: getCatColor(cat) }]} />
                    <Text style={styles.legendText}>
                      {categoryLabel(cat)} {formatCurrency(amount)}
                    </Text>
                  </View>
                ))}
              </View>
            )}
          </View>
        </MotiView>

        {/* ─── Today's Spent (animated) ─── */}
        <MotiView
          from={{ opacity: 0, translateY: 20 }}
          animate={{ opacity: 1, translateY: 0 }}
          transition={timing(250, 100)}
          style={styles.metricsRow}
        >
          <View style={[styles.metricCard, { backgroundColor: cardBg }]}>
            <Text style={[styles.metricLabel, { color: secondaryText }]}>{t('home.todaySpent')}</Text>
            <Text style={[styles.metricValue, { color: textColor }]} numberOfLines={1} adjustsFontSizeToFit>
              {formatCurrency(todaySpent)}
            </Text>
          </View>
          {currentBudget > 0 && (
            <View style={[styles.metricCard, { backgroundColor: cardBg }]}>
              <Text style={[styles.metricLabel, { color: secondaryText }]}>{t('home.leftPerDay')}</Text>
              <Text
                style={[styles.metricValue, { color: leftPerDay > 0 ? c.positive : c.negative }]}
                numberOfLines={1}
                adjustsFontSizeToFit
              >
                {formatCurrency(leftPerDay)}
              </Text>
            </View>
          )}
        </MotiView>

        {/* ─── Month balance: income vs. spending ─── */}
        {!loading && (
          <AnimatedPressable
            style={[styles.balanceCard, { backgroundColor: cardBg }]}
            onPress={() => router.push('/balance')}
            accessibilityRole="button"
          >
            <View style={[styles.iconBox, { backgroundColor: c.primary }]}>
              <Wallet color="#FFF" size={20} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.metricLabel, { color: secondaryText }]}>{t('balance.title')}</Text>
              {month.income > 0 ? (
                <Text
                  style={[styles.metricValue, { color: month.balance >= 0 ? c.positive : c.negative }]}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                >
                  {month.balance >= 0 ? '+' : '-'}{formatCurrency(Math.abs(month.balance))}
                </Text>
              ) : (
                <Text style={[styles.balanceHint, { color: c.accent }]}>{t('balance.homeHint')}</Text>
              )}
            </View>
            <ChevronRight color={secondaryText} size={20} />
          </AnimatedPressable>
        )}

        {/* ─── Recent Expenses (staggered) ─── */}
        <View style={styles.recentSection}>
          <View style={styles.recentHeader}>
            <Text style={[styles.sectionTitle, { color: textColor }]}>{t('home.recentExpenses')}</Text>
            <AnimatedPressable onPress={() => router.push('/(tabs)/expenses')}>
              <Text style={[styles.seeAll, { color: c.accent }]}>{t('home.seeAll')}</Text>
            </AnimatedPressable>
          </View>

          {loading ? (
            <SkeletonRows color={c.skeleton} rowColor={cardBg} />
          ) : expenses.length === 0 ? (
            <MotiView
              from={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={timing(200)}
            >
              <View style={[styles.emptyState, { backgroundColor: cardBg }]}>
                <Text style={[styles.emptyText, { color: secondaryText }]}>{t('home.emptyExpenses')}</Text>
              </View>
            </MotiView>
          ) : (
            expenses.map((expense, index) => (
              <MotiView
                key={expense.id || index}
                from={{ opacity: 0, translateY: 20 }}
                animate={{ opacity: 1, translateY: 0 }}
                transition={timing(250, index * 40)}
              >
                <AnimatedPressable
                  style={[styles.expenseItem, { borderBottomColor: borderColor, borderBottomWidth: index < expenses.length - 1 ? 1 : 0 }]}
                  onPress={() => router.push('/(tabs)/expenses')}
                >
                  <View style={[styles.iconBox, { backgroundColor: getCatColor(expense.category) }]}>
                    {getCategoryIcon(expense.category, '#FFF', 20)}
                  </View>
                  <View style={styles.expenseInfo}>
                    <Text style={[styles.expenseTitle, { color: textColor }]} numberOfLines={1}>
                      {expense.description}
                    </Text>
                    <Text style={[styles.expenseCategory, { color: secondaryText }]}>
                      {categoryLabel(expense.category)}
                    </Text>
                  </View>
                  <Text style={[styles.expenseAmount, { color: textColor }]} numberOfLines={1} adjustsFontSizeToFit>
                    -{formatCurrency(Number(expense.amount))}
                  </Text>
                </AnimatedPressable>
              </MotiView>
            ))
          )}
        </View>

      </ScrollView>
      </View>

      {/* ─── Animated FAB ─── */}
      <MotiView
        from={{ scale: 0, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={timing(250, 150)}
        style={styles.fabContainer}
      >
        <AnimatedPressable
          style={[styles.fab, { backgroundColor: c.primary }]}
          onPress={() => setShowQuickAdd(true)}
        >
          <Plus color="#FFF" size={32} />
        </AnimatedPressable>
      </MotiView>

      {canDictate && (
        <View style={styles.micFabContainer}>
          {!!dictationHint && (
            <Text style={[styles.micHint, { backgroundColor: cardBg, color: textColor }]}>{dictationHint}</Text>
          )}
          <AnimatedPressable
            style={[styles.micFab, { backgroundColor: listening ? c.negative : c.soft }]}
            onPress={handleDictate}
            disabled={listening}
            accessibilityLabel={t('dictation.button')}
          >
            {listening ? <ActivityIndicator color="#FFF" /> : <Mic color={c.accent} size={24} />}
          </AnimatedPressable>
        </View>
      )}

      {/* ─── Quick-Add Modal (slide-up) ─── */}
      <Modal
        visible={showQuickAdd}
        transparent
        animationType="slide"
        onRequestClose={closeQuickAdd}
      >
        <Pressable style={styles.modalOverlay} onPress={closeQuickAdd}>
          <KeyboardAvoidingView
            behavior={Platform.OS === 'ios' ? 'padding' : undefined}
            style={styles.modalCenter}
          >
            <Pressable style={[styles.modalCard, { backgroundColor: c.card }]} onPress={() => {}}>
              {/* Header */}
              <View style={styles.modalHeader}>
                <Text style={[styles.modalTitle, { color: textColor }]}>{t('home.quickExpense')}</Text>
                <AnimatedPressable onPress={closeQuickAdd} hitSlop={12}>
                  <X color={secondaryText} size={22} />
                </AnimatedPressable>
              </View>
              <Text style={[styles.modalSubtitle, { color: secondaryText }]}>
                {t('home.quickExpenseSubtitle')}
              </Text>

              {/* Amount */}
              <Text style={[styles.fieldLabel, { color: secondaryText }]}>{t('common.amount')}</Text>
              <View style={[styles.modalInput, { backgroundColor: inputBgColor, borderColor }]}>
                <Text style={[styles.currencyPrefix, { color: secondaryText }]}>
                  {CURRENCY_SYMBOLS[profile?.currency || 'USD'] || '$'}
                </Text>
                <TextInput
                  style={[styles.modalTextInput, { color: textColor }]}
                  placeholder="0.00"
                  placeholderTextColor={secondaryText}
                  value={quickAmount}
                  onChangeText={(text) => {
                    const filtered = text.replace(/[^0-9.]/g, '');
                    if (filtered.split('.').length <= 2) setQuickAmount(filtered);
                  }}
                  keyboardType="decimal-pad"
                  autoFocus={!quickAmount}
                />
              </View>

              {/* Description */}
              <Text style={[styles.fieldLabel, { color: secondaryText }]}>{t('common.description')}</Text>
              <View style={[styles.modalInput, { backgroundColor: inputBgColor, borderColor }]}>
                <TextInput
                  style={[styles.modalTextInput, { color: textColor }]}
                  placeholder="e.g. Coffee"
                  placeholderTextColor={secondaryText}
                  value={quickDescription}
                  onChangeText={setQuickDescription}
                  onBlur={handleDescriptionBlur}
                />
              </View>

              {/* Category Dropdown */}
              <Text style={[styles.fieldLabel, { color: secondaryText }]}>{t('common.category')}</Text>
              <CategoryPickerContent value={quickCategory} onChange={setQuickCategory} show={showCategoryPicker} setShow={setShowCategoryPicker} />

              {/* Save Button */}
              <AnimatedPressable
                style={[styles.modalSaveButton, { backgroundColor: c.primary, opacity: isSaving ? 0.7 : 1 }]}
                onPress={handleQuickSave}
                disabled={isSaving}
              >
                {isSaving ? (
                  <ActivityIndicator color="#FFF" />
                ) : (
                  <Text style={styles.modalSaveText}>{t('home.saveExpense')}</Text>
                )}
              </AnimatedPressable>
            </Pressable>
          </KeyboardAvoidingView>
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingHorizontal: 24, paddingBottom: 24, gap: 12,
  },
  summaryButton: {
    width: 44, height: 44, borderRadius: 22, backgroundColor: 'rgba(255,255,255,0.16)',
    justifyContent: 'center', alignItems: 'center',
  },
  greeting: { fontFamily: FONT.semibold, fontSize: 22, lineHeight: 30, color: '#FFF' },
  date: { fontFamily: FONT.regular, fontSize: 14, lineHeight: 20 },
  sheet: { flex: 1, borderTopLeftRadius: RADIUS.sheet, borderTopRightRadius: RADIUS.sheet, overflow: 'hidden' },
  scrollContent: { padding: 24, paddingBottom: 170 },

  heroShadow: { ...cardShadow, shadowOpacity: 0.25, borderRadius: RADIUS.card, marginBottom: 16 },
  hero: { padding: 20, borderRadius: RADIUS.card, overflow: 'hidden' },
  circle: { position: 'absolute', borderRadius: 999 },
  circleBig: { width: 150, height: 150, top: -88, right: -50, backgroundColor: HERO.circle },
  circleSmall: { width: 94, height: 94, top: -50, right: -34, backgroundColor: HERO.circleLight },
  heroTitle: { fontFamily: FONT.medium, fontSize: 14, lineHeight: 20, color: HERO.muted },
  budgetRow: { flexDirection: 'row', alignItems: 'baseline', flexWrap: 'wrap', columnGap: 8, marginTop: 20, marginBottom: 12 },
  budgetAmount: { fontFamily: FONT.semibold, fontSize: 30, lineHeight: 40, color: HERO.text, flexShrink: 1, minWidth: 0 },
  budgetTotal: { fontFamily: FONT.regular, fontSize: 15, lineHeight: 22, color: HERO.muted, flexShrink: 1, minWidth: 0 },
  progressBarBg: { height: 10, backgroundColor: 'rgba(255,255,255,0.22)', borderRadius: 5, overflow: 'hidden', flexDirection: 'row' },
  progressSegment: { height: '100%' },
  progressText: { fontFamily: FONT.regular, marginTop: 8, fontSize: 13, lineHeight: 18, color: HERO.muted },
  legendContainer: { flexDirection: 'row', flexWrap: 'wrap', marginTop: 12, columnGap: 14, rowGap: 6 },
  legendItem: { flexDirection: 'row', alignItems: 'center' },
  legendDot: { width: 10, height: 10, borderRadius: 5, marginRight: 6, borderWidth: 1, borderColor: 'rgba(255,255,255,0.7)' },
  legendText: { fontFamily: FONT.medium, fontSize: 12, lineHeight: 16, color: HERO.text },

  // Cards sit side by side and stack when an amount needs the full width.
  metricsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 16, marginBottom: 16 },
  metricCard: { flexGrow: 1, minWidth: '45%', padding: 16, borderRadius: RADIUS.card, ...cardShadow },
  metricLabel: { fontFamily: FONT.medium, fontSize: 13, lineHeight: 18, marginBottom: 2 },
  metricValue: { fontFamily: FONT.semibold, fontSize: 20, lineHeight: 28 },
  balanceCard: {
    flexDirection: 'row', alignItems: 'center', padding: 16, borderRadius: RADIUS.card, marginBottom: 24, ...cardShadow,
  },
  balanceHint: { fontFamily: FONT.medium, fontSize: 15, lineHeight: 22 },

  recentSection: { marginTop: 4 },
  recentHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 },
  sectionTitle: { fontFamily: FONT.semibold, fontSize: 18, lineHeight: 26 },
  seeAll: { fontFamily: FONT.medium, fontSize: 14, lineHeight: 20, paddingVertical: 10 },
  emptyState: { padding: 32, borderRadius: RADIUS.card, alignItems: 'center', ...cardShadow },
  emptyText: { fontFamily: FONT.regular, fontSize: 15, lineHeight: 22, textAlign: 'center' },
  expenseItem: { flexDirection: 'row', alignItems: 'center', paddingVertical: 14 },
  iconBox: {
    width: 40, height: 40, borderRadius: RADIUS.icon, justifyContent: 'center', alignItems: 'center', marginRight: 12,
  },
  expenseInfo: { flex: 1, marginRight: 8 },
  expenseTitle: { fontFamily: FONT.medium, fontSize: 16, lineHeight: 24 },
  expenseCategory: { fontFamily: FONT.regular, fontSize: 12, lineHeight: 16 },
  expenseAmount: { fontFamily: FONT.semibold, fontSize: 16, lineHeight: 24, flexShrink: 1, minWidth: 0 },

  fabContainer: { position: 'absolute', bottom: 24, right: 24 },
  micFabContainer: { position: 'absolute', bottom: 96, right: 28 },
  micHint: {
    position: 'absolute', right: 0, bottom: 62, width: 220, fontFamily: FONT.regular,
    padding: 10, borderRadius: RADIUS.icon, fontSize: 13, overflow: 'hidden',
  },
  micFab: {
    width: 52, height: 52, borderRadius: 26, justifyContent: 'center', alignItems: 'center',
    ...cardShadow, shadowOpacity: 0.2, elevation: 6,
  },
  fab: {
    width: 60, height: 60, borderRadius: 30, justifyContent: 'center', alignItems: 'center',
    ...cardShadow, shadowOpacity: 0.4, shadowRadius: 16, elevation: 8,
  },

  // Modal
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
  modalCenter: { width: '100%' },
  modalCard: {
    width: '100%', borderTopLeftRadius: RADIUS.sheet, borderTopRightRadius: RADIUS.sheet,
    padding: 24, paddingBottom: Platform.OS === 'ios' ? 40 : 24,
  },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 },
  modalTitle: { fontFamily: FONT.semibold, fontSize: 20, lineHeight: 28 },
  modalSubtitle: { fontFamily: FONT.regular, fontSize: 14, lineHeight: 20, marginBottom: 12 },
  fieldLabel: { fontFamily: FONT.medium, fontSize: 13, lineHeight: 18, marginBottom: 6, marginTop: 12 },
  modalInput: { flexDirection: 'row', alignItems: 'center', height: 52, borderRadius: RADIUS.card, borderWidth: 1, paddingHorizontal: 16 },
  currencyPrefix: { fontFamily: FONT.semibold, fontSize: 17, marginRight: 8 },
  modalTextInput: {
    flex: 1, minWidth: 0, fontFamily: FONT.regular, fontSize: 16, height: '100%',
    ...(Platform.OS === 'web' && ({ outlineStyle: 'none' } as any)),
  },
  categoryDropdown: { justifyContent: 'space-between' },
  categoryDropdownRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  categoryDropdownText: { fontFamily: FONT.medium, fontSize: 15 },
  pickerList: { borderRadius: RADIUS.card, borderWidth: 1, marginTop: 6, overflow: 'hidden' },
  pickerItem: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 12, paddingHorizontal: 16 },
  pickerItemText: { fontFamily: FONT.medium, fontSize: 15 },
  modalSaveButton: { height: 52, borderRadius: RADIUS.card, justifyContent: 'center', alignItems: 'center', marginTop: 20 },
  modalSaveText: { fontFamily: FONT.semibold, color: '#FFF', fontSize: 16, lineHeight: 24 },
});
