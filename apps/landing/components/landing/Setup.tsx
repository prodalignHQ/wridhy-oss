import { ArrowUpRight, Github } from "lucide-react"
import { GITHUB_URL } from "@/lib/utils"

const guides = [
  {
    title: "Installation (Non-Developers)",
    description:
      "Download the single-file binary and get running in seconds on Mac, Linux, or Windows with zero coding or setup.",
    href: `${GITHUB_URL}/blob/main/docs/installation-non-dev.md`,
  },
  {
    title: "Installation (Developers)",
    description:
      "Step-by-step developer setup: bootstrapping SQLite or PostgreSQL, running development servers, and compiling binaries.",
    href: `${GITHUB_URL}/blob/main/docs/installation-developers.md`,
  },
]

export default function Setup() {
  return (
    <section
      id="setup"
      className="scroll-mt-16 border-t border-border/70 bg-surface/30 py-12 sm:py-16"
    >
      <div className="mx-auto max-w-4xl px-4 sm:px-6">
        <h2 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
          Setup
        </h2>

        <p className="mt-4 text-base leading-relaxed text-muted-foreground">
          Explore our dedicated guides for installation, configuration, and
          customization:
        </p>

        <div className="mt-6 grid gap-4 sm:grid-cols-2">
          {guides.map((guide) => (
            <a
              key={guide.title}
              href={guide.href}
              target="_blank"
              rel="noopener noreferrer"
              className="group flex flex-col justify-between rounded-xl border border-border bg-card p-5 transition-colors hover:border-foreground/30 hover:bg-surface/40"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <h3 className="text-base font-semibold text-foreground">
                    {guide.title}
                  </h3>
                  <ArrowUpRight
                    size={16}
                    className="mt-0.5 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-foreground"
                  />
                </div>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                  {guide.description}
                </p>
              </div>
            </a>
          ))}
        </div>

        <div className="mt-6">
          <a
            href={GITHUB_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-2 text-sm font-semibold text-primary hover:underline"
          >
            <Github size={15} />
            <span>{GITHUB_URL.replace(/^https?:\/\//, "")}</span>
            <ArrowUpRight size={14} />
          </a>
        </div>
      </div>
    </section>
  )
}
