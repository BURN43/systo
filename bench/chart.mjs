#!/usr/bin/env node
// bench/chart.mjs — reads bench/RESULTS.md, writes docs/images/bench-dark.svg and bench-light.svg (no deps, deterministic).
// Numbers get refreshed after the final benchmark run (Task 6): re-run `node bench/chart.mjs`.
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const input = process.argv[2] ?? join(root, 'bench/RESULTS.md')

const W = 1200
const BAR_X = 280
const BAR_W = 560
const VERDICT_X = 1168
const THEMES = {
  dark: {
    file: 'docs/images/bench-dark.svg',
    ground: '#0a0a0a', text: '#f2f2f2', muted: '#a2a2a2', track: '#1a1a1a', line: '#1d1d1d',
    systo: '#dc1f3a', turbo: '#686868', turboText: '#686868', loss: '#d1bc8c',
  },
  light: {
    file: 'docs/images/bench-light.svg',
    ground: '#ffffff', text: '#111111', muted: '#555555', track: '#f0f0f0', line: '#e0e0e0',
    systo: '#dc1f3a', turbo: '#8a8a8a', turboText: '#555555', loss: '#8a6d1f',
  },
}
// WCAG ratios against the ground: bar fills ≥ 3:1; text ≥ 4.5:1 (light labels too; dark keeps its look).
const lum = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
const contrast = (a, b) => { const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x); return (hi + 0.05) / (lo + 0.05) }
for (const [name, t] of Object.entries(THEMES)) {
  const min = (c, n) => { if (contrast(c, t.ground) < n) throw new Error(`chart: ${name} ${c} has contrast ${contrast(c, t.ground).toFixed(2)} < ${n}`) }
  ;[t.systo, t.turbo].forEach((c) => min(c, 3))
  ;[t.text, t.muted, t.loss].forEach((c) => min(c, 4.5))
  if (name === 'light') [t.turboText, t.systo].forEach((c) => min(c, 4.5))
}
const FONT = `"IBM Plex Mono", ui-monospace, monospace`
// [name in RESULTS.md, plain-language label in the chart]
const METRICS = [
  ['fully cached run', 'nothing changed (fully cached)'],
  ['one-file change', 'one file changed'],
]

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
      if (!METRICS.some(([k]) => k === metric)) continue
      const verdict = m[4].trim()
      const loss = /\(loss\)/i.test(verdict)
      const ratio = (verdict.match(/([\d.]+)x/i) || [])[1] ?? ''
      rows[metric] = { systo: mean(m[2]), turbo: mean(m[3]), loss, ratio }
    }
    if (METRICS.every(([k]) => rows[k])) repos.push({ name, packages: pk ? Number(pk[1]) : null, rows })
  }
  return repos
}

const repos = parse(readFileSync(input, 'utf8'))
if (repos.length === 0) {
  console.error('chart: no repos with "fully cached run" and "one-file change" rows in ' + input)
  process.exit(1)
}

const max = Math.max(...repos.flatMap((r) => METRICS.flatMap(([k]) => [r.rows[k].systo, r.rows[k].turbo])))
const px = (ms) => Math.max(2, (ms / max) * BAR_W)
const fmt = (ms) => (ms >= 100 ? Math.round(ms).toString() : ms.toFixed(1))

const HEAD = 122
const REPO_HEAD = 34
const ROW = 48
const REPO_GAP = 18
const FOOT = 44
const repoH = REPO_HEAD + METRICS.length * ROW
const H = HEAD + repos.length * repoH + (repos.length - 1) * REPO_GAP + FOOT

