import Link from "next/link"
import { ArrowRight } from "lucide-react"
import { getReleases } from "@/lib/changelog"
import { Inline } from "@/components/landing/Inline"

/** First sentence of a bullet, so the teaser stays short. */
function firstSentence(text: string) {
  const m = text.match(/^(.*?[.!?])(\s|$)/)
  return m ? m[1] : text
}

export default function WhatsNew() {
  const latest = getReleases()[0]
  if (!latest) return null

  const added = latest.sections.find((s) => /^added/i.test(s.heading))
  const items =
    added?.blocks.flatMap((b) => (b.type === "list" ? b.items : [])).slice(0, 4) ?? []

  return (
    <section
      id="whats-new"
      className="scroll-mt-16 border-t border-border/70 py-12 sm:py-16"
    >
      <div className="mx-auto max-w-4xl px-4 sm:px-6">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
            What&apos;s new in v{latest.version}
          </h2>
          <Link
            href="/changelog"
            className="inline-flex items-center gap-1 text-sm font-medium text-primary underline-offset-4 hover:underline"
          >
            Full changelog <ArrowRight size={14} />
          </Link>
        </div>
        {latest.summary && (
          <p className="mt-3 text-base leading-relaxed text-muted-foreground">
            <Inline text={latest.summary} />
          </p>
        )}
        <ul className="mt-6 space-y-3">
          {items.map((item) => (
            <li
              key={item}
              className="rounded-xl border border-border bg-card p-4 text-sm leading-relaxed text-muted-foreground"
            >
              <Inline text={firstSentence(item)} />
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}
