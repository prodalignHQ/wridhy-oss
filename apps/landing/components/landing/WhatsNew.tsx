import Link from "next/link"
import { ArrowRight } from "lucide-react"
import { Inline } from "@/components/landing/Inline"
import { Reveal } from "@/components/landing/motion"
import { getReleases } from "@/lib/changelog"

/** First sentence of a bullet, so each entry stays short. */
function firstSentence(text: string) {
  return text.match(/^(.*?[.!?])(\s|$)/)?.[1] ?? text
}

export default function WhatsNew() {
  const latest = getReleases()[0]
  if (!latest) return null

  const items = latest.sections
    .filter((s) => /^added/i.test(s.heading))
    .flatMap((s) => s.blocks)
    .flatMap((b) => (b.type === "list" ? b.items : []))
    .slice(0, 4)

  return (
    <section id="new" className="scroll-mt-16 px-6 py-28 sm:py-40">
      <div className="mx-auto max-w-2xl">
        <Reveal>
          <p className="eyebrow">Recently added</p>
          <h2 className="display h-section mt-5">New in v{latest.version}</h2>
          {latest.summary && (
            <p className="mt-6 leading-relaxed text-[var(--soft)]">
              <Inline text={latest.summary} />
            </p>
          )}
        </Reveal>

        <ul className="mt-10 border-t border-[var(--line)]">
          {items.map((item) => (
            <li
              key={item}
              className="border-b border-[var(--line)] py-5 text-sm leading-relaxed text-[var(--soft)] [&_code]:!bg-[var(--tint)] [&_code]:!text-[var(--ink)] [&_strong]:!block [&_strong]:!font-serif [&_strong]:!text-xl [&_strong]:!font-normal [&_strong]:!text-[var(--ink)]"
            >
              <Inline text={firstSentence(item)} />
            </li>
          ))}
        </ul>

        <Link
          href="/changelog"
          className="mt-8 inline-flex items-center gap-2 text-sm font-bold underline underline-offset-8"
        >
          Full changelog <ArrowRight size={15} />
        </Link>
      </div>
    </section>
  )
}