function render(t) {
  const out = []
out.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-labelledby="title desc">`)
out.push(`<title id="title">systo vs Turborepo: fully cached run and one-file change</title>`)
out.push(`<desc id="desc">Runner overhead only: a trivial cached task, so compiler time is not included. Lower is better. Losses are labelled.</desc>`)
out.push(`<rect width="${W}" height="${H}" fill="${t.ground}"/>`)
out.push(`<style>text{font-family:${FONT};font-variant-numeric:tabular-nums}</style>`)
out.push(`<text x="32" y="42" fill="${t.text}" font-size="24" font-weight="700" letter-spacing="0.02em">Cached runs: systo vs Turborepo</text>`)
out.push(`<text x="32" y="66" fill="${t.muted}" font-size="13">Runner overhead only: a trivial cached task, so compiler time is not included. Lower is better.</text>`)
// legend under the subtitle, left aligned
out.push(`<rect x="32" y="84" width="12" height="12" rx="1" fill="${t.systo}"/><text x="50" y="95" fill="${t.text}" font-size="12">systo</text>`)
out.push(`<rect x="118" y="84" width="12" height="12" rx="1" fill="${t.turbo}"/><text x="136" y="95" fill="${t.text}" font-size="12">Turborepo 2.11.17</text>`)
out.push(`<line x1="32" y1="${HEAD - 14}" x2="${W - 32}" y2="${HEAD - 14}" stroke="${t.line}" stroke-width="1"/>`)

let y = HEAD
for (const repo of repos) {
  const label = repo.packages ? `${repo.name}  (${repo.packages} packages)` : repo.name
  out.push(`<text x="32" y="${y + 20}" fill="${t.text}" font-size="15" font-weight="700">${esc(label)}</text>`)
  out.push(`<line x1="32" y1="${y + 28}" x2="${W - 32}" y2="${y + 28}" stroke="${t.line}" stroke-width="1"/>`)
  METRICS.forEach(([key, metric], i) => {
    const r = repo.rows[key]
    const top = y + REPO_HEAD + i * ROW
    out.push(`<text x="32" y="${top + 27}" fill="${t.muted}" font-size="13">${esc(metric)}</text>`)
    const bars = [
      { v: r.systo, c: t.systo, label: 'systo', ty: top + 12 },
      { v: r.turbo, c: t.turbo, label: 'Turborepo', text: t.turboText, ty: top + 31 },
    ]
    for (const b of bars) {
      const w = px(b.v)
      out.push(`<rect x="${BAR_X}" y="${b.ty}" width="${BAR_W}" height="13" rx="2" fill="${t.track}"/>`)
      out.push(`<rect x="${BAR_X}" y="${b.ty}" width="${w.toFixed(1)}" height="13" rx="2" fill="${b.c}"/>`)
      out.push(`<text x="${(BAR_X + w + 8).toFixed(1)}" y="${b.ty + 11}" font-size="12" fill="${t.text}"><tspan fill="${b.text ?? b.c}" font-weight="700">${b.label}</tspan> ${fmt(b.v)} ms</text>`)
    }
    let verdict = 'about the same'
    if (r.loss) verdict = `loss ${r.ratio}×`
    else if (r.systo < r.turbo * 0.95) verdict = `systo ${(r.turbo / r.systo).toFixed(1)}× faster`
    const color = r.loss ? t.loss : r.systo < r.turbo * 0.95 ? t.text : t.muted
    out.push(`<text x="${VERDICT_X}" y="${top + 27}" fill="${color}" font-size="13" text-anchor="end">${esc(verdict)}</text>`)
  })
  y += repoH + REPO_GAP
}

out.push(`<line x1="32" y1="${H - FOOT + 10}" x2="${W - 32}" y2="${H - FOOT + 10}" stroke="${t.line}" stroke-width="1"/>`)
out.push(`<text x="32" y="${H - 14}" fill="${t.muted}" font-size="11">Source bench/RESULTS.md · cold runs and dry-run graph times in docs/benchmarks.md</text>`)
out.push(`</svg>`)
  return out.join('\n') + '\n'
}
for (const t of Object.values(THEMES)) {
  writeFileSync(join(root, t.file), render(t))
  console.log(`chart: ${repos.length} repos -> ${t.file} (${W}x${H})`)
}
