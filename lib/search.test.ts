// Run: node lib/search.test.ts   (Node >=23 strips the types itself)
import assert from 'node:assert'
import { matchesSearch } from './search.ts'

const cafe = (q: string) => matchesSearch(q, ['Café con leche', 'Food', 'Comida'], 35)

assert.ok(cafe(''))
assert.ok(cafe('   '))
assert.ok(cafe('cafe')) // accents are optional
assert.ok(cafe('CAFÉ'))
assert.ok(cafe('comida')) // translated category
assert.ok(cafe('leche cafe')) // any word order
assert.ok(!cafe('cafe uber')) // every word has to match

// Amounts match from the start, not anywhere inside.
assert.ok(cafe('35'))
assert.ok(cafe('35.00'))
assert.ok(!cafe('5'))

// Rows can come without a description.
assert.ok(matchesSearch('other', [null, 'Other'], 10))
assert.ok(!matchesSearch('uber', [undefined, 'Other'], 10))

console.log('search: all assertions passed')
