import fs from "node:fs"
import path from "node:path"

export type Block =
  | { type: "p"; text: string }
  | { type: "quote"; text: string }
  | { type: "list"; items: string[] }

export interface Section {
  level: 3 | 4
  heading: string
  blocks: Block[]
}

export interface Release {
  version: string
  /** Commit range and tag line, e.g. "`a..b` · compared with tag `v1.1.0`". */
  meta: string
  released?: string
  summary: string
  intro: Block[]
  sections: Section[]
}

// The changelogs are written by the /gen-changelog skill into the repo's docs/.
const DIR = path.join(process.cwd(), "..", "..", "docs", "changelogs")

function parseBlocks(lines: string[]): Block[] {
  const blocks: Block[] = []
  let para: string[] = []
  let quote: string[] = []
  let list: string[] | null = null

  const flush = () => {
    if (para.length) blocks.push({ type: "p", text: para.join(" ") })
    if (quote.length) blocks.push({ type: "quote", text: quote.join(" ") })
    if (list) blocks.push({ type: "list", items: list })
    para = []
    quote = []
    list = null
  }

  for (const raw of lines) {
    const line = raw.trim()
    if (!line) {
      flush()
    } else if (/^[-*] /.test(line)) {
      if (!list) {
        flush()
        list = []
      }
      list.push(line.slice(2))
    } else if (line.startsWith(">")) {
      if (!quote.length) flush()
      quote.push(line.replace(/^>\s?/, ""))
    } else if (list) {
      list[list.length - 1] += " " + line // wrapped bullet
    } else {
      para.push(line)
    }
  }
  flush()
  return blocks
}

function parseRelease(markdown: string): Release | null {
  const lines = markdown.split("\n")
  const title = lines[0]?.match(/^#\s+v?(\S+)/)
  if (!title) return null

  const sections: Section[] = []
  const introLines: string[] = []
  let current: { level: 3 | 4; heading: string; lines: string[] } | null = null
  const sectionLines = new Map<Section, string[]>()

  for (const line of lines.slice(1)) {
    const h = line.match(/^(#{3,4})\s+(.*)/)
    if (h) {
      const section: Section = {
        level: h[1].length as 3 | 4,
        heading: h[2],
        blocks: [],
      }
      sections.push(section)
      current = { level: section.level, heading: section.heading, lines: [] }
      sectionLines.set(section, current.lines)
    } else if (current) {
      current.lines.push(line)
    } else {
      introLines.push(line)
    }
  }
  for (const s of sections) s.blocks = parseBlocks(sectionLines.get(s) ?? [])

  const intro = parseBlocks(introLines)
  const metaBlock = intro.find((b) => b.type === "p" && b.text.startsWith("`"))
  const summaryBlock = intro.find(
    (b) => b.type === "p" && b !== metaBlock,
  )
  const meta = metaBlock && metaBlock.type === "p" ? metaBlock.text : ""

  return {
    version: title[1],
    meta,
    released: meta.match(/released (\d{4}-\d{2}-\d{2})/)?.[1],
    summary: summaryBlock && summaryBlock.type === "p" ? summaryBlock.text : "",
    intro: intro.filter((b) => b !== metaBlock && b !== summaryBlock),
    sections,
  }
}

function compareVersions(a: string, b: string) {
  const pa = a.split(".").map(Number)
  const pb = b.split(".").map(Number)
  for (let i = 0; i < 3; i++) {
    if ((pa[i] ?? 0) !== (pb[i] ?? 0)) return (pb[i] ?? 0) - (pa[i] ?? 0)
  }
  return 0
}

/** All releases, newest first. */
export function getReleases(): Release[] {
  if (!fs.existsSync(DIR)) return []
  return fs
    .readdirSync(DIR)
    .filter((f) => /^v\d+\.\d+\.\d+\.md$/.test(f))
    .map((f) => parseRelease(fs.readFileSync(path.join(DIR, f), "utf8")))
    .filter((r): r is Release => r !== null)
    .sort((a, b) => compareVersions(a.version, b.version))
}
