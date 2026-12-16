export const THEME_TOKENS: Record<string, string> = {
  bg: '#f5f5f7',
  fg: '#1d1d1f',
  'on-fg': '#ffffff',
  'on-media': 'var(--bg)',
  glass: 'rgba(255, 255, 255, 0.5)',
  hairline: 'rgba(29, 29, 31, 0.1)',
  logo: '#000000',
  'fg-muted': '#6e6e73',
  'fg-secondary': 'rgba(29, 29, 31, 0.8)',
  border: '#e5e5ea',
  track: '#ededf0',
  field: '#f0f0f2',
  tick: '#d9d9d9',
  scrim: 'rgba(0, 0, 0, 0.2)',
  stage: '#000000',
  'inverse-bg': '#000000',
  'inverse-fg': 'var(--bg)',
  'inverse-muted': '#98989d',
  'inverse-border': '#2c2c2e',
}

function parseRgb(value: string): [number, number, number] | null {
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(value.trim())
  if (hex) {
    const raw = hex[1]!
    const full = raw.length === 3 ? raw.split('').map((c) => c + c).join('') : raw
    const n = Number.parseInt(full, 16)
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
  }
  const rgb = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i.exec(value.trim())
  if (rgb) {
    return [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])]
  }
  return null
}

export function buildThemeCss(tokens: Record<string, string> = THEME_TOKENS): string {
  const decls = Object.entries(tokens).flatMap(([key, val]) => {
    const rgb = parseRgb(val)
    return rgb
      ? [`--${key}:${val}`, `--${key}-rgb:${rgb[0]},${rgb[1]},${rgb[2]}`]
      : [`--${key}:${val}`]
  })
  return `:root{${decls.join(';')}}`
}

export const THEME_COLORS = THEME_TOKENS
export const renderThemeTokensCss = buildThemeCss

export function isAppHref(href: string | undefined, appUrl: string): boolean {
  return !!href && !!appUrl && (href === appUrl || href.startsWith(`${appUrl}/`) || href.startsWith(`${appUrl}?`))
}
