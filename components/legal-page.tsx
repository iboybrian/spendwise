import { useColorScheme } from '@/hooks/use-color-scheme';
import { deviceLanguage } from '@/lib/i18n';
import { useStore } from '@/store/useStore';
import { useRouter } from 'expo-router';
import { ArrowLeft, Shield } from 'lucide-react-native';
import React from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';

/** Public text page: readable without a session, in the visitor's own language. */
export function LegalPage({ page }: { page: 'privacyPage' | 'deletePage' }) {
    const router = useRouter();
    const session = useStore((s) => s.session);
    const { i18n } = useTranslation();
    const t = i18n.getFixedT(session ? i18n.language : deviceLanguage());
    const colorScheme = useColorScheme();
    const isDark = colorScheme === 'dark';

    const bgColor = isDark ? '#121212' : '#F9FAFB';
    const cardBg = isDark ? '#1E1E1E' : '#FFFFFF';
    const textColor = isDark ? '#FFFFFF' : '#111827';
    const secondaryText = isDark ? '#9CA3AF' : '#6B7280';
    const borderColor = isDark ? '#333333' : '#E0E0E0';
    const primaryColor = '#4F46E5';

    const sections = t(`${page}.sections`, { returnObjects: true }) as unknown as { title: string; body: string }[];

    return (
        <View style={[styles.container, { backgroundColor: bgColor }]}>
            {/* Header */}
            <View style={[styles.header, { backgroundColor: cardBg, borderBottomColor: borderColor }]}>
                <TouchableOpacity
                    // Opened straight from a link there is nothing to go back to.
                    onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
                    style={styles.backButton}
                >
                    <ArrowLeft color={textColor} size={24} />
                </TouchableOpacity>
                <Text style={[styles.headerTitle, { color: textColor }]}>{t(`${page}.title`)}</Text>
                <View style={{ width: 40 }} />
            </View>

            <ScrollView contentContainerStyle={styles.scrollContent}>
                {/* Hero */}
                <View style={styles.heroSection}>
                    <View style={[styles.heroIcon, { backgroundColor: '#DCFCE7' }]}>
                        <Shield color="#16A34A" size={32} />
                    </View>
                    <Text style={[styles.heroTitle, { color: textColor }]}>{t(`${page}.heroTitle`)}</Text>
                    <Text style={[styles.heroSubtitle, { color: secondaryText }]}>{t(`${page}.heroSubtitle`)}</Text>
                </View>

                {/* Last updated */}
                <Text style={[styles.lastUpdated, { color: secondaryText }]}>{t(`${page}.updated`)}</Text>

                {sections.map((section) => (
                    <View
                        key={section.title}
                        style={[styles.sectionCard, { backgroundColor: cardBg, borderColor }]}
                    >
                        <Text style={[styles.sectionTitle, { color: primaryColor }]}>
                            {section.title}
                        </Text>
                        <Text selectable style={[styles.sectionBody, { color: secondaryText }]}>
                            {section.body}
                        </Text>
                    </View>
                ))}

                <View style={{ height: 40 }} />
            </ScrollView>
        </View>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1 },
    header: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingTop: 60,
        paddingBottom: 16,
        paddingHorizontal: 16,
        borderBottomWidth: 1,
    },
    backButton: { width: 40, height: 40, justifyContent: 'center', alignItems: 'center' },
    headerTitle: { fontSize: 18, fontWeight: '700' },
    scrollContent: { padding: 24, paddingTop: 16 },
    heroSection: { alignItems: 'center', marginBottom: 24 },
    heroIcon: {
        width: 72,
        height: 72,
        borderRadius: 20,
        justifyContent: 'center',
        alignItems: 'center',
        marginBottom: 16,
    },
    heroTitle: { fontSize: 24, fontWeight: '800', marginBottom: 8 },
    heroSubtitle: { fontSize: 15, textAlign: 'center', lineHeight: 22, paddingHorizontal: 16 },
    lastUpdated: { fontSize: 13, textAlign: 'center', marginBottom: 20, fontStyle: 'italic' },
    sectionCard: {
        borderRadius: 16,
        padding: 20,
        marginBottom: 14,
        borderWidth: 1,
    },
    sectionTitle: { fontSize: 16, fontWeight: '700', marginBottom: 10 },
    sectionBody: { fontSize: 14.5, lineHeight: 22 },
});
