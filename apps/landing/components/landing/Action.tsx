import Link from "next/link"
import { LazyVideo, Reveal } from "@/components/landing/motion"
import Walkthrough from "@/components/landing/Walkthrough"
import { showcase } from "@/lib/features"

export default function Action() {
  return (
    <section id="action" className="scroll-mt-16 border-t border-[var(--line)] px-6 py-28 sm:py-40">
      <div className="mx-auto max-w-3xl">
        <Reveal className="text-center">
          <h2 className="display h-section">See it in action</h2>
        </Reveal>

        <div className="mt-16 space-y-20">
          <Reveal>
            <figure>
              <Walkthrough />
              <figcaption className="mt-5 text-center">
                <span className="block font-serif text-2xl">The full walkthrough</span>
                <span className="mt-1 block text-sm text-[var(--soft)]">
                  Six minutes, from first sign-up to insights.
                </span>
              </figcaption>
            </figure>
          </Reveal>

          {/* The first clip is already in the hero */}
          {showcase.slice(1).map((clip) => (
            <Reveal key={clip.title}>
              <figure>
                <div className="card overflow-hidden !rounded-2xl">
                  <LazyVideo src={clip.video} label={clip.title} />
                </div>
                <figcaption className="mt-5 text-center">
                  <span className="block font-serif text-2xl">{clip.title}</span>
                  <span className="mt-1 block text-sm text-[var(--soft)]">{clip.caption}</span>
                  {clip.howTo && (
                    <Link
                      href={`/docs/${clip.howTo}`}
                      className="mt-2 inline-block text-sm font-bold underline underline-offset-4"
                    >
                      How to
                    </Link>
                  )}
                </figcaption>
              </figure>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  )
}
