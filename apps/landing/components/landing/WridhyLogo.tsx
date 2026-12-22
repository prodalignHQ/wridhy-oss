import Image from "next/image"
import { cn } from "@/lib/utils"
import wridhyMark from "../../public/wridhy-mark.png"

const SIZE_CLASSES = {
  xs: {
    container: "h-7 w-7 rounded-md",
    image: "w-4 h-auto",
    width: 16,
    height: 11,
  },
  sm: {
    container: "h-8 w-8 rounded-lg",
    image: "w-5 h-auto",
    width: 20,
    height: 14,
  },
  md: {
    container: "h-10 w-10 rounded-xl",
    image: "w-6 h-auto",
    width: 24,
    height: 16,
  },
  lg: {
    container: "h-12 w-12 rounded-2xl",
    image: "w-7 h-auto",
    width: 28,
    height: 19,
  },
} as const

interface WridhyLogoProps {
  size?: keyof typeof SIZE_CLASSES
  className?: string
}

/** Brand mark badge for Wridhy using the cropped white mark on midnight navy. */
export function WridhyLogo({ size = "sm", className }: WridhyLogoProps) {
  const s = SIZE_CLASSES[size]
  return (
    <div
      className={cn(
        "flex flex-shrink-0 items-center justify-center bg-[#051635] border border-white/10 shadow-xs",
        s.container,
        className
      )}
    >
      <Image
        src={wridhyMark}
        alt="Wridhy"
        width={s.width}
        height={s.height}
        className={cn("select-none object-contain", s.image)}
        priority
      />
    </div>
  )
}
