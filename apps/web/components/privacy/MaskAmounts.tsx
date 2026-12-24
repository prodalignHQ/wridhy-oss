import { Fragment } from 'react'

const AMOUNT = /([+\-−]?₹\s?\d[\d,]*(?:\.\d+)?(?:\s?(?:Cr|L|K|k)\b)?)/

/**
 * For amounts inside a sentence (dialogs, toasts, notes): wraps each one so
 * Privacy Mode masks it and leaves the words around it readable.
 */
export function MaskAmounts({ text }: { text: string }) {
  return text.split(AMOUNT).map((part, i) =>
    // split() puts the captured amounts at the odd positions
    i % 2 ? (
      <span key={i} className="font-mono tabular-nums">{part}</span>
    ) : (
      <Fragment key={i}>{part}</Fragment>
    )
  )
}
