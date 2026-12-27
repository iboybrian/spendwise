import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.39.0'
import { HISTORY_WEEKS, totalsByWeek } from './history.ts'

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
const GROQ_API_KEY = Deno.env.get('GROQ_API_KEY')!

const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY)

serve(async () => {
    try {
        // 1. Get all users
        const { data: users, error: usersError } = await supabase.from('users').select('*')
        if (usersError) throw usersError

        const dayStr = (daysAgo: number) => new Date(Date.now() - daysAgo * 86_400_000).toISOString().split('T')[0]
        const today = dayStr(0)
        const weekStart = dayStr(6)

        // Process each user
        for (const user of users) {
            // 2. Fetch this week's expenses plus the previous weeks for comparison
            const { data: expenses, error: expError } = await supabase
                .from('expenses')
                .select('date, amount, category')
                .eq('user_id', user.id)
                .gte('date', dayStr(7 * (HISTORY_WEEKS + 1) - 1))

            if (expError) throw expError

            // 3. Prepare summary data
            const [categories, ...previousWeeks] = totalsByWeek(expenses ?? [], today)
            if (Object.keys(categories).length === 0) continue
            const totalSpent = Math.round(Object.values(categories).reduce((sum, n) => sum + n, 0) * 100) / 100
            const history = previousWeeks.filter((week) => Object.keys(week).length > 0)

            // Reports older than this date were written with the user's name in the
            // prompt and may repeat it; the privacy policy says Groq never gets it.
            const { data: lastReport, error: reportError } = await supabase
                .from('weekly_reports')
                .select('summary_text')
                .eq('user_id', user.id)
                .gte('created_at', '2026-12-27')
                .order('created_at', { ascending: false })
                .limit(1)
                .maybeSingle()
            if (reportError) throw reportError

            // 4. Call Groq API
            const languageLabel = user.language === 'es' ? 'Spanish' : user.language === 'pt' ? 'Portuguese' : 'English'

            const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
                method: 'POST',
                headers: {
                    'Authorization': `Bearer ${GROQ_API_KEY}`,
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({
                    model: 'openai/gpt-oss-20b',
                    // Reasoning model: its thinking counts against max_tokens.
                    reasoning_effort: 'low',
                    max_tokens: 1500,
                    temperature: 0.7,
                    messages: [
                        {
                            role: 'system',
                            content: `You are a friendly financial advisor. Write a warm, personalized weekly spending summary. Be concise (2-3 short paragraphs). Use encouraging tone. Address the reader as "you" and never use a name. Base every comparison and tip only on the numbers given. Plain text, no markdown. Respond in ${languageLabel}.`
                        },
                        {
                            role: 'user',
                            content: `Weekly budget: ${user.weekly_budget} ${user.currency}
Total spent this week: ${totalSpent} ${user.currency}
This week by category: ${JSON.stringify(categories)}
${history.length > 0 ? `Previous weeks by category, most recent first: ${JSON.stringify(history)}` : 'No previous weeks yet: do not mention trends.'}
${lastReport ? `Your previous summary for them: ${lastReport.summary_text}` : ''}
Summarize their spending and note if over/under budget. With previous weeks, say which categories went up or down against their usual spending. With a previous summary, follow up on its advice instead of repeating it. Finish with 1-2 practical tips for next week.`
                        }
                    ]
                })
            })

            const data = await response.json()
            if (!response.ok) throw new Error(`Groq error: ${JSON.stringify(data)}`)

            const summaryText = data.choices[0].message.content

            // 5. Save to database
            await supabase.from('weekly_reports').insert({
                user_id: user.id,
                week_start: weekStart,
                week_end: today,
                total_spent: totalSpent,
                summary_text: summaryText
            })
        }

        return new Response(JSON.stringify({ success: true, processedUsers: users?.length }), {
            headers: { 'Content-Type': 'application/json' },
            status: 200,
        })
    } catch (error) {
        return new Response(JSON.stringify({ error: error.message }), {
            headers: { 'Content-Type': 'application/json' },
            status: 500,
        })
    }
})
