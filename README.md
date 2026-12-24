# Wridhy

Wridhy is a financial command centre that helps you track your long-term spending patterns, net worth and financial health.

Currently supports reading credit card statements and bank statements from ICICI & HDFC bank. Wridhy can also pull statements directly from Gmail every month.

100% offline • Self-hosted • Zero telemetry

## Philosophy

All the money you earn goes into one of the two buckets - spending or savings. People who are good with money balance the two.

Savings is easy, at least to begin with. You can set aside a fixed amount of money to invest and set up auto-debits that invest into a mutual fund or a fixed-income instrument like term deposits or recurring deposits in the first week of every month.

The remaining money is what gets spent or left sitting as liquid cash in the savings account.

But what happens as income grows? If your income hikes 15%, your savings should also be incremented by **at least** 15% or more, if your financial responsibilities did not change drastically.

It is natural to want fancier things from life as income grows, and that is not bad. A better holiday, fancier meals, a $200 AI subscription that removes the manual effort from your life - all of these are good things to have.

But are these lifestyle upgrades in line with the growth in your income or is the lifestyle inflation quietly eating into your financial progress?

Wridhy helps you understand that. It helps you visualize your spending patterns, understand where money is going and how much your income grew on a larger timeframe.

The idea behind Wridhy is not to discourage spending. What good is money that is never spent? If your lifestyle spending is growing at a faster rate than your income, Wridhy presents data that helps you take a conscious call between toning down the lifestyle, or working towards increasing your income.

Wridhy also chooses a different approach to how you interact with your finances. It is not designed to update trackers and charts the minute you make a purchase or tell you how much you can spend per day. A fancy date should not depend on how much you have spent this month.

Instead, Wridhy is something you sit with every month to identify patterns, understand your financial habits and direction. Any intended change in direction requires behavioural correction that is better taken with a pattern emerging over a longer time, not a day or a week.

## Setup

Explore our dedicated guides for installation, configuration, and customization:

| Guide                                                                | Description                                                                                                            |
| :------------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------- |
| 🚀 **[Installation (Non-Developers)](docs/installation-non-dev.md)** | Download the single-file binary and get running in seconds on Mac, Linux, or Windows with zero coding or setup.        |
| 🛠️ **[Installation (Developers)](docs/installation-developers.md)**  | Step-by-step developer setup: bootstrapping SQLite or PostgreSQL, running development servers, and compiling binaries. |

---

## Features

### Dashboard

Dashboard is where you see your latest financial health - your individual/household spending pattern over the last few months, household net worth and top categories from last month.

[![Dashboard](docs/media/dashboard.webp)](docs/media/dashboard.mp4)

### Banks & Cards

Setting up your bank accounts and credit cards - a one-time activity to help Wridhy parse for statements from Gmail or link manually uploaded statements to an account.

[![Banks & Cards](docs/media/accounts.webp)](docs/media/accounts.mp4)

### Statement Import

You can manually upload your statements once you've set up the accounts. Download these statements from your email or from internet banking.

[![Statement Import](docs/media/statement-import.webp)](docs/media/statement-import.mp4)

### Gmail Statement Sync

