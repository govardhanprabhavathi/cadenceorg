export interface InlineRun {
  text: string
  strong?: boolean
  href?: string
}

export type LegalBlock =
  | {
      kind: 'p'
      inline: InlineRun[]
      strong?: boolean
    }
  | {
      kind: 'ul' | 'ol'
      items: InlineRun[][]
    }
  | {
      kind: 'table'
      head: InlineRun[][]
      rows: InlineRun[][][]
      cols: number[]
    }

export interface LegalSection {
  id: string
  title: string
  blocks: LegalBlock[]
}

export interface ParsedLegalDoc {
  intro: LegalBlock[]
  sections: LegalSection[]
}

const INLINE_RE = /(\*\*.+?\*\*|\[[^\]]+\]\([^)]+\))/

export function parseInlineRuns(text: string): InlineRun[] {
  return text
    .split(INLINE_RE)
    .filter(Boolean)
    .map((part) => {
      if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
        return { text: part.slice(2, -2), strong: true }
      }
      const match = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(part)
      if (match) {
        return { text: match[1]!, href: match[2]! }
      }
      return { text: part }
    })
}

export function toInternalLegalHref(href: string): string {
  return href.replace(/^https:\/\/cadence\.io(?=\/)/, '')
}

function slugifyHeading(title: string): string {
  return title
    .replace(/^\d+\.\s*/, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

function parseTableRow(line: string): InlineRun[][] {
  return line
    .trim()
    .replace(/^\||\|$/g, '')
    .split('|')
    .map((cell) => parseInlineRuns(cell.trim()))
}

function parseBlocks(lines: string[]): LegalBlock[] {
  const blocks: LegalBlock[] = []
  let colWidths: number[] = []
  let i = 0

  while (i < lines.length) {
    const line = lines[i]!
    if (!line.trim()) {
      i++
      continue
    }
    const colsMatch = /^<!--\s*cols\s+([\d\s]+?)\s*-->$/.exec(line.trim())
    if (colsMatch) {
      colWidths = colsMatch[1]!.split(/\s+/).map(Number)
      i++
      continue
    }
    if (line.startsWith('### ')) {
      blocks.push({ kind: 'p', inline: parseInlineRuns(line.slice(4)), strong: true })
      i++
    } else if (line.startsWith('|')) {
      const tableLines: string[] = []
      while (i < lines.length && lines[i]!.startsWith('|')) {
        tableLines.push(lines[i++]!)
      }
      const [headLine = '', , ...bodyLines] = tableLines
      const colCount = parseTableRow(headLine).length
      blocks.push({
        kind: 'table',
        head: parseTableRow(headLine),
        rows: bodyLines.map(parseTableRow),
        cols: colWidths.length === colCount ? colWidths : Array(colCount).fill(1),
      })
      colWidths = []
    } else if (/^(- |\d+\. )/.test(line)) {
      const ordered = /^\d/.test(line)
      const prefixRe = ordered ? /^\d+\. / : /^- /
      const items: InlineRun[][] = []
      while (i < lines.length && prefixRe.test(lines[i]!)) {
        items.push(parseInlineRuns(lines[i++]!.replace(prefixRe, '')))
      }
      blocks.push({ kind: ordered ? 'ol' : 'ul', items })
    } else {
      const paragraphLines: string[] = []
      while (i < lines.length && lines[i]!.trim() && !/^(#|\||- |\d+\. |<!--)/.test(lines[i]!)) {
        paragraphLines.push(lines[i++]!.trim())
      }
      blocks.push({ kind: 'p', inline: parseInlineRuns(paragraphLines.join(' ')) })
    }
  }

  return blocks
}

export function parseLegalMarkdown(source: string): ParsedLegalDoc {
  const doc: ParsedLegalDoc = { intro: [], sections: [] }
  let buffer: string[] = []
  let currentTitle: string | null = null

  const flush = () => {
    const blocks = parseBlocks(buffer)
    if (currentTitle === null) {
      doc.intro = blocks
    } else {
      doc.sections.push({
        id: slugifyHeading(currentTitle),
        title: currentTitle,
        blocks,
      })
    }
    buffer = []
  }

  for (const line of source.split('\n')) {
    if (line.startsWith('## ')) {
      flush()
      currentTitle = line.slice(3).trim()
    } else {
      buffer.push(line)
    }
  }
  flush()

  return doc
}
