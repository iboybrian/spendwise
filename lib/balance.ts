import { toLocalDateStr } from './dates.ts'

export interface Income {
  id: string
  user_id: string
  amount: number
  description?: string | null
  category: string
  /** Local calendar day it was received; for a recurring one, the first month it counts. */
  date: string
  is_recurring: boolean | number
  /** Recurring only: last day it counts. Null while it keeps repeating. */
  end_date?: string | null
}

/** First and last local day of the month containing `d`. */
export function monthRange(d: Date): [string, string] {
  return [
    toLocalDateStr(new Date(d.getFullYear(), d.getMonth(), 1)),
    toLocalDateStr(new Date(d.getFullYear(), d.getMonth() + 1, 0)),
  ]
}

/** Incomes that count in the month: received in it, or repeating through it. */
export function incomesInMonth(incomes: Income[], month: Date): Income[] {
  const [start, end] = monthRange(month)
  return incomes.filter(i => i.is_recurring
    ? i.date <= end && (!i.end_date || i.end_date >= start)
    : i.date >= start && i.date <= end)
}

/**
 * Income against spending for one month.
 *
 * Recurring expenses are recorded one day at a time, so in the current month
 * the days still to come are added as `upcoming`. Without them every month
 * would look positive until its last week.
 */
export function monthBalance(
  incomes: Income[], expenses: any[], recurring: any[], month: Date, today: Date = new Date(),
) {
  const [start, end] = monthRange(month)
  const income = incomesInMonth(incomes, month).reduce((sum, i) => sum + Number(i.amount), 0)

  let spent = 0
  const recordedDays: Record<string, number> = {}
  for (const e of expenses) {
    if (e.date < start || e.date > end) continue
    spent += Number(e.amount)
    if (e.recurring_expense_id) {
      recordedDays[e.recurring_expense_id] = (recordedDays[e.recurring_expense_id] || 0) + 1
    }
  }

  let upcoming = 0
  if (start === monthRange(today)[0]) {
    const daysInMonth = Number(end.slice(8))
    for (const r of recurring) {
      const created = r.created_at ? toLocalDateStr(new Date(r.created_at)) : toLocalDateStr(today)
      const firstDay = created > start ? Number(created.slice(8)) : 1
      const missing = daysInMonth - firstDay + 1 - (recordedDays[r.id] || 0)
      // Same per-day rounding as the rows the Expenses screen generates.
      upcoming += Math.max(0, missing) * (Math.round((Number(r.amount) / daysInMonth) * 100) / 100)
    }
  }

  return { income, spent, upcoming, balance: income - spent - upcoming }
}
