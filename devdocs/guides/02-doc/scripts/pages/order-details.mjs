// Screenshots for docs/manual/order-details.md. Google is mocked: nothing leaves the machine.
export default {
  seed: 'demo',
  start: '/dashboard',
  sources: ['apps/web/components/enrichment', 'apps/web/components/profile', 'apps/web/components/transactions', 'apps/web/app/(app)/sync', 'packages/enrichers/src'],
  async run({ p, go, click, shot, button, dialog, settings, settle }) {
    await p.route('https://accounts.google.com/**', route => {
      const q = new URL(route.request().url()).searchParams
      route.fulfill({ status: 302, headers: { location: `${q.get('redirect_uri')}?code=demo-code&state=${encodeURIComponent(q.get('state'))}` } })
    })
    const modal = () => p.getByRole('dialog').first()
    const tab = name => click(modal().getByRole('button', { name }))
    const quiet = () => p.locator('[data-sonner-toast]').first().waitFor({ state: 'hidden' }).catch(() => {})

    await settings('Connectors')
    await click(button('Connect Gmail'))
    await p.getByText('demo@wridhy.io').last().waitFor()
    await settle(); await quiet()
    await tab('Food Delivery Orders')
    for (const i of [0, 1]) await click(modal().getByRole('switch').nth(i))
    await quiet()
    await shot('01-switch-on', { frame: modal() })
    await click(modal().getByRole('button', { name: /Backfill past transactions/ }))
    const run = modal().getByRole('button', { name: 'Run backfill' })
    await shot('02-backfill', { marks: [run], frame: modal() })
    await click(run)
    await settle(); await quiet()

    await tab(/Grocery/)
    await click(modal().getByRole('switch').first())
    await quiet()
    await shot('03-blinkit', { marks: [modal().locator('a[title^="Drag me"]')], frame: modal() })

    await go('/transactions')
    await p.getByPlaceholder('Filter by description...').fill('swiggy')
    await settle()
    await click(button('Order details from Swiggy'))
    await shot('04-order')
  },
}
