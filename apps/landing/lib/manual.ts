import fs from "node:fs"
import path from "node:path"
import { Marked, type Tokens } from "marked"
import { GITHUB_URL } from "@/lib/utils"

// The manual is markdown in the repo's docs/, so GitHub and this site show the
// same pages. See devdocs/guides/02-doc.
const DIR = path.join(process.cwd(), "..", "..", "docs", "manual")

export interface ManualPage {
  slug: string
  title: string
  summary: string
  order: number
  body: string
}

export interface Heading {
  id: string
  text: string
}

function parse(file: string): ManualPage {
  const source = fs.readFileSync(path.join(DIR, file), "utf8")
  const match = source.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/)
  if (!match) throw new Error(`docs/manual/${file} has no frontmatter`)
  const meta = Object.fromEntries(
    match[1].split("\n").map((line) => {
      const colon = line.indexOf(":")
      return [line.slice(0, colon).trim(), line.slice(colon + 1).trim()]
    }),
  )
  return {
    slug: file.replace(/\.md$/, ""),
    title: meta.title,
    summary: meta.summary ?? "",
    order: Number(meta.order ?? 99),
    body: match[2],
  }
}

/** All manual pages, in reading order. */
export function getManualPages(): ManualPage[] {
  if (!fs.existsSync(DIR)) return []
  return fs
    .readdirSync(DIR)
    .filter((f) => f.endsWith(".md"))
    .map(parse)
    .sort((a, b) => a.order - b.order)
}

/** The same heading anchors GitHub makes, so links work in both places. */
const slugify = (text: string) =>
  text
    .toLowerCase()
    .replace(/[^\p{L}\p{N} _-]/gu, "")
    .replace(/ /g, "-")

/** A link as written for GitHub, turned into one that works on the site. */
function siteHref(href: string) {
  if (/^(#|https?:|mailto:)/.test(href)) return href
  const page = href.match(/^(?:\.\/)?([\w-]+)\.md(#.*)?$/)
  if (page) return `/docs/${page[1]}${page[2] ?? ""}`
  return `${GITHUB_URL}/blob/main/${path.posix.join("docs/manual", href)}`
}

/** Width and height from a PNG's header, so the page does not jump as it loads. */
function pngSize(file: string) {
  const header = fs.readFileSync(file).subarray(16, 24)
  return { width: header.readUInt32BE(0), height: header.readUInt32BE(4) }
}

const escape = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;")

export function renderManual(page: ManualPage): { html: string; headings: Heading[] } {
  const headings: Heading[] = []
  const marked = new Marked({
    renderer: {
      heading({ tokens, depth, text }: Tokens.Heading) {
        const id = slugify(text)
        if (depth === 2) headings.push({ id, text })
        return `<h${depth} id="${id}">${this.parser.parseInline(tokens)}</h${depth}>\n`
      },
      link({ href, tokens }: Tokens.Link) {
        return `<a href="${escape(siteHref(href))}">${this.parser.parseInline(tokens)}</a>`
      },
      image({ href, text }: Tokens.Image) {
        const src = `/manual/${href.replace(/^images\//, "")}`
        // Screenshots are taken at 2x, so show them at half their pixel width
        const { width, height } = pngSize(path.join(DIR, href))
        return `<a class="shot" href="${src}" target="_blank" rel="noopener"><img src="${src}" alt="${escape(text)}" width="${width / 2}" height="${height / 2}" loading="lazy"></a>`
      },
    },
  })
  return { html: marked.parse(page.body, { async: false }), headings }
}
