"use client"

import Link from "next/link"
import { useState } from "react"
import { Github, Menu, X, ArrowUpRight } from "lucide-react"
import { ThemeToggle } from "@/components/theme/ThemeToggle"
import { WridhyLogo } from "@/components/landing/WridhyLogo"
import { GITHUB_URL } from "@/lib/utils"

const navLinks = [
  { label: "Philosophy", href: "/#philosophy" },
  { label: "Setup", href: "/#setup" },
  { label: "Features", href: "/#features" },
  { label: "What's New", href: "/#whats-new" },
  { label: "Changelog", href: "/changelog" },
  { label: "For Developers", href: "/#developers" },
]

export default function Navbar() {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)

  return (
    <header className="sticky top-0 z-50 w-full border-b border-border/70 bg-background/95 backdrop-blur-sm">
      <div className="mx-auto flex h-14 max-w-4xl items-center justify-between px-4 sm:px-6">
        <Link
          href="/"
          className="flex items-center gap-2 transition-opacity hover:opacity-90"
        >
          <WridhyLogo size="xs" />
          <span className="text-base font-bold tracking-tight text-foreground">
            Wridhy
          </span>
        </Link>

        <nav
          aria-label="Main Navigation"
          className="hidden items-center gap-1 md:flex"
        >
          {navLinks.map((link) => (
            <a
              key={link.label}
              href={link.href}
              className="rounded-md px-3 py-1.5 text-sm font-medium text-muted-foreground transition-colors hover:bg-surface hover:text-foreground"
            >
              {link.label}
            </a>
          ))}
        </nav>

        <div className="hidden items-center gap-2 md:flex">
          <ThemeToggle isCollapsed />
          <a
            href={GITHUB_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-1.5 text-xs font-semibold text-foreground transition-colors hover:bg-surface"
          >
            <Github size={14} />
            <span>GitHub</span>
            <ArrowUpRight size={12} className="text-muted-foreground" />
          </a>
        </div>

        <div className="flex items-center gap-2 md:hidden">
          <ThemeToggle isCollapsed />
          <button
            type="button"
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            aria-label={mobileMenuOpen ? "Close menu" : "Open menu"}
            aria-expanded={mobileMenuOpen}
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-border bg-card text-foreground transition-colors hover:bg-surface"
          >
            {mobileMenuOpen ? <X size={18} /> : <Menu size={18} />}
          </button>
        </div>
      </div>

      {mobileMenuOpen && (
        <div className="border-t border-border bg-background px-4 py-3 md:hidden">
          <nav aria-label="Mobile Navigation" className="flex flex-col gap-1">
            {navLinks.map((link) => (
              <a
                key={link.label}
                href={link.href}
                onClick={() => setMobileMenuOpen(false)}
                className="rounded-md px-3 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-surface hover:text-foreground"
              >
                {link.label}
              </a>
            ))}
            <a
              href={GITHUB_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-2 inline-flex items-center justify-center gap-1.5 rounded-lg bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground"
            >
              <Github size={15} />
              <span>GitHub</span>
              <ArrowUpRight size={14} />
            </a>
          </nav>
        </div>
      )}
    </header>
  )
}
