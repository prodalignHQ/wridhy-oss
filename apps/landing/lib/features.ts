import { GITHUB_URL } from "@/lib/utils"

export interface FeatureItem {
  id: string
  title: string
  description: string
  /** A clip for the headline features; every other feature has a still. */
  video?: string
  still?: string
  /** Manual chapter, as `page` or `page#heading`, where one covers the feature. */
  howTo?: string
  /** Version that introduced the feature, if it is recent enough to call out. */
  since?: string
  links?: { label: string; href: string }[]
}

export interface FeatureCategory {
  id: string
  title: string
  blurb: string
  features: FeatureItem[]
}

/** Three clips shown above the fold: the product in about a minute. */
export const showcase: { title: string; caption: string; video: string; howTo?: string }[] = [
  {
    title: "Dashboard",
    caption: "Spending, net worth and top categories at a glance.",
    video: "/media/dashboard.mp4",
  },
  {
    title: "Gmail statement sync",
    caption: "Statements land in Wridhy without a manual download.",
    video: "/media/gmail-sync.mp4",
    howTo: "connect-gmail",
  },
  {
    title: "Order details",
    caption: "See what was in the Swiggy, Zomato or Blinkit order.",
    video: "/media/order-details.mp4",
    howTo: "order-details",
  },
]

