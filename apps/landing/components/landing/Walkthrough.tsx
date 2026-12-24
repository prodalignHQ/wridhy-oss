"use client"

import { useState } from "react"
import { Play } from "lucide-react"
import { WALKTHROUGH_URL } from "@/lib/utils"

const ID = new URL(WALKTHROUGH_URL).pathname.slice(1)

/** The YouTube player, loaded only on click so that a visit sends nothing to Google. */
export default function Walkthrough() {
  const [playing, setPlaying] = useState(false)

  return (
    <div className="card aspect-video overflow-hidden !rounded-2xl">
      {playing ? (
        <iframe
          src={`https://www.youtube-nocookie.com/embed/${ID}?autoplay=1&rel=0`}
          title="Wridhy walkthrough"
          allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
          allowFullScreen
          referrerPolicy="strict-origin-when-cross-origin"
          className="block size-full border-0"
        />
      ) : (
        <button
          type="button"
          onClick={() => setPlaying(true)}
          aria-label="Play the full walkthrough"
          className="relative block size-full cursor-pointer"
        >
          {/* eslint-disable-next-line @next/next/no-img-element -- static export */}
          <img
            src="/stills/walkthrough.webp"
            alt=""
            width={1280}
            height={720}
            loading="lazy"
            className="block size-full"
          />
          <span className="btn btn-solid absolute right-4 bottom-4 !bg-[#f6f3ea] !text-[#14241c]">
            <Play size={14} /> Play
          </span>
        </button>
      )}
    </div>
  )
}
