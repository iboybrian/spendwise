// Run: node supabase/functions/weekly-summary/history.test.ts   (Node >=23 strips the types itself)
import assert from 'node:assert'
import { totalsByWeek } from './history.ts'

const weeks = totalsByWeek([
  { date: '2026-12-28', amount: 1, category: 'Food' },     // tomorrow (timezone east of UTC)
  { date: '2026-12-27', amount: '10.10', category: 'Food' },
  { date: '2026-12-21', amount: 5.2, category: 'Food' },   // 6 days ago: still this week
  { date: '2026-12-20', amount: 7, category: 'Home' },     // 7 days ago: previous week
  { date: '2026-11-23', amount: 3, category: null },       // 34 days ago: oldest week
  { date: '2026-11-22', amount: 99, category: 'Home' },    // 35 days ago: out of range
], '2026-12-27')

assert.deepStrictEqual(weeks, [{ Food: 16.3 }, { Home: 7 }, {}, {}, { Other: 3 }])

console.log('history: all assertions passed')