export const categories: FeatureCategory[] = [
  {
    id: "import",
    title: "Get your data in",
    blurb: "Set up accounts once, then upload statements or let Gmail fetch them.",
    features: [
      {
        id: "accounts",
        title: "Banks & Cards",
        description:
          "Setting up your bank accounts and credit cards - a one-time activity to help Wridhy parse for statements from Gmail or link manually uploaded statements to an account.",
        still: "/stills/accounts.webp",
        howTo: "import-statement#2-add-the-account",
      },
      {
        id: "statement-import",
        title: "Statement Import",
        description:
          "You can manually upload your statements once you've set up the accounts. Download these statements from your email or from internet banking.",
        still: "/stills/statement-import.webp",
        howTo: "import-statement",
      },
      {
        id: "gmail-sync",
        title: "Gmail Statement Sync",
        description:
          "An easier way to sync statements is to fetch from Gmail. You can set up Gmail using your own Google Client ID & Client Secret. The data stays on your computer and is not processed in transit.",
        video: "/media/gmail-sync.mp4",
        howTo: "connect-gmail",
        links: [
          {
            label: "Google Setup for Developers",
            href: `${GITHUB_URL}/blob/main/docs/configuration.md#google-cloud-console-setup`,
          },
        ],
      },
      {
        id: "multi-gmail",
        title: "Multiple Gmail & Family Inboxes",
        description:
          "Connect multiple Gmail accounts per user and optionally assign inboxes to family member profiles—so both standalone and multi-user households can scan all active inboxes together.",
        still: "/stills/multi-gmail.webp",
      },
    ],
  },
  {
    id: "spending",
    title: "Understand your spending",
    blurb: "Categorise transactions, see what was in each order, spot patterns.",
    features: [
      {
        id: "transactions",
        title: "Transactions",
        description:
          "All your transactions across statements are visible in the Transaction tab. You can manually categorize transactions individually or in bulk, create and apply rules and filter on date or merchant.",
        still: "/stills/transactions.webp",
        howTo: "categories-and-rules",
      },
      {
        id: "order-details",
        title: "Order Details",
        since: "1.2.0",
        description:
          "Opt in per vendor under Connectors to read Swiggy and Zomato order emails from your connected Gmail accounts and attach the restaurant, items ordered and bill breakdown to your transactions and invoices, including past ones with a backfill.",
        video: "/media/order-details.mp4",
        howTo: "order-details",
      },
      {
        id: "blinkit-sync",
        title: "Order Details from Your Browser",
        since: "1.2.0",
        description:
          "For vendors like Blinkit, drag a Sync bookmark to your bookmarks bar and click it on the vendor's site. Your own browser reads your orders with your own login and only the items and bill are sent to Wridhy.",
        still: "/stills/blinkit-sync.webp",
        howTo: "order-details#3-from-the-vendors-website-blinkit",
      },
      {
        id: "rules",
        title: "Rules & Categories",
        description:
          "Add your own rules to Wridhy to auto-categorize transactions the next time it sees them.",
        still: "/stills/rules.webp",
        howTo: "categories-and-rules#2-turn-the-change-into-a-rule",
      },
      {
        id: "insights",
        title: "Insights",
        description:
          "A dashboard that shows you your annual spending pattern, highlighting any changes. This helps you plan your investments and spending.",
        still: "/stills/insights.webp",
        howTo: "insights",
      },
    ],
  },
  {
    id: "household",
    title: "Households",
    blurb: "Share finances with family, split expenses and settle up.",
    features: [
      {
        id: "splitting",
        title: "Household & Expense Splitting",
        description:
          "You can add members to your household from the Profile tab and split transactions between multiple household members.",
        still: "/stills/splitting.webp",
        howTo: "household#2-split-a-payment",
      },
      {
        id: "household-linking",
        title: "Household Linking",
        description:
          "Invite members from your household to Wridhy. Once they accept, you each sign in with your own login and share one household. Members can also consent to reading statements from their Gmail.",
        still: "/stills/household-linking.webp",
        howTo: "household#4-give-your-partner-their-own-login",
      },
      {
        id: "invoices",
        title: "Invoices",
        description:
          "If you're a part of a large household, you can import multiple statements into an invoice, assign transactions to members of the household and create a split-up on who owes how much.",
        still: "/stills/invoices.webp",
        howTo: "household#3-settle-up-for-a-month",
      },
    ],
  },
  {
    id: "wealth",
    title: "Wealth & income",
    blurb: "Net worth, salary growth and income over the years.",
    features: [
      {
        id: "net-worth",
        title: "Net Worth",
        description:
          "Key in all your investments for yourself or household members and update them every month. You can see your individual or household net worth over time, how much of it is easy to liquidate, and can compare two snapshots to see what changed.",
        still: "/stills/net-worth.webp",
        howTo: "net-worth",
      },
      {
        id: "holdings-sync",
        title: "Net Worth That Updates Itself",
        since: "1.2.0",
        description:
          "Turn on the monthly CDSL statement to update your mutual funds from your Gmail, and connect Zerodha with your own Kite app to update your stocks. Each person gives their own consent and can withdraw it any time.",
        still: "/stills/holdings-sync.webp",
        howTo: "net-worth#4-update-holdings-automatically-from-version-12",
      },
      {
        id: "salary-progress",
        title: "Salary Progress",
        description:
          "Tracks how your salary grew over time with job switches, pay raises, and bonuses. Calculates an internal rate of return to help you visualize the increase in income over the years and compare it with inflation.",
        still: "/stills/salary-progress.webp",
        howTo: "salary-and-income",
      },
      {
        id: "income-growth",
        title: "Income Growth",
        description:
          "Helps you visualize your total income from multiple sources every year (investment exits, consulting, freelancing, business, salary) and tax outflow.",
        still: "/stills/income-growth.webp",
        howTo: "salary-and-income#4-record-a-financial-year",
      },
    ],
  },
  {
    id: "personalise",
    title: "Make it yours",
    blurb: "Privacy, themes and your profile.",
    features: [
      {
        id: "privacy-and-themes",
        title: "Privacy Mode & Themes",
        description:
          "One-click privacy mode to scramble numbers if you have a Peeping Tom staring at your screen. Light mode for your morning sunshines, dark mode for night owls!",
        still: "/stills/privacy-and-themes.webp",
      },
      {
        id: "profile",
        title: "Profile",
        description: "Lastly, customize your profile.",
        still: "/stills/profile.webp",
      },
    ],
  },
]
