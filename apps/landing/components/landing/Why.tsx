import Buckets from "@/components/landing/Buckets";
import Calculator from "@/components/landing/Calculator";
import { Reveal, ScrollLit } from "@/components/landing/motion";

const reasons = [
  {
    title: "Early money works longest.",
    body: "At 10% a year, money roughly doubles every seven years. What you add from this hike has longer to grow than anything you add later.",
  },
  {
    title: "Your future costs more too.",
    body: "A nicer life today is a bigger one to keep paying for later, and prices rise on top of that.",
  },
  {
    title: "It is easiest on day one.",
    body: "Raise the auto-debit the month the hike lands, before the extra money has found something to do.",
  },
];

const nots = [
  "Ping you the minute you buy something",
  "Tell you how much you can spend today",
  "Make a fancy date depend on this month's spends",
];

export default function Why() {
  return (
    <>
      {/* Hand-written by the author: keep the wording as it is */}
      <section
        id="why"
        className="scroll-mt-16 border-t border-[var(--line)] px-6 py-28 sm:py-40"
      >
        <div className="mx-auto max-w-2xl">
          <p className="eyebrow">The philosophy</p>
          <ScrollLit
            className="display mt-6 text-[clamp(1.75rem,5.5vw,2.5rem)] !leading-[1.35]"
            text="All the money you earn goes into one of the two buckets - spending or savings. People who are good with money balance the two."
          />
          <Reveal className="mt-14">
            <Buckets />
          </Reveal>
          <ScrollLit
            className="mt-14 text-lg leading-relaxed text-[var(--soft)]"
            text="Savings is easy, at least to begin with. You can set aside a fixed amount of money to invest and set up auto-debits that invest into a mutual fund or a fixed-income instrument like term deposits or recurring deposits in the first week of every month."
          />
          <ScrollLit
            className="mt-6 text-lg leading-relaxed text-[var(--soft)]"
            text="The remaining money is what gets spent or left sitting as liquid cash in the savings account."
          />
        </div>

        <Reveal className="mx-auto mt-32 max-w-2xl text-center">
          <h2 className="display h-section">
            But what happens
            <em>as income grows?</em>
          </h2>
          <p className="mx-auto mt-6 max-w-lg leading-relaxed text-[var(--soft)]">
            If your income hikes 15%, your savings should also be incremented by{" "}
            <strong className="text-[var(--ink)]">at least</strong> 15% or more,
            if your financial responsibilities did not change drastically.
          </p>
        </Reveal>
      </section>

      <section className="border-t border-[var(--line)] px-6 py-28 sm:py-40">
        <div className="mx-auto max-w-2xl">
          <Reveal className="text-center">
            <h2 className="display h-section">
              Why save more
              <em>with every hike?</em>
            </h2>
          </Reveal>
          <Reveal className="mt-14">
            <Calculator />
          </Reveal>

          <ul className="mt-14 border-t border-[var(--line)]">
            {reasons.map((reason, i) => (
              <li
                key={reason.title}
                className="border-b border-[var(--line)] py-6"
              >
                <Reveal delay={i * 150}>
                  <p className="font-serif text-xl">{reason.title}</p>
                  <p className="mt-2 text-sm leading-relaxed text-[var(--soft)]">
                    {reason.body}
                  </p>
                </Reveal>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="bg-[var(--tint)] px-6 py-28 sm:py-40">
        <div className="mx-auto max-w-2xl">
          <Reveal>
            <h2 className="display h-section">
              Not another
              <em>daily tracker.</em>
            </h2>
            <p className="mt-8 text-[var(--soft)]">
              Wridhy was not designed to:
            </p>
          </Reveal>
          <ul className="mt-4">
            {nots.map((not, i) => (
              <li key={not} className="border-b border-[var(--line)] py-5">
                <Reveal delay={i * 150}>
                  <span className="strike text-lg text-[var(--soft)] sm:text-xl">
                    {not}
                  </span>
                </Reveal>
              </li>
            ))}
          </ul>

          <Reveal className="mt-20">
            <div className="grid items-center gap-10 sm:grid-cols-2">
              <div>
                <p className="display text-3xl">
                  Sit with it
                  <em>once a month.</em>
                </p>
                <p className="mt-5 leading-relaxed text-[var(--soft)]">
                  See the patterns, understand your habits and your direction.
                  Nicer holidays and fancier meals are good things to have. Just
                  check whether your lifestyle is growing faster than your
                  income.
                </p>
              </div>
              <Calendar />
            </div>
          </Reveal>
        </div>
      </section>
    </>
  );
}

/** A month with a single day set aside. */
function Calendar() {
  return (
    <div
      className="card grid grid-cols-7 gap-3 p-6"
      role="img"
      aria-label="A calendar with one day marked"
    >
      {Array.from({ length: 35 }, (_, i) => (
        <span
          key={i}
          className={
            i === 5
              ? "aspect-square rounded-full bg-[var(--sage)] ring-4 ring-[var(--sage)]/25"
              : "aspect-square rounded-full bg-[var(--line)]"
          }
        />
      ))}
    </div>
  );
}
