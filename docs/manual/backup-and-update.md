---
title: Back up, update and fix problems
summary: Keep your data safe, move to a new version, and find out what went wrong.
order: 10
---

Everything you enter is kept on your computer, in a folder named `.wridhy` in your home folder.

| System          | Folder                      |
| --------------- | --------------------------- |
| macOS and Linux | `~/.wridhy`                 |
| Windows         | `C:\Users\YourName\.wridhy` |

On a Mac, in Finder choose **Go**, then **Go to Folder**, and type `~/.wridhy`. Very old installations may use `.momoney` instead.

## 1. Back up

1. Stop Wridhy: click its terminal window and press `Ctrl + C`.
2. Copy the **whole `.wridhy` folder** somewhere safe.

**Do not copy only `wridhy.db`.** Recent entries, sometimes all of them, are in the files beside it, `wridhy.db-wal` and `wridhy.db-shm`. A copy of `wridhy.db` alone can open empty.

The folder is not password protected. Anyone who has a copy can read your finances, so store it as carefully as a bank statement.

## 2. Restore, or move to another computer

1. Stop Wridhy on both computers.
2. Put your copy of the `.wridhy` folder in your home folder, replacing the one there.
3. Start Wridhy.

## 3. Update to a new version

1. Back up, as above.
2. Download the new file from the [latest release](https://github.com/rohanrmallya/wridhy-oss/releases/latest).
3. Replace the old file with it. Keep your `.env` file beside it.
4. Start it, following [installing](install.md). On a Mac, run the `chmod` and `xattr` lines again.

Coming from a version that did not ask you to sign in? Create your account [straight away](install.md#updating-from-a-version-without-accounts). Your data stays.

## 4. Take your data elsewhere

On **Transactions**, **Export CSV** saves the transactions you see. Net Worth has its own **Export** button. These are for reading in a spreadsheet, not a backup.

![The Transactions page with Export CSV outlined](images/backup-and-update/01-export-csv.png)

## 5. Reset a forgotten password

No email is sent, so you reset it on the computer that runs Wridhy. Stop Wridhy, open a terminal in the folder that holds it, and run the command for your file, with your own email.

On a Mac or Linux:

```bash
./wridhy-darwin-arm64 reset-password you@example.com
```

On Windows, in PowerShell:

```
.\wridhy-windows-x64.exe reset-password you@example.com
```

Type the new password twice. Nothing appears as you type. You are signed out everywhere, and you sign in with the new password after starting Wridhy again.

## If something goes wrong

### "No account uses" that email

The command lists the emails that have accounts. Run it again with one of them.

### Read the log

Wridhy writes what happened to the `logs` folder inside `.wridhy`. **It deletes old logs each time it starts**, so copy the log before starting it again.

### Everything is empty after an update or a move

Do not enter anything yet. Stop Wridhy, and check that the `.wridhy` folder is in the home folder of the account you are using. Then restore your backup.

### Ask for help

Open an [issue on GitHub](https://github.com/rohanrmallya/wridhy-oss/issues). Say your system, the version and what you did. Read a log before attaching it, and never post statements or account numbers.
