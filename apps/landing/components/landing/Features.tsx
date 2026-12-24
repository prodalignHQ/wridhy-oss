"use client"

import Link from "next/link"
import { useState } from "react"
import { Plus } from "lucide-react"
import { LazyVideo, Reveal } from "@/components/landing/motion"
import { categories } from "@/lib/features"
import { CURRENT_VERSION } from "@/lib/version"
import { cn } from "@/lib/utils"

export default function Features() {
  const [categoryId, setCategoryId] = useState(categories[0].id)
  const [openId, setOpenId] = useState<string | null>(null)
  const category = categories.find((c) => c.id === categoryId) ?? categories[0]

  return (
    <section id="features" className="scroll-mt-16 bg-[var(--tint)] px-6 py-28 sm:py-40">
      <div className="mx-auto max-w-2xl">
        <Reveal>
          <h2 className="display h-section">A closer look</h2>
        </Reveal>

        <div
          role="group"
          aria-label="Feature categories"
          className="rail -mx-6 mt-10 border-b border-[var(--line)] px-6"
        >
          {categories.map((c) => (
            <button
              key={c.id}
              type="button"
              aria-pressed={c.id === categoryId}
              onClick={(e) => {
                setCategoryId(c.id)
                setOpenId(null)
                e.currentTarget.scrollIntoView({
                  behavior: "smooth",
                  block: "nearest",
                  inline: "center",
                })
              }}
              className={cn(
                "shrink-0 border-b-2 pt-1 pb-3 text-sm font-bold whitespace-nowrap transition-colors duration-300",
                c.id === categoryId
                  ? "border-[var(--ink)]"
                  : "border-transparent text-[var(--soft)]",
              )}
            >
              {c.title}
            </button>
          ))}
        </div>

        <p key={category.id} className="fade-up mt-6 text-[var(--soft)]">
          {category.blurb}
        </p>

        <ul key={`${category.id}-list`} className="fade-up mt-4">
          {category.features.map((feature) => {
            const open = openId === feature.id
            return (
              <li key={feature.id} className="border-b border-[var(--line)]">
                <h3>
                  <button
                    type="button"
                    aria-expanded={open}
                    aria-controls={`feature-${feature.id}`}
                    onClick={() => setOpenId(open ? null : feature.id)}
                    className="flex w-full items-center justify-between gap-4 py-5 text-left"
                  >
                    <span>
                      <span className="font-serif text-xl">{feature.title}</span>
                      {feature.since === CURRENT_VERSION && (
                        <span className="eyebrow ml-3 !text-[var(--sage-ink)]">New</span>
                      )}
                    </span>
                    <Plus
                      size={18}
                      strokeWidth={1.5}
                      className={cn(
                        "shrink-0 transition-transform duration-500",
                        open && "rotate-45",
                      )}
                    />
                  </button>
                </h3>

                <div id={`feature-${feature.id}`} className={cn("fold", open && "open")}>
                  <div>
                    <div className="space-y-5 pb-6">
                      <p className="leading-relaxed text-[var(--soft)]">
                        {feature.description}
                        {feature.howTo && (
                          <Link
                            href={`/docs/${feature.howTo}`}
                            className="mt-3 block text-sm font-bold text-[var(--ink)] underline underline-offset-4"
                          >
                            How to
                          </Link>
                        )}
                        {feature.links?.map((link) => (
                          <a
                            key={link.label}
                            href={link.href}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="mt-3 block text-sm font-bold text-[var(--ink)] underline underline-offset-4"
                          >
                            {link.label}
                          </a>
                        ))}
                      </p>
                      <div className="card overflow-hidden !rounded-xl">
                        {open && feature.video && (
                          <LazyVideo src={feature.video} label={feature.title} />
                        )}
                        {open && feature.still && (
                          // eslint-disable-next-line @next/next/no-img-element -- static export
                          <img
                            src={feature.still}
                            alt={`${feature.title} in Wridhy`}
                            width={1280}
                            height={720}
                            className="block aspect-video w-full"
                          />
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              </li>
            )
          })}
        </ul>

        <p className="mt-10 text-center text-sm leading-relaxed text-[var(--soft)]">
          That&apos;s not everything.{" "}
          <Link href="/docs" className="font-bold text-[var(--ink)] underline underline-offset-4">
            Read the full manual
          </Link>{" "}
          to see all the features.
        </p>
      </div>
    </section>
  )
}
