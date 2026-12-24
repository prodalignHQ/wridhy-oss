import { GITHUB_URL } from "@/lib/utils"

export interface FeatureItem {
  id: string
  title: string
  description: string
  video: string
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
export const showcase: { title: string; caption: string; video: string }[] = [
  {
    title: "Dashboard",
    caption: "Spending, net worth and top categories at a glance.",
    video: "/media/dashboard.mp4",
  },
  {
    title: "Gmail statement sync",
    caption: "Statements land in Wridhy without a manual download.",
    video: "/media/gmail-sync.mp4",
  },
  {
    title: "Order details",
    caption: "See what was in the Swiggy, Zomato or Blinkit order.",
    video: "/media/order-details.mp4",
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
        video: "/media/accounts.mp4",
      },
      {
        id: "statement-import",
        title: "Statement Import",
        description:
          "You can manually upload your statements once you've set up the accounts. Download these statements from your email or from internet banking.",
        video: "/media/statement-import.mp4",
      },
      {
        id: "gmail-sync",
        title: "Gmail Statement Sync",
        description:
          "An easier way to sync statements is to fetch from Gmail. You can set up Gmail using your own Google Client ID & Client Secret. The data stays on your computer and is not processed in transit.",
        video: "/media/gmail-sync.mp4",
        links: [
          {
            label: "Google Setup for Non-Developers",
            href: `${GITHUB_URL}/blob/main/docs/installation-non-dev.md#5-optional-connect-gmail-for-automatic-statement-sync`,
          },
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
        video: "/media/multi-gmail.mp4",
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
        video: "/media/transactions.mp4",
      },
      {
        id: "order-details",
        title: "Order Details",
        since: "1.2.0",
        description:
          "Opt in per vendor under Connectors to read Swiggy and Zomato order emails from your connected Gmail accounts and attach the restaurant, items ordered and bill breakdown to your transactions and invoices, including past ones with a backfill.",
        video: "/media/order-details.mp4",
      },
      {
        id: "blinkit-sync",
        title: "Order Details from Your Browser",
        since: "1.2.0",
        description:
          "For vendors like Blinkit, drag a Sync bookmark to your bookmarks bar and click it on the vendor's site. Your own browser reads your orders with your own login and only the items and bill are sent to Wridhy.",
        video: "/media/blinkit-sync.mp4",
      },
      {
        id: "rules",
        title: "Rules & Categories",
        description:
          "Add your own rules to Wridhy to auto-categorize transactions the next time it sees them.",
        video: "/media/rules.mp4",
      },
      {
        id: "insights",
        title: "Insights",
        description:
          "A dashboard that shows you your annual spending pattern, highlighting any changes. This helps you plan your investments and spending.",
        video: "/media/insights.mp4",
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
        video: "/media/splitting.mp4",
      },
      {
        id: "household-linking",
        title: "Household Linking",
        description:
          "Invite members from your household to Wridhy. Once they accept, you each sign in with your own login and share one household. Members can also consent to reading statements from their Gmail.",
        video: "/media/household-linking.mp4",
      },
      {
        id: "invoices",
        title: "Invoices",
        description:
          "If you're a part of a large household, you can import multiple statements into an invoice, assign transactions to members of the household and create a split-up on who owes how much.",
        video: "/media/invoices.mp4",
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
        video: "/media/net-worth.mp4",
      },
      {
        id: "holdings-sync",
        title: "Net Worth That Updates Itself",
        since: "1.2.0",
        description:
          "Turn on the monthly CDSL statement to update your mutual funds from your Gmail, and connect Zerodha with your own Kite app to update your stocks. Each person gives their own consent and can withdraw it any time.",
        video: "/media/holdings-sync.mp4",
      },
      {
        id: "salary-progress",
        title: "Salary Progress",
        description:
          "Tracks how your salary grew over time with job switches, pay raises, and bonuses. Calculates an internal rate of return to help you visualize the increase in income over the years and compare it with inflation.",
        video: "/media/salary-progress.mp4",
      },
      {
        id: "income-growth",
        title: "Income Growth",
        description:
          "Helps you visualize your total income from multiple sources every year (investment exits, consulting, freelancing, business, salary) and tax outflow.",
        video: "/media/income-growth.mp4",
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
        video: "/media/privacy-and-themes.mp4",
      },
      {
        id: "profile",
        title: "Profile",
        description: "Lastly, customize your profile.",
        video: "/media/profile.mp4",
      },
    ],
  },
]
