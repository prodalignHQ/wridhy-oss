"use client";

import { useState, type CSSProperties } from "react";

/* Pre-filled month, in rupees, and yearly rises in percent. */
const INCOME = 100_000;
const SAVE = 30_000;
const RAISE = 10;
const UPGRADE = 12;
const MAX_RISE = 25;
/* Assumed yearly return on what is saved. It is printed under the chart. */
const RETURN = 0.1;
const HORIZONS = [5, 10, 15, 20];
const LAST = HORIZONS[HORIZONS.length - 1];

const rupees = (n: number) => `₹${Math.round(n).toLocaleString("en-IN")}`;

/** Indian short form: lakh and crore. */
function short(n: number) {
  if (n >= 1e9) return `₹${Math.round(n / 1e7).toLocaleString("en-IN")} Cr`;
  if (n >= 1e7) return `₹${(n / 1e7).toFixed(2)} Cr`;
  return n >= 5_000 ? `₹${(n / 1e5).toFixed(1)} L` : "₹0";
}

interface Plan {
  income: number;
  spend: number;
  /** Yearly rise of each, in percent. */
  raise: number;
  upgrade: number;
}

/** What is left over each month in the given year. Never less than nothing. */
function savedIn(plan: Plan, year: number) {
  const income = plan.income * (1 + plan.raise / 100) ** year;
  const spend = plan.spend * (1 + plan.upgrade / 100) ** year;
  return Math.max(0, income - spend);
}

/** What has been saved, and earned on it, by the end of the given year. */
function corpus(plan: Plan, years: number) {
  let total = 0;
  for (let year = 1; year <= years; year++) {
    const monthly = savedIn(plan, year);
    for (let month = 0; month < 12; month++) {
      total = total * (1 + RETURN / 12) + monthly;
    }
  }
  return total;
}

function Amount({
  label,
  value,
  note,
  onChange,
}: {
  label: string;
  value: number;
  note?: string;
  onChange: (v: number) => void;
}) {
  // Bare digits while typing, so the cursor never jumps over a comma
  const [typing, setTyping] = useState(false);
  return (
    <label className="block">
      <span className="text-sm font-bold">{label}</span>
      <span className="mt-2 flex items-center gap-2 rounded-xl border border-[var(--line)] px-3 focus-within:border-[var(--sage)]">
        <span className="font-mono text-[var(--soft)]">₹</span>
        <input
          type="text"
          inputMode="numeric"
          autoComplete="off"
          value={typing ? value || "" : value.toLocaleString("en-IN")}
          onFocus={(e) => {
            setTyping(true);
            // After the commas are gone, so that typing replaces the number
            const field = e.target;
            requestAnimationFrame(() => field.select());
          }}
          onBlur={() => setTyping(false)}
          onChange={(e) =>
            onChange(Number(e.target.value.replace(/\D/g, "").slice(0, 8)))
          }
          className="min-h-11 w-full min-w-0 bg-transparent font-mono text-base tabular-nums"
        />
      </span>
      {note && (
        <span className="mt-1 block text-xs text-[var(--clay)]">{note}</span>
      )}
    </label>
  );
}

function Slider({
  label,
  value,
  color,
  onChange,
}: {
  label: string;
  value: number;
  color: string;
  onChange: (v: number) => void;
}) {
  return (
    <label className="block">
      <span className="flex items-baseline justify-between gap-3">
        <span className="text-sm font-bold">{label}</span>
        <span className="font-mono text-base tabular-nums">
          {value}% a year
        </span>
      </span>
      <input
        type="range"
        min={0}
        max={MAX_RISE}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="range"
        style={
          {
            "--c": color,
            "--v": `${(value / MAX_RISE) * 100}%`,
          } as CSSProperties
        }
      />
    </label>
  );
}

/**
 * The visitor's savings over the years, next to what they would be if spending
 * rose only half as fast as income.
 */
