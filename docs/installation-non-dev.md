# Wridhy for Non-Developers: Quick Start Guide

Wridhy can be run as a **single, standalone application** on your computer. You don't need to know how to code, install database servers, or run complicated terminal commands.

---

## 1. What You Get

- **Single Application File**: Everything (the web app, the server, and the database engine) is packed into one single file.
- **Zero Cloud Tracking**: Your financial data stays 100% on your own computer.
- **Automatic Browser Launch**: When you start Wridhy, it automatically opens your web browser to your financial dashboard.

---

## 2. Download and Run

### macOS (Apple Silicon / M1 / M2 / M3 / M4)

1. Download the `wridhy` application binary.
2. Open your **Terminal** app (press `Cmd + Space`, type `Terminal`, and press `Enter`).
3. Allow the binary to run (macOS requires this for standalone apps downloaded from the internet):
   ```bash
   chmod +x ~/Downloads/wridhy
   xattr -cr ~/Downloads/wridhy
   ```
4. Double-click the file in Finder, or run:
   ```bash
   ~/Downloads/wridhy
   ```
5. Your browser will automatically open to `http://localhost:3000`. You're ready to manage your money!

---

### Linux (x86_64 / amd64)

1. Download the `wridhy-linux-x64` file.
2. Open a terminal and grant execute permissions:
   ```bash
   chmod +x wridhy-linux-x64
   ```
3. Run the application:
   ```bash
   ./wridhy-linux-x64
   ```
4. Open your browser and navigate to `http://localhost:3000`.

---

### Windows (x64)

1. Download `wridhy-windows-x64.exe`.
2. Double-click `wridhy-windows-x64.exe` to run.
3. If Windows SmartScreen shows a prompt, click **More info** $\rightarrow$ **Run anyway**.
4. Your browser will open automatically to `http://localhost:3000`.

---

## 3. Where is My Data Stored?

All your financial accounts, categorized transactions, statements, and rules are saved in a single file on your computer:

| Operating System | Default Database Location |
| :--- | :--- |
| **macOS** | `~/.wridhy/wridhy.db` |
| **Linux** | `~/.wridhy/wridhy.db` |
| **Windows** | `C:\Users\<YourUsername>\.wridhy\wridhy.db` |

> [!TIP]
> **Custom Database Location**: If you want to store your database in a specific location (for example, in your Google Drive or Dropbox folder for automatic sync), start Wridhy with the `SQLITE_DB_PATH` environment variable:
> ```bash
> SQLITE_DB_PATH="/path/to/my-finances.db" ./wridhy
> ```

---

## 4. Backups & Portability

1. Close Wridhy (press `Ctrl + C` in the terminal window).
2. Copy the **whole** `~/.wridhy` folder to an external drive or your cloud storage. Do not copy only `wridhy.db`: recent data is kept in the files beside it.

See [Back up, update and fix problems](manual/backup-and-update.md) to restore or move your data.

---

## 5. Optional: Connect Gmail for Automatic Statement Sync

By default, you can upload bank and credit card PDF statements manually in Wridhy. If you want Wridhy to automatically fetch statement PDFs from your Gmail (read-only), you need to create your own free Google OAuth credentials so your data stays 100% private between your computer and your Google account.

### Step 1: Get Your Google Client ID & Client Secret

