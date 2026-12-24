// Screenshots for docs/manual/categories-and-rules.md
export default {
  seed: 'fresh',
  start: '/transactions',
  sources: ['apps/web/app/(app)/transactions', 'apps/web/app/(app)/rules', 'apps/web/components/transactions', 'apps/web/components/rules', 'packages/rules-engine/src', 'packages/db/src/defaults.ts'],
  async run({ p, go, click, shot, button, dialog, importSample }) {
    await importSample()
    await go('/transactions')
    const popover = () => p.locator('[data-slot=popover-content]').last()
    const cell = p.locator('tbody tr').filter({ hasText: 'RAPIDO' }).first().locator('td').nth(3).locator('button').first()
    await click(cell)
    await shot('01-pick-category', { marks: [cell] })
    await click(popover().getByText('Utilities', { exact: true }))
    const create = button('Create rule')
    await create.waitFor()
    await shot('02-rule-offer', { marks: [create] })
    await click(create)
    await shot('03-rule-from-change', { frame: dialog() })
    await click(dialog().getByRole('button', { name: 'Create Rule' }))

    await go('/rules')
    await shot('04-rules', { marks: [button('New Rule'), button('Re-apply Rules')] })
    await click(button('New Rule'))
    await dialog().locator('input').first().fill('SWIGGY')
    await click(dialog().getByText('Entertainment', { exact: true }).first())
    await click(popover().getByText('Food & Dining', { exact: true }))
    await shot('05-new-rule', { frame: dialog() })
    await click(dialog().getByRole('button', { name: 'Cancel' }))

    await click(button('New Category'))
    await dialog().locator('input').first().fill('Pet Care')
    await shot('06-new-category', { frame: dialog() })
  },
}
