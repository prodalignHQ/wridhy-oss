const OWNER_HUES = ['indigo', 'emerald', 'rose', 'amber', 'sky', 'violet']

/**
 * A member's colour as a CSS value. Members store a hue name, which is mapped to
 * a theme variable that stays readable in light and dark (DESIGN.md).
 */
export function ownerColor(color?: string | null): string {
  if (!color) return 'var(--viz-other)'
  return OWNER_HUES.includes(color) ? `var(--owner-${color})` : color
}
