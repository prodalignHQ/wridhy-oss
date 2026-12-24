---
title: See what was in each order
summary: Add the restaurant, items and bill to your Swiggy, Zomato and Blinkit payments.
order: 4
---

A bank statement only says that you paid Swiggy or Blinkit. Wridhy can add what you bought. This needs version 1.2 or later, and is optional: each vendor stays off until you switch it on.

**Before you start:** [import the statements](import-statement.md) that contain the payments. Orders are attached to transactions you already have.

## 1. Swiggy and Zomato, from your email

1. [Connect Gmail](connect-gmail.md). Wridhy reads the order emails in that inbox.
2. Open your profile at the bottom of the sidebar, then **Connectors**, then **Food Delivery Orders**.
3. Switch on **Swiggy**, **Zomato** or both.

![Swiggy and Zomato switched on under Food Delivery Orders](images/order-details/01-switch-on.png)

## 2. Fill in past transactions

1. On the same screen, open **Backfill past transactions**.
2. Choose the **From** and **To** dates. One run covers up to 120 days.
3. Choose **Run backfill**.

![The backfill dates, with Run backfill outlined](images/order-details/02-backfill.png)

For a longer period, run it again with the next range.

## 3. From the vendor's website (Blinkit)

Blinkit orders cannot be read from email, so your own browser reads them from Blinkit's website, with your own login. Only the order details are sent to Wridhy.

1. Under **Connectors**, open **Grocery & Quick Commerce** and switch on **Blinkit**.
2. Show your browser's bookmarks bar (**Ctrl+Shift+B**, or **⌘+Shift+B** on a Mac), and drag the **Sync Blinkit** button on to it.
3. Open Blinkit's website and log in.
4. While you are on that site, click the **Sync Blinkit** bookmark.
5. A small Wridhy window opens. Pick the dates and choose **Read my Blinkit orders**.
6. Keep both windows open until it says **Done**.

![The Sync Blinkit button, outlined, ready to drag to the bookmarks bar](images/order-details/03-blinkit.png)

Click the bookmark again whenever you want newer orders, for example after importing a statement.

## 4. Read an order

Open **Transactions**. A payment with an order attached has an **(i)** icon. Click it to see the items and the bill.

![A Swiggy order open beside its transaction, with items and bill](images/order-details/04-order.png)

## If something goes wrong

### "No matching orders found for this range"

Check that the dates cover the order, that the statement with that payment is imported, and for Swiggy and Zomato that the right inbox is connected.

### "Matched by amount and date only"

Wridhy could not be certain this is the right order. Check the items against what you remember.

### Nothing happens when I click the bookmark

Click it while you are on the vendor's own site, logged in. If your browser blocks the Wridhy window, allow pop-ups for that site and click again.

### An order is missing after a Blinkit sync

Orders with no transaction yet are matched the next time you sync, after you import that statement.