export default function Calculator() {
  const [income, setIncome] = useState(INCOME);
  const [savings, setSavings] = useState(SAVE);
  const [raise, setRaise] = useState(RAISE);
  const [upgrade, setUpgrade] = useState(UPGRADE);

  const plan = {
    income,
    spend: income - Math.min(savings, income),
    raise,
    upgrade,
  };
  const half = raise / 2;
  const better = { ...plan, upgrade: half };
  // Spending no faster than in the what-if, so there is nothing to compare with
  const there = upgrade <= half || plan.spend === 0;
  // The first year nothing is left over, if that happens at all
  const caughtUp = Array.from({ length: LAST }, (_, i) => i + 1).find(
    (year) => savedIn(plan, year) === 0,
  );

  const now = {
    name: `Spending up ${upgrade}% a year`,
    plan,
    color: there
      ? "var(--sage)"
      : upgrade > raise
        ? "var(--clay)"
        : "var(--soft)",
  };
  const paths = there
    ? [now]
    : [
        now,
        {
          name: `Spending up ${half}% a year`,
          plan: better,
          color: "var(--sage)",
        },
      ];
  const bars = paths.map((path) => ({
    ...path,
    totals: HORIZONS.map((years) => corpus(path.plan, years)),
  }));
  const last = HORIZONS.length - 1;
  const top = Math.max(1, ...bars.map((bar) => bar.totals[last]));

  return (
    <div className="card money p-5 sm:p-10">
      <p className="eyebrow">Try it with your numbers</p>
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <Amount label="Monthly income" value={income} onChange={setIncome} />
        <Amount
          label="Monthly savings"
          value={savings}
          note={
            savings > income ? "Savings can't be more than income." : undefined
          }
          onChange={setSavings}
        />
      </div>

      <div className="mt-6 space-y-4">
        <Slider
          label="Income rises"
          value={raise}
          color="var(--sage)"
          onChange={setRaise}
        />
        <Slider
          label="Spending rises"
          value={upgrade}
          color="var(--clay)"
          onChange={setUpgrade}
        />
      </div>

      <div className="mt-8 border-t border-[var(--line)] pt-8 text-center">
        <p className="display text-2xl">
          {there
            ? "Your savings are keeping up."
            : `What if spending rose ${half}% a year, not ${upgrade}%?`}
        </p>
        <p className="mt-2 text-sm text-[var(--soft)]">
          {there ? (
            "Go enjoy that fancy date."
          ) : (
            <>
              In the first year you would save{" "}
              <span className="font-mono">{rupees(savedIn(better, 1))}</span> a
              month, not{" "}
              <span className="font-mono">{rupees(savedIn(plan, 1))}</span>.
            </>
          )}
        </p>
        {caughtUp && (
          <p className="mt-2 text-sm font-bold text-[var(--clay)]">
            At {upgrade}% a year, spending catches up with your income in year{" "}
            {caughtUp}.
          </p>
        )}

        <ul className="mt-5 flex flex-wrap justify-center gap-x-5 gap-y-2 text-sm font-bold">
          {bars.map((bar) => (
            <li key={bar.name} className="flex items-center gap-2">
              <span
                className="h-3 w-3 rounded-sm"
                style={{ background: bar.color }}
              />
              {bar.name}
            </li>
          ))}
        </ul>

        <div className="mt-5 grid grid-cols-4 gap-1 sm:gap-5">
          {HORIZONS.map((years, i) => (
            <div key={years}>
              <div
                className="flex h-44 items-end justify-center gap-1.5 border-b border-[var(--line)]"
                aria-hidden
              >
                {bars.map((bar) => (
                  <div
                    key={bar.name}
                    className="w-4 rounded-t transition-[height] duration-500 sm:w-7"
                    style={{
                      height: `${(bar.totals[i] / top) * 100}%`,
                      // Early years stay visible next to what they grow into
                      minHeight: bar.totals[i] > 0 ? 2 : 0,
                      background: bar.color,
                    }}
                  />
                ))}
              </div>
              <p className="eyebrow mt-2">{years}Y</p>
              <dl className="mt-1 font-mono text-[clamp(0.625rem,3vw,1rem)] whitespace-nowrap tabular-nums">
                {bars.map((bar) => (
                  <div key={bar.name} style={{ color: bar.color }}>
                    <dt className="sr-only">{bar.name}</dt>
                    <dd>{short(bar.totals[i])}</dd>
                  </div>
                ))}
              </dl>
            </div>
          ))}
        </div>

        {!there && (
          <p className="mt-5 text-lg font-bold text-[var(--sage)]">
            <span className="font-mono tabular-nums">
              {short(bars[1].totals[last] - bars[0].totals[last])}
            </span>{" "}
            more in {LAST} years
          </p>
        )}
      </div>

      <p className="mt-6 text-center text-xs leading-relaxed text-[var(--soft)]">
        Illustration only: both rises repeat every year. Once spending catches
        up with income, nothing more is saved. Savings are assumed to earn 10% a
        year, compounded monthly. Returns are not guaranteed, and tax and
        inflation are left out.
      </p>
    </div>
  );
}
