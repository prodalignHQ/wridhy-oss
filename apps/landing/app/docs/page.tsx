import type { Metadata } from "next"
import Link from "next/link"
import { ArrowRight } from "lucide-react"
import Footer from "@/components/landing/Footer"
import Nav from "@/components/landing/Nav"
import Walkthrough from "@/components/landing/Walkthrough"
import { getManualPages } from "@/lib/manual"

export const metadata: Metadata = {
  title: "Manual · Wridhy",
  description: "Step-by-step guides to getting Wridhy working.",
}

export default function ManualIndex() {
  return (
    <div className="min-h-screen font-sans antialiased">
      <Nav />
      <main id="main-content" className="px-6 pt-32 pb-28 sm:pt-44 sm:pb-40">
        <div className="mx-auto max-w-2xl">
          <header className="fade-up text-center">
            <p className="eyebrow">Manual</p>
            <h1 className="display h-section mt-6">
              Get it working
              <em>One task at a time.</em>
            </h1>
          </header>
          <div className="mt-12">
            <Walkthrough />
            <p className="mt-3 text-center text-sm text-[var(--soft)]">
              Prefer to watch? The full walkthrough takes six minutes.
            </p>
          </div>
          <ul className="mt-16 border-t border-[var(--line)]">
            {getManualPages().map((page) => (
              <li key={page.slug} className="border-b border-[var(--line)]">
                <Link
                  href={`/docs/${page.slug}`}
                  className="group flex items-center justify-between gap-4 py-6"
                >
                  <span>
                    <span className="block font-serif text-2xl group-hover:underline">
                      {page.title}
                    </span>
                    <span className="mt-1 block text-sm text-[var(--soft)]">{page.summary}</span>
                  </span>
                  <ArrowRight size={18} strokeWidth={1.5} className="shrink-0" />
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </main>
      <Footer />
    </div>
  )
}
