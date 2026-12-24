import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import Footer from "@/components/landing/Footer"
import Nav from "@/components/landing/Nav"
import { getManualPages, renderManual } from "@/lib/manual"

type Props = { params: Promise<{ slug: string }> }

export const dynamicParams = false

export function generateStaticParams() {
  return getManualPages().map(({ slug }) => ({ slug }))
}

async function find({ params }: Props) {
  const { slug } = await params
  return getManualPages().find((page) => page.slug === slug)
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  const page = await find(props)
  return page ? { title: `${page.title} · Wridhy`, description: page.summary } : {}
}

export default async function ManualPageView(props: Props) {
  const page = await find(props)
  if (!page) notFound()
  const { html, headings } = renderManual(page)
  const pages = getManualPages()
  const index = pages.findIndex((p) => p.slug === page.slug)
  const previous = pages[index - 1]
  const next = pages[index + 1]

  return (
    <div className="min-h-screen font-sans antialiased">
      <Nav />
      <main id="main-content" className="px-6 pt-28 pb-28 sm:pt-36 sm:pb-40">
        <article className="mx-auto max-w-2xl">
          <div className="flex items-center justify-between gap-4">
            <Link href="/docs" className="eyebrow hover:underline">
              ← Manual
            </Link>
            <p className="eyebrow">
              Chapter {index + 1} of {pages.length}
            </p>
          </div>
          <h1 className="display h-section mt-6">{page.title}</h1>
          <p className="mt-4 text-lg text-[var(--soft)]">{page.summary}</p>
          <nav aria-label="On this page" className="card mt-8 px-6 py-5">
            <p className="eyebrow">On this page</p>
            <ul className="mt-3 space-y-1.5 text-sm">
              {headings.map((h) => (
                <li key={h.id}>
                  <a href={`#${h.id}`} className="hover:underline">
                    {h.text}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
          {/* Our own markdown from docs/, rendered at build time */}
          <div className="manual mt-12" dangerouslySetInnerHTML={{ __html: html }} />
          <nav
            aria-label="Chapters"
            className="mt-16 grid gap-4 border-t border-[var(--line)] pt-8 sm:grid-cols-2"
          >
            {previous && (
              <Link href={`/docs/${previous.slug}`} className="card group px-6 py-5">
                <span className="eyebrow">← Previous</span>
                <span className="mt-2 block font-serif text-xl group-hover:underline">
                  {previous.title}
                </span>
              </Link>
            )}
            <Link
              href={next ? `/docs/${next.slug}` : "/docs"}
              className="card group px-6 py-5 text-right sm:col-start-2"
            >
              <span className="eyebrow">{next ? "Next →" : "The end"}</span>
              <span className="mt-2 block font-serif text-xl group-hover:underline">
                {next ? next.title : "Back to all chapters"}
              </span>
            </Link>
          </nav>
        </article>
      </main>
      <Footer />
    </div>
  )
}
