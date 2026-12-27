export const HISTORY_WEEKS = 4

type ExpenseRow = { date: string; amount: number | string; category: string | null }

/** Spending by category per week: [0] is the last 7 days, [1] the 7 days before, and so on. */
export function totalsByWeek(expenses: ExpenseRow[], today: string): Record<string, number>[] {
  const weeks = Array.from({ length: HISTORY_WEEKS + 1 }, () => ({}) as Record<string, number>)
  for (const e of expenses) {
    const daysAgo = Math.round((Date.parse(today) - Date.parse(e.date)) / 86_400_000)
    // "today" is UTC, so east of it an expense can carry tomorrow's date.
    const week = weeks[Math.max(0, Math.floor(daysAgo / 7))]
    if (!week) continue
    const category = e.category || 'Other'
    week[category] = Math.round(((week[category] ?? 0) + Number(e.amount)) * 100) / 100
  }
  return weeks
}
