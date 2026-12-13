import { chromium } from 'playwright'
const b = await chromium.launch()
const ctx = await b.newContext()
const p = await ctx.newPage()
await p.goto('http://localhost:3000/login'); await p.waitForLoadState('networkidle')
await p.fill('input[type=email]', 'demo@wridhy.io'); await p.fill('input[type=password]', 'password123')
await p.click('button[type=submit]'); await p.waitForURL('**/dashboard')
await ctx.storageState({ path: 'state.json' }); await b.close()
