import React, { useState, useEffect, useRef } from 'react';
import { View, Text, TextInput, TouchableOpacity, StyleSheet, KeyboardAvoidingView, Platform, ScrollView, ActivityIndicator, Alert } from 'react-native';
import { useRouter } from 'expo-router';
import { useStore } from '@/store/useStore';
import { supabase } from '@/lib/supabase';
import { insertExpense } from '@/lib/data';
import { toLocalDateStr } from '@/lib/dates';
import { checkIsOnline } from '@/lib/connectivity';
import * as haptics from '@/lib/haptics';
import { Screen } from '@/components/screen';
import { FONT, RADIUS, cardShadow, useTheme } from '@/lib/theme';
import { Coffee, Car, Film, Heart, ShoppingBag, Home, Book, Package, ChevronDown, Check } from 'lucide-react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

const CATEGORIES = ['Food', 'Transport', 'Entertainment', 'Health', 'Shopping', 'Home', 'Education', 'Other'];

const CATEGORY_COLORS: Record<string, string> = {
    Food: '#F97316', Transport: '#3B82F6', Entertainment: '#A855F7',
    Health: '#EF4444', Shopping: '#EC4899', Home: '#14B8A6',
    Education: '#6366F1', Other: '#6B7280',
};

const getCategoryIcon = (category: string, color: string) => {
    switch (category) {
        case 'Food': return <Coffee color={color} size={24} />;
        case 'Transport': return <Car color={color} size={24} />;
        case 'Entertainment': return <Film color={color} size={24} />;
        case 'Health': return <Heart color={color} size={24} />;
        case 'Shopping': return <ShoppingBag color={color} size={24} />;
        case 'Home': return <Home color={color} size={24} />;
        case 'Education': return <Book color={color} size={24} />;
        default: return <Package color={color} size={24} />;
    }
};

