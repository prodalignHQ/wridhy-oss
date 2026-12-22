import type { Metadata } from "next"
import Navbar from "@/components/landing/Navbar"
import Footer from "@/components/landing/Footer"
import { Inline } from "@/components/landing/Inline"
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
            <ul key={i} className="mt-3 list-disc space-y-2 pl-5">
              {b.items.map((item) => (
                <li key={item} className="text-sm leading-relaxed text-muted-foreground">
                  <Inline text={item} />
                </li>
              ))}
            </ul>
          )
        if (b.type === "quote")
          return (
            <blockquote
              key={i}
              className="mt-3 border-l-2 border-border pl-4 text-sm italic text-muted-foreground"
            >
              <Inline text={b.text} />
            </blockquote>
          )
        return (
          <p key={i} className="mt-3 text-sm leading-relaxed text-muted-foreground">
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
    <div className="min-h-screen bg-background font-sans text-foreground antialiased selection:bg-primary/15 selection:text-foreground">
      <Navbar />
      <main id="main-content" className="py-12 sm:py-16">
        <div className="mx-auto max-w-4xl px-4 sm:px-6">
          <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">Changelog</h1>
          <p className="mt-3 text-muted-foreground">
            What changed in each version of Wridhy. Current version: v{CURRENT_VERSION}.
          </p>

          <nav aria-label="Versions" className="mt-6 flex flex-wrap gap-2">
            {releases.map((r) => (
              <a
                key={r.version}
                href={`#v${r.version}`}
                className="rounded-full border border-border bg-card px-3 py-1 text-sm font-medium text-muted-foreground hover:bg-surface hover:text-foreground"
              >
                v{r.version}
              </a>
            ))}
          </nav>

          <div className="mt-10 space-y-14">
            {releases.map((r) => (
              <article
                key={r.version}
                id={`v${r.version}`}
                className="scroll-mt-20 border-t border-border/70 pt-8"
              >
                <header>
                  <h2 className="text-2xl font-bold tracking-tight">v{r.version}</h2>
                  {r.released && (
                    <p className="mt-1 text-sm text-muted-foreground">
                      Released {r.released}
                    </p>
                  )}
                  {r.summary && (
                    <p className="mt-3 text-base leading-relaxed text-foreground">
                      <Inline text={r.summary} />
                    </p>
                  )}
                </header>
                <Blocks blocks={r.intro} />
                {r.sections.map((s) => (
                  <section key={s.heading}>
                    {s.level === 3 ? (
                      <h3 className="mt-8 text-lg font-semibold">{s.heading}</h3>
                    ) : (
                      <h4 className="mt-5 text-base font-semibold">{s.heading}</h4>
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
