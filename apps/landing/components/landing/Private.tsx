"use client"

import { useState } from "react"
import { Eye, EyeOff } from "lucide-react"
import { Reveal } from "@/components/landing/motion"

/* Sample figures, not anyone's real money. */
const rows = [
  { name: "Mutual funds", value: "₹12,48,300" },
  { name: "Stocks", value: "₹6,02,750" },
  { name: "Savings account", value: "₹2,15,400" },
]

export default function Private() {
  const [hidden, setHidden] = useState(false)

  return (
    <section className="bg-[var(--tint)] px-6 py-28 sm:py-40">
      <div className="mx-auto grid max-w-4xl items-center gap-14 md:grid-cols-2">
        <Reveal className="text-center md:text-left">
          <h2 className="display h-section">
            Your money.
            <em>Your machine.</em>
          </h2>
          <p className="mx-auto mt-7 max-w-md leading-relaxed text-[var(--soft)] md:mx-0">
            100% offline, self-hosted, zero telemetry. Gmail sync runs on your own Google Client ID,
            and the data stays on your computer.
          </p>
        </Reveal>

        <Reveal>
          <div className="card p-6 sm:p-8">
            <p className="eyebrow">Privacy mode · sample numbers</p>
            <ul className="mt-4">
              {rows.map((row) => (
                <li
                  key={row.name}
                  className="flex items-center justify-between gap-3 border-b border-[var(--line)] py-4"
                >
                  <span>{row.name}</span>
                  {/* Re-keyed so the change fades in */}
                  <span key={String(hidden)} className="fade-up font-mono tabular-nums">
                    {hidden ? row.value.replace(/\d/g, "•") : row.value}
                  </span>
                </li>
              ))}
            </ul>
            <button
              type="button"
              aria-pressed={hidden}
              onClick={() => setHidden(!hidden)}
              className="btn mt-6 w-full"
            >
              {hidden ? <Eye size={16} /> : <EyeOff size={16} />}
              {hidden ? "Show numbers" : "Hide numbers"}
            </button>
          </div>
        </Reveal>
      </div>
    </section>
  )
}
