import { unzipSync } from 'fflate'
import type { TradeInput } from './types'
import { parseCsv, recordToTrade } from './csv'

/** Normalised path → file contents. */
export type FileMap = Map<string, Blob>

export interface ImportItem {
  input: TradeInput
  images: Blob[]
}

const MIME: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp' }
const mimeOf = (path: string) => MIME[path.split('.').pop()?.toLowerCase() ?? ''] ?? 'application/octet-stream'
const isImage = (path: string) => mimeOf(path).startsWith('image/')

function normalize(path: string) {
  const out: string[] = []
  for (const part of path.replace(/\\/g, '/').split('/')) {
    if (!part || part === '.') continue
    if (part === '..') out.pop()
    else out.push(part)
  }
  return out.join('/')
}

/** Zip entries without the UTF-8 flag arrive as latin-1; Notion writes UTF-8 bytes regardless. */
function fixName(name: string) {
  if (!/[\u0080-\u00ff]/.test(name) || /[^\u0000-\u00ff]/.test(name)) return name
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(name, (c) => c.charCodeAt(0)))
  } catch {
    return name
  }
}

function addZip(bytes: Uint8Array, map: FileMap, prefix = '') {
  const entries = unzipSync(bytes)
  for (const [rawName, data] of Object.entries(entries)) {
    const name = normalize(prefix + fixName(rawName))
    if (!data.length || name.endsWith('/')) continue
    if (name.toLowerCase().endsWith('.zip')) addZip(data, map, name.replace(/\.zip$/i, '') + '/') // Notion nests large exports
    else map.set(name, new Blob([data as BlobPart], { type: mimeOf(name) }))
  }
}

export async function filesFromZip(file: File): Promise<FileMap> {
  const map: FileMap = new Map()
  addZip(new Uint8Array(await file.arrayBuffer()), map)
  return map
}

export function filesFromFolder(files: Iterable<File>): FileMap {
  const map: FileMap = new Map()
  for (const f of files) map.set(normalize(f.webkitRelativePath || f.name), f)
  return map
}

const dirOf = (p: string) => (p.includes('/') ? p.slice(0, p.lastIndexOf('/') + 1) : '')
/** "stat a1cb…e.csv" / "stat a1cb…e_all.csv" → "stat" — Notion keeps a database's pages in a folder named like this. */
const csvBase = (p: string) => p.replace(/(_all)?\.csv$/i, '').replace(/\s+[0-9a-f]{32}$/i, '')

interface Page {
  path: string
  props: Record<string, string>
  notes: string
  images: string[]
}

function parsePage(path: string, text: string): Page {
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/)
  const props: Record<string, string> = {}
  const body: string[] = []
  const images: string[] = []
  let i = lines[0]?.startsWith('# ') ? 1 : 0
  while (i < lines.length && !lines[i].trim()) i++
  for (; i < lines.length; i++) {
    const m = lines[i].match(/^([^:\n]{1,40}):\s(.*)$/)
    if (!m) break
    props[m[1].trim()] = m[2].trim()
  }
  for (; i < lines.length; i++) {
    const img = lines[i].match(/^!\[[^\]]*\]\(([^)]+)\)\s*$/)
    if (img) {
      const ref = decodeURIComponent(img[1].trim())
      if (!/^https?:/.test(ref)) images.push(normalize(dirOf(path) + ref))
    } else body.push(lines[i])
  }
  return { path, props, images, notes: body.join('\n').replace(/\n{3,}/g, '\n\n').trim() }
}

const tradeNo = (r: Record<string, string>) => {
  const key = Object.keys(r).find((k) => ['trade #', '#', 'trade', 'n'].includes(k.trim().toLowerCase()))
  return key ? r[key].trim() : ''
}

/** Reads a Notion "Markdown & CSV" export: table rows from the CSV, screenshots and page text from each trade's page. */
export async function parseNotionExport(files: FileMap): Promise<ImportItem[]> {
  const paths = [...files.keys()]
  const pages: Page[] = []
  for (const p of paths.filter((x) => x.toLowerCase().endsWith('.md'))) pages.push(parsePage(p, await files.get(p)!.text()))

  // Pick the CSV that looks most like a trade table.
  let best: { path: string; rows: Record<string, string>[]; score: number } | null = null
  for (const p of paths.filter((x) => x.toLowerCase().endsWith('.csv'))) {
    const rows = parseCsv(await files.get(p)!.text())
    const trades = rows.map(recordToTrade).filter(Boolean) as TradeInput[]
    const score = trades.reduce((s, t) => s + (t.symbol ? 2 : 0) + (t.opened_at ? 1 : 0) + (t.rr !== null ? 1 : 0), 0) - (/_all\.csv$/i.test(p) ? 0.5 : 0)
    if (!best || score > best.score) best = { path: p, rows, score }
  }

  // Pages that belong to that table live in the folder named after it.
  const folder = best ? csvBase(best.path) + '/' : ''
  const ownPages = pages.filter((p) => folder && p.path.startsWith(folder) && !p.path.slice(folder.length).includes('/'))
  const candidates = ownPages.length ? ownPages : pages
  const byNo = new Map<string, Page>()
  for (const p of candidates) {
    const n = tradeNo(p.props)
    if (n && !byNo.has(n)) byNo.set(n, p)
  }

  const records: { record: Record<string, string>; page?: Page }[] = best
    ? best.rows.map((r) => ({ record: r, page: byNo.get(tradeNo(r)) }))
    : candidates.map((p) => ({ record: p.props, page: p }))

  const items: ImportItem[] = []
  for (const { record, page } of records) {
    const input = recordToTrade(record)
    if (!input) continue
    if (page?.notes) input.notes = [input.notes, page.notes].filter(Boolean).join('\n\n')
    const images = (page?.images ?? []).filter((p) => isImage(p) && files.has(p)).map((p) => files.get(p)!)
    items.push({ input, images })
  }
  return items
}
