import { showcase } from "@/lib/features"

export default function Showcase() {
  return (
    <section
      id="showcase"
      className="scroll-mt-16 border-t border-border/70 py-12 sm:py-16"
    >
      <div className="mx-auto max-w-4xl px-4 sm:px-6">
        <h2 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
          See it in action
        </h2>
        <div className="mt-8 grid gap-6 md:grid-cols-3">
          {showcase.map((clip) => (
            <figure key={clip.title} className="space-y-3">
              <div className="overflow-hidden rounded-xl border border-border bg-card">
                <video
                  src={clip.video}
                  aria-label={clip.title}
                  controls
                  loop
                  muted
                  playsInline
                  preload="metadata"
                  className="block h-auto w-full"
                />
              </div>
              <figcaption>
                <p className="text-sm font-semibold text-foreground">
                  {clip.title}
                </p>
                <p className="mt-1 text-sm text-muted-foreground">
                  {clip.caption}
                </p>
              </figcaption>
            </figure>
          ))}
        </div>
      </div>
    </section>
  )
}
