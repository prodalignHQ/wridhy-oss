import type { Metadata } from "next"
import Footer from "@/components/landing/Footer"
import { Inline } from "@/components/landing/Inline"
import Nav from "@/components/landing/Nav"
import { getReleases, type Block } from "@/lib/changelog"
import { CURRENT_VERSION } from "@/lib/version"

export const metadata: Metadata = {
  title: "Changelog · Wridhy",
  description: "What changed in each version of Wridhy.",
}

function Blocks({ blocks }: { blocks: Block[] }) {
  return (
    <>
      {blocks.map((b, i) => {
        if (b.type === "list")
          return (
            <ul key={i} className="mt-3 list-disc space-y-2 pl-5 marker:text-[var(--sage)]">
              {b.items.map((item) => (
                <li key={item} className="text-sm leading-relaxed text-[var(--soft)]">
                  <Inline text={item} />
                </li>
              ))}
            </ul>
          )
        if (b.type === "quote")
          return (
            <blockquote
              key={i}
              className="mt-3 border-l-2 border-[var(--sage)] pl-4 text-sm text-[var(--soft)] italic"
            >
              <Inline text={b.text} />
            </blockquote>
          )
        return (
          <p key={i} className="mt-3 text-sm leading-relaxed text-[var(--soft)]">
            <Inline text={b.text} />
          </p>
        )
      })}
    </>
  )
}

export default function ChangelogPage() {
  const releases = getReleases()

  return (
    <div className="min-h-screen font-sans antialiased">
      <Nav />
      <main id="main-content" className="px-6 pt-32 pb-28 sm:pt-44 sm:pb-40">
        <div className="mx-auto max-w-2xl">
          <header className="fade-up text-center">
            <p className="eyebrow">Current version · v{CURRENT_VERSION}</p>
            <h1 className="display h-section mt-6">
              Changelog
              <em>What changed, and when.</em>
            </h1>
            <nav aria-label="Versions" className="mt-8 flex flex-wrap justify-center gap-2">
              {releases.map((r) => (
                <a key={r.version} href={`#v${r.version}`} className="btn">
                  v{r.version}
                </a>
              ))}
            </nav>
          </header>

          <div className="mt-20 space-y-20">
            {releases.map((r) => (
              <article
                key={r.version}
                id={`v${r.version}`}
                className="scroll-mt-20 border-t border-[var(--line)] pt-10"
              >
                <header>
                  {r.released && <p className="eyebrow">Released {r.released}</p>}
                  <h2 className="display mt-3 text-4xl">v{r.version}</h2>
                  {r.summary && (
                    <p className="mt-4 text-lg leading-relaxed">
                      <Inline text={r.summary} />
                    </p>
                  )}
                </header>
                <Blocks blocks={r.intro} />
                {r.sections.map((s, i) => (
                  <section key={`${i}-${s.heading}`}>
                    {s.level === 3 ? (
                      <h3 className="display mt-10 text-2xl text-[var(--sage-ink)]">{s.heading}</h3>
                    ) : (
                      <h4 className="mt-6 text-base font-bold">{s.heading}</h4>
                    )}
                    <Blocks blocks={s.blocks} />
                  </section>
                ))}
              </article>
            ))}
          </div>
        </div>
      </main>
      <Footer />
    </div>
  )
}
