// Bank descriptions are full of reference numbers, so a rule built from the whole
// line would only ever match one transaction. Pick out the payee where the format
// is recognised. The result is always a substring of the description, because
// rules match with "contains".
const PAYEE_PATTERNS = [
  /UPI\/([^/]+)\//i, // ICICI: UPI/<payee>/<vpa>/...
  /^UPI-([^-]+)-/i, // HDFC: UPI-<payee>-<vpa>-...
  /^ACH\/([^/]+)\//i,
  /^(?:NEFT|RTGS|IMPS)-[^-]+-([^-]+)-/i,
]

export function suggestMatchValue(description: string): string {
  for (const pattern of PAYEE_PATTERNS) {
    const payee = description.match(pattern)?.[1]?.trim()
    if (payee) return payee
  }
  return description.trim()
}
