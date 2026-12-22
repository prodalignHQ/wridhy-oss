import { Github, ArrowRight } from "lucide-react"
import { WridhyLogo } from "@/components/landing/WridhyLogo"
import Link from "next/link"
import { GITHUB_URL } from "@/lib/utils"
import { CURRENT_VERSION } from "@/lib/version"

export default function Hero() {
  return (
    <section className="py-12 sm:py-16">
      <div className="mx-auto max-w-4xl px-4 sm:px-6">
        <div className="flex items-center gap-3 sm:gap-4">
          <WridhyLogo size="lg" />
          <h1 className="text-3xl font-bold tracking-tight text-foreground sm:text-5xl">
            Wridhy
          </h1>
        </div>

        <div className="mt-5 space-y-4 text-base leading-relaxed text-muted-foreground sm:text-lg">
          <p className="text-foreground">
            Wridhy is a financial command centre that helps you track your
            long-term spending patterns, net worth and financial health.
          </p>
          <p>
            Currently supports reading credit card statements and bank
            statements from ICICI &amp; HDFC bank. Wridhy can also pull
            statements directly from Gmail every month.
          </p>
        </div>

        <Link
          href="/changelog"
          className="mt-5 inline-flex items-center gap-2 rounded-full border border-border bg-card px-3 py-1 text-xs font-semibold text-foreground transition-colors hover:bg-surface"
        >
          <span className="text-primary">v{CURRENT_VERSION}</span>
          <span className="text-muted-foreground">See what&apos;s new →</span>
        </Link>

        <p className="mt-4 text-sm font-medium text-foreground">
          100% offline • Self-hosted • Zero telemetry
        </p>

        <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center">
          <a
            href={GITHUB_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-primary px-5 py-3 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary/90"
          >
            <Github size={16} />
            <span>GitHub</span>
            <ArrowRight size={15} />
          </a>

          <a
            href="#setup"
            className="inline-flex items-center justify-center rounded-lg border border-border bg-card px-5 py-3 text-sm font-medium text-foreground transition-colors hover:bg-surface"
          >
            Setup
          </a>
        </div>
      </div>
    </section>
  )
}