An easier way to sync statements is to fetch from Gmail. You can set up Gmail using your own Google Client ID & Client Secret. The data stays on your computer and is not processed in transit. See: [Google Setup for Non-Developers](./docs/installation-non-dev.md#5-optional-connect-gmail-for-automatic-statement-sync) / [Google Setup for Developers](./docs/configuration.md#google-cloud-console-setup)

[![Gmail Statement Sync](docs/media/gmail-sync.webp)](docs/media/gmail-sync.mp4)

### Multiple Gmail & Family Inboxes

Connect multiple Gmail accounts per user and optionally assign inboxes to family member profiles—so both single-user standalone and multi-user household setups can scan all active inboxes together.

[![Multiple Gmail & Family Inboxes](docs/media/multi-gmail.webp)](docs/media/multi-gmail.mp4)

### Transactions

All your transactions across statements are visible in the Transaction tab. You can manually categorize transactions individually or in bulk, create and apply rules and filter on date or merchant.

[![Transactions](docs/media/transactions.webp)](docs/media/transactions.mp4)

### Order Details

Opt in under Connectors to read Swiggy and Zomato order emails from your connected Gmail accounts and attach the restaurant, items ordered and bill breakdown to your transactions and invoices. Use the backfill card in the same place to add details to transactions you already imported.

[![Order Details](docs/media/order-details.webp)](docs/media/order-details.mp4)

### Order Details from Your Browser (Blinkit)

Some vendors cannot be read from email or by the server. Blinkit orders are read by your own browser, on the vendor's site, using your own login: turn Blinkit on under Connectors, drag the Sync Blinkit bookmark to your bookmarks bar, click it while on the site, pick the dates and the items and bill are attached to matching transactions. Only the order details are sent to Wridhy. The recording uses a clearly labelled stand-in page for the vendor's site.

[![Order Details from Your Browser](docs/media/blinkit-sync.webp)](docs/media/blinkit-sync.mp4)

### Household & Expense Splitting

You can add members to your household from the Profile tab and split transactions between multiple household members.

[![Household & Expense Splitting](docs/media/splitting.webp)](docs/media/splitting.mp4)

### Household Linking

Invite members from your household to Wridhy. Once they accept, you each sign in with your own login and share one household: accounts, statements, transactions, invoices, net worth, salary and income. Members can also consent to reading statements from their Gmail, so anyone in the household can pull them in.

[![Household Linking](docs/media/household-linking.webp)](docs/media/household-linking.mp4)

### Rules & Categories

Add your own rules to Wridhy to auto-categorize transactions the next time it sees them.

[![Rules & Categories](docs/media/rules.webp)](docs/media/rules.mp4)

### Invoices

If you're a part of a large household, you can import multiple statements into an invoice, assign transactions to members of the household and create a split-up on who owes how much.

[![Invoices](docs/media/invoices.webp)](docs/media/invoices.mp4)

### Insights

A dashboard that shows you your annual spending pattern, highlighting any changes. This helps you plan your investments and spending.

[![Insights](docs/media/insights.webp)](docs/media/insights.mp4)

### Net Worth

Key in all your investments for yourself or household members and update them every month. You can see your individual or household net worth over time, how much of it is easy to liquidate, and can compare two snapshots to see what changed.

[![Net Worth](docs/media/net-worth.webp)](docs/media/net-worth.mp4)

### Net Worth That Updates Itself

Connect a Gmail account, then turn on a source under Connectors → Investments. The monthly CDSL statement is read from your inbox, opened with your PAN, and your mutual funds are updated. Zerodha stocks are read with your own Kite app and a quick daily sign-in on Zerodha. Each person gives their own consent and can withdraw it any time. The recording uses clearly labelled stand-in pages for Google, Zerodha's developer console and Zerodha's login.

[![Net Worth That Updates Itself](docs/media/holdings-sync.webp)](docs/media/holdings-sync.mp4)

### Salary Progress

Tracks how your salary grew over time with job switches, pay raises, and bonuses. Calculates an internal rate of return to help you visualize the increase in income over the years and compare it with inflation.

[![Salary Progress](docs/media/salary-progress.webp)](docs/media/salary-progress.mp4)

### Income Growth

Helps you visualize your total income from multiple sources every year (investment exits, consulting, freelancing, business, salary) and tax outflow.

[![Income Growth](docs/media/income-growth.webp)](docs/media/income-growth.mp4)

### Privacy Mode & Themes

One-click privacy mode to scramble numbers if you have a Peeping Tom staring at your screen. Light mode for your morning sunshines, dark mode for night owls!

[![Privacy Mode & Themes](docs/media/privacy-and-themes.webp)](docs/media/privacy-and-themes.mp4)

### Profile

Lastly, customize your profile.

[![Profile](docs/media/profile.webp)](docs/media/profile.mp4)

## Quick Start

## For Developers

| ⚙️ **[Configuration Reference](docs/configuration.md)** | Complete reference of all environment variables, database options, authentication settings, and email drivers. |
| 🧩 **[Customization & Developer Guides](docs/customization/index.md)** | Architecture guides, writing custom bank parsers, categorization rules, and essential guidelines for AI agents & contributors. |

## License
