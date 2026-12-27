/** Lowercase without accents, so "cafe" finds "Café". */
const fold = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

/**
 * True when every word of `query` appears in one of `texts`, or is the start of
 * `amount` ("35" finds 35.00 and 350, but not 135). An empty query matches all.
 */
export function matchesSearch(query: string, texts: (string | null | undefined)[], amount: number): boolean {
  const haystack = fold(texts.filter(Boolean).join(' '))
  const amountStr = amount.toFixed(2)
  return fold(query).split(/\s+/).filter(Boolean)
    .every(word => haystack.includes(word) || amountStr.startsWith(word))
}
