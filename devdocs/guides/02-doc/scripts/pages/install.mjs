// Screenshots for docs/manual/install.md, from the app people download
export default {
  app: 'standalone',
  start: '/dashboard',
  sources: ['apps/api/src/standalone.ts', 'apps/web/app/(app)/dashboard', 'apps/web/components/dashboard', 'apps/web/components/layout', 'apps/web/components/profile', 'apps/web/app/globals.css'],
  async run({ p, shot, click }) {
    await shot('01-first-screen')
    await click(p.getByText('Local User').first())
    await shot('02-profile', { frame: p.getByRole('dialog') })
  },
}
