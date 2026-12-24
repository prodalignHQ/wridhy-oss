// manual.mjs list | stale | check | record <page>
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const git = (...args) => execFileSync('git', ['-C', here, ...args], { encoding: 'utf8' }).trim()
const repo = git('rev-parse', '--show-toplevel')
const stateFile = path.join(here, '..', 'state.json')
const docs = path.join(repo, 'docs', 'manual')

const state = fs.existsSync(stateFile) ? JSON.parse(fs.readFileSync(stateFile, 'utf8')) : {}
const ids = fs.readdirSync(path.join(here, 'pages')).filter(f => f.endsWith('.mjs')).map(f => f.slice(0, -4)).sort()
const load = async id => (await import(`./pages/${id}.mjs`)).default

const [command, arg] = process.argv.slice(2)

if (command === 'list') console.log(ids.join(' '))

if (command === 'record') {
  state[arg] = git('rev-parse', '--short', 'HEAD')
  fs.writeFileSync(stateFile, JSON.stringify(state, null, 2) + '\n')
}

if (command === 'stale') {
  let any = false
  for (const id of ids) {
    const { sources } = await load(id)
    let changed
    if (!state[id]) changed = ['never captured']
    else {
      // Committed and uncommitted changes since the capture, plus new files
      const diff = git('-C', repo, 'diff', '--name-only', state[id], '--', ...sources)
      const added = git('-C', repo, 'ls-files', '--others', '--exclude-standard', '--', ...sources)
      changed = `${diff}\n${added}`.split('\n').filter(Boolean)
    }
    if (!changed.length) continue
    any = true
    console.log(`${id} (captured at ${state[id] ?? '-'})`)
    for (const file of changed) console.log(`  ${file}`)
  }
  if (!any) console.log('Every page is up to date')
}

if (command === 'check') {
  const problems = []
  const used = new Set()
  const orders = []
  for (const file of fs.readdirSync(docs).filter(f => f.endsWith('.md'))) {
    const text = fs.readFileSync(path.join(docs, file), 'utf8')
    if (!/^---\n[\s\S]*?\btitle:[\s\S]*?\n---\n/.test(text)) problems.push(`${file}: no frontmatter with a title`)
    orders.push(Number(text.match(/^order:\s*(\d+)\s*$/m)?.[1]))
    for (const [, target] of text.matchAll(/\]\((images\/[^)\s]+)\)/g)) {
      used.add(target)
      if (!fs.existsSync(path.join(docs, target))) problems.push(`${file}: missing ${target}`)
    }
  }
  // The site builds the chapter numbers and previous/next links from these
  if (orders.sort((a, b) => a - b).some((order, i) => order !== i + 1))
    problems.push(`order must run 1 to ${orders.length} with no gaps or repeats, found: ${orders.join(', ')}`)
  const images = path.join(docs, 'images')
  for (const entry of fs.readdirSync(images, { recursive: true })) {
    const name = `images/${entry.split(path.sep).join('/')}`
    if (name.endsWith('.png') && !used.has(name)) problems.push(`${name}: not used by any page`)
  }
  console.log(problems.length ? problems.join('\n') : 'Manual pages and images agree')
  if (problems.length) process.exitCode = 1
}
