"use client"

import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type ReactNode,
} from "react"
import { cn } from "@/lib/utils"

const REDUCED = "(prefers-reduced-motion: reduce)"

export function useReducedMotion() {
  return useSyncExternalStore(
    (notify) => {
      const query = window.matchMedia(REDUCED)
      query.addEventListener("change", notify)
      return () => query.removeEventListener("change", notify)
    },
    () => window.matchMedia(REDUCED).matches,
    () => false,
  )
}

/** True once (or, with `once: false`, while) the element is in the viewport. */
export function useInView<T extends Element>({
  once = true,
  rootMargin = "0px 0px -10% 0px",
  threshold = 0,
}: { once?: boolean; rootMargin?: string; threshold?: number } = {}) {
  const ref = useRef<T>(null)
  const [inView, setInView] = useState(false)

  useEffect(() => {
    const el = ref.current
    if (!el) return
    const observer = new IntersectionObserver(
      ([entry]) => {
        setInView(entry.isIntersecting)
        if (once && entry.isIntersecting) observer.disconnect()
      },
      { rootMargin, threshold },
    )
    observer.observe(el)
    return () => observer.disconnect()
  }, [once, rootMargin, threshold])

  return [ref, inView] as const
}

/** Eases its children into place when scrolled into view. */
export function Reveal({
  children,
  className,
  delay = 0,
}: {
  children: ReactNode
  className?: string
  delay?: number
}) {
  const [ref, inView] = useInView<HTMLDivElement>()
  return (
    <div
      ref={ref}
      data-reveal
      className={cn(className, inView && "is-in")}
      style={{ "--delay": `${delay}ms` } as CSSProperties}
    >
      {children}
    </div>
  )
}

/** Text whose words light up one by one as the reader scrolls past. */
export function ScrollLit({ text, className }: { text: string; className?: string }) {
  const ref = useRef<HTMLParagraphElement>(null)
  const reduced = useReducedMotion()
  const words = text.split(" ")

  useEffect(() => {
    const el = ref.current
    if (!el || reduced) return
    let frame = 0
    const update = () => {
      frame = 0
      const { top, height } = el.getBoundingClientRect()
      const start = window.innerHeight * 0.85
      const distance = height + window.innerHeight * 0.3
      const progress = Math.min(1, Math.max(0, (start - top) / distance))
      el.style.setProperty("--p", String(progress))
    }
    const schedule = () => {
      frame ||= requestAnimationFrame(update)
    }
    update()
    window.addEventListener("scroll", schedule, { passive: true })
    window.addEventListener("resize", schedule)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener("scroll", schedule)
      window.removeEventListener("resize", schedule)
      el.style.removeProperty("--p")
    }
  }, [reduced])

  return (
    <p ref={ref} className={cn("lit", className)} style={{ "--n": words.length } as CSSProperties}>
      {words.map((word, i) => (
        <span key={i} style={{ "--i": i } as CSSProperties}>
          {word}{" "}
        </span>
      ))}
    </p>
  )
}

/**
 * A demo clip that only downloads when it is near the screen, and only plays
 * while it is on it.
 */
export function LazyVideo({ src, label }: { src: string; label: string }) {
  const [ref, near] = useInView<HTMLVideoElement>({ rootMargin: "300px 0px" })
  const reduced = useReducedMotion()

  useEffect(() => {
    const video = ref.current
    if (!video || !near || reduced) return
    const observer = new IntersectionObserver(
      ([entry]) => {
        // play() rejects when the browser blocks autoplay; controls remain.
        if (entry.isIntersecting) video.play().catch(() => {})
        else video.pause()
      },
      { threshold: 0.5 },
    )
    observer.observe(video)
    return () => observer.disconnect()
  }, [ref, near, reduced])

  return (
    <video
      ref={ref}
      // #t makes iOS paint a first frame instead of a blank box
      src={near ? `${src}#t=0.1` : undefined}
      aria-label={label}
      controls
      loop
      muted
      playsInline
      preload="metadata"
      className="block aspect-video w-full bg-black/5"
    />
  )
}