export default function AddExpenseScreen() {
    const router = useRouter();
    const { profile } = useStore();
    const c = useTheme();

    const [amount, setAmount] = useState('');
    const [description, setDescription] = useState('');
    const [category, setCategory] = useState('Other');
    const [confidence, setConfidence] = useState(0);
    const [date, setDate] = useState(toLocalDateStr());

    const [isCategorizing, setIsCategorizing] = useState(false);
    const [isSaving, setIsSaving] = useState(false);
    const [showCategoryPicker, setShowCategoryPicker] = useState(false);

    const typingTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

    const [customCategories, setCustomCategories] = useState<string[]>([]);
    const [customCategoryColors, setCustomCategoryColors] = useState<Record<string, string>>({});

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

    const getCatColor = (cat: string) => CATEGORY_COLORS[cat] || customCategoryColors[cat] || '#6B7280';


    const handleDescriptionChange = (text: string) => {
        setDescription(text);

        if (typingTimer.current) {
            clearTimeout(typingTimer.current);
        }

        if (text.length > 3) {
            typingTimer.current = setTimeout(() => {
                categorizeExpense(text);
            }, 800);
        }
    };

    const categorizeExpense = async (text: string) => {
        const online = await checkIsOnline();
        if (!online) return; // Skip AI categorization when offline

        setIsCategorizing(true);
        try {
            const { data, error } = await supabase.functions.invoke('categorize-expense', {
                body: { description: text }
            });

            if (error) throw error;

            if (data && data.category) {
                setCategory(data.category);
                setConfidence(data.confidence || 0);
            }
        } catch (err) {
            console.log('AI categorization failed, defaulting to Other', err);
        } finally {
            setIsCategorizing(false);
        }
    };

    const handleSave = async () => {
        if (!amount || isNaN(Number(amount))) {
            Alert.alert('Error', 'Please enter a valid amount.');
            return;
        }
        if (!description) {
            Alert.alert('Error', 'Please enter a description.');
            return;
        }

        setIsSaving(true);
        try {
            await insertExpense({
                user_id: profile?.id,
                amount: parseFloat(amount),
                description,
                category,
                category_confidence: confidence,
                date,
            });
            haptics.success();

            router.back();
        } catch (err: any) {
            Alert.alert('Error', err.message || 'Failed to save expense.');
        } finally {
            setIsSaving(false);
        }
    };

    return (
        <KeyboardAvoidingView
            style={[styles.container, { backgroundColor: c.header }]}
            behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        >
            <Screen title="Add Expense" onBack={() => router.back()}>

            <ScrollView contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">

                <View style={styles.amountContainer}>
                    <Text style={[styles.currencySymbol, { color: c.text }]}>
                        {profile?.currency === 'ESP' ? '€' : '$'}
                    </Text>
                    <TextInput
                        style={[styles.amountInput, { color: c.text }]}
                        placeholder="0.00"
                        placeholderTextColor={c.muted}
                        value={amount}
                        onChangeText={setAmount}
                        keyboardType="decimal-pad"
                        autoFocus
                    />
                </View>

                <View style={[styles.form, { backgroundColor: c.card, borderColor: c.border }]}>
                    <View style={[styles.inputGroup, { borderBottomColor: c.border }]}>
                        <Text style={[styles.label, { color: c.muted }]}>Description</Text>
                        <TextInput
                            style={[styles.input, { color: c.text, borderBottomColor: c.border }]}
                            placeholder="What did you spend on?"
                            placeholderTextColor={c.muted}
                            value={description}
                            onChangeText={handleDescriptionChange}
                            onBlur={() => {
                                if (description.length > 3 && !isCategorizing) {
                                    categorizeExpense(description);
                                }
                            }}
                        />
                    </View>

                    <View style={[styles.inputGroup, { borderBottomColor: c.border }]}>
                        <Text style={[styles.label, { color: c.muted }]}>Category</Text>
                        <TouchableOpacity
                            style={[styles.categorySelector, { borderBottomColor: c.border }]}
                            onPress={() => setShowCategoryPicker(!showCategoryPicker)}
                        >
                            <View style={styles.categoryRow}>
                                <View style={[styles.iconBox, { backgroundColor: c.soft }]}>
                                    {getCategoryIcon(category, getCatColor(category))}
                                </View>
                                <Text style={[styles.categoryText, { color: c.text }]}>{category}</Text>
                            </View>

                            {isCategorizing ? (
                                <ActivityIndicator color={c.accent} size="small" />
                            ) : (
                                <ChevronDown color={c.muted} size={24} />
                            )}
                        </TouchableOpacity>

                        {showCategoryPicker && (
                            <View style={[styles.categoryPicker, { backgroundColor: c.soft }]}>
                                {[...CATEGORIES, ...customCategories].map(cat => (
                                    <TouchableOpacity
                                        key={cat}
                                        style={styles.categoryOption}
                                        onPress={() => {
                                            setCategory(cat);
                                            setShowCategoryPicker(false);
                                        }}
                                    >
                                        <View style={styles.categoryRow}>
                                            {getCategoryIcon(cat, getCatColor(cat))}
                                            <Text style={[styles.optionText, { color: c.text }]}>{cat}</Text>
                                        </View>
                                        {category === cat && <Check color={c.accent} size={20} />}
                                    </TouchableOpacity>
                                ))}
                            </View>
                        )}
                    </View>

                    <View style={[styles.inputGroup, { borderBottomWidth: 0 }]}>
                        <Text style={[styles.label, { color: c.muted }]}>Date</Text>
                        <TextInput
                            style={[styles.input, { color: c.text, borderBottomWidth: 0 }]}
                            value={date}
                            onChangeText={setDate}
                            placeholder="YYYY-MM-DD"
                            placeholderTextColor={c.muted}
                        />
                    </View>
                </View>

            </ScrollView>

            <View style={[styles.footer, { backgroundColor: c.bg }]}>
                <TouchableOpacity
                    style={[styles.button, { backgroundColor: c.primary, opacity: isSaving ? 0.7 : 1 }]}
                    onPress={handleSave}
                    disabled={isSaving}
                >
                    {isSaving ? (
                        <ActivityIndicator color="#FFF" />
                    ) : (
                        <Text style={styles.buttonText}>Save Expense</Text>
                    )}
                </TouchableOpacity>
            </View>
            </Screen>
        </KeyboardAvoidingView>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1 },
    scrollContent: {
        padding: 24,
    },
    amountContainer: {
        flexDirection: 'row',
        justifyContent: 'center',
        alignItems: 'center',
        marginVertical: 40,
    },
    currencySymbol: {
        fontSize: 36,
        fontFamily: FONT.semibold,
        marginRight: 12,
    },
    amountInput: {
        flexShrink: 1,
        ...(Platform.OS === 'web' && ({ outlineStyle: 'none' } as any)),
        fontSize: 48,
        fontFamily: FONT.semibold,
        minWidth: 150,
    },
    form: {
        borderRadius: RADIUS.card,
        borderWidth: 1,
        paddingHorizontal: 20,
        ...cardShadow,
    },
    inputGroup: {
        paddingVertical: 16,
        borderBottomWidth: 1,
    },
    label: {
        fontSize: 14,
        fontFamily: FONT.medium,
        marginBottom: 8,
    },
    input: {
        ...(Platform.OS === 'web' && ({ outlineStyle: 'none' } as any)),
        fontFamily: FONT.regular, fontSize: 16,
        height: 48,
    },
    categorySelector: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        paddingVertical: 8,
    },
    categoryRow: {
        flexDirection: 'row',
        alignItems: 'center',
    },
    iconBox: {
        width: 40,
        height: 40,
        borderRadius: RADIUS.icon,
        justifyContent: 'center',
        alignItems: 'center',
        marginRight: 16,
    },
    categoryText: {
        fontSize: 16,
        fontFamily: FONT.medium,
    },
    categoryPicker: {
        marginTop: 12,
        borderRadius: RADIUS.card,
        overflow: 'hidden',
    },
    categoryOption: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        padding: 16,
    },
    optionText: {
        fontFamily: FONT.regular, fontSize: 16,
        marginLeft: 12,
    },
    footer: {
        padding: 24,
        paddingBottom: Platform.OS === 'ios' ? 40 : 24,
    },
    button: {
        height: 56,
        borderRadius: RADIUS.card,
        justifyContent: 'center',
        alignItems: 'center',
    },
    buttonText: {
        color: '#FFF',
        fontSize: 18,
        fontFamily: FONT.semibold,
    },
});
