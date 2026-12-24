import { UserPlus } from "lucide-react"
import { cn } from "@/lib/utils"

const COLOR_MAP: Record<string, { bg: string; text: string }> = {
  indigo: { bg: "bg-indigo-600", text: "text-indigo-50" },
  emerald: { bg: "bg-emerald-600", text: "text-emerald-50" },
  rose: { bg: "bg-rose-600", text: "text-rose-50" },
  amber: { bg: "bg-amber-600", text: "text-amber-50" },
  sky: { bg: "bg-sky-600", text: "text-sky-50" },
  violet: { bg: "bg-violet-600", text: "text-violet-50" },
}

function getInitials(name: string): string {
  return name
    .split(" ")
    .map((w) => w[0])
    .join("")
    .slice(0, 2)
    .toUpperCase()
}

interface OwnerAvatarProps {
  name: string
  color?: string
  size?: "sm" | "md"
}

function OwnerAvatar({ name, color = "indigo", size = "sm" }: OwnerAvatarProps) {
  const colors = COLOR_MAP[color] ?? COLOR_MAP.indigo!
  const sizeClass = size === "sm" ? "w-6 h-6 text-2xs" : "w-8 h-8 text-xs"

  return (
    <div
      title={name}
      className={cn(
        "rounded-full flex items-center justify-center font-semibold flex-shrink-0 ring-2 ring-zinc-900",
        colors.bg,
        colors.text,
        sizeClass
      )}
    >
      {getInitials(name)}
    </div>
  )
}

interface OwnerAvatarsProps {
  owners: Array<{ name: string; color?: string }>
  max?: number
  size?: "sm" | "md"
  variant?: "stack" | "pill"
  className?: string
}

/**
 * Stacked set of small colored initials-circles representing assigned owners.
 * Used in every transaction row.
 */
export function OwnerAvatars({
  owners,
  max = 3,
  size = "sm",
  variant = "stack",
  className,
}: OwnerAvatarsProps) {
  if (variant === "pill") {
    if (owners.length === 0) {
      return (
        <span
          className={cn(
            "inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground transition-colors px-1.5 py-0.5 rounded-md",
            className
          )}
        >
          + Assign
        </span>
      )
    }

    if (owners.length === 1) {
      const owner = owners[0]!
      const colors = COLOR_MAP[owner.color ?? "indigo"] ?? COLOR_MAP.indigo!
      return (
        <span
          className={cn(
            "inline-flex items-center gap-1.5 rounded-full border border-border bg-muted/70 pl-1 pr-2.5 py-0.5 text-xs font-medium text-foreground",
            className
          )}
        >
          <span
            className={cn(
              "w-4 h-4 rounded-full flex items-center justify-center text-2xs font-semibold flex-shrink-0",
              colors.bg,
              colors.text
            )}
          >
            {getInitials(owner.name)}
          </span>
          <span className="truncate max-w-[100px]">{owner.name}</span>
        </span>
      )
    }
  }

  if (owners.length === 0) {
    return (
      <div className={cn("flex items-center gap-2 text-muted-foreground hover:text-muted-foreground transition-colors", className)}>
        <div className={cn(
          "rounded-full border border-dashed border-muted-foreground/40 flex items-center justify-center",
          size === "sm" ? "w-6 h-6" : "w-8 h-8"
        )}>
          <UserPlus size={size === "sm" ? 12 : 14} />
        </div>
        <span className={cn(
          "font-medium",
          size === "sm" ? "text-2xs" : "text-xs"
        )}>
          Unassigned
        </span>
      </div>
    )
  }

  const visible = owners.slice(0, max)
  const overflow = owners.length - max

  return (
    <div className={cn("flex items-center", className)}>
      {visible.map((owner, i) => (
        <div key={i} className={i > 0 ? "-ml-1.5" : ""}>
          <OwnerAvatar name={owner.name} color={owner.color} size={size} />
        </div>
      ))}
      {overflow > 0 && (
        <div
          className={cn(
            "-ml-1.5 rounded-full bg-card ring-2 ring-zinc-900 flex items-center justify-center font-semibold text-zinc-700 dark:text-zinc-400",
            size === "sm" ? "w-6 h-6 text-2xs" : "w-8 h-8 text-xs"
          )}
        >
          +{overflow}
        </div>
      )}
    </div>
  )
}
