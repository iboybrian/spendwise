import { useRouter } from 'expo-router';
import { Shield } from 'lucide-react-native';
import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { Screen } from '@/components/screen';
import { Spot } from '@/components/spot';
import { FONT, RADIUS, cardShadow, useTheme } from '@/lib/theme';

export default function PrivacyScreen() {
    const router = useRouter();
    const c = useTheme();

    const sections = [
        {
            title: '1. Information We Collect',
            body: `SpendWise collects the following information to provide and improve the service:\n\n• Account Information: Your email address and display name, used for authentication and personalization.\n\n• Financial Inputs: Expense and income amounts, descriptions, categories, and budget settings that you enter manually. This data is used solely to provide you with spending insights and reports.\n\n• Usage Data: Basic app interaction data (e.g., session activity) to maintain your logged-in state and refresh tokens.`,
        },
        {
            title: '2. How We Use Your Data',
            body: `Your data is used exclusively to:\n\n• Authenticate your account and maintain your session.\n• Display your expenses, budgets, and weekly reports.\n• Provide personalized spending insights.\n\nWe do not sell, rent, or share your personal data with third parties for marketing purposes.`,
        },
        {
            title: '3. Data Storage & Security',
            body: `All data is stored securely using Supabase, a trusted open-source backend platform. Supabase provides:\n\n• Encrypted data transmission (HTTPS/TLS).\n• Row Level Security (RLS) policies ensuring you can only access your own data.\n• Secure authentication via Supabase Auth with token-based sessions.\n\nYour password is never stored in plain text — it is hashed and managed entirely by Supabase Auth.`,
        },
        {
            title: '4. Data Retention',
            body: `Your data is retained as long as your account is active. If you delete your account, all associated data (profile, expenses, recurring expenses, incomes, and reports) will be permanently removed from our database.`,
        },
        {
            title: '5. Your Rights',
            body: `You have the right to:\n\n• Access all data associated with your account (visible within the app).\n• Update or correct your personal information via the Profile screen.\n• Request deletion of your account and all associated data by contacting us.\n• Export your expense data at any time.`,
        },
        {
            title: '6. Third-Party Services & AI',
            body: `SpendWise uses the following third-party services:\n\n• Supabase — for authentication, database, and storage.\n• Google Sign-In (optional) — for OAuth-based login.\n• Groq API (Llama 3) — for automated expense categorization and financial insights.\n\nArtificial Intelligence and Data Processing:\nTo provide enhanced features like automated financial insights, we may share anonymized, non-personally identifiable transaction data (such as expense amounts, dates, and category descriptions) with secure, third-party Artificial Intelligence (AI) service providers. These providers act strictly as data processors and do not use your personal financial data to train their public models. We do not share your name, email, or direct identifying information with these AI services.`,
        },
        {
            title: '7. Changes to This Policy',
            body: `We may update this Privacy Policy from time to time. Any changes will be reflected within the app. Continued use of SpendWise after changes constitutes acceptance of the updated policy.`,
        },
        {
            title: '8. Contact',
            body: `If you have questions about this Privacy Policy or your data, please reach out to us at:\n\n• Email: brianjosue1900@gmail.com\n• WhatsApp: +502 5363 8941`,
        },
    ];

    return (
        <Screen title="Privacy & Security" onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))}>

            <ScrollView contentContainerStyle={styles.scrollContent}>
                {/* Hero */}
                <View style={styles.heroSection}>
                    <Spot><Shield color={c.accent} size={44} /></Spot>
                    <Text style={[styles.heroTitle, { color: c.text }]}>Your Privacy Matters</Text>
                    <Text style={[styles.heroSubtitle, { color: c.muted }]}>
                        SpendWise is committed to protecting your personal and financial data.
                    </Text>
                </View>

                {/* Last updated */}
                <Text style={[styles.lastUpdated, { color: c.muted }]}>
                    Last updated: March 20, 2026
                </Text>

                {/* Policy Sections */}
                {sections.map((section, index) => (
                    <View
                        key={index}
                        style={[styles.sectionCard, { backgroundColor: c.card }]}
                    >
                        <Text style={[styles.sectionTitle, { color: c.accent }]}>
                            {section.title}
                        </Text>
                        <Text style={[styles.sectionBody, { color: c.text }]}>
                            {section.body}
                        </Text>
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
    heroTitle: { fontSize: 24, fontFamily: FONT.semibold, marginBottom: 8 },
    heroSubtitle: { fontFamily: FONT.regular, fontSize: 15, textAlign: 'center', lineHeight: 22, paddingHorizontal: 16 },
    lastUpdated: { fontFamily: FONT.regular, fontSize: 13, textAlign: 'center', marginBottom: 20, },
    sectionCard: {
        borderRadius: RADIUS.card,
        padding: 20,
        marginBottom: 14,
        ...cardShadow,
    },
    sectionTitle: { fontSize: 16, fontFamily: FONT.semibold, marginBottom: 10 },
    sectionBody: { fontFamily: FONT.regular, fontSize: 14, lineHeight: 22 },
});
