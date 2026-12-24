import Link from "next/link"
import { WridhyLogo } from "@/components/landing/WridhyLogo"
import { GITHUB_URL } from "@/lib/utils"

export default function Footer() {
  return (
    <footer className="border-t border-[var(--line)] px-6 py-14 text-center">
      <div className="flex items-center justify-center gap-2.5 font-serif text-2xl">
        <WridhyLogo size="xs" /> Wridhy
      </div>
      <p className="eyebrow mt-5">100% offline · Self-hosted · Zero telemetry</p>
      <nav
        aria-label="Footer"
        className="mt-6 flex flex-wrap justify-center gap-x-8 gap-y-2 text-sm text-[var(--soft)]"
      >
        <a
          href={GITHUB_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="py-2 hover:underline"
        >
          GitHub
        </a>
        <Link href="/docs" className="py-2 hover:underline">
          Manual
        </Link>
        <Link href="/changelog" className="py-2 hover:underline">
          Changelog
        </Link>
      </nav>
    </footer>
  )
}
