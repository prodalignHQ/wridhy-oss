// Screenshots for docs/manual/household.md
export default {
  seed: 'fresh',
  start: '/transactions',
  sources: ['apps/web/components/profile', 'apps/web/components/transactions', 'apps/web/components/invoices', 'apps/web/app/(app)/invoices', 'apps/web/app/(app)/link-household', 'apps/api/src/routes/owners.ts'],
  async run({ p, go, click, shot, button, dialog, settings, importSample }) {
    await importSample()
    await go('/dashboard')
    await settings('Household')
    const add = dialog().getByRole('button', { name: /Add Person/ }).first()
    await shot('01-household', { marks: [add], frame: dialog() })
    await click(add)
    await dialog().locator('input').first().fill('Rori')
    await shot('02-add-person', { frame: dialog() })
    await click(dialog().getByRole('button', { name: 'Add Member' }))
    await p.locator('[data-sonner-toast]').first().waitFor({ state: 'hidden' })

    const link = dialog().getByRole('button', { name: /Link Profile/ }).first()
    await shot('07-link-profile', { marks: [link], frame: dialog() })
    await click(link)
    await shot('08-invite-link', { frame: dialog() })

    await go('/transactions')
    const popover = () => p.locator('[data-slot=popover-content]').last()
    const owner = p.locator('tbody tr').filter({ hasText: 'SWIGGY' }).first().locator('td').nth(6).locator('button').first()
    await click(owner)
    await click(popover().getByText('Rori', { exact: true }))
    await click(popover().getByText(/^(Pran|Self)/).first())
    await shot('03-split', { marks: [button('Apply', true)] })
    await click(button('Apply', true))

    await go('/invoices')
    await click(button('Create Draft'))
    await shot('04-create-draft')
    await click(p.getByRole('button', { name: 'Create Draft' }).last())
    await shot('05-draft', { marks: [button('Assign rest to account holders'), button(/Generate Invoice/)] })
    await click(button('Assign rest to account holders'))
    await click(button('Assign', true))
    await click(button(/Generate Invoice/))
    await click(p.getByText('Analysis', { exact: true }).first())
    const settle = p.getByRole('heading', { name: 'Settle Up' })
    await settle.scrollIntoViewIfNeeded()
    await p.mouse.wheel(0, 300)
    await shot('06-settle-up')
  },
}
