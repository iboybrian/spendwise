import { Screen } from '@/components/screen';
import { Spot } from '@/components/spot';
import { deviceLanguage } from '@/lib/i18n';
import { FONT, RADIUS, cardShadow, useTheme } from '@/lib/theme';
import { useStore } from '@/store/useStore';
import { useRouter } from 'expo-router';
import { Shield } from 'lucide-react-native';
import React from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

/** Public text page: readable without a session, in the visitor's own language. */
export function LegalPage({ page }: { page: 'privacyPage' | 'deletePage' }) {
    const router = useRouter();
    const session = useStore((s) => s.session);
    const { i18n } = useTranslation();
    const t = i18n.getFixedT(session ? i18n.language : deviceLanguage());
    const c = useTheme();

    const sections = t(`${page}.sections`, { returnObjects: true }) as unknown as { title: string; body: string }[];

    return (
        // Opened straight from a link there is nothing to go back to.
        <Screen title={t(`${page}.title`)} onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))}>
            <ScrollView contentContainerStyle={styles.scrollContent}>
                <View style={styles.heroSection}>
                    <Spot><Shield color={c.accent} size={44} /></Spot>
                    <Text style={[styles.heroTitle, { color: c.text }]}>{t(`${page}.heroTitle`)}</Text>
                    <Text style={[styles.heroSubtitle, { color: c.muted }]}>{t(`${page}.heroSubtitle`)}</Text>
                </View>

                <Text style={[styles.lastUpdated, { color: c.muted }]}>{t(`${page}.updated`)}</Text>

                {sections.map((section) => (
                    <View key={section.title} style={[styles.sectionCard, { backgroundColor: c.card }]}>
                        <Text style={[styles.sectionTitle, { color: c.accent }]}>{section.title}</Text>
                        <Text selectable style={[styles.sectionBody, { color: c.text }]}>{section.body}</Text>
                    </View>
                ))}

                <View style={{ height: 40 }} />
            </ScrollView>
        </Screen>
    );
}

const styles = StyleSheet.create({
    scrollContent: { padding: 24, paddingTop: 16 },
    heroSection: { alignItems: 'center', marginBottom: 24 },
    heroTitle: { fontSize: 24, fontFamily: FONT.semibold, textAlign: 'center', marginBottom: 8 },
    heroSubtitle: { fontFamily: FONT.regular, fontSize: 15, textAlign: 'center', lineHeight: 22, paddingHorizontal: 16 },
    lastUpdated: { fontFamily: FONT.regular, fontSize: 13, textAlign: 'center', marginBottom: 20 },
    sectionCard: { borderRadius: RADIUS.card, padding: 20, marginBottom: 14, ...cardShadow },
    sectionTitle: { fontSize: 16, fontFamily: FONT.semibold, marginBottom: 10 },
    sectionBody: { fontFamily: FONT.regular, fontSize: 14, lineHeight: 22 },
});
