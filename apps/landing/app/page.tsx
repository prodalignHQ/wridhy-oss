import Action from "@/components/landing/Action"
import Features from "@/components/landing/Features"
import Footer from "@/components/landing/Footer"
import Hero from "@/components/landing/Hero"
import Nav from "@/components/landing/Nav"
import Private from "@/components/landing/Private"
import Setup from "@/components/landing/Setup"
import WhatsNew from "@/components/landing/WhatsNew"
import Why from "@/components/landing/Why"

export default function LandingPage() {
  return (
    <div className="min-h-screen font-sans antialiased">
      <Nav />
      <main id="main-content">
        <Hero />
        <Action />
        <Why />
        <Features />
        <WhatsNew />
        <Private />
        <Setup />
      </main>
      <Footer />
    </div>
  )
}
