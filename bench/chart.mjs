#!/usr/bin/env node
// bench/chart.mjs — reads bench/RESULTS.md, writes docs/images/bench.svg (no deps, deterministic).
// Numbers get refreshed after the final benchmark run (Task 6): re-run `node bench/chart.mjs`.
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const input = process.argv[2] ?? join(root, 'bench/RESULTS.md')
const output = process.argv[3] ?? join(root, 'docs/images/bench.svg')

const W = 1200
const BAR_X = 280
const BAR_W = 560
const VERDICT_X = 1168
const GROUND = '#0a0a0a'
const TEXT = '#f2f2f2'
const MUTED = '#a2a2a2'
const TRACK = '#1a1a1a'
const SYSTO = '#dc1f3a'
const TURBO = '#686868'
const LOSS = '#d1bc8c'
const FONT = `"IBM Plex Mono", ui-monospace, monospace`
const METRICS = ['fully cached run', 'one-file change']

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const mean = (cell) => Number(cell.replace(/±.*/, '').replace(/[^0-9.]/g, ''))

function parse(md) {
  const repos = []
  for (const block of md.split(/^### /m).slice(1)) {
    const title = block.split('\n', 1)[0].trim()
    const name = title.replace(/\s*\(.*$/, '')
    const pk = title.match(/\((\d+) packages\)/)
    const rows = {}
    for (const line of block.split('\n')) {
      const m = line.match(/^\|\s*([^|]+?)\s*\|\s*([^|]+?)\s*\|\s*([^|]+?)\s*\|\s*([^|]+?)\s*\|$/)
      if (!m) continue
      const metric = m[1].trim()
      if (!METRICS.includes(metric)) continue
      const verdict = m[4].trim()
      const loss = /\(loss\)/i.test(verdict)
      rows[metric] = {
        systo: mean(m[2]),
        turbo: mean(m[3]),
        loss,
        verdict: verdict.replace(/\s*\(loss\)/i, '').replace(/x\b/, '×'),
      }
    }
    if (METRICS.every((k) => rows[k])) repos.push({ name, packages: pk ? Number(pk[1]) : null, rows })
  }
  return repos
}

const repos = parse(readFileSync(input, 'utf8'))
if (repos.length === 0) {
  console.error('chart: no repos with "fully cached run" and "one-file change" rows in ' + input)
  process.exit(1)
}

const max = Math.max(...repos.flatMap((r) => METRICS.flatMap((k) => [r.rows[k].systo, r.rows[k].turbo])))
const px = (ms) => Math.max(2, (ms / max) * BAR_W)
const fmt = (ms) => (ms >= 100 ? Math.round(ms).toString() : ms.toFixed(1))

const HEAD = 92
const REPO_HEAD = 34
const ROW = 48
const REPO_GAP = 18
const FOOT = 44
const repoH = REPO_HEAD + METRICS.length * ROW
const H = HEAD + repos.length * repoH + (repos.length - 1) * REPO_GAP + FOOT

const out = []
out.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-labelledby="title desc">`)
out.push(`<title id="title">systo vs Turborepo: fully cached run and one-file change</title>`)
out.push(`<desc id="desc">Mean wall time in milliseconds per public monorepo; lower is better. Losses are labelled.</desc>`)
out.push(`<rect width="${W}" height="${H}" fill="${GROUND}"/>`)
out.push(`<style>text{font-family:${FONT};font-variant-numeric:tabular-nums}</style>`)
out.push(`<text x="32" y="44" fill="${TEXT}" font-size="24" font-weight="700" letter-spacing="0.02em">Cached runs: systo vs Turborepo</text>`)
out.push(`<text x="32" y="68" fill="${MUTED}" font-size="13">Mean wall time in ms, lower is better · public monorepos · Apple M5</text>`)
// legend, right aligned in header
out.push(`<rect x="852" y="34" width="12" height="12" rx="1" fill="${SYSTO}"/><text x="870" y="45" fill="${TEXT}" font-size="12">systo</text>`)
out.push(`<rect x="946" y="34" width="12" height="12" rx="1" fill="${TURBO}"/><text x="964" y="45" fill="${TEXT}" font-size="12">Turborepo 2.11.17</text>`)
out.push(`<line x1="32" y1="${HEAD - 14}" x2="${W - 32}" y2="${HEAD - 14}" stroke="#1d1d1d" stroke-width="1"/>`)

let y = HEAD
for (const repo of repos) {
  const label = repo.packages ? `${repo.name}  (${repo.packages} packages)` : repo.name
  out.push(`<text x="32" y="${y + 20}" fill="${TEXT}" font-size="15" font-weight="700">${esc(label)}</text>`)
  out.push(`<line x1="32" y1="${y + 28}" x2="${W - 32}" y2="${y + 28}" stroke="#1d1d1d" stroke-width="1"/>`)
  METRICS.forEach((metric, i) => {
    const r = repo.rows[metric]
    const top = y + REPO_HEAD + i * ROW
    out.push(`<text x="32" y="${top + 27}" fill="${MUTED}" font-size="13">${esc(metric)}</text>`)
    const bars = [
      { v: r.systo, c: SYSTO, label: 'systo', ty: top + 12 },
      { v: r.turbo, c: TURBO, label: 'turbo', ty: top + 31 },
    ]
    for (const b of bars) {
      const w = px(b.v)
      out.push(`<rect x="${BAR_X}" y="${b.ty}" width="${BAR_W}" height="13" rx="2" fill="${TRACK}"/>`)
      out.push(`<rect x="${BAR_X}" y="${b.ty}" width="${w.toFixed(1)}" height="13" rx="2" fill="${b.c}"/>`)
      out.push(`<text x="${(BAR_X + w + 8).toFixed(1)}" y="${b.ty + 11}" fill="${TEXT}" font-size="12">${fmt(b.v)} ms</text>`)
    }
    const color = r.loss ? LOSS : r.verdict.includes('faster') ? TEXT : MUTED
    const verdict = r.loss ? `${r.verdict} · loss` : r.verdict
    out.push(`<text x="${VERDICT_X}" y="${top + 27}" fill="${color}" font-size="13" text-anchor="end">${esc(verdict)}</text>`)
  })
  y += repoH + REPO_GAP
}

out.push(`<line x1="32" y1="${H - FOOT + 10}" x2="${W - 32}" y2="${H - FOOT + 10}" stroke="#1d1d1d" stroke-width="1"/>`)
out.push(`<text x="32" y="${H - 14}" fill="${MUTED}" font-size="11">Synthetic cached __bench task; source bench/RESULTS.md · cold runs, dry-run and losses in docs/benchmarks.md</text>`)
out.push(`</svg>`)

writeFileSync(output, out.join('\n') + '\n')
console.log(`chart: ${repos.length} repos -> ${output} (${W}x${H})`)
