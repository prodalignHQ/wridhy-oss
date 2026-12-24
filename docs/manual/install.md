---
title: Install Wridhy and open it
summary: Download one file, run it, and know where your data is.
order: 1
---

Wridhy is a single file you run on your own computer. There is no installer, and it opens in your web browser. You create an account on the first visit, which stays on your computer. No coding is needed, though on macOS and Linux you type a couple of commands the first time.

**Read this before you start.** While Wridhy is running, other devices on the same network can open it. They need a password to see your data, but the connection is not encrypted, and they can create accounts of their own. Run it only on a network you trust, such as your home, turn on your computer's firewall, and close Wridhy when you are done.

## 1. Download

Open the [latest release](https://github.com/rohanrmallya/wridhy-oss/releases/latest) and download the file for your computer.

| Your computer                        | File                     |
| ------------------------------------ | ------------------------ |
| Mac with Apple Silicon (M1 or newer) | `wridhy-darwin-arm64`    |
| Mac with an Intel processor          | `wridhy-darwin-x64`      |
| Windows                              | `wridhy-windows-x64.exe` |
| Linux, Intel or AMD                  | `wridhy-linux-x64`       |
| Linux, ARM                           | `wridhy-linux-arm64`     |

This manual describes version 1.2. Parts marked **from version 1.2** are missing if the release you downloaded is older.

Put the file in a folder of its own, for example `Wridhy` inside your Downloads folder.

## 2. Run it

### On a Mac

Open **Terminal** (press `Cmd + Space`, type `Terminal`, press `Enter`). Then run these, using the name of the file you downloaded:

```bash
cd ~/Downloads/Wridhy
chmod +x wridhy-darwin-arm64
xattr -cr wridhy-darwin-arm64
./wridhy-darwin-arm64
```

The second and third lines are needed only once. They let macOS run a file downloaded from the internet.

### On Windows

Double-click the file. If Windows shows a SmartScreen warning, choose **More info**, then **Run anyway**.

### On Linux

```bash
cd ~/Downloads/Wridhy
chmod +x wridhy-linux-x64
./wridhy-linux-x64
```

## 3. Create your account

Your browser opens by itself. If it does not, look in the terminal window for the line **Running at** and open that address. It is usually `http://localhost:3000`.

Enter your name, email and a password of at least 8 characters, then choose **Sign up**. No email is sent. The email is only what you sign in with.

![The Create an account screen with Sign up outlined](images/install/01-create-account.png)

**Do this straight away, and remember the password.**

### Updating from a version without accounts

The screen says **Wridhy now asks you to sign in**. Create your account the same way: everything you entered before stays, and belongs to that account. Until you do, anyone on your network who gets there first can claim it.

## 4. Your first screen

![The empty Dashboard on first run, inviting you to connect your first account](images/install/02-first-screen.png)

Keep the terminal window open: it is Wridhy. To stop Wridhy, click that window and press `Ctrl + C`.

Your name is at the bottom of the sidebar. Choose it to change your details. **Logout**, under it, signs you out.

![The Profile window](images/install/03-profile.png)

## If something goes wrong

### The browser shows nothing

Check that the terminal window is still open, and use the address after **Running at**. If another program already uses port 3000, Wridhy picks the next free one, such as 3001.

### I forgot my password

Reset it from the terminal: see [backup, update and troubleshooting](backup-and-update.md#5-reset-a-forgotten-password).

### macOS says the file cannot be opened

Run the `chmod` and `xattr` lines above again, with the exact file name.

### It closes straight away

Read the last lines in the terminal. Wridhy also writes a log file, described in [backup, update and troubleshooting](backup-and-update.md).

### I want my partner to sign in too

See [sharing with your household](household.md#4-give-your-partner-their-own-login).
