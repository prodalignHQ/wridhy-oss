import { GITHUB_URL } from "@/lib/utils"

interface FeatureItem {
  title: string
  description: string
  video: string
  links?: { label: string; href: string }[]
}

const features: FeatureItem[] = [
  {
    title: "Dashboard",
    description:
      "Dashboard is where you see your latest financial health - your individual/household spending pattern over the last few months, household net worth and top categories from last month.",
    video: "/media/dashboard.mp4",
  },
  {
    title: "Banks & Cards",
    description:
      "Setting up your bank accounts and credit cards - a one-time activity to help Wridhy parse for statements from Gmail or link manually uploaded statements to an account.",
    video: "/media/accounts.mp4",
  },
  {
    title: "Statement Import",
    description:
      "You can manually upload your statements once you've set up the accounts. Download these statements from your email or from internet banking.",
    video: "/media/statement-import.mp4",
  },
  {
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
    title: "Multiple Gmail & Family Inboxes",
    description:
      "Connect multiple Gmail accounts per user and optionally assign inboxes to family member profiles—so both standalone and multi-user households can scan all active inboxes together.",
    video: "/media/multi-gmail.mp4",
  },
  {
    title: "Transactions",
    description:
      "All your transactions across statements are visible in the Transaction tab. You can manually categorize transactions individually or in bulk, create and apply rules and filter on date or merchant.",
    video: "/media/transactions.mp4",
  },
  {
    title: "Order Details",
    description:
      "Opt in per vendor under Connectors to read Swiggy and Zomato order emails from your connected Gmail accounts and attach the restaurant, items ordered and bill breakdown to your transactions and invoices, including past ones with a backfill.",
    video: "/media/order-details.mp4",
  },
  {
    title: "Order Details from Your Browser",
    description:
      "For vendors like Blinkit, drag a Sync bookmark to your bookmarks bar and click it on the vendor's site. Your own browser reads your orders with your own login and only the items and bill are sent to Wridhy.",
    video: "/media/blinkit-sync.mp4",
  },
  {
    title: "Household & Expense Splitting",
    description:
      "You can add members to your household from the Profile tab and split transactions between multiple household members.",
    video: "/media/splitting.mp4",
  },
  {
    title: "Household Linking",
    description:
      "Invite members from your household to Wridhy. Once they accept, you each sign in with your own login and share one household. Members can also consent to reading statements from their Gmail.",
    video: "/media/household-linking.mp4",
  },
  {
    title: "Rules & Categories",
    description:
      "Add your own rules to Wridhy to auto-categorize transactions the next time it sees them.",
    video: "/media/rules.mp4",
  },
  {
    title: "Invoices",
    description:
      "If you're a part of a large household, you can import multiple statements into an invoice, assign transactions to members of the household and create a split-up on who owes how much.",
    video: "/media/invoices.mp4",
  },
  {
    title: "Insights",
    description:
      "A dashboard that shows you your annual spending pattern, highlighting any changes. This helps you plan your investments and spending.",
    video: "/media/insights.mp4",
  },
  {
    title: "Net Worth",
    description:
      "Key in all your investments for yourself or household members and update them every month. You can see your individual or household net worth over time and can compare two snapshots to see what changed.",
    video: "/media/net-worth.mp4",
  },
  {
    title: "Salary Progress",
    description:
      "Tracks how your salary grew over time with job switches, pay raises, and bonuses. Calculates an internal rate of return to help you visualize the increase in income over the years and compare it with inflation.",
    video: "/media/salary-progress.mp4",
  },
  {
    title: "Income Growth",
    description:
      "Helps you visualize your total income from multiple sources every year (investment exits, consulting, freelancing, business, salary) and tax outflow.",
    video: "/media/income-growth.mp4",
  },
  {
    title: "Privacy Mode & Themes",
    description:
      "One-click privacy mode to scramble numbers if you have a Peeping Tom staring at your screen. Light mode for your morning sunshines, dark mode for night owls!",
    video: "/media/privacy-and-themes.mp4",
  },
  {
    title: "Profile",
    description: "Lastly, customize your profile.",
    video: "/media/profile.mp4",
  },
]

export default function Features() {
  return (
    <section
      id="features"
      className="scroll-mt-16 border-t border-border/70 py-12 sm:py-16"
    >
      <div className="mx-auto max-w-4xl px-4 sm:px-6">
        <h2 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
          Features
        </h2>

        <div className="mt-8 space-y-12 sm:space-y-14">
          {features.map((feature) => (
            <article key={feature.title} className="space-y-4">
              <div>
                <h3 className="text-lg font-semibold text-foreground sm:text-xl">
                  {feature.title}
                </h3>
                <p className="mt-2 text-base leading-relaxed text-muted-foreground">
                  {feature.description}
                  {feature.links && (
                    <>
                      {" See: "}
                      {feature.links.map((link, idx) => (
                        <span key={link.label}>
                          {idx > 0 && " / "}
                          <a
                            href={link.href}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="font-medium text-primary underline underline-offset-4 hover:opacity-80"
                          >
                            {link.label}
                          </a>
                        </span>
                      ))}
                    </>
                  )}
                </p>
              </div>

              <div className="overflow-hidden rounded-xl border border-border bg-card">
                <video
                  src={feature.video}
                  aria-label={feature.title}
                  autoPlay
                  controls
                  loop
                  muted
                  playsInline
                  preload="metadata"
                  className="block w-full h-auto"
                />
              </div>
            </article>
          ))}
        </div>
      </div>
    </section>
  )
}
