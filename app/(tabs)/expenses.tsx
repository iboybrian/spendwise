import React, { useEffect, useState, useCallback, useMemo, useRef } from 'react';
import {
    View, Text, StyleSheet, ScrollView, TouchableOpacity,
    ActivityIndicator, Modal, Pressable, TextInput, Alert, Platform, RefreshControl
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { useRouter } from 'expo-router';
import { useStore } from '@/store/useStore';
import { supabase } from '@/lib/supabase';
import {
  fetchExpenses, insertExpense, updateExpense, deleteExpense,
  fetchRecurringExpenses, insertRecurringExpense, deactivateRecurringExpense,
  getCachedExpenses, getCachedRecurringExpenses,
} from '@/lib/data';
import { formatMoney, formatDay, categoryLabel } from '@/lib/format';
import { Skeleton, SkeletonRows } from '@/components/skeleton';
import * as haptics from '@/lib/haptics';
import { checkIsOnline } from '@/lib/connectivity';
import { toLocalDateStr, startOfWeek } from '@/lib/dates';
import { matchesSearch } from '@/lib/search';
import { useColorScheme } from '@/hooks/use-color-scheme';
import {
    Plus, Coffee, Car, Film, Heart, ShoppingBag,
    Home as HomeIcon, Book, Package, Trash2, X,
    ChevronDown, ChevronRight, Check, RefreshCw, Zap, Pencil, Search
} from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { PieChart } from 'react-native-gifted-charts';
import DropDownPicker from 'react-native-dropdown-picker';
import AsyncStorage from '@react-native-async-storage/async-storage';

const CATEGORIES = ['Food', 'Transport', 'Entertainment', 'Health', 'Shopping', 'Home', 'Education', 'Other'];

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

// Search covers the whole history, with every matching day open. A daily recurring
// charge can match hundreds of days, so results are rendered a page at a time.
const SEARCH_PAGE_DAYS = 30;

const sumAmounts = (rows: any[]) => rows.reduce((sum, e) => sum + Number(e.amount), 0);

const toggled = (set: Set<string>, key: string) => {
    const next = new Set(set);
    if (!next.delete(key)) next.add(key);
    return next;
};

const CURRENCY_SYMBOLS: Record<string, string> = {
    USD: '$', GTQ: 'Q', CAD: 'CA$', BRL: 'R$', HNL: 'L',
    CRC: '₡', MXN: 'MX$', COP: 'COL$', PEN: 'S/', ARS: 'AR$', EUR: '€',
};

const getCategoryIcon = (category: string, color: string, size = 20) => {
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

export default function ExpensesScreen() {
    const { profile } = useStore();
    const router = useRouter();
    const colorScheme = useColorScheme();
    const { t } = useTranslation();

    const [expenses, setExpenses] = useState<any[]>([]);
    const [recurringExpenses, setRecurringExpenses] = useState<any[]>([]);
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
    const loadedFromNetwork = useRef(false);
    // Day the recurring generator last ran; it only has new work once per day.
    const recurringCheckedOn = useRef<string | null>(null);

    // Days whose recurring charges are expanded. They start collapsed; while
    // searching they start open, so matches are visible.
    const [openDays, setOpenDays] = useState<Set<string>>(new Set());
    const [search, setSearch] = useState('');
    const [searchFocused, setSearchFocused] = useState(false);
    const [closedInSearch, setClosedInSearch] = useState<Set<string>>(new Set());
    const [searchDays, setSearchDays] = useState(SEARCH_PAGE_DAYS);
    const searching = search.trim() !== '';

    const changeSearch = (text: string) => {
        setSearch(text);
        setClosedInSearch(new Set());
        setSearchDays(SEARCH_PAGE_DAYS);
    };

    const toggleRecurring = (date: string) => {
        haptics.select();
        if (searching) setClosedInSearch(cur => toggled(cur, date));
        else setOpenDays(cur => toggled(cur, date));
    };

    // Date slicer and chart state
    const [slicerRange, setSlicerRange] = useState<string>('This Week');

    // DropDown states
    const [periodOpen, setPeriodOpen] = useState(false);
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
    const [periodItems, setPeriodItems] = useState([
        { label: t('periods.thisWeek'), value: 'This Week' },
        { label: t('periods.monthToDate'), value: 'Month to Date' },
        { label: t('periods.lastMonth'), value: 'Last Month' },
        { label: t('periods.yearToDate'), value: 'Year to Date' },
        { label: t('periods.customRange'), value: 'Custom Range' },
    ]);

    const [categoryOpen, setCategoryOpen] = useState(false);
    const [categoryItems, setCategoryItems] = useState([
        { label: t('categories.all'), value: 'All' },
        ...CATEGORIES.map(c => ({ label: t(`categories.${c.toLowerCase()}`), value: c }))
    ]);

    const [showCustomDateModal, setShowCustomDateModal] = useState(false);
    const [customStart, setCustomStart] = useState('');
    const [customEnd, setCustomEnd] = useState('');

    // Add spontaneous expense modal
    const [showAddModal, setShowAddModal] = useState(false);
    const [addAmount, setAddAmount] = useState('');
    const [addDescription, setAddDescription] = useState('');
    const [addCategory, setAddCategory] = useState('Other');
    const [showCatPicker, setShowCatPicker] = useState(false);
    const [isSaving, setIsSaving] = useState(false);

    // Add recurring expense modal
    const [showRecurringModal, setShowRecurringModal] = useState(false);
    const [recAmount, setRecAmount] = useState('');
    const [recDescription, setRecDescription] = useState('');
    const [recCategory, setRecCategory] = useState('Other');
    const [showRecCatPicker, setShowRecCatPicker] = useState(false);
    const [isSavingRec, setIsSavingRec] = useState(false);

    // Action sheet & Edit modal state
    const [selectedExpense, setSelectedExpense] = useState<any>(null);
    const [showActionSheet, setShowActionSheet] = useState(false);
    const [showEditModal, setShowEditModal] = useState(false);
    const [editAmount, setEditAmount] = useState('');
    const [editDescription, setEditDescription] = useState('');
    const [editCategory, setEditCategory] = useState('Other');
    const [showEditCatPicker, setShowEditCatPicker] = useState(false);
    const [isUpdating, setIsUpdating] = useState(false);

    const isDark = colorScheme === 'dark';
    const bgColor = isDark ? '#121212' : '#F9FAFB';
    const cardBg = isDark ? '#1E1E1E' : '#FFFFFF';
    const textColor = isDark ? '#FFFFFF' : '#111827';
    const secondaryText = isDark ? '#9CA3AF' : '#6B7280';
    const primaryColor = '#4F46E5';
    const borderColor = isDark ? '#333333' : '#E0E0E0';
    const inputBg = isDark ? '#2D2D44' : '#F3F4F6';
    const modalBg = isDark ? '#1A1A2E' : '#FFFFFF';

    useEffect(() => {
        setPeriodItems([
            { label: t('periods.thisWeek'), value: 'This Week' },
            { label: t('periods.monthToDate'), value: 'Month to Date' },
            { label: t('periods.lastMonth'), value: 'Last Month' },
            { label: t('periods.yearToDate'), value: 'Year to Date' },
            { label: t('periods.customRange'), value: 'Custom Range' },
        ]);
        setCategoryItems([
            { label: t('categories.all'), value: 'All' },
            ...[...CATEGORIES, ...customCategories].map(c => ({ label: t(`categories.${c.toLowerCase()}`, { defaultValue: c }), value: c }))
        ]);
    }, [t, customCategories]);

    // Inclusive [start, end] of the selected period, as local YYYY-MM-DD.
    const [rangeStart, rangeEnd] = useMemo(() => {
        const now = new Date();
        const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
        let start = startOfWeek(now);
        let end = today;

        if (slicerRange === 'Month to Date') {
            start = new Date(now.getFullYear(), now.getMonth(), 1);
        } else if (slicerRange === 'Last Month') {
            start = new Date(now.getFullYear(), now.getMonth() - 1, 1);
            end = new Date(now.getFullYear(), now.getMonth(), 0);
        } else if (slicerRange === 'Year to Date') {
            start = new Date(now.getFullYear(), 0, 1);
        } else if (slicerRange === 'Custom Range' && customStart && customEnd) {
            return [customStart, customEnd];
        }

        return [toLocalDateStr(start), toLocalDateStr(end)];
    }, [slicerRange, customStart, customEnd]);

    // Category totals for the period. Derived from the same `expenses` the list
    // renders, so the chart total and the Home screen can never disagree.
    const summaryData = useMemo(() => {
        const byCategory: Record<string, number> = {};
        expenses
            .filter(e => e.date >= rangeStart && e.date <= rangeEnd)
            .forEach(e => {
                const cat = e.category || 'Other';
                byCategory[cat] = (byCategory[cat] || 0) + Number(e.amount);
            });
        return Object.entries(byCategory)
            .map(([category, total]) => ({ category, total }))
            .sort((a, b) => b.total - a.total);
    }, [expenses, rangeStart, rangeEnd]);

    const fetchData = useCallback(async () => {
        if (!profile?.id) return;
        try {
            // Paint from the local cache first; the network refresh below then
            // updates the screen in place instead of blanking it behind a spinner.
            if (!loadedFromNetwork.current) {
                const [cachedExp, cachedRec] = await Promise.all([
                    getCachedExpenses(profile.id),
                    getCachedRecurringExpenses(profile.id),
                ]);
                if (cachedExp.length) {
                    setExpenses(cachedExp);
                    setRecurringExpenses(cachedRec);
                    setLoading(false);
                }
            }

            const online = await checkIsOnline();
            const recData = await fetchRecurringExpenses(profile.id);
            setRecurringExpenses(recData || []);

            // Generate today's (and any missed) recurring entries, once per day.
            const today = toLocalDateStr();
            if (recData?.length && online && recurringCheckedOn.current !== today) {
                await processRecurringExpenses(recData);
                recurringCheckedOn.current = today;
            }

            setExpenses((await fetchExpenses(profile.id)) || []);
            loadedFromNetwork.current = true;
        } catch (e) {
            console.error('Error fetching expenses:', e);
        } finally {
            setLoading(false);
        }
    }, [profile?.id]);

    // Refetch on focus so expenses added from Home show up here.
    useFocusEffect(
        useCallback(() => {
            fetchData();
        }, [fetchData])
    );

    const onRefresh = async () => {
        setRefreshing(true);
        await fetchData();
        setRefreshing(false);
    };

    // Process recurring expenses: create daily entries for today and any missed days
    const processRecurringExpenses = async (recurring: any[]) => {
        const today = new Date();
        const todayStr = toLocalDateStr(today);
        const daysInMonth = new Date(today.getFullYear(), today.getMonth() + 1, 0).getDate();

        await Promise.all(recurring.map(async (rec) => {
            const dailyAmount = Number(rec.amount) / daysInMonth;
            const createdDate = new Date(rec.created_at);
            const startStr = toLocalDateStr(createdDate);

            // Check which days from creation to today already have entries
            const { data: existingEntries } = await supabase
                .from('expenses')
                .select('date')
                .eq('recurring_expense_id', rec.id)
                .gte('date', startStr)
                .lte('date', todayStr);

            const existingDates = new Set((existingEntries || []).map((e: any) => e.date));

            // Generate entries for missing days
            const missing: any[] = [];
            const cursor = new Date(Math.max(createdDate.getTime(), new Date(today.getFullYear(), today.getMonth(), 1).getTime()));

            while (toLocalDateStr(cursor) <= todayStr) {
                const dateStr = toLocalDateStr(cursor);
                if (!existingDates.has(dateStr) && dateStr >= startStr) {
                    missing.push({
                        user_id: profile?.id,
                        amount: Math.round(dailyAmount * 100) / 100,
                        description: rec.description,
                        category: rec.category,
                        category_confidence: 1,
                        date: dateStr,
                        recurring_expense_id: rec.id,
                    });
                }
                cursor.setDate(cursor.getDate() + 1);
            }

            if (missing.length > 0) {
                // Two overlapping runs can both see the same day as missing between
                // the read above and this write, which is how duplicate daily charges
                // got created. The unique index on (recurring_expense_id, date) makes
                // the loser a no-op instead of a second charge.
                //
                // That index must NOT be partial: PostgREST emits a bare
                // ON CONFLICT (recurring_expense_id, date), and Postgres cannot infer
                // a partial index without repeating its predicate, so a partial one
                // fails every insert with 42P10.
                const { error } = await supabase.from('expenses').upsert(missing, {
                    onConflict: 'recurring_expense_id,date',
                    ignoreDuplicates: true,
                });
                // Never swallow this. Silently dropping these writes stops recurring
                // expenses from being recorded at all, and nothing on screen says so.
                if (error) throw error;
            }
        }));
    };

    // Save spontaneous expense
    const handleSaveExpense = async () => {
        if (!addAmount || isNaN(Number(addAmount))) {
            Alert.alert(t('common.error'), t('errors.invalidAmount'));
            return;
        }
        if (!addDescription.trim()) {
            Alert.alert(t('common.error'), t('errors.needDescription'));
            return;
        }
        setIsSaving(true);
        try {
            await insertExpense({
                user_id: profile?.id,
                amount: parseFloat(addAmount),
                description: addDescription.trim(),
                category: addCategory,
                category_confidence: 1,
                date: toLocalDateStr(),
            });
            haptics.success();
            setAddAmount(''); setAddDescription(''); setAddCategory('Other');
            setShowAddModal(false);
            fetchData();
        } catch (err: any) {
            Alert.alert(t('common.error'), err.message || 'Failed to save.');
        } finally {
            setIsSaving(false);
        }
    };

    // Save recurring expense
    const handleSaveRecurring = async () => {
        if (!recAmount || isNaN(Number(recAmount))) {
            Alert.alert(t('common.error'), t('errors.invalidAmount'));
            return;
        }
        if (!recDescription.trim()) {
            Alert.alert(t('common.error'), t('errors.needDescription'));
            return;
        }
        setIsSavingRec(true);
        try {
            await insertRecurringExpense({
                user_id: profile?.id,
                amount: parseFloat(recAmount),
                description: recDescription.trim(),
                category: recCategory,
            });
            haptics.success();
            setRecAmount(''); setRecDescription(''); setRecCategory('Other');
            setShowRecurringModal(false);
            recurringCheckedOn.current = null;
            fetchData();
        } catch (err: any) {
            Alert.alert(t('common.error'), err.message || 'Failed to save.');
        } finally {
            setIsSavingRec(false);
        }
    };

    // Deactivate recurring expense
    const deactivateRecurring = async (id: string, description: string) => {
        if (Platform.OS === 'web') {
            const confirmed = window.confirm(`${t('expenses.removeRecurring')}\n${t('expenses.removeRecurringMsg', { description })}`);
            if (confirmed) {
                haptics.warn(); await deactivateRecurringExpense(id);
                fetchData();
            }
        } else {
            Alert.alert(
                t('expenses.removeRecurring'),
                t('expenses.removeRecurringMsg', { description }),
                [
                    { text: t('common.cancel'), style: 'cancel' },
                    {
                        text: t('common.delete'), style: 'destructive',
                        onPress: async () => {
                            haptics.warn(); await deactivateRecurringExpense(id);
                            fetchData();
                        }
                    }
                ]
            );
        }
    };

    // Delete a single expense
    const deleteExpenseHandler = async (id: string) => {
        if (Platform.OS === 'web') {
            const confirmed = window.confirm(`${t('expenses.deleteExpense')}\n${t('expenses.deleteConfirm')}`);
            if (confirmed) {
                setShowActionSheet(false);
                haptics.warn(); await deleteExpense(id);
                setSelectedExpense(null);
                fetchData();
            }
        } else {
            Alert.alert(t('expenses.deleteExpense'), t('expenses.deleteConfirm'), [
                { text: t('common.cancel'), style: 'cancel' },
                {
                    text: t('common.delete'), style: 'destructive',
                    onPress: async () => {
                        haptics.warn(); await deleteExpense(id);
                        setShowActionSheet(false);
                        setSelectedExpense(null);
                        fetchData();
                    }
                }
            ]);
        }
    };

    // Open action sheet on long-press
    const handleExpenseLongPress = (expense: any) => {
        setSelectedExpense(expense);
        setShowActionSheet(true);
    };

    // Open edit modal
    const openEditModal = () => {
        if (!selectedExpense) return;
        setEditAmount(String(selectedExpense.amount));
        setEditDescription(selectedExpense.description || '');
        setEditCategory(selectedExpense.category || 'Other');
        setShowActionSheet(false);
        setShowEditModal(true);
    };

    // Save edited expense
    const handleSaveEdit = async () => {
        if (!editAmount || isNaN(Number(editAmount))) {
            Alert.alert(t('common.error'), t('errors.invalidAmount'));
            return;
        }
        if (!editDescription.trim()) {
            Alert.alert(t('common.error'), t('errors.needDescription'));
            return;
        }
        setIsUpdating(true);
        try {
            await updateExpense(selectedExpense.id, {
                amount: parseFloat(editAmount),
                description: editDescription.trim(),
                category: editCategory,
            });
            haptics.success();
            setShowEditModal(false);
            setSelectedExpense(null);
            fetchData();
        } catch (err: any) {
            Alert.alert(t('common.error'), err.message || 'Failed to update.');
        } finally {
            setIsUpdating(false);
        }
    };

    const formatCurrency = (amount: number) => formatMoney(amount, profile?.currency || 'USD');

    // Tapping a slice or legend row filters the list to that category; tap again to clear.
    const toggleCategory = (category: string) => {
        haptics.select();
        setSelectedCategory((cur) => (cur === category ? null : category));
    };
    const periodTotal = summaryData.reduce((acc, curr) => acc + (Number(curr.total) || 0), 0);
    const selectedSlice = summaryData.find((d) => d.category === selectedCategory);

    // Group expenses by date. Scoped to the selected period like the chart above:
    // rendering every expense ever kept growing (recurring costs add a row a day)
    // until the whole screen crawled, and it disagreed with the chart total.
    // A search ignores the period: looking for "uber" should find last month's too.
    const { grouped, sortedDates, matchCount, matchTotal } = useMemo(() => {
        const grouped: Record<string, any[]> = {};
        let matchCount = 0;
        let matchTotal = 0;
        expenses
            .filter(e => searching
                ? matchesSearch(search, [e.description, e.category, categoryLabel(e.category)], Number(e.amount))
                : e.date >= rangeStart && e.date <= rangeEnd)
            .filter(e => !selectedCategory || e.category === selectedCategory)
            .forEach(e => {
                const d = e.date;
                if (!grouped[d]) grouped[d] = [];
                grouped[d].push(e);
                matchCount += 1;
                matchTotal += Number(e.amount);
            });
        return { grouped, sortedDates: Object.keys(grouped).sort((a, b) => b.localeCompare(a)), matchCount, matchTotal };
    }, [expenses, rangeStart, rangeEnd, selectedCategory, search, searching]);
    const shownDates = searching ? sortedDates.slice(0, searchDays) : sortedDates;

    // Reusable category picker modal content
    const getCatColor = (cat: string) => CATEGORY_COLORS[cat] || customCategoryColors[cat] || '#6B7280';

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

    const CategoryPickerContent = ({ value, onChange, show, setShow }: any) => {
        const allCats = [...CATEGORIES, ...customCategories];
        return (
        <>
            <TouchableOpacity
                style={[styles.dropdownBtn, { backgroundColor: inputBg, borderColor }]}
                onPress={() => setShow(!show)}
            >
                <View style={styles.dropdownRow}>
                    {getCategoryIcon(value, primaryColor)}
                    <Text style={[styles.dropdownText, { color: textColor }]}>{value}</Text>
                </View>
                <ChevronDown color={secondaryText} size={20} />
            </TouchableOpacity>
            {show && (
                <View style={[styles.pickerList, { backgroundColor: inputBg, borderColor, zIndex: 9999 }]}>
                    <ScrollView style={{ maxHeight: 220 }} nestedScrollEnabled>
                        {allCats.map(cat => (
                            <TouchableOpacity
                                key={cat}
                                style={[styles.pickerItem, value === cat && { backgroundColor: isDark ? '#2D2D44' : '#E0E7FF' }]}
                                onPress={() => { onChange(cat); setShow(false); setShowAddCustomCat(false); }}
                            >
                                <View style={styles.dropdownRow}>
                                    {getCategoryIcon(cat, value === cat ? primaryColor : secondaryText)}
                                    <Text style={[styles.pickerItemText, { color: value === cat ? primaryColor : textColor }]}>{cat}</Text>
                                </View>
                                {value === cat && <Check color={primaryColor} size={16} />}
                            </TouchableOpacity>
                        ))}
                        {!showAddCustomCat ? (
                            <TouchableOpacity
                                style={[styles.pickerItem, { marginTop: 8, borderTopWidth: 1, borderTopColor: borderColor }]}
                                onPress={() => setShowAddCustomCat(true)}
                            >
                                <View style={styles.dropdownRow}>
                                    <Plus color={primaryColor} size={20} />
                                    <Text style={[styles.pickerItemText, { color: primaryColor }]}>Agregar Personalizado</Text>
                                </View>
                            </TouchableOpacity>
                        ) : (
                            <View style={[styles.pickerItem, { flexDirection: 'column', alignItems: 'stretch', marginTop: 8, borderTopWidth: 1, borderTopColor: borderColor }]}>
                                <TextInput
                                    style={{ color: textColor, height: 40, borderWidth: 1, borderColor, borderRadius: 8, paddingHorizontal: 8, marginBottom: 8 }}
                                    placeholder="Nueva Categoría"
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
                                <TouchableOpacity style={{ backgroundColor: primaryColor, borderRadius: 8, padding: 8, alignItems: 'center' }} onPress={handleAddCustomCategory}>
                                    <Text style={{ color: '#fff', fontWeight: 'bold' }}>Guardar</Text>
                                </TouchableOpacity>
                            </View>
                        )}
                    </ScrollView>
                </View>
            )}
        </>
        );
    };

    const renderExpense = (expense: any, nested = false) => (
        <TouchableOpacity
            key={expense.id}
            style={[styles.expenseItem, { backgroundColor: cardBg }, nested && styles.nestedItem]}
            onPress={() => { haptics.tap(); handleExpenseLongPress(expense); }}
            onLongPress={() => handleExpenseLongPress(expense)}
            activeOpacity={0.7}
        >
            <View style={[styles.iconBox, { backgroundColor: getCatColor(expense.category) + (isDark ? '33' : '1F') }]}>
                {getCategoryIcon(expense.category, getCatColor(expense.category))}
            </View>
            <View style={styles.expenseInfo}>
                <Text style={[styles.expenseTitle, { color: textColor }]} numberOfLines={1}>
                    {expense.description}
                </Text>
                <Text style={[styles.expenseCategory, { color: secondaryText }]}>
                    {categoryLabel(expense.category)}
                    {expense.recurring_expense_id ? ` · ${t('expenses.monthlyLabel')}` : ''}
                </Text>
            </View>
            <Text style={[styles.expenseAmount, { color: textColor }]}>
                -{formatCurrency(Number(expense.amount))}
            </Text>
        </TouchableOpacity>
    );

    return (
        <View style={[styles.container, { backgroundColor: bgColor }]}>
            <ScrollView
                contentContainerStyle={styles.scrollContent}
                keyboardShouldPersistTaps="handled"
                refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={primaryColor} colors={[primaryColor]} />}
            >
                {/* Header */}
                <View style={[styles.header, { backgroundColor: cardBg, borderBottomColor: borderColor }]}>
                    <Text style={[styles.headerTitle, { color: textColor }]}>{t('expenses.title')}</Text>
                </View>

                {/* ====== Filters ====== */}
                <View style={[styles.filtersContainer, { zIndex: 3000 }]}>
                    <View style={[styles.dropdownWrapper, { zIndex: 3000 }]}>
                        <DropDownPicker
                            open={periodOpen}
                            value={slicerRange}
                            items={periodItems}
                            setOpen={setPeriodOpen}
                            setValue={setSlicerRange}
                            setItems={setPeriodItems}
                            onChangeValue={(val) => {
                                if (val === 'Custom Range') setShowCustomDateModal(true);
                            }}
                            theme={isDark ? "DARK" : "LIGHT"}
                            style={{ backgroundColor: inputBg, borderColor }}
                            dropDownContainerStyle={{ backgroundColor: inputBg, borderColor }}
                            textStyle={{ color: textColor }}
                        />
                    </View>
                    <View style={[styles.dropdownWrapper, { zIndex: 2000, marginTop: 10 }]}>
                        <DropDownPicker
                            open={categoryOpen}
                            value={selectedCategory || 'All'}
                            items={categoryItems}
                            setOpen={setCategoryOpen}
                            setValue={(valOrCallback) => {
                                const val = typeof valOrCallback === 'function' ? valOrCallback(selectedCategory) : valOrCallback;
                                setSelectedCategory(val === 'All' ? null : val);
                            }}
                            setItems={setCategoryItems}
                            theme={isDark ? "DARK" : "LIGHT"}
                            style={{ backgroundColor: inputBg, borderColor }}
                            dropDownContainerStyle={{ backgroundColor: inputBg, borderColor }}
                            textStyle={{ color: textColor }}
                        />
                    </View>
                </View>

                {/* ====== Slicer & Chart ====== */}
                <View style={[styles.chartContainer, { backgroundColor: cardBg, borderBottomColor: borderColor }]}>

                    <View style={styles.chartWrapper}>
                        {loading ? (
                            <View style={styles.chartRow}>
                                <Skeleton color={isDark ? '#2A2A2A' : '#E5E7EB'} style={{ width: 150, height: 150, borderRadius: 75 }} />
                                <View style={[styles.legendCol, { gap: 12 }]}>
                                    {[0, 1, 2].map((i) => (
                                        <Skeleton key={i} color={isDark ? '#2A2A2A' : '#E5E7EB'} style={{ height: 28, borderRadius: 8 }} />
                                    ))}
                                </View>
                            </View>
                        ) : summaryData.length > 0 ? (
                            <View style={styles.chartRow}>
                                <View style={styles.chartCol}>
                                    <PieChart
                                        donut
                                        innerRadius={55}
                                        radius={75}
                                        innerCircleColor={cardBg}
                                        data={summaryData.map(item => ({
                                            value: Number(item.total) || 0,
                                            color: getCatColor(item.category),
                                        }))}
                                        focusOnPress
                                        toggleFocusOnPress
                                        focusedPieIndex={summaryData.findIndex(d => d.category === selectedCategory)}
                                        extraRadius={6}
                                        onPress={(_: unknown, index: number) => toggleCategory(summaryData[index].category)}
                                        centerLabelComponent={() => (
                                            <View style={{ justifyContent: 'center', alignItems: 'center', maxWidth: 100 }}>
                                                <Text style={{ fontSize: 16, color: textColor, fontWeight: 'bold' }} numberOfLines={1} adjustsFontSizeToFit>
                                                    {formatCurrency(selectedSlice ? selectedSlice.total : periodTotal)}
                                                </Text>
                                                <Text style={{ fontSize: 11, color: secondaryText }} numberOfLines={1}>
                                                    {selectedSlice ? categoryLabel(selectedSlice.category) : 'Total'}
                                                </Text>
                                            </View>
                                        )}
                                    />
                                </View>
                                <View style={styles.legendCol}>
                                    <ScrollView style={{ maxHeight: 160 }} showsVerticalScrollIndicator={false}>
                                        {summaryData.map((item) => {
                                            const val = Number(item.total) || 0;
                                            const perc = periodTotal > 0 ? ((val / periodTotal) * 100).toFixed(1) : '0';
                                            const dimmed = selectedCategory !== null && selectedCategory !== item.category;
                                            return (
                                                <TouchableOpacity
                                                    key={item.category}
                                                    style={[styles.legendItem, { opacity: dimmed ? 0.4 : 1 }]}
                                                    onPress={() => toggleCategory(item.category)}
                                                    accessibilityRole="button"
                                                    accessibilityState={{ selected: selectedCategory === item.category }}
                                                >
                                                    <View style={[styles.legendColor, { backgroundColor: getCatColor(item.category) }]} />
                                                    <View style={{ flex: 1 }}>
                                                        <Text style={{ color: textColor, fontSize: 13, fontWeight: selectedCategory === item.category ? '700' : '500' }}>
                                                            {categoryLabel(item.category)}
                                                        </Text>
                                                        <Text style={{ color: secondaryText, fontSize: 11 }}>
                                                            {formatCurrency(val)} ({perc}%)
                                                        </Text>
                                                    </View>
                                                </TouchableOpacity>
                                            )
                                        })}
                                    </ScrollView>
                                </View>
                            </View>
                        ) : (
                            <Text style={[{ color: secondaryText, textAlign: 'center', marginTop: 20 }]}>{t('expenses.noDataPeriod')}</Text>
                        )}
                    </View>
                </View>

                {/* ====== Quick Add Buttons ====== */}
                <View style={styles.actionButtons}>
                    <TouchableOpacity
                        style={[styles.actionBtn, { backgroundColor: primaryColor }]}
                        onPress={() => setShowAddModal(true)}
                    >
                        <Zap color="#FFF" size={18} />
                        <Text style={styles.actionBtnText}>{t('expenses.addExpense')}</Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                        style={[styles.actionBtn, { backgroundColor: '#10B981' }]}
                        onPress={() => setShowRecurringModal(true)}
                    >
                        <RefreshCw color="#FFF" size={18} />
                        <Text style={styles.actionBtnText}>{t('expenses.addMonthly')}</Text>
                    </TouchableOpacity>
                </View>

                {/* ====== Search ====== */}
                <View style={styles.section}>
                    <View style={[styles.searchBar, { backgroundColor: inputBg, borderColor: searchFocused ? primaryColor : borderColor }]}>
                        <Search color={secondaryText} size={18} />
                        <TextInput
                            style={[styles.searchInput, { color: textColor }]}
                            placeholder={t('expenses.searchPlaceholder')}
                            placeholderTextColor={secondaryText}
                            accessibilityLabel={t('expenses.searchPlaceholder')}
                            value={search}
                            onChangeText={changeSearch}
                            onFocus={() => setSearchFocused(true)}
                            onBlur={() => setSearchFocused(false)}
                            autoCorrect={false}
                            returnKeyType="search"
                        />
                        {search !== '' && (
                            <TouchableOpacity
                                hitSlop={12}
                                onPress={() => changeSearch('')}
                                accessibilityRole="button"
                                accessibilityLabel={t('expenses.clearSearch')}
                            >
                                <X color={secondaryText} size={18} />
                            </TouchableOpacity>
                        )}
                    </View>
                    {searching && matchCount > 0 && (
                        <Text style={[styles.searchSummary, { color: secondaryText }]}>
                            {t('expenses.searchResults', { count: matchCount, total: formatCurrency(matchTotal) })}
                        </Text>
                    )}
                </View>

                {/* ====== Active Recurring Expenses ======
                    Hidden while searching so results sit right under the search bar. */}
                {!searching && recurringExpenses.length > 0 && (
                    <View style={styles.section}>
                        <Text style={[styles.sectionTitle, { color: secondaryText }]}>{t('expenses.recurringTitle')}</Text>
                        <View style={[styles.card, { backgroundColor: cardBg }]}>
                            {recurringExpenses.map((rec, i) => {
                                const daysInMonth = new Date(new Date().getFullYear(), new Date().getMonth() + 1, 0).getDate();
                                const dailyAmt = Number(rec.amount) / daysInMonth;
                                return (
                                    <View key={rec.id} style={[
                                        styles.recurringRow,
                                        i < recurringExpenses.length - 1 && { borderBottomWidth: 1, borderBottomColor: borderColor }
                                    ]}>
                                        <View style={[styles.catDot, { backgroundColor: getCatColor(rec.category) }]} />
                                        <View style={styles.recurringInfo}>
                                            <Text style={[styles.recurringName, { color: textColor }]}>{rec.description}</Text>
                                            <Text style={[styles.recurringDetail, { color: secondaryText }]}>
                                                {formatCurrency(Number(rec.amount))}{t('expenses.perMonth')} · {formatCurrency(dailyAmt)}{t('expenses.perDay')} · {categoryLabel(rec.category)}
                                            </Text>
                                        </View>
                                        <TouchableOpacity
                                            hitSlop={12}
                                            onPress={() => deactivateRecurring(rec.id, rec.description)}
                                        >
                                            <Trash2 color="#EF4444" size={18} />
                                        </TouchableOpacity>
                                    </View>
                                );
                            })}
                        </View>
                    </View>
                )}

                {/* Category filters replaced by DropDownPicker */}

                {/* ====== Expense List ====== */}
                <View style={styles.section}>
                    <Text style={[styles.sectionTitle, { color: secondaryText }]}>{t('expenses.recentTitle')}</Text>
                    {loading ? (
                        <View style={{ paddingHorizontal: 20, marginTop: 8 }}>
                            <SkeletonRows color={isDark ? '#2A2A2A' : '#E5E7EB'} rowColor={cardBg} />
                        </View>
                    ) : sortedDates.length === 0 ? (
                        <View style={[styles.emptyState, { backgroundColor: cardBg }]}>
                            <Text style={[styles.emptyText, { color: secondaryText }]}>
                                {expenses.length === 0 ? t('expenses.emptyExpenses')
                                    : searching ? t('expenses.noSearchResults', { query: search.trim() })
                                    : t('expenses.noDataPeriod')}
                            </Text>
                        </View>
                    ) : (
                        <>
                            {shownDates.map(date => {
                                const recurring = grouped[date].filter(e => e.recurring_expense_id);
                                const isOpen = searching ? !closedInSearch.has(date) : openDays.has(date);
                                const Chevron = isOpen ? ChevronDown : ChevronRight;
                                return (
                                    <View key={date}>
                                        <View style={styles.dateRow}>
                                            <Text style={[styles.dateLabel, { color: secondaryText }]}>{formatDay(date)}</Text>
                                            <Text style={[styles.dateLabel, { color: secondaryText }]}>{formatCurrency(sumAmounts(grouped[date]))}</Text>
                                        </View>
                                        {grouped[date].filter(e => !e.recurring_expense_id).map(e => renderExpense(e))}
                                        {recurring.length > 0 && (
                                            <TouchableOpacity
                                                style={[styles.expenseItem, { backgroundColor: cardBg }]}
                                                onPress={() => toggleRecurring(date)}
                                                activeOpacity={0.7}
                                                accessibilityRole="button"
                                                aria-expanded={isOpen}
                                            >
                                                <View style={[styles.iconBox, { backgroundColor: primaryColor + (isDark ? '33' : '1F') }]}>
                                                    <RefreshCw color={isDark ? '#818CF8' : primaryColor} size={20} />
                                                </View>
                                                <View style={styles.expenseInfo}>
                                                    <Text style={[styles.expenseTitle, { color: textColor }]}>{t('expenses.recurringGroup')}</Text>
                                                    <Text style={[styles.expenseCategory, { color: secondaryText }]}>
                                                        {t('expenses.expenseCount', { count: recurring.length })}
                                                    </Text>
                                                </View>
                                                <Text style={[styles.expenseAmount, { color: textColor, marginRight: 6 }]}>
                                                    -{formatCurrency(sumAmounts(recurring))}
                                                </Text>
                                                <Chevron color={secondaryText} size={20} />
                                            </TouchableOpacity>
                                        )}
                                        {isOpen && recurring.map(e => renderExpense(e, true))}
                                    </View>
                                );
                            })}
                            {shownDates.length < sortedDates.length && (
                                <TouchableOpacity
                                    style={styles.showMore}
                                    onPress={() => setSearchDays(n => n + SEARCH_PAGE_DAYS)}
                                    accessibilityRole="button"
                                >
                                    <Text style={[styles.filterText, { color: primaryColor }]}>{t('expenses.showMore')}</Text>
                                </TouchableOpacity>
                            )}
                        </>
                    )}
                </View>
            </ScrollView>

            {/* ====== CUSTOM DATE MODAL ====== */}
            <Modal visible={showCustomDateModal} transparent animationType="slide">
                <View style={styles.modalOverlay}>
                    <View style={[styles.modalCard, { backgroundColor: modalBg }]}>
                        <Text style={[styles.modalTitle, { color: textColor, marginBottom: 16 }]}>{t('periods.customRange')}</Text>
                        
                        <Text style={[styles.fieldLabel, { color: secondaryText }]}>Start Date (YYYY-MM-DD)</Text>
                        <View style={[styles.modalInput, { backgroundColor: inputBg, borderColor, marginBottom: 12 }]}>
                            <TextInput
                                style={[styles.modalTextInput, { color: textColor }]}
                                placeholder="2024-01-01" placeholderTextColor={secondaryText}
                                value={customStart} onChangeText={setCustomStart}
                            />
                        </View>

                        <Text style={[styles.fieldLabel, { color: secondaryText }]}>End Date (YYYY-MM-DD)</Text>
                        <View style={[styles.modalInput, { backgroundColor: inputBg, borderColor }]}>
                            <TextInput
                                style={[styles.modalTextInput, { color: textColor }]}
                                placeholder="2024-12-31" placeholderTextColor={secondaryText}
                                value={customEnd} onChangeText={setCustomEnd}
                            />
                        </View>

                        <TouchableOpacity
                            style={[styles.saveBtn, { backgroundColor: primaryColor }]}
                            onPress={() => {
                                setShowCustomDateModal(false);
                            }}
                        >
                            <Text style={styles.saveBtnText}>{t('common.save')}</Text>
                        </TouchableOpacity>
                        
                        <TouchableOpacity style={{ marginTop: 16, alignItems: 'center' }} onPress={() => setShowCustomDateModal(false)}>
                            <Text style={{ color: secondaryText, fontSize: 16 }}>{t('common.cancel')}</Text>
                        </TouchableOpacity>
                    </View>
                </View>
            </Modal>

            {/* ====== ADD SPONTANEOUS EXPENSE MODAL ====== */}
            <Modal visible={showAddModal} transparent animationType="slide" onRequestClose={() => setShowAddModal(false)}>
                <Pressable style={styles.modalOverlay} onPress={() => { setShowAddModal(false); setShowCatPicker(false); }}>
                    <Pressable style={[styles.modalCard, { backgroundColor: modalBg }]} onPress={() => setShowCatPicker(false)}>
                        <View style={styles.modalHeader}>
                            <Text style={[styles.modalTitle, { color: textColor }]}>{t('expenses.addExpense')}</Text>
                            <TouchableOpacity onPress={() => setShowAddModal(false)}><X color={secondaryText} size={22} /></TouchableOpacity>
                        </View>

                        <Text style={[styles.fieldLabel, { color: secondaryText }]}>{t('common.amount')}</Text>
                        <View style={[styles.modalInput, { backgroundColor: inputBg, borderColor }]}>
                            <Text style={[styles.currencyPfx, { color: secondaryText }]}>{CURRENCY_SYMBOLS[profile?.currency || 'USD'] || '$'}</Text>
                            <TextInput
                                style={[styles.modalTextInput, { color: textColor }]}
                                placeholder="0.00" placeholderTextColor={secondaryText}
                                value={addAmount} keyboardType="decimal-pad" autoFocus
                                onChangeText={t => { const f = t.replace(/[^0-9.]/g, ''); if (f.split('.').length <= 2) setAddAmount(f); }}
                            />
                        </View>

                        <Text style={[styles.fieldLabel, { color: secondaryText }]}>{t('common.description')}</Text>
                        <View style={[styles.modalInput, { backgroundColor: inputBg, borderColor }]}>
                            <TextInput
                                style={[styles.modalTextInput, { color: textColor }]}
                                placeholder="e.g. Coffee" placeholderTextColor={secondaryText}
                                value={addDescription} onChangeText={setAddDescription}
                            />
                        </View>

                        <Text style={[styles.fieldLabel, { color: secondaryText }]}>{t('common.category')}</Text>
                        <CategoryPickerContent value={addCategory} onChange={setAddCategory} show={showCatPicker} setShow={setShowCatPicker} />

                        <TouchableOpacity
                            style={[styles.saveBtn, { backgroundColor: primaryColor, opacity: isSaving ? 0.7 : 1 }]}
                            onPress={handleSaveExpense} disabled={isSaving}
                        >
                            {isSaving ? <ActivityIndicator color="#FFF" /> : <Text style={styles.saveBtnText}>{t('expenses.addExpense')}</Text>}
                        </TouchableOpacity>
                    </Pressable>
                </Pressable>
            </Modal>

            {/* ====== ADD RECURRING EXPENSE MODAL ====== */}
            <Modal visible={showRecurringModal} transparent animationType="slide" onRequestClose={() => setShowRecurringModal(false)}>
                <Pressable style={styles.modalOverlay} onPress={() => { setShowRecurringModal(false); setShowRecCatPicker(false); }}>
                    <Pressable style={[styles.modalCard, { backgroundColor: modalBg }]} onPress={() => setShowRecCatPicker(false)}>
                        <View style={styles.modalHeader}>
                            <Text style={[styles.modalTitle, { color: textColor }]}>{t('expenses.modalRecurringTitle')}</Text>
                            <TouchableOpacity onPress={() => setShowRecurringModal(false)}><X color={secondaryText} size={22} /></TouchableOpacity>
                        </View>
                        <Text style={[styles.modalSubtitle, { color: secondaryText }]}>
                            {t('expenses.modalRecurringSubtitle')}
                        </Text>

                        <Text style={[styles.fieldLabel, { color: secondaryText }]}>{t('expenses.monthlyAmount')}</Text>
                        <View style={[styles.modalInput, { backgroundColor: inputBg, borderColor }]}>
                            <Text style={[styles.currencyPfx, { color: secondaryText }]}>{CURRENCY_SYMBOLS[profile?.currency || 'USD'] || '$'}</Text>
                            <TextInput
                                style={[styles.modalTextInput, { color: textColor }]}
                                placeholder="0.00" placeholderTextColor={secondaryText}
                                value={recAmount} keyboardType="decimal-pad" autoFocus
                                onChangeText={t => { const f = t.replace(/[^0-9.]/g, ''); if (f.split('.').length <= 2) setRecAmount(f); }}
                            />
                        </View>

                        <Text style={[styles.fieldLabel, { color: secondaryText }]}>{t('common.description')}</Text>
                        <View style={[styles.modalInput, { backgroundColor: inputBg, borderColor }]}>
                            <TextInput
                                style={[styles.modalTextInput, { color: textColor }]}
                                placeholder="e.g. Netflix, Rent, Internet" placeholderTextColor={secondaryText}
                                value={recDescription} onChangeText={setRecDescription}
                            />
                        </View>

                        <Text style={[styles.fieldLabel, { color: secondaryText }]}>{t('common.category')}</Text>
                        <CategoryPickerContent value={recCategory} onChange={setRecCategory} show={showRecCatPicker} setShow={setShowRecCatPicker} />

                        {recAmount && !isNaN(Number(recAmount)) && (
                            <View style={[styles.previewBox, { backgroundColor: inputBg }]}>
                                <Text style={[styles.previewText, { color: primaryColor }]}>
                                    ≈ {formatCurrency(Number(recAmount) / new Date(new Date().getFullYear(), new Date().getMonth() + 1, 0).getDate())} / day
                                </Text>
                            </View>
                        )}

                        <TouchableOpacity
                            style={[styles.saveBtn, { backgroundColor: '#10B981', opacity: isSavingRec ? 0.7 : 1 }]}
                            onPress={handleSaveRecurring} disabled={isSavingRec}
                        >
                            {isSavingRec ? <ActivityIndicator color="#FFF" /> : <Text style={styles.saveBtnText}>{t('expenses.addMonthly')}</Text>}
                        </TouchableOpacity>
                    </Pressable>
                </Pressable>
            </Modal>

            {/* ====== ACTION SHEET MODAL ====== */}
            <Modal visible={showActionSheet} transparent animationType="fade" onRequestClose={() => setShowActionSheet(false)}>
                <Pressable style={styles.actionOverlay} onPress={() => setShowActionSheet(false)}>
                    <Pressable style={[styles.actionSheet, { backgroundColor: modalBg }]}>
                        <Text style={[styles.actionTitle, { color: secondaryText }]}>
                            {selectedExpense?.description}
                        </Text>
                        <TouchableOpacity style={styles.actionOption} onPress={openEditModal}>
                            <Pencil color={primaryColor} size={20} />
                            <Text style={[styles.actionOptionText, { color: textColor }]}>{t('common.edit')}</Text>
                        </TouchableOpacity>
                        <TouchableOpacity style={styles.actionOption} onPress={() => selectedExpense && deleteExpenseHandler(selectedExpense.id)}>
                            <Trash2 color="#EF4444" size={20} />
                            <Text style={[styles.actionOptionText, { color: '#EF4444' }]}>{t('common.delete')}</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                            style={[styles.actionCancel, { backgroundColor: inputBg }]}
                            onPress={() => setShowActionSheet(false)}
                        >
                            <Text style={[styles.actionCancelText, { color: textColor }]}>{t('common.cancel')}</Text>
                        </TouchableOpacity>
                    </Pressable>
                </Pressable>
            </Modal>

            {/* ====== EDIT EXPENSE MODAL ====== */}
            <Modal visible={showEditModal} transparent animationType="slide" onRequestClose={() => setShowEditModal(false)}>
                <Pressable style={styles.modalOverlay} onPress={() => { setShowEditModal(false); setShowEditCatPicker(false); }}>
                    <Pressable style={[styles.modalCard, { backgroundColor: modalBg }]} onPress={() => setShowEditCatPicker(false)}>
                        <View style={styles.modalHeader}>
                            <Text style={[styles.modalTitle, { color: textColor }]}>{t('expenses.editExpense')}</Text>
                            <TouchableOpacity onPress={() => setShowEditModal(false)}><X color={secondaryText} size={22} /></TouchableOpacity>
                        </View>

                        <Text style={[styles.fieldLabel, { color: secondaryText }]}>{t('common.amount')}</Text>
                        <View style={[styles.modalInput, { backgroundColor: inputBg, borderColor }]}>
                            <Text style={[styles.currencyPfx, { color: secondaryText }]}>{CURRENCY_SYMBOLS[profile?.currency || 'USD'] || '$'}</Text>
                            <TextInput
                                style={[styles.modalTextInput, { color: textColor }]}
                                placeholder="0.00" placeholderTextColor={secondaryText}
                                value={editAmount} keyboardType="decimal-pad"
                                onChangeText={t => { const f = t.replace(/[^0-9.]/g, ''); if (f.split('.').length <= 2) setEditAmount(f); }}
                            />
                        </View>

                        <Text style={[styles.fieldLabel, { color: secondaryText }]}>{t('common.description')}</Text>
                        <View style={[styles.modalInput, { backgroundColor: inputBg, borderColor }]}>
                            <TextInput
                                style={[styles.modalTextInput, { color: textColor }]}
                                placeholder="e.g. Coffee" placeholderTextColor={secondaryText}
                                value={editDescription} onChangeText={setEditDescription}
                            />
                        </View>

                        <Text style={[styles.fieldLabel, { color: secondaryText }]}>{t('common.category')}</Text>
                        <CategoryPickerContent value={editCategory} onChange={setEditCategory} show={showEditCatPicker} setShow={setShowEditCatPicker} />

                        <TouchableOpacity
                            style={[styles.saveBtn, { backgroundColor: primaryColor, opacity: isUpdating ? 0.7 : 1 }]}
                            onPress={handleSaveEdit} disabled={isUpdating}
                        >
                            {isUpdating ? <ActivityIndicator color="#FFF" /> : <Text style={styles.saveBtnText}>{t('expenses.saveChanges')}</Text>}
                        </TouchableOpacity>
                    </Pressable>
                </Pressable>
            </Modal>
        </View>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1 },
    scrollContent: { paddingBottom: 40 },
    header: { paddingTop: 60, paddingBottom: 16, alignItems: 'center', borderBottomWidth: 1 },
    headerTitle: { fontSize: 20, fontWeight: '700' },

    chartContainer: { paddingBottom: 20, borderBottomWidth: 1 },
    chartWrapper: { alignItems: 'center', justifyContent: 'center', marginTop: 20, minHeight: 200 },

    filtersContainer: { paddingHorizontal: 20, marginTop: 20, marginBottom: 10, position: 'relative' },
    dropdownWrapper: { position: 'relative' },

    chartRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', width: '100%', paddingHorizontal: 10 },
    chartCol: { flex: 1, alignItems: 'center', justifyContent: 'center' },
    legendCol: { flex: 1, paddingLeft: 10 },
    legendItem: { flexDirection: 'row', alignItems: 'center', marginBottom: 12 },
    legendColor: { width: 12, height: 12, borderRadius: 6, marginRight: 8 },

    actionButtons: { flexDirection: 'row', gap: 12, paddingHorizontal: 20, paddingTop: 20 },
    actionBtn: {
        flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
        gap: 8, height: 48, borderRadius: 14,
    },
    actionBtnText: { color: '#FFF', fontSize: 15, fontWeight: '700' },

    section: { paddingHorizontal: 20, marginTop: 20 },
    sectionTitle: { fontSize: 13, fontWeight: '600', letterSpacing: 1, marginBottom: 10 },
    card: {
        borderRadius: 20, overflow: 'hidden',
        shadowColor: '#000', shadowOffset: { width: 0, height: 1 },
        shadowOpacity: 0.05, shadowRadius: 4, elevation: 2,
    },
    recurringRow: { flexDirection: 'row', alignItems: 'center', padding: 16 },
    catDot: { width: 10, height: 10, borderRadius: 5, marginRight: 12 },
    recurringInfo: { flex: 1 },
    recurringName: { fontSize: 15, fontWeight: '600', marginBottom: 2 },
    recurringDetail: { fontSize: 13 },

    filterBar: { paddingHorizontal: 20, marginTop: 20, marginBottom: 4 },
    filterChip: {
        paddingHorizontal: 16, paddingVertical: 8, borderRadius: 20,
        marginRight: 8, backgroundColor: 'transparent',
    },
    filterText: { fontSize: 14, fontWeight: '600' },

    searchBar: {
        flexDirection: 'row', alignItems: 'center', gap: 10, height: 48,
        borderRadius: 14, borderWidth: 1, paddingHorizontal: 14,
    },
    // The bar's border shows focus, so the browser's own outline is dropped.
    searchInput: { flex: 1, minWidth: 0, fontSize: 16, height: '100%', ...(Platform.OS === 'web' && { outlineStyle: 'none' as any }) },
    searchSummary: { fontSize: 13, fontWeight: '600', marginTop: 12 },
    showMore: { height: 48, justifyContent: 'center', alignItems: 'center' },
    dateRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', marginTop: 12, marginBottom: 8 },
    dateLabel: { fontSize: 13, fontWeight: '600', letterSpacing: 0.5 },
    expenseItem: {
        flexDirection: 'row', alignItems: 'center', padding: 14, borderRadius: 16,
        marginBottom: 8,
        shadowColor: '#000', shadowOffset: { width: 0, height: 1 },
        shadowOpacity: 0.03, shadowRadius: 4, elevation: 1,
    },
    nestedItem: { marginLeft: 20 },
    iconBox: { width: 42, height: 42, borderRadius: 14, justifyContent: 'center', alignItems: 'center', marginRight: 12 },
    expenseInfo: { flex: 1 },
    expenseTitle: { fontSize: 15, fontWeight: '600', marginBottom: 2 },
    expenseCategory: { fontSize: 13 },
    expenseAmount: { fontSize: 16, fontWeight: '700' },
    emptyState: { padding: 32, borderRadius: 20, alignItems: 'center', marginHorizontal: 20 },
    emptyText: { fontSize: 16 },

    // Modals
    modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
    modalCard: {
        width: '100%', borderTopLeftRadius: 28, borderTopRightRadius: 28,
        padding: 24, paddingBottom: Platform.OS === 'ios' ? 40 : 24,
        shadowColor: '#000', shadowOffset: { width: 0, height: -8 },
        shadowOpacity: 0.15, shadowRadius: 24, elevation: 10,
    },
    modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 },
    modalTitle: { fontSize: 20, fontWeight: '800' },
    modalSubtitle: { fontSize: 13, marginBottom: 12, lineHeight: 18 },
    fieldLabel: { fontSize: 12, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 6, marginTop: 12 },
    modalInput: { flexDirection: 'row', alignItems: 'center', height: 50, borderRadius: 14, borderWidth: 1, paddingHorizontal: 14 },
    currencyPfx: { fontSize: 17, fontWeight: '700', marginRight: 8 },
    modalTextInput: { flex: 1, fontSize: 16, height: '100%' },
    dropdownBtn: {
        flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
        height: 50, borderRadius: 14, borderWidth: 1, paddingHorizontal: 14,
    },
    dropdownRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    dropdownText: { fontSize: 15, fontWeight: '500' },
    pickerList: { borderRadius: 14, borderWidth: 1, marginTop: 6, overflow: 'hidden' },
    pickerItem: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 10, paddingHorizontal: 14 },
    pickerItemText: { fontSize: 14, fontWeight: '500' },
    previewBox: { marginTop: 12, padding: 12, borderRadius: 12, alignItems: 'center' },
    previewText: { fontSize: 16, fontWeight: '700' },
    saveBtn: { height: 50, borderRadius: 14, justifyContent: 'center', alignItems: 'center', marginTop: 18 },
    saveBtnText: { color: '#FFF', fontSize: 16, fontWeight: '700' },

    // Action Sheet
    actionOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
    actionSheet: { borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 20, paddingBottom: Platform.OS === 'ios' ? 40 : 24 },
    actionTitle: { fontSize: 14, fontWeight: '600', textAlign: 'center', marginBottom: 16 },
    actionOption: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 16, paddingHorizontal: 8 },
    actionOptionText: { fontSize: 17, fontWeight: '600' },
    actionCancel: { marginTop: 10, height: 48, borderRadius: 14, justifyContent: 'center', alignItems: 'center' },
    actionCancelText: { fontSize: 16, fontWeight: '700' },
});
