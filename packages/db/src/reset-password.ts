import { resetPasswordCommand } from './local-account.js'

process.exit(await resetPasswordCommand(process.argv[2]))
