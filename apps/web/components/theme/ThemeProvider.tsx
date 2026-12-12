"use client"

import { createContext, useContext, useEffect, useMemo, useState, useSyncExternalStore } from "react"

export type ThemePreference = "auto" | "light" | "dark"
export type ResolvedTheme = "light" | "dark"

type ThemeContextValue = {
  theme: ThemePreference
  resolvedTheme: ResolvedTheme
  mounted: boolean
  setTheme: (theme: ThemePreference) => void
  toggleTheme: () => void
}

const THEME_STORAGE_KEY = "momoney-theme"

const ThemeContext = createContext<ThemeContextValue | null>(null)

function getSystemTheme(): ResolvedTheme {
  if (typeof window === "undefined") {
    return "dark"
  }

  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"
}

function getStoredTheme(): ThemePreference {
  if (typeof window === "undefined") {
    return "auto"
  }

  const storedTheme = window.localStorage.getItem(THEME_STORAGE_KEY)
  if (storedTheme === "auto" || storedTheme === "light" || storedTheme === "dark") {
    return storedTheme
  }

  return "auto"
}

function applyTheme(theme: ResolvedTheme) {
  const isDark = theme === "dark"
  const root = document.documentElement

  root.classList.toggle("dark", isDark)
  root.dataset.theme = theme
  root.style.colorScheme = theme

  if (document.body) {
    document.body.classList.toggle("dark", isDark)
    document.body.dataset.theme = theme
    document.body.style.colorScheme = theme
  }
}

const emptySubscribe = () => () => {}

function subscribeSystemTheme(callback: () => void) {
  const mediaQuery = window.matchMedia("(prefers-color-scheme: dark)")
  mediaQuery.addEventListener("change", callback)
  return () => mediaQuery.removeEventListener("change", callback)
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setThemeState] = useState<ThemePreference>(getStoredTheme)
  const mounted = useSyncExternalStore(emptySubscribe, () => true, () => false)
  const systemTheme = useSyncExternalStore<ResolvedTheme>(
    subscribeSystemTheme,
    getSystemTheme,
    () => "dark"
  )

  const resolvedTheme: ResolvedTheme = theme === "auto" ? systemTheme : theme

  useEffect(() => {
    applyTheme(resolvedTheme)
  }, [resolvedTheme])

  useEffect(() => {
    if (!mounted) {
      return
    }

    window.localStorage.setItem(THEME_STORAGE_KEY, theme)
  }, [mounted, theme])

  const value = useMemo<ThemeContextValue>(
    () => ({
      theme,
      resolvedTheme,
      mounted,
      setTheme: setThemeState,
      toggleTheme: () =>
        setThemeState((current) => {
          const active = current === "auto" ? systemTheme : current
          return active === "dark" ? "light" : "dark"
        }),
    }),
    [mounted, resolvedTheme, systemTheme, theme]
  )

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
}

export function useTheme() {
  const context = useContext(ThemeContext)

  if (!context) {
    throw new Error("useTheme must be used within a ThemeProvider")
  }

  return context
}
