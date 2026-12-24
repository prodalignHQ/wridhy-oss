import Link from "next/link"
import { ArrowRight, Github } from "lucide-react"
import { LazyVideo } from "@/components/landing/motion"
import { showcase } from "@/lib/features"
import { GITHUB_URL } from "@/lib/utils"
import { CURRENT_VERSION } from "@/lib/version"

export default function Hero() {
  const [clip] = showcase
  return (
    <section className="px-6 pt-28 pb-20 sm:pt-32 sm:pb-28">
      <div className="fade-up mx-auto max-w-3xl text-center">
        <Link
          href="/changelog"
          className="eyebrow inline-flex items-center gap-2 transition-colors hover:text-[var(--ink)]"
        >
          v{CURRENT_VERSION} · See what&apos;s new <ArrowRight size={12} />
        </Link>

        <h1 className="display h-hero mt-6">
          Your income grew.
          <em>Did your savings?</em>
        </h1>

        <p className="mx-auto mt-6 max-w-xl text-lg leading-relaxed text-[var(--soft)]">
          Wridhy is a financial command centre that helps you track your long-term spending
          patterns, net worth and financial health.
        </p>

        <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
          <a
            href={GITHUB_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="btn btn-solid w-full max-w-64 sm:w-auto"
          >
            <Github size={16} /> Get it on GitHub
          </a>
          <a href="#why" className="btn w-full max-w-64 sm:w-auto">
            Why it exists
          </a>
        </div>

        <figure className="card mt-10 overflow-hidden !rounded-2xl">
          <LazyVideo src={clip.video} label={clip.title} />
        </figure>

        <p className="eyebrow mt-10">100% offline · Self-hosted · Zero telemetry</p>
        <p className="mx-auto mt-4 max-w-md text-sm leading-relaxed text-[var(--soft)]">
          Reads ICICI and HDFC bank and credit card statements, and can pull them from Gmail every
          month.
        </p>
      </div>
    </section>
  )
}
