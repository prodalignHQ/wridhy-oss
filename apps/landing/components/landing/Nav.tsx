"use client"

import Link from "next/link"
import { useEffect, useState } from "react"
import { Github, Menu, X } from "lucide-react"
import { useTheme } from "@/components/theme/ThemeProvider"
import { ThemeToggle } from "@/components/theme/ThemeToggle"
import { WridhyLogo } from "@/components/landing/WridhyLogo"
import { GITHUB_URL, cn } from "@/lib/utils"

const links = [
  { label: "In action", href: "/#action" },
  { label: "Why", href: "/#why" },
  { label: "Features", href: "/#features" },
  { label: "What's new", href: "/#new" },
  { label: "Setup", href: "/#setup" },
  { label: "Manual", href: "/docs" },
]

export default function Nav() {
  const [open, setOpen] = useState(false)
  const { mounted } = useTheme()

  useEffect(() => {
    if (!open) return
    const close = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false)
    const desktop = window.matchMedia("(min-width: 768px)")
    const closeOnDesktop = () => desktop.matches && setOpen(false)
    document.body.style.overflow = "hidden"
    window.addEventListener("keydown", close)
    desktop.addEventListener("change", closeOnDesktop)
    return () => {
      document.body.style.overflow = ""
      window.removeEventListener("keydown", close)
      desktop.removeEventListener("change", closeOnDesktop)
    }
  }, [open])

  return (
    <>
      <header className="fixed inset-x-0 top-0 z-[60] border-b border-[var(--line)] bg-[var(--paper)]/90 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between px-5">
          <Link href="/" className="flex items-center gap-2.5">
            <WridhyLogo size="xs" />
            <span className="font-serif text-lg">Wridhy</span>
          </Link>

          <nav aria-label="Main" className="hidden items-center gap-8 md:flex">
            {links.map((link) => (
              <a
                key={link.href}
                href={link.href}
                className="text-sm font-semibold text-[var(--soft)] transition-colors hover:text-[var(--ink)]"
              >
                {link.label}
              </a>
            ))}
          </nav>

          <div className="flex items-center gap-1 [&>button]:!border-0 [&>button]:!bg-transparent">
            {/* The server can't know the theme, so the icon waits for the browser */}
            {mounted ? <ThemeToggle isCollapsed /> : <span className="h-9 w-9" />}
            <a
              href={GITHUB_URL}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Wridhy on GitHub"
              className="hidden h-9 w-9 items-center justify-center md:inline-flex"
            >
              <Github size={17} />
            </a>
            <button
              type="button"
              onClick={() => setOpen(!open)}
              aria-expanded={open}
              aria-controls="site-menu"
              aria-label={open ? "Close menu" : "Open menu"}
              className="inline-flex h-9 w-9 items-center justify-center !border-0 !bg-transparent md:hidden"
            >
              {open ? <X size={20} /> : <Menu size={20} />}
            </button>
          </div>
        </div>
      </header>

      <nav
        id="site-menu"
        aria-label="Mobile"
        className={cn(
          "menu fixed inset-0 z-50 flex flex-col overflow-y-auto px-6 pt-24 pb-10 md:hidden",
          open && "open",
        )}
      >
        {[...links, { label: "GitHub", href: GITHUB_URL }].map((link) => (
          <a
            key={link.href}
            href={link.href}
            onClick={() => setOpen(false)}
            className="border-b border-[var(--line)] py-4 font-serif text-2xl"
          >
            {link.label}
          </a>
        ))}
      </nav>
    </>
  )
}
