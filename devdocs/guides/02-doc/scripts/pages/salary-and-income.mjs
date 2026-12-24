// Screenshots for docs/manual/salary-and-income.md
export default {
  seed: 'demo',
  start: '/salary-progress',
  sources: ['apps/web/app/(app)/salary-progress', 'apps/web/app/(app)/income-growth', 'apps/web/components/salary', 'apps/web/components/income-growth'],
  async run({ p, go, click, shot, button, dialog }) {
    const close = async () => { await p.keyboard.press('Escape'); await p.getByRole('dialog').waitFor({ state: 'hidden' }) }
    await click(button('Pran', true))
    await click(button('Add Salary Source'))
    await shot('01-add-employer', { frame: dialog() })
    await close()
    await click(button('Record Hike'))
    await shot('02-record-hike', { frame: dialog() })
    await close()
    await click(p.getByText('Mid-Year Proration Calculator'))
    await click(button('Calculate', true))
    await p.locator('[data-sonner-toast]').first().waitFor({ state: 'hidden' }).catch(() => {})
    await shot('03-calculator', { marks: [button('Sync to Income Growth')] })

    await go('/income-growth')
    await click(button('Pran', true))
    await shot('04-income', { marks: [button('Add Financial Year')] })
    await click(button('Add Financial Year'))
    await shot('05-add-year', { marks: [dialog().getByRole('button', { name: /Calculate from Salary/ })], frame: dialog() })
  },
}
