export type SetupStatus = {
  /** An install on someone's own machine */
  isLocal: boolean
  /** A local install with no account to sign in to yet */
  needsSetup: boolean
  /** ...which already holds data that the first account will take over */
  hasExistingData: boolean
}

export async function fetchSetupStatus(): Promise<SetupStatus | null> {
  try {
    const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL || ''}/api/auth/setup-status`)
    return res.ok ? await res.json() : null
  } catch {
    return null
  }
}
