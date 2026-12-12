import type { Metadata } from "next"
import { Mulish, Caladea, Geist_Mono } from "next/font/google"
import "./globals.css"
import { TooltipProvider } from "@/components/ui/tooltip"
import { ThemeProvider } from "@/components/theme/ThemeProvider"
import { Toaster } from "sonner"

const mulish = Mulish({
  variable: "--font-mulish",
  subsets: ["latin"],
  display: "swap",
})

const caladea = Caladea({
  variable: "--font-caladea",
  subsets: ["latin"],
  display: "swap",
  weight: ["400", "700"],
  style: ["normal", "italic"],
})

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
  display: "swap",
})

export const metadata: Metadata = {
  title: "Wridhy — Personal Finance",
  description:
    "Privacy-first personal finance. Import statements, track spending, and understand your money.",
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html
      lang="en"
      className={`${mulish.variable} ${caladea.variable} ${geistMono.variable}`}
      suppressHydrationWarning
    >
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `
              try {
                // Carry settings saved under the app's previous name over to the new keys
                [
                  ['momoney-ui-storage', 'wridhy-ui-storage'],
                  ['momoney-theme', 'wridhy-theme'],
                  ['momoney_insights_accounting_mode', 'wridhy_insights_accounting_mode'],
                  ['momoney.pendingHouseholdInviteToken', 'wridhy.pendingHouseholdInviteToken'],
                  ['momoney.dismissedHouseholdInviteToken', 'wridhy.dismissedHouseholdInviteToken']
                ].forEach(function (keys) {
                  var old = localStorage.getItem(keys[0]);
                  if (old === null) return;
                  if (localStorage.getItem(keys[1]) === null) localStorage.setItem(keys[1], old);
                  localStorage.removeItem(keys[0]);
                });
              } catch (e) {}
              try {
                var storage = localStorage.getItem('wridhy-ui-storage');
                if (storage) {
                  var parsed = JSON.parse(storage);
                  if (parsed && parsed.state && parsed.state.isPrivacyMode) {
                    document.documentElement.setAttribute('data-privacy-mode', 'true');
                    document.documentElement.classList.add('privacy-mode');
                  }
                }
              } catch (e) {}
            `,
          }}
        />
      </head>
      <body
        className="antialiased bg-background text-foreground"
      >
        <ThemeProvider>
          <TooltipProvider>
            {children}
          </TooltipProvider>
          <Toaster
            richColors
            position="bottom-right"
            toastOptions={{
              classNames: {
                toast: "bg-card border border-border text-card-foreground",
              },
            }}
          />
        </ThemeProvider>
      </body>
    </html>
  )
}
