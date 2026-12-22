"use client"

import { useState } from "react"
import { ChevronDown } from "lucide-react"
import { categories } from "@/lib/features"
import { CURRENT_VERSION } from "@/lib/version"
import { cn } from "@/lib/utils"

export default function Features() {
  const [categoryId, setCategoryId] = useState(categories[0].id)
  const [openId, setOpenId] = useState<string | null>(
    categories[0].features[0].id,
  )
  const category = categories.find((c) => c.id === categoryId) ?? categories[0]

  const selectCategory = (id: string) => {
    setCategoryId(id)
    setOpenId(categories.find((c) => c.id === id)?.features[0].id ?? null)
  }

  return (
    <section
      id="features"
      className="scroll-mt-16 border-t border-border/70 py-12 sm:py-16"
    >
      <div className="mx-auto max-w-4xl px-4 sm:px-6">
        <h2 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
          Explore features
        </h2>

        <div
          role="tablist"
          aria-label="Feature categories"
          className="mt-6 flex flex-wrap gap-2"
        >
          {categories.map((c) => (
            <button
              key={c.id}
              role="tab"
              type="button"
              aria-selected={c.id === categoryId}
              onClick={() => selectCategory(c.id)}
              className={cn(
                "rounded-full border px-4 py-1.5 text-sm font-medium transition-colors",
                c.id === categoryId
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-border bg-card text-muted-foreground hover:bg-surface hover:text-foreground",
              )}
            >
              {c.title}
            </button>
          ))}
        </div>

        <p className="mt-4 text-sm text-muted-foreground">{category.blurb}</p>

        <div role="tabpanel" className="mt-4 space-y-3">
          {category.features.map((feature) => {
            const open = openId === feature.id
            return (
              <article
                key={feature.id}
                className="overflow-hidden rounded-xl border border-border bg-card"
              >
                <button
                  type="button"
                  aria-expanded={open}
                  onClick={() => setOpenId(open ? null : feature.id)}
                  className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-surface/50"
                >
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="text-base font-semibold text-foreground">
                      {feature.title}
                    </span>
                    {feature.since === CURRENT_VERSION && (
                      <span className="rounded-full bg-primary/10 px-2 py-0.5 text-xs font-semibold text-primary">
                        New in v{feature.since}
                      </span>
                    )}
                  </span>
                  <ChevronDown
                    size={18}
                    className={cn(
                      "shrink-0 text-muted-foreground transition-transform",
                      open && "rotate-180",
                    )}
                  />
                </button>

                {open && (
                  <div className="space-y-4 border-t border-border p-4">
                    <p className="text-base leading-relaxed text-muted-foreground">
                      {feature.description}
                      {feature.links && (
                        <>
                          {" See: "}
                          {feature.links.map((link, idx) => (
                            <span key={link.label}>
                              {idx > 0 && " / "}
                              <a
                                href={link.href}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="font-medium text-primary underline underline-offset-4 hover:opacity-80"
                              >
                                {link.label}
                              </a>
                            </span>
                          ))}
                        </>
                      )}
                    </p>
                    <div className="overflow-hidden rounded-lg border border-border">
                      <video
                        src={feature.video}
                        aria-label={feature.title}
                        autoPlay
                        controls
                        loop
                        muted
                        playsInline
                        className="block h-auto w-full"
                      />
                    </div>
                  </div>
                )}
              </article>
            )
          })}
        </div>
      </div>
    </section>
  )
}
