// Screenshots for docs/manual/insights.md
export default {
  seed: 'demo',
  start: '/insights',
  sources: ['apps/web/app/(app)/insights', 'apps/web/components/insights'],
  async run({ p, shot, button }) {
    await shot('01-counting', { marks: [button(/Billing Period/), button('Transaction Date')] })
    await p.getByText('Average Spending (12 mo.)').scrollIntoViewIfNeeded()
    await p.mouse.wheel(0, 500)
    await p.waitForTimeout(800)
    await shot('02-categories')
  },
}
