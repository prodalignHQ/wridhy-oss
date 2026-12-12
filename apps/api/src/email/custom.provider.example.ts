import { defineEmailProvider } from '@wridhy/db/email'

export default defineEmailProvider({
  async send(message) {
    console.info('Replace this example with your own email delivery logic.', message)
  },
})
