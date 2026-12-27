// Run: node supabase/functions/weekly-summary/history.test.ts   (Node >=23 strips the types itself)
import assert from 'node:assert'
import { usualSpending } from './history.ts'

// The week being summarized starts on Monday 2026-12-21.
const rows = [
  { date: '2026-12-20', amount: 7, category: 'Home' },      // Sunday, one week back
  { date: '2026-12-14', amount: '10.50', category: 'Food' }, // Monday, one week back
  { date: '2026-12-13', amount: 9, category: 'Food' },      // Sunday, two weeks back
  { date: '2026-12-08', amount: 3.5, category: 'Food' },    // Tuesday, two weeks back
  { date: '2026-12-07', amount: 4, category: null },        // Monday, two weeks back
]

// Whole weeks: everything counts, averaged over the two weeks that have expenses.
assert.deepStrictEqual(usualSpending(rows, '2026-12-21', 7), { weeks: 2, byCategory: { Home: 3.5, Food: 11.5, Other: 2 } })
// On a Tuesday, only the Mondays and Tuesdays before it count.
assert.deepStrictEqual(usualSpending(rows, '2026-12-21', 2), { weeks: 2, byCategory: { Food: 7, Other: 2 } })
assert.deepStrictEqual(usualSpending([], '2026-12-21', 7), { weeks: 0, byCategory: {} })

console.log('history: all assertions passed')
