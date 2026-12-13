import { GITHUB_URL } from "@/lib/utils"

interface FeatureItem {
  title: string
  description: string
  image: string
  links?: { label: string; href: string }[]
}

const features: FeatureItem[] = [
  {
    title: "Dashboard",
    description:
      "Dashboard is where you see your latest financial health - your individual/household spending pattern over the last few months, household net worth and top categories from last month.",
    image: "/media/dashboard.webp",
  },
  {
    title: "Banks & Cards",
    description:
      "Setting up your bank accounts and credit cards - a one-time activity to help Wridhy parse for statements from Gmail or link manually uploaded statements to an account.",
    image: "/media/accounts.webp",
  },
  {
    title: "Statement Import",
    description:
      "You can manually upload your statements once you've set up the accounts. Download these statements from your email or from internet banking.",
    image: "/media/statement-import.webp",
  },
  {
    title: "Gmail Statement Sync",
    description:
      "An easier way to sync statements is to fetch from Gmail. You can set up Gmail using your own Google Client ID & Client Secret. The data stays on your computer and is not processed in transit.",
    image: "/media/gmail-sync.webp",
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
    title: "Transactions",
    description:
      "All your transactions across statements are visible in the Transaction tab. You can manually categorize transactions individually or in bulk, create and apply rules and filter on date or merchant.",
    image: "/media/transactions.webp",
  },
  {
    title: "Household & Expense Splitting",
    description:
      "You can add members to your household from the Profile tab and split transactions between multiple household members.",
    image: "/media/splitting.webp",
  },
  {
    title: "Household Linking",
    description:
      "Invite members from your household to Wridhy. Household members can consent to reading statements from Gmail. You can then pull statements across household members into a single view in Wridhy.",
    image: "/media/household-linking.webp",
  },
  {
    title: "Rules & Categories",
    description:
      "Add your own rules to Wridhy to auto-categorize transactions the next time it sees them.",
    image: "/media/rules.webp",
  },
  {
    title: "Invoices",
    description:
      "If you're a part of a large household, you can import multiple statements into an invoice, assign transactions to members of the household and create a split-up on who owes how much.",
    image: "/media/invoices.webp",
  },
  {
    title: "Insights",
    description:
      "A dashboard that shows you your annual spending pattern, highlighting any changes. This helps you plan your investments and spending.",
    image: "/media/insights.webp",
  },
  {
    title: "Net Worth",
    description:
      "Key in all your investments for yourself or household members and update them every month. You can see your individual or household net worth over time and can compare two snapshots to see what changed.",
    image: "/media/net-worth.webp",
  },
  {
    title: "Salary Progress",
    description:
      "Tracks how your salary grew over time with job switches, pay raises, and bonuses. Calculates an internal rate of return to help you visualize the increase in income over the years and compare it with inflation.",
    image: "/media/salary-progress.webp",
  },
  {
    title: "Income Growth",
    description:
      "Helps you visualize your total income from multiple sources every year (investment exits, consulting, freelancing, business, salary) and tax outflow.",
    image: "/media/income-growth.webp",
  },
  {
    title: "Privacy Mode & Themes",
    description:
      "One-click privacy mode to scramble numbers if you have a Peeping Tom staring at your screen. Light mode for your morning sunshines, dark mode for night owls!",
    image: "/media/privacy-and-themes.webp",
  },
  {
    title: "Profile",
    description: "Lastly, customize your profile.",
    image: "/media/profile.webp",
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
                <img
                  src={feature.image}
                  alt={feature.title}
                  loading="lazy"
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
