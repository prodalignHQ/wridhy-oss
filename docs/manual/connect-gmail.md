---
title: Connect Gmail
summary: Let Wridhy fetch statement PDFs from your inbox, with read-only access.
order: 3
---

This is optional: you can always [upload files yourself](import-statement.md). Setting it up takes about 20 minutes, once, because you create your own free Google credentials. That keeps the connection between your computer and your Google account, with nobody in between.

Gmail scanning finds **PDF** statements. HDFC statements cannot be read as PDF, so upload those by hand in Excel or CSV.

## 1. Create your Google credentials

These steps happen on Google's site, which changes its menu names from time to time.

1. Sign in to the [Google Cloud Console](https://console.cloud.google.com/).
2. Create a new project and call it `Wridhy`. Make sure it is the selected project.
3. Under **APIs & Services**, open **Library**, search for **Gmail API** and choose **Enable**.
4. Open the **OAuth consent screen** (also called **Google Auth platform**). Choose **External**, enter an app name and your email address.
5. Add these two scopes:
   - `https://www.googleapis.com/auth/gmail.readonly`
   - `https://www.googleapis.com/auth/userinfo.email`
6. Add your own Gmail address under **Test users**, and any family member's whose inbox you will connect.
7. Under **Credentials**, create an **OAuth client ID** of type **Web application**. Under **Authorized redirect URIs**, add `http://localhost:3000/v1/gmail/callback` (for Gmail sync). If you also want to use **Sign in with Google**, add `http://localhost:3000/api/auth/callback/google` as a second redirect URI.
8. Copy the **Client ID** and **Client secret**.

## 2. Give them to Wridhy

In the folder that holds the Wridhy file, create a plain text file named `.env` with these three lines, using your own values:

```
GOOGLE_CLIENT_ID=your-client-id.apps.googleusercontent.com
GOOGLE_CLIENT_SECRET=your-client-secret
GOOGLE_REDIRECT_URI=http://localhost:3000/v1/gmail/callback
```

On Windows, in Notepad choose **Save As**, set the type to **All files**, and type the name `".env"` with the quotes.

Stop Wridhy and start it again **from that folder**. On a Mac or Linux, `cd` into the folder first, as in [installing](install.md). Started from anywhere else, Wridhy does not see the file.

Running Wridhy as a developer server instead? Put the lines in `apps/api/.env` and use port `3001` in the redirect address, both there and at Google.

## 3. Connect

Open your profile at the bottom of the sidebar, then **Connectors**. Choose **Connect Gmail** and sign in with an address you added as a test user.

![The Email connectors screen with Connect Gmail outlined](images/connect-gmail/01-connectors.png)

Google warns that it has not verified the app. That is expected: the app is your own. Continue past the warning and allow read-only access. You come back to Wridhy with the inbox listed.

![A connected Gmail account marked Active](images/connect-gmail/02-connected.png)

**Pause** stops scanning an inbox for now. **Disconnect** removes it.

## 4. Scan for statements

First [add the accounts](import-statement.md#2-add-the-account) your statements belong to. Then open **Statements**, pick a month and choose **Scan Gmail**. The month is when the email arrived.

![The Statements page with Scan Gmail outlined](images/connect-gmail/03-scan-button.png)

Check the account chosen for each PDF. For a locked one, type its password, and leave **Save** ticked to reuse it next month. Then choose **Import Selected**.

![A statement found in Gmail, ready to import](images/connect-gmail/04-scan-results.png)

## 5. Order details (from version 1.2)

The same connection can add the restaurant, items and bill to your Swiggy and Zomato payments. See [what was in each order](order-details.md).

## If something goes wrong

### It asks me to reconnect every week

While your Google app is in **Testing**, Google ends the connection after 7 days ([Google's rule](https://developers.google.com/identity/protocols/oauth2#expiration)). Choose **Reconnect** when that happens. To remove the limit, change the publishing status of your app to **In production** at Google, which may bring extra warnings when you sign in.

### "Google OAuth credentials not configured"

Wridhy did not find your `.env` file. Check its name (not `.env.txt`), that it sits beside the Wridhy file, and that you started Wridhy from that folder. The message mentions `apps/api/.env`, which applies only to developer setups.

### Google reports a redirect URI mismatch

The address in Google's console must match `.env` character for character, including the port. If Wridhy started on another port, close whatever is using 3000 and start it again.

### The scan finds nothing

Wridhy looks for emails about a **Statement** with a PDF attached, in the month you picked. Try the month the email arrived, which is often the one after the statement period.
