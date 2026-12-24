// Screenshots for docs/manual/connect-gmail.md. Google is mocked: nothing leaves the machine.

// The stand-in mailbox holds statements for this month
const MAIL_MONTH = '2026-12'

export default {
  seed: 'fresh',
  start: '/statements',
  sources: ['apps/web/app/(app)/statements', 'apps/web/components/statements', 'apps/web/components/profile', 'apps/api/src/routes/gmail.ts', 'apps/api/src/services/gmail.service.ts'],
  async run({ p, go, click, shot, button, dialog, settings, api, settle }) {
    await api('/v1/accounts', {
      accountName: 'ICICI Sapphiro', accountType: 'credit_card', bankId: 'icici_credit', bankName: 'ICICI Bank',
      cardFirst4: '4315', cardLast4: '8012',
    })
    // Google's consent screen is not imitated: the browser goes straight back, as after "Allow"
    await p.route('https://accounts.google.com/**', route => {
      const q = new URL(route.request().url()).searchParams
      route.fulfill({ status: 302, headers: { location: `${q.get('redirect_uri')}?code=demo-code&state=${encodeURIComponent(q.get('state'))}` } })
    })

    await go('/dashboard')
    await settings('Connectors')
    const connect = button('Connect Gmail')
    await shot('01-connectors', { marks: [connect], frame: dialog() })
    await click(connect)
    await p.getByText('demo@wridhy.io').last().waitFor()
    await settle()
    await p.locator('[data-sonner-toast]').first().waitFor({ state: 'hidden' }).catch(() => {})
    await shot('02-connected', { frame: p.getByRole('dialog') })

    await go('/statements')
    await p.getByLabel('Select month to scan Gmail').fill(MAIL_MONTH)
    await shot('03-scan-button', { marks: [button(/Scan Gmail/)] })
    await click(button(/Scan Gmail/))
    await dialog().getByRole('button', { name: /Import Selected/ }).waitFor()
    await settle()
    await shot('04-scan-results', { marks: [dialog().getByRole('button', { name: /Import Selected/ })], frame: dialog() })
  },
}
