---
title: Track your net worth
summary: Record what you own and owe, save it each month, and keep holdings up to date.
order: 7
---

Net Worth is what you own minus what you owe. You enter it once, then update and save it each month to see how it moves.

## 1. Choose whose it is

Open **Net Worth**. **All Household** adds everyone up and cannot be edited.

![The empty Net Worth page](images/net-worth/01-empty.png)

Choose your own name to edit. The **Save Snapshot** and **Edit Values** buttons appear when you can. With only one person in the household, **All Household** may stay highlighted.

![Your name outlined at the top of Net Worth](images/net-worth/02-person.png)

## 2. Add what you own and owe

Each kind has its own button: **Add Mutual Fund**, **Add Stock**, **Add Deposit** and more further down the page. Loans and cards you owe go under **Liabilities**, with **Add Liability**.

![The add buttons for mutual funds, stocks and deposits](images/net-worth/03-add-buttons.png)

Fill in the form and save it. **From version 1.2**, **Liquidity** says whether you could turn it into money quickly. Hard-to-sell things, such as property or PPF, still count towards net worth but not towards **Easy to Liquidate Net Worth**.

![The Add Stock form](images/net-worth/04-add-stock.png)

## 3. Update and save each month

1. **Edit Values** lets you change figures in place. Choose **Finish Editing** when done.
2. **Save Snapshot** records them on a date.

![Edit Values and Save Snapshot outlined](images/net-worth/05-snapshot.png)

Saved snapshots build the chart **Net Worth Over Time**. Under **Snapshot History** you can open or **Compare** them, and **Export** gives you a PDF or CSV.

## 4. Update holdings automatically (from version 1.2)

Open your profile, then **Connectors**, then **Investments**. Switch a source on, then choose **Set up** next to the person it belongs to.

![The CDSL and Zerodha sources](images/net-worth/06-sources.png)

### Mutual funds, from the CDSL statement

1. [Connect the Gmail](connect-gmail.md) that receives CDSL's monthly statement. None yet? [Ask CDSL for one](https://www.cdslindia.com/Investors/CAS.html).
2. Enter your PAN. It opens the locked statement and is stored encrypted.
3. Agree to what is read, and let it sync.

### Stocks, from Zerodha

Zerodha charges a monthly fee for this (Kite Connect).

1. In the [Kite developer console](https://developers.kite.trade/apps), create an app of type **Connect**.
2. Paste the **Redirect URL** that Wridhy shows you into it.
3. Copy the app's **API key** and **API secret** into Wridhy.
4. Choose **Log in to Zerodha**. Zerodha ends the session each day at 6 AM India time, so you sign in again when you next sync.

Wridhy only reads your holdings. It never places orders.

## If something goes wrong

### I cannot edit any value

Choose a single person at the top, not **All Household**.

### The mutual fund sync finds no statement

Check that CDSL's email reached a connected inbox, and that the source is switched on for the right person.

### A second source cannot be switched on

Two sources that each report all your holdings of one kind would count them twice. Switch one off first.
