// The manual's screenshots live with its pages in docs/manual/. Copy them to
// public/ so the static site can serve them.
import fs from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"

const app = path.join(path.dirname(fileURLToPath(import.meta.url)), "..")
const from = path.join(app, "..", "..", "docs", "manual", "images")
const to = path.join(app, "public", "manual")

fs.rmSync(to, { recursive: true, force: true })
if (fs.existsSync(from)) fs.cpSync(from, to, { recursive: true })
