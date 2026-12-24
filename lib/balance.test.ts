// Run: node lib/balance.test.ts   (Node >=23 strips the types itself)
import assert from 'node:assert'
import { incomesInMonth, monthBalance, monthRange, type Income } from './balance.ts'

const dec = new Date(2026, 11, 1), nov = new Date(2026, 10, 1), jan = new Date(2027, 0, 1)
const inc = (over: Partial<Income>): Income =>
  ({ id: 'i', user_id: 'u', amount: 1000, category: 'Salary', date: '2026-12-01', is_recurring: false, ...over })
const exp = (date: string, amount: number, recurring_expense_id: string | null = null) => ({ date, amount, recurring_expense_id })

assert.deepStrictEqual(monthRange(new Date(2026, 1, 15)), ['2026-02-01', '2026-02-28'])

// A one-off counts only in its own month, first and last day included.
for (const date of ['2026-12-01', '2026-12-31']) {
  assert.strictEqual(incomesInMonth([inc({ date })], dec).length, 1)
  assert.strictEqual(incomesInMonth([inc({ date })], nov).length, 0)
  assert.strictEqual(incomesInMonth([inc({ date })], jan).length, 0)
}

// A recurring one counts from its first month until it is stopped.
const salary = inc({ is_recurring: true })
assert.strictEqual(incomesInMonth([salary], nov).length, 0)
assert.strictEqual(incomesInMonth([salary], dec).length, 1)
assert.strictEqual(incomesInMonth([salary], jan).length, 1)
const stopped = inc({ is_recurring: 1, end_date: '2026-12-31' })
assert.strictEqual(incomesInMonth([stopped], dec).length, 1)
assert.strictEqual(incomesInMonth([stopped], jan).length, 0)

// Current month: 310/month is 10 a day. 23 days recorded by the 24th (one still
// missing) leaves 8 days to come.
const today = new Date(2026, 11, 24, 20)
const rent = { id: 'r', amount: 310, created_at: new Date(2026, 5, 1).toISOString() }
const rows = Array.from({ length: 23 }, (_, i) => exp(`2026-12-${String(i + 1).padStart(2, '0')}`, 10, 'r'))
const b = monthBalance([salary], [...rows, exp('2026-12-05', 200), exp('2026-11-30', 999)], [rent], dec, today)
assert.deepStrictEqual(b, { income: 1000, spent: 430, upcoming: 80, balance: 490 })

// Spending more than came in is negative.
assert.strictEqual(monthBalance([salary], [exp('2026-12-02', 1500)], [], dec, today).balance, -500)

// A cost added mid-month only counts from that day (22nd to 31st).
const late = { id: 'l', amount: 310, created_at: new Date(2026, 11, 22, 21).toISOString() }
assert.strictEqual(monthBalance([], [], [late], dec, today).upcoming, 100)
// Created offline: no created_at yet, so it starts today.
assert.strictEqual(monthBalance([], [], [{ id: 'o', amount: 310 }], dec, today).upcoming, 80)

// Past months are closed: nothing is still to come.
assert.strictEqual(monthBalance([], [], [rent], nov, today).upcoming, 0)

console.log('balance: all assertions passed')
