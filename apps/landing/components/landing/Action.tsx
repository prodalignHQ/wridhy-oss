import { LazyVideo, Reveal } from "@/components/landing/motion"
import { showcase } from "@/lib/features"

export default function Action() {
  return (
    <section id="action" className="scroll-mt-16 border-t border-[var(--line)] px-6 py-28 sm:py-40">
      <div className="mx-auto max-w-3xl">
        <Reveal className="text-center">
          <h2 className="display h-section">See it in action</h2>
        </Reveal>

        <div className="mt-16 space-y-20">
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
                </figcaption>
              </figure>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  )
}
