/**
 * Splits an amount equally between `count` people so that the shares add up to it exactly:
 * the leftover paise go one each to the first people in the list.
 */
export function splitEqually(total: number, count: number): string[] {
  const units = Math.round(Math.abs(total) * 100)
  const base = Math.floor(units / count)
  const extra = units - base * count
  return Array.from({ length: count }, (_, i) => ((base + (i < extra ? 1 : 0)) / 100).toFixed(2))
}
