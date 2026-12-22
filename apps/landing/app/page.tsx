import Navbar from "@/components/landing/Navbar"
import Hero from "@/components/landing/Hero"
import Philosophy from "@/components/landing/Philosophy"
import Setup from "@/components/landing/Setup"
import Showcase from "@/components/landing/Showcase"
import WhatsNew from "@/components/landing/WhatsNew"
import Features from "@/components/landing/Features"
import Footer from "@/components/landing/Footer"

export default function LandingPage() {
  return (
    <div className="min-h-screen bg-background font-sans text-foreground antialiased selection:bg-primary/15 selection:text-foreground">
      <Navbar />

      <main id="main-content">
        <Hero />
        <Philosophy />
        <Setup />
        <Showcase />
        <WhatsNew />
        <Features />
      </main>

      <Footer />
    </div>
  )
}
