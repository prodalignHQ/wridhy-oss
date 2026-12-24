// Screenshots for docs/manual/import-statement.md

import { fileName, statementRows } from '../fixtures.mjs'

export default {
  seed: 'fresh',
  start: '/statements',
  // A change in any of these can change what the screenshots show
  sources: [
    'apps/web/app/(app)/statements',
    'apps/web/components/statements',
    'apps/web/components/accounts',
    'apps/web/components/layout',
    'apps/web/components/ui',
    'apps/web/app/globals.css',
    'apps/api/src/routes/statements.ts',
    'packages/parsers/src',
  ],
  async run({ p, go, click, shot, button, dialog, xlsx, settle }) {
    const upload = () => button('Upload Statement')
    await shot('01-statements', { marks: [upload()] })

    await click(upload())
    const add = dialog().getByRole('button', { name: 'Add Account' })
    await shot('02-no-account', { marks: [add], frame: dialog() })
    await click(add)

    const savings = dialog().getByText('Savings Account', { exact: true }).first()
    await shot('03-account-type', { marks: [savings.locator('xpath=ancestor::button')], frame: dialog() })
    await click(savings)

    const hdfc = dialog().getByRole('button', { name: /HDFC/ }).first()
    await shot('04-bank', { marks: [hdfc], frame: dialog() })
    await click(hdfc)

    await dialog().locator('#savings-first4').fill('5010')
    await dialog().locator('#savings-last4').fill('4826')
    await dialog().locator('#savings-nickname').fill('HDFC Salary')
    const next = dialog().getByRole('button', { name: 'Next' })
    await shot('05-account-details', { marks: [next], frame: dialog() })
    await click(next)

    const confirm = dialog().getByRole('button', { name: 'Done', exact: true })
    await shot('06-review', { marks: [confirm], frame: dialog() })
    await click(confirm)
    // The success screen closes by itself
    await p.getByText('Account Added!').waitFor({ state: 'hidden' })
    await settle()

    const drop = p.getByText('Drop your bank statement here').locator('xpath=..')
    await shot('07-drop-file', { marks: [drop], frame: dialog() })

    const file = xlsx(fileName, statementRows())
    const choose = async () => {
      await p.locator('input[type=file]').setInputFiles(file)
      await button(/Confirm Import/).waitFor()
      await settle()
    }
    await choose()
    await button(/Confirm Import/).scrollIntoViewIfNeeded()
    await shot('08-preview', { marks: [dialog().locator('input[type=month]'), button(/Confirm Import/)], frame: dialog() })
    await click(button(/Confirm Import/))
    await p.getByRole('dialog').waitFor({ state: 'hidden' })
    await p.locator('[data-sonner-toast]').first().waitFor({ state: 'hidden' })

    await click(button('9 imported'))
    await shot('09-history', { marks: [button('9 imported')] })

    await go('/transactions')
    await shot('10-transactions')

    // The same file again: every row is a duplicate
    await go('/statements')
    await click(upload())
    await click(p.locator('#account-select-trigger'))
    await click(p.getByRole('option', { name: /HDFC Salary/ }))
    await choose()
    await click(button(/Confirm Import/))
    await p.getByRole('dialog').waitFor({ state: 'hidden' })
    await p.locator('[data-sonner-toast]').first().waitFor({ state: 'hidden' })
    const skipped = button(/9 skipped/)
    await click(skipped)
    await shot('11-duplicates', { marks: [skipped] })

    // A file that is not a statement, to show what the error looks like
    await click(upload())
    await click(p.locator('#account-select-trigger'))
    await click(p.getByRole('option', { name: /HDFC Salary/ }))
    await p.locator('input[type=file]').setInputFiles(xlsx('Shopping_List.xlsx', [['Item', 'Quantity'], ['Rice', 1]]))
    await p.getByText('Unable to parse statement').waitFor()
    await settle()
    await shot('12-unreadable', { frame: dialog() })
  },
}
