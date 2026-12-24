"use client";

import { useEffect, useState, type ReactNode } from "react";
import { useInView, useReducedMotion } from "@/components/landing/motion";

const EXPERIENCES = [..."🍜🎬🏖🎸🛍🍣🎮⛺🎟☕🎡🤿🍰💆🎭🚵"];
/* Where something can rest: [% across, px up], filled from the bottom. */
const SPOTS = [
  [42, 8],
  [70, 8],
  [14, 8],
  [56, 8],
  [28, 8],
  [84, 8],
  [35, 32],
  [63, 32],
  [21, 32],
  [77, 32],
  [49, 32],
  [42, 56],
  [70, 56],
  [28, 56],
];
const TICK_MS = 700;
/* How many ticks the full savings bucket is held before it starts over. */
const HOLD = 5;

/** Spending comes and goes; savings pile up. A picture, with no numbers. */
export default function Buckets() {
  const [ref, inView] = useInView<HTMLDivElement>({ once: false });
  const reduced = useReducedMotion();
  const [tick, setTick] = useState(1);

  useEffect(() => {
    if (!inView || reduced) return;
    const timer = window.setInterval(() => setTick((t) => t + 1), TICK_MS);
    return () => window.clearInterval(timer);
  }, [inView, reduced]);

  // Each experience takes the next spot and fades out after a few ticks
  const spent = Array.from({ length: Math.min(tick, 7) }, (_, i) => tick - i);
  const saved = reduced
    ? SPOTS.length
    : Math.min(SPOTS.length, tick % (SPOTS.length + HOLD));

  return (
    <div ref={ref} className="mx-auto grid max-w-md grid-cols-2 gap-4">
      <Bucket title="Spent" note="Enjoyed, then gone.">
        {spent.map((n) => (
          <Item
            key={n}
            spot={n % SPOTS.length}
            className={reduced ? "" : "experience"}
          >
            {EXPERIENCES[n % EXPERIENCES.length]}
          </Item>
        ))}
      </Bucket>
      <Bucket title="Saved" note="Stays, and adds up.">
        {SPOTS.slice(0, saved).map((_, spot) => (
          <Item key={spot} spot={spot} className={reduced ? "" : "drop-in"}>
            <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[var(--sage)] text-[0.6875rem] font-bold text-[var(--sheet)]">
              ₹
            </span>
          </Item>
        ))}
      </Bucket>
    </div>
  );
}

function Bucket({
  title,
  note,
  children,
}: {
  title: string;
  note: string;
  children: ReactNode;
}) {
  return (
    <figure className="text-center">
      <div
        aria-hidden
        className="relative h-28 overflow-hidden rounded-t-md rounded-b-3xl border border-t-0 border-[var(--line)] bg-[var(--sheet)]"
      >
        {children}
      </div>
      <figcaption className="mt-3">
        <span className="block font-serif text-xl">{title}</span>
        <span className="block text-sm text-[var(--soft)]">{note}</span>
      </figcaption>
    </figure>
  );
}

function Item({
  spot,
  className,
  children,
}: {
  spot: number;
  className: string;
  children: ReactNode;
}) {
  const [across, up] = SPOTS[spot];
  return (
    <span
      className={`absolute -ml-[0.625em] text-lg leading-none sm:text-xl ${className}`}
      style={{ left: `${across}%`, bottom: up }}
    >
      {children}
    </span>
  );
}