1. Go to [Google Cloud Console](https://console.cloud.google.com/) and sign in with your Google account.
2. **Create a Project**:
   - Click the project dropdown at the top-left $\rightarrow$ **New Project**.
   - Name it `Wridhy` and click **Create**, then make sure it is selected in the top-left dropdown.
3. **Enable the Gmail API**:
   - In the left menu, go to **APIs & Services** $\rightarrow$ **Library**.
   - Search for **Gmail API**, click it, and click **Enable**.
4. **Configure the OAuth Consent Screen**:
   - In the left menu, go to **APIs & Services** $\rightarrow$ **OAuth consent screen** (or **Google Auth platform** $\rightarrow$ **Branding / Audience**).
   - Select **External** as the User Type and click **Create**.
   - Enter an App name (e.g., `Wridhy`), your email for **User support email**, and your email for **Developer contact information**. Click **Save and Continue**.
   - On the **Scopes** step, click **Add or Remove Scopes** and add:
     - `https://www.googleapis.com/auth/gmail.readonly`
     - `https://www.googleapis.com/auth/userinfo.email`
     Click **Update**, then **Save and Continue**.
   - On the **Test users** step, click **+ Add Users** and add your Gmail address (and any family members' Gmail addresses if sharing). Click **Save and Continue**.
   - Keep the app in **Testing** mode (you do **not** need to submit it for Google verification).
5. **Create the OAuth Client ID**:
   - In the left menu, go to **APIs & Services** $\rightarrow$ **Credentials**.
   - Click **+ Create Credentials** $\rightarrow$ **OAuth client ID**.
   - Set **Application type** to **Web application**.
   - Under **Authorized redirect URIs**, click **+ Add URI** and enter:
     ```text
     http://localhost:3000/v1/gmail/callback
     ```
     If you also want to use **Sign in with Google**, click **+ Add URI** again and add:
     ```text
     http://localhost:3000/api/auth/callback/google
     ```
   - Click **Create**. Copy the **Client ID** and **Client secret** shown in the popup.

### Step 2: Create a `.env` File Next to the Binary

Create a plain text file named `.env` in the **exact same folder** as your Wridhy binary with the following contents (replace the placeholder values with your own):

```env
GOOGLE_CLIENT_ID=your-client-id.apps.googleusercontent.com
GOOGLE_CLIENT_SECRET=your-client-secret
GOOGLE_REDIRECT_URI=http://localhost:3000/v1/gmail/callback
```

> [!IMPORTANT]
> If you change the `PORT` environment variable (for example `PORT=4000`), update `GOOGLE_REDIRECT_URI` in `.env` and both Authorized redirect URIs in Google Cloud Console to match (e.g., `http://localhost:4000/v1/gmail/callback` and `http://localhost:4000/api/auth/callback/google`).

#### How to create `.env` and run on each OS

- **macOS**:
  1. Put `wridhy` in a dedicated folder (e.g., `~/Applications/Wridhy` or `~/Downloads/wridhy-app`).
  2. Open **Terminal** and create the `.env` file in that folder:
     ```bash
     cd ~/Downloads/wridhy-app
     cat << 'EOF' > .env
     GOOGLE_CLIENT_ID=your-client-id.apps.googleusercontent.com
     GOOGLE_CLIENT_SECRET=your-client-secret
     GOOGLE_REDIRECT_URI=http://localhost:3000/v1/gmail/callback
     EOF
     ```
  3. Run Wridhy from that same folder in Terminal (do **not** double-click in Finder, because Finder starts apps in your home folder instead of the folder containing `.env`):
     ```bash
     ./wridhy
     ```

- **Linux**:
  1. In the folder containing `wridhy-linux-x64`, create `.env`:
     ```bash
     cat << 'EOF' > .env
     GOOGLE_CLIENT_ID=your-client-id.apps.googleusercontent.com
     GOOGLE_CLIENT_SECRET=your-client-secret
     GOOGLE_REDIRECT_URI=http://localhost:3000/v1/gmail/callback
     EOF
     ```
  2. Run the binary from that same folder:
     ```bash
     ./wridhy-linux-x64
     ```

- **Windows**:
  1. Open **Notepad**, paste the three lines above, and click **File $\rightarrow$ Save As**.
  2. Navigate to the folder containing `wridhy-windows-x64.exe`.
  3. Set **Save as type** to **All Files (`*.*`)** and enter the file name `".env"` (with quotes, so Windows does not save it as `.env.txt`).
  4. Double-click `wridhy-windows-x64.exe` (or run it from Command Prompt / PowerShell inside that folder).

### Step 3: Connect Gmail in Wridhy

1. Once Wridhy opens in your browser (`http://localhost:3000`), open **Settings** (or your profile menu) $\rightarrow$ **Connectors**.
2. Under **Gmail Statement Sync**, click **Connect Gmail**.
3. Sign in with the Google account you added under **Test users**.
4. If Google shows a *"Google hasn't verified this app"* warning, click **Advanced** $\rightarrow$ **Go to Wridhy (unsafe)** (this is expected because your app is in personal Testing mode).
5. Grant read-only Gmail access. You will be redirected back to Wridhy with Gmail connected!
