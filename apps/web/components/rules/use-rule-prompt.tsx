'use client'

import { useState } from 'react'
import { toast } from 'sonner'
import { RuleDialog, type RuleDraft } from '@/components/rules/rule-dialog'
import { suggestMatchValue } from '@/lib/rule-suggestion'

/**
 * Confirms a category change with a toast that offers to turn it into a rule.
 * Render `ruleDialog` once in the calling component.
 */
export function useRulePrompt() {
  const [draft, setDraft] = useState<RuleDraft | null>(null)

  const notifyCategoryChange = (
    message: string,
    description: string | undefined,
    categoryId: string | null
  ) => {
    // A rule needs a category, so clearing one gets a plain confirmation
    if (!description || !categoryId) {
      toast.success(message)
      return
    }
    toast.success(message, {
      duration: 8000,
      action: {
        label: 'Create rule',
        onClick: () => setDraft({ matchValue: suggestMatchValue(description), categoryId }),
      },
    })
  }

  const ruleDialog = (
    <RuleDialog
      open={draft !== null}
      onClose={() => setDraft(null)}
      draft={draft}
    />
  )

  return { notifyCategoryChange, ruleDialog }
}
