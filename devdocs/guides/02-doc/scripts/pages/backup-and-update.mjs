// Screenshots for docs/manual/backup-and-update.md
export default {
  seed: 'fresh',
  start: '/transactions',
  sources: ['apps/web/app/(app)/transactions', 'apps/web/app/(app)/networth'],
  async run({ go, shot, button, importSample }) {
    await importSample()
    await go('/transactions')
    await shot('01-export-csv', { marks: [button('Export CSV')] })
  },
}
