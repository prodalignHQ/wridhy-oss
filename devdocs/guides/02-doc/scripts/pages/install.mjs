// Screenshots for docs/manual/install.md, from the app people download
export default {
  app: 'standalone',
  // The account is created on screen, as a new user does
  signUp: false,
  start: '/signup',
  sources: ['apps/api/src/standalone.ts', 'apps/web/app/(auth)', 'apps/web/app/(app)/dashboard', 'apps/web/components/dashboard', 'apps/web/components/layout', 'apps/web/components/profile', 'apps/web/app/globals.css'],
  async run({ p, shot, click, user }) {
    await p.locator('#name').fill(user.name)
    await p.locator('#email').fill(user.email)
    await p.locator('#password').fill(user.password)
    await p.locator('#confirmPassword').fill(user.password)
    const signUp = p.getByRole('button', { name: 'Sign up', exact: true })
    await shot('01-create-account', { marks: [signUp] })
    await click(signUp)
    await p.waitForURL('**/dashboard')
    await p.getByText(user.email).first().waitFor()
    await shot('02-first-screen')
    await click(p.getByText(user.email).first())
    await shot('03-profile', { frame: p.getByRole('dialog') })
  },
}
