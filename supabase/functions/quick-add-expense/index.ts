// Registers one expense from a spoken/typed sentence or explicit fields.
// Called by phone shortcuts (HTTP Shortcuts / Tasker) and, later, an MCP server.
//
// Auth is a personal token (see supabase/quick-add-token.sql), NOT a Supabase
// JWT, so deploy without gateway JWT verification:
//   supabase functions deploy quick-add-expense --no-verify-jwt
//
// POST  Authorization: Bearer sw_...
// Body  { "text": "gasté 35 en almuerzo" }
//   or  { "amount": 35, "description": "Almuerzo", "category"?: "Food" }
// Both accept optional "date" (YYYY-MM-DD) or "tz" (IANA zone). Without them the
// day is computed in DEFAULT_TZ: expense dates are calendar days, and the server
// clock is UTC, which would stamp an evening expense in Guatemala with tomorrow.
import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.39.0'

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
const DEFAULT_TZ = Deno.env.get('DEFAULT_TZ') ?? 'America/Guatemala'
const MAX_AMOUNT = 10_000_000

const admin = createClient(SUPABASE_URL, SERVICE_KEY)

const validCategories = ['Food', 'Transport', 'Entertainment', 'Health', 'Shopping', 'Home', 'Education', 'Other']

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

class HttpError extends Error {
  constructor(public status: number, message: string) { super(message) }
}

async function sha256Hex(s: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('')
}

/** `YYYY-MM-DD` of "today" in the given IANA zone (en-CA formats as ISO). */
function todayIn(tz: string): string {
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
  } catch {
    throw new HttpError(400, `Invalid tz: ${tz}`)
  }
}

function validDate(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false
  const d = new Date(`${s}T00:00:00Z`)
  return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(s)
}

/** Reuses the existing Groq prompts instead of duplicating them here. */
async function categorize(body: Record<string, unknown>): Promise<any> {
  const res = await fetch(`${SUPABASE_URL}/functions/v1/categorize-expense`, {
    method: 'POST',
    headers: { 'Authorization': `Bearer ${SERVICE_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  const data = await res.json().catch(() => ({}))
  return res.ok ? data : null
}

serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'Use POST' }, 405)

  try {
    // --- auth: token -> user ---
    const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '').trim()
    if (!token.startsWith('sw_')) throw new HttpError(401, 'Missing or invalid token')
    const { data: row, error: tokenErr } = await admin
      .from('quick_add_tokens')
      .select('user_id')
      .eq('token_hash', await sha256Hex(token))
      .is('revoked_at', null)
      .maybeSingle()
    if (tokenErr) throw tokenErr
    if (!row) throw new HttpError(401, 'Missing or invalid token')
    const userId: string = row.user_id

    // --- input ---
    const input = await req.json().catch(() => { throw new HttpError(400, 'Body must be JSON') })
    const date = input.date ? String(input.date) : todayIn(input.tz ? String(input.tz) : DEFAULT_TZ)
    if (!validDate(date)) throw new HttpError(400, `Invalid date: ${date} (expected YYYY-MM-DD)`)

    let amount: number | null
    let description: string | null
    let category: string
    let confidence: number

    if (input.text) {
      const parsed = await categorize({ text: String(input.text) })
      if (!parsed) throw new HttpError(502, 'Could not parse the sentence')
      amount = parsed.amount
      description = parsed.description
      category = parsed.category
      confidence = parsed.confidence
    } else {
      amount = Number(input.amount)
      description = input.description ? String(input.description).trim() : null
      if (!description) throw new HttpError(400, 'Missing description')
      const given = validCategories.find(c => c.toLowerCase() === String(input.category ?? '').toLowerCase())
      if (given) {
        category = given
        confidence = 1
      } else {
        const parsed = await categorize({ description, amount })
        category = parsed?.category ?? 'Other'
        confidence = parsed?.confidence ?? 0
      }
    }

    // Never guess an amount: a wrong number would be saved with nothing on screen to catch it.
    if (amount === null || !Number.isFinite(amount) || amount <= 0 || amount > MAX_AMOUNT) {
      throw new HttpError(422, 'No valid amount found. Nothing was saved.')
    }
    if (!description) description = 'Gasto'

    // --- write ---
    const expense = {
      id: crypto.randomUUID(), // client-style id, same as the app (see CLAUDE.md)
      user_id: userId,
      amount,
      description,
      category,
      category_confidence: confidence,
      date,
    }
    const { error: insertErr } = await admin.from('expenses').insert(expense)
    if (insertErr) throw insertErr

    const { data: profile } = await admin.from('users').select('language').eq('id', userId).maybeSingle()
    const en = profile?.language === 'en'
    return json({
      ok: true,
      expense,
      message: en
        ? `Saved: ${description} ${amount} (${category}) on ${date}`
        : `Registrado: ${description} ${amount} (${category}) el ${date}`,
    })
  } catch (error) {
    if (error instanceof HttpError) return json({ ok: false, error: error.message }, error.status)
    const message = error instanceof Error ? error.message : JSON.stringify(error)
    return json({ ok: false, error: message }, 500)
  }
})
