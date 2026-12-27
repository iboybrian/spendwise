export const HISTORY_WEEKS = 4

type ExpenseRow = { date: string; amount: number | string; category: string | null }

/**
 * Average spending by category in the weeks before `weekStart` that have expenses.
 * Only the first `days` days of each one count, so an unfinished week compares fairly.
 */
export function usualSpending(expenses: ExpenseRow[], weekStart: string, days: number) {
  const weeks = new Set<number>()
  const byCategory: Record<string, number> = {}
  for (const e of expenses) {
    const daysBefore = Math.round((Date.parse(weekStart) - Date.parse(e.date)) / 86_400_000)
    weeks.add(Math.ceil(daysBefore / 7))
    const dayOfWeek = (7 - (daysBefore % 7)) % 7 // 0 is the first day of the week
    if (dayOfWeek >= days) continue
    const category = e.category || 'Other'
    byCategory[category] = (byCategory[category] ?? 0) + Number(e.amount)
  }
  for (const category in byCategory) byCategory[category] /= weeks.size
  return { weeks: weeks.size, byCategory }
}
