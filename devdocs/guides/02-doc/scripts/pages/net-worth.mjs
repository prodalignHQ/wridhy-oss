// Screenshots for docs/manual/net-worth.md
export default {
  seed: 'fresh',
  start: '/networth',
  sources: ['apps/web/app/(app)/networth', 'apps/web/components/networth', 'apps/web/components/profile', 'packages/holdings/src'],
  async run({ p, go, click, shot, button, dialog, settings }) {
    await shot('01-empty')
    await click(button(/\(Self\)/))
    await shot('02-person', { marks: [button(/\(Self\)/)] })
    const add = button('Add Mutual Fund')
    await shot('03-add-buttons', { marks: [add, button('Add Stock'), button('Add Deposit')] })
    await click(button('Add Stock'))
    await shot('04-add-stock', { frame: dialog() })
    await p.keyboard.press('Escape')
    await dialog().waitFor({ state: 'hidden' })
    await shot('05-snapshot', { marks: [button('Edit Values'), button('Save Snapshot')] })

    await go('/dashboard')
    await settings('Connectors')
    await click(dialog().getByRole('button', { name: 'Investments' }))
    await shot('06-sources', { frame: dialog() })
  },
}
