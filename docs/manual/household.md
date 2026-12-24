---
title: Share expenses with your household
summary: Add the people you share money with, split payments and settle up.
order: 6
---

Add your partner, family or flatmates, record who each payment was for, and let Wridhy work out who owes whom. They do not need a login for this.

## 1. Add a person

Open your profile at the bottom of the sidebar, then **Household**, then **Add Person**.

![The Household screen with Add Person outlined](images/household/01-household.png)

Type a name and choose **Add Member**.

![The Add Household Member window](images/household/02-add-person.png)

## 2. Split a payment

On **Transactions**, choose **+ Assign** on a row, tick everyone it was for, and choose **Apply**. The amount is divided equally between them.

![A payment being split two ways, with Apply outlined](images/household/03-split.png)

## 3. Settle up for a month

An invoice gathers a month's statements and shows each person's share.

Open **Invoices**, choose **Create Draft**, pick the month and the statements, then choose **Create Draft** again.

![Choosing the month and statements for a draft](images/household/04-create-draft.png)

Assign anything that was for someone else. Then:

1. **Assign rest to account holders** gives every remaining payment to whoever holds that account.
2. **Generate Invoice** finishes it.

![A draft invoice with both buttons outlined](images/household/05-draft.png)

Open **Analysis** to see each person's share, and **Settle Up** for who pays whom. You can export the invoice to send it.

![The Settle Up section of an invoice](images/household/06-settle-up.png)

### When they pay you back

If you import their statements too, each repayment appears twice: leaving their account and arriving in yours. Give **both** the **Transfers** category. The money only moved within your household, so it is neither spending nor income.

For example, you pay ₹30,000 of shared expenses with your credit card, and split them equally between yourself, Asha and Ravi:

| Payment | What to do | How it counts |
| --- | --- | --- |
| The card purchases | Split between the three of you | ₹10,000 of spending each |
| Your card bill, paid from your bank | **Transfers** | Not counted again |
| ₹10,000 leaving Asha's account, and Ravi's | **Transfers** | Not counted |
| ₹10,000 arriving in your account, twice | **Transfers** | Not counted |

To have this done for you each month, [make a rule](categories-and-rules.md#3-manage-your-rules) that matches the text these payments show, such as a name or UPI ID, and gives them **Transfers**. You need one for each side. A rule catches every payment with that text, so change by hand any that really are income or spending, such as rent.

**Settle Up** does not know that you have been paid. It is worked out from the split expenses only, so the invoice still shows what each person owed. Check your bank transactions to see whether the money has arrived.

## 4. Give your partner their own login

With their own login, your partner can see and change **everything** in your household: accounts, transactions, invoices, net worth, salary and income. Only an admin can give one.

On **Household**, choose **Link Profile** on their card.

![A person's card with Link Profile outlined](images/household/07-link-profile.png)

Under **New profile**, enter their email and a password, then choose **Create and link**. Let them type the password themselves: changing it later needs the [reset command](backup-and-update.md#5-reset-a-forgotten-password).

![The window for creating a partner's login, with Create and link outlined](images/household/08-new-login.png)

If they already have an account here with nothing in it, choose **Existing profile** and then **Link** beside their name.

They sign in on your computer after you choose **Logout**. From another device on your home network, they open your computer's network address with the same port, such as `http://192.168.1.20:3000`, while Wridhy is running.

**Running Wridhy as a server?** **Link Profile** gives you an invitation link instead. Your partner creates their account, then opens the link. Send it to them only: it works once and expires in 7 days.

**Remove access** on their card takes the login out of your household again. What they added stays.

## 5. Add more admins

Whoever created the household is its admin. Admins can invite and remove people and manage connectors.

Once someone has their own login, an admin can choose **Make admin** on their card. All admins are equal, so a new admin can also remove you. **Remove admin** turns them back into an ordinary member. A household always keeps at least one admin.

## If something goes wrong

### "An account with this email already exists. Link it instead."

Use **Existing profile**, or a different email.

### "Merging households is not supported yet", or their account is not listed

Their account already has its own data or members. Only an empty account can join yours.

### "This household invite link is invalid or expired"

Server installs only. Links work once, for 7 days. Make a new one with **Link Profile**.

### A split is wrong

Choose the people on that row again, untick the ones who should not be there, and **Apply**.
