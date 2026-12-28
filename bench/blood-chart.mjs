#!/usr/bin/env node
// bench/blood-chart.mjs — reads bench/BLOOD.md, writes docs/images/blood-bench-light.svg and -dark.svg (no deps, deterministic).
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const input = process.argv[2] ?? join(root, 'bench/BLOOD.md')

const W = 1200
const BAR_X = 32
const BAR_W = 740
const VERDICT_X = 1168
const THEMES = {
  dark: {
    file: 'docs/images/blood-bench-dark.svg',
    ground: '#0a0a0a', text: '#f2f2f2', muted: '#a2a2a2', track: '#1a1a1a', line: '#1d1d1d',
    blood: '#8a8a8a', bloodText: '#a2a2a2', systo: '#dc1f3a', edit: '#d1bc8c', loss: '#d1bc8c',
  },
  light: {
    file: 'docs/images/blood-bench-light.svg',
    ground: '#ffffff', text: '#111111', muted: '#555555', track: '#f0f0f0', line: '#e0e0e0',
    blood: '#6b6b6b', bloodText: '#555555', systo: '#dc1f3a', edit: '#8a6d1f', loss: '#8a6d1f',
  },
}
const lum = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
const contrast = (a, b) => { const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x); return (hi + 0.05) / (lo + 0.05) }
for (const [name, t] of Object.entries(THEMES)) {
  const min = (c, n) => { if (contrast(c, t.ground) < n) throw new Error(`chart: ${name} ${c} has contrast ${contrast(c, t.ground).toFixed(2)} < ${n}`) }
  ;[t.blood, t.systo, t.edit].forEach((c) => min(c, 3))
  ;[t.text, t.muted, t.loss, t.bloodText].forEach((c) => min(c, 4.5))
}
const FONT = `"IBM Plex Mono", ui-monospace, monospace`
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const parseMs = (cell) => {
  const m = cell.match(/([\d.]+)\s*(ms|s)\b/i)
  if (!m) throw new Error(`chart: cannot parse time from ${cell}`)
  return m[2].toLowerCase() === 's' ? Number(m[1]) * 1000 : Number(m[1])
}
const ROWS = {
  blood: '`blood test` — warm Blood store',
  systo: '`systo run test` — cached (nothing changed)',
  edit: '`systo run test` — one-file change',
  bloodEdit: '`blood test` — one-file change',
}
function parse(md) {
  const repos = []
  for (const block of md.split(/^### /m).slice(1)) {
    const title = block.split('\n', 1)[0].trim()
    const tm = title.match(/^(.+?)\s*\((\d+)\s+members?,\s*(\d+)\s+tests?\)$/)
    if (!tm) continue
    const rows = {}
    for (const line of block.split('\n')) {
      const m = line.match(/^\|\s*([^|]+?)\s*\|\s*([^|]+?)\s*\|$/)
      if (!m) continue
      for (const [k, label] of Object.entries(ROWS)) if (m[1].trim() === label) rows[k] = parseMs(m[2].trim())
    }
    if (Object.keys(ROWS).every((k) => rows[k] !== undefined)) {
      repos.push({ name: tm[1], members: Number(tm[2]), tests: Number(tm[3]), rows })
    }
  }
  return repos
}
const repos = parse(readFileSync(input, 'utf8'))
if (repos.length === 0) {
  console.error('chart: no repo tables with warm/cached/one-file rows in ' + input)
  process.exit(1)
}
const max = Math.max(...repos.flatMap((r) => [r.rows.blood, r.rows.systo, r.rows.edit]))
const px = (ms) => Math.max(2, (ms / max) * BAR_W)
const fmt = (ms) => (ms >= 1000 ? `${(ms / 1000).toFixed(2)} s` : ms >= 100 ? `${Math.round(ms)} ms` : `${ms.toFixed(1)} ms`)

const HEAD = 138
const REPO_HEAD = 34
const ROW = 25
const BARS = 3
const REPO_GAP = 18
const FOOT = 44
const repoH = REPO_HEAD + BARS * ROW + 8
const H = HEAD + repos.length * repoH + (repos.length - 1) * REPO_GAP + FOOT

function render(t) {
  const out = []
  out.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-labelledby="title desc">`)
  out.push(`<title id="title">Blood workspaces: blood test vs systo</title>`)
  out.push(`<desc id="desc">blood test warm store, systo fully cached run, and systo after a one-file change per repository. Lower is better. systo replays cached test results; it does not make the compiler faster.</desc>`)
  out.push(`<rect width="${W}" height="${H}" fill="${t.ground}"/>`)
  out.push(`<style>text{font-family:${FONT};font-variant-numeric:tabular-nums}</style>`)
  out.push(`<text x="32" y="42" fill="${t.text}" font-size="24" font-weight="700" letter-spacing="0.02em">Blood workspaces: blood test vs systo</text>`)
  out.push(`<text x="32" y="66" fill="${t.muted}" font-size="13">Lower is better. systo replays cached test results; it does not make the compiler faster.</text>`)
  out.push(`<rect x="32" y="84" width="12" height="12" rx="1" fill="${t.blood}"/><text x="50" y="95" fill="${t.text}" font-size="12">blood test (warm)</text>`)
  out.push(`<rect x="205" y="84" width="12" height="12" rx="1" fill="${t.systo}"/><text x="223" y="95" fill="${t.text}" font-size="12">systo cached</text>`)
  out.push(`<rect x="323" y="84" width="12" height="12" rx="1" fill="${t.edit}"/><text x="341" y="95" fill="${t.text}" font-size="12">systo one-file change</text>`)
  out.push(`<line x1="32" y1="${HEAD - 18}" x2="${W - 32}" y2="${HEAD - 18}" stroke="${t.line}" stroke-width="1"/>`)

  let y = HEAD
  for (const repo of repos) {
    out.push(`<text x="32" y="${y + 20}" fill="${t.text}" font-size="15" font-weight="700">${esc(`${repo.name}  (${repo.members} members, ${repo.tests} tests)`)}</text>`)
    out.push(`<line x1="32" y1="${y + 28}" x2="${W - 32}" y2="${y + 28}" stroke="${t.line}" stroke-width="1"/>`)
    const bars = [
      { v: repo.rows.blood, c: t.blood, label: 'blood test', text: t.bloodText },
      { v: repo.rows.systo, c: t.systo, label: 'systo cached', text: t.systo },
      { v: repo.rows.edit, c: t.edit, label: 'systo one-file change', text: t.edit },
    ]
    bars.forEach((b, i) => {
      const top = y + REPO_HEAD + i * ROW
      const w = px(b.v)
      out.push(`<rect x="${BAR_X}" y="${top}" width="${BAR_W}" height="16" rx="2" fill="${t.track}"/>`)
      out.push(`<rect x="${BAR_X}" y="${top}" width="${w.toFixed(1)}" height="16" rx="2" fill="${b.c}"/>`)
      out.push(`<text x="${(BAR_X + w + 8).toFixed(1)}" y="${top + 13}" font-size="12" fill="${t.text}"><tspan fill="${b.text}" font-weight="700">${esc(b.label)}</tspan> ${fmt(b.v)}</text>`)
    })
    const ratio = repo.rows.bloodEdit / repo.rows.edit
    let verdict, color
    if (ratio > 1.05) { verdict = `one-file: systo ${ratio.toFixed(1)}× faster`; color = t.text }
    else if (ratio < 0.95) { verdict = `one-file: loss ${(1 / ratio).toFixed(1)}×`; color = t.loss }
    else { verdict = 'one-file: about the same'; color = t.muted }
    out.push(`<text x="${VERDICT_X}" y="${y + 20}" fill="${color}" font-size="13" text-anchor="end">${esc(verdict)}</text>`)
    y += repoH + REPO_GAP
  }

  out.push(`<line x1="32" y1="${H - FOOT + 10}" x2="${W - 32}" y2="${H - FOOT + 10}" stroke="${t.line}" stroke-width="1"/>`)
  out.push(`<text x="32" y="${H - 14}" fill="${t.muted}" font-size="11">Source bench/BLOOD.md · cold runs and check/lint tables in bench/BLOOD.md</text>`)
  out.push(`</svg>`)
  return out.join('\n') + '\n'
}
for (const t of Object.values(THEMES)) {
  writeFileSync(join(root, t.file), render(t))
  console.log(`chart: ${repos.length} repos -> ${t.file} (${W}x${H})`)
}