import Link from "next/link"
import { ArrowUpRight, Github } from "lucide-react"
import { WridhyLogo } from "@/components/landing/WridhyLogo"
import { GITHUB_URL } from "@/lib/utils"

const developerLinks = [
  {
    title: "Configuration Reference",
    description:
      "Complete reference of all environment variables, database options, authentication settings, and email drivers.",
    href: `${GITHUB_URL}/blob/main/docs/configuration.md`,
  },
  {
    title: "Customization & Developer Guides",
    description:
      "Architecture guides, writing custom bank parsers, categorization rules, and essential guidelines for AI agents & contributors.",
    href: `${GITHUB_URL}/blob/main/docs/customization/index.md`,
  },
]

export default function Footer() {
  return (
    <footer
      id="developers"
      className="scroll-mt-16 border-t border-border/70 bg-surface/30"
    >
      <div className="mx-auto max-w-4xl px-4 py-12 sm:px-6 sm:py-16">
        <h2 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
          For Developers
        </h2>

        <div className="mt-6 grid gap-4 sm:grid-cols-2">
          {developerLinks.map((item) => (
            <a
              key={item.title}
              href={item.href}
              target="_blank"
              rel="noopener noreferrer"
              className="group flex flex-col justify-between rounded-xl border border-border bg-card p-5 transition-colors hover:border-foreground/30 hover:bg-surface/40"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <h3 className="text-base font-semibold text-foreground">
                    {item.title}
                  </h3>
                  <ArrowUpRight
                    size={16}
                    className="mt-0.5 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-foreground"
                  />
                </div>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                  {item.description}
                </p>
              </div>
            </a>
          ))}
        </div>

        <div className="mt-12 flex flex-col gap-4 border-t border-border/60 pt-6 text-sm text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2">
            <Link
              href="/"
              className="inline-flex items-center gap-2 font-semibold text-foreground hover:opacity-80"
            >
              <WridhyLogo size="xs" />
              <span>Wridhy</span>
            </Link>
            <span>•</span>
            <span>100% offline • Self-hosted • Zero telemetry</span>
          </div>

          <a
            href={GITHUB_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 font-medium text-foreground hover:underline"
          >
            <Github size={14} />
            <span>GitHub</span>
            <ArrowUpRight size={12} className="text-muted-foreground" />
          </a>
        </div>
      </div>
    </footer>
  )
}
