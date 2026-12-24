import Link from "next/link"
import { ArrowRight, ArrowUpRight, Github } from "lucide-react"
import { Reveal } from "@/components/landing/motion"
import { GITHUB_URL } from "@/lib/utils"

const guides = [
  {
    title: "I don't write code",
    description:
      "Download the single-file binary and get running in seconds on Mac, Linux or Windows with zero coding or setup.",
    href: "/docs/install",
  },
  {
    title: "I do write code",
    description:
      "Step-by-step developer setup: bootstrapping SQLite or PostgreSQL, running development servers and compiling binaries.",
    href: `${GITHUB_URL}/blob/main/docs/installation-developers.md`,
  },
]

const developerLinks = [
  {
    title: "Configuration Reference",
    description: "Environment variables, database options, authentication and email drivers.",
    href: `${GITHUB_URL}/blob/main/docs/configuration.md`,
  },
  {
    title: "Customization & Developer Guides",
    description:
      "Architecture, custom bank parsers, categorization rules and guidelines for AI agents and contributors.",
    href: `${GITHUB_URL}/blob/main/docs/customization/index.md`,
  },
]

export default function Setup() {
  return (
    <section id="setup" className="scroll-mt-16 px-6 py-28 sm:py-40">
      <div className="mx-auto max-w-2xl">
        <Reveal className="text-center">
          <h2 className="display h-section">Set it up</h2>
          <p className="mt-5 text-[var(--soft)]">Pick the guide that suits you.</p>
        </Reveal>

        <Reveal className="mt-12">
          <div className="grid gap-4 sm:grid-cols-2">
            {guides.map((guide) => {
              // The manual is on this site; the developer guide is on GitHub
              const internal = guide.href.startsWith("/")
              const Arrow = internal ? ArrowRight : ArrowUpRight
              return (
                <Link
                  key={guide.title}
                  href={guide.href}
                  target={internal ? undefined : "_blank"}
                  rel={internal ? undefined : "noopener noreferrer"}
                  className="card flex flex-col p-7 transition-colors duration-300 hover:border-[var(--ink)]"
                >
                  <span className="flex items-start justify-between gap-3">
                    <span className="font-serif text-2xl">{guide.title}</span>
                    <Arrow size={18} strokeWidth={1.5} className="mt-1 shrink-0" />
                  </span>
                  <span className="mt-4 text-sm leading-relaxed text-[var(--soft)]">
                    {guide.description}
                  </span>
                </Link>
              )
            })}
          </div>
        </Reveal>

        <div id="developers" className="mt-20 scroll-mt-24">
          <p className="eyebrow">For developers</p>
          <ul className="mt-4 border-t border-[var(--line)]">
            {developerLinks.map((link) => (
              <li key={link.title} className="border-b border-[var(--line)]">
                <a
                  href={link.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="group flex items-center justify-between gap-4 py-5"
                >
                  <span>
                    <span className="block font-serif text-xl group-hover:underline">
                      {link.title}
                    </span>
                    <span className="mt-1 block text-sm text-[var(--soft)]">
                      {link.description}
                    </span>
                  </span>
                  <ArrowUpRight size={18} strokeWidth={1.5} className="shrink-0" />
                </a>
              </li>
            ))}
          </ul>
        </div>

        <div className="mt-16 text-center">
          <a href={GITHUB_URL} target="_blank" rel="noopener noreferrer" className="btn btn-solid">
            <Github size={16} /> Get it on GitHub
          </a>
        </div>
      </div>
    </section>
  )
}
