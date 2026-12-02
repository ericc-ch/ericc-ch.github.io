import type { ThemeRegistration } from "shiki"

/** WCAG AA for normal-size text. Inline code and code blocks render at 14px. */
const MIN_CONTRAST = 4.5

type Rgb = readonly [number, number, number]

interface Color {
  rgb: Rgb
  alpha: number
}

function parseHex(hex: string): Color | null {
  const match = /^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.exec(hex)
  if (!match) return null

  const digits = match[0].slice(1)
  const short = digits.length === 3 || digits.length === 4
  const channels = short
    ? digits.split("").map((digit) => Number.parseInt(digit + digit, 16))
    : [0, 2, 4].map((at) => Number.parseInt(digits.slice(at, at + 2), 16))

  const [red, green, blue] = channels
  const alpha = channels[3] ?? 255
  if ([red, green, blue, alpha].some((value) => Number.isNaN(value))) return null

  return { rgb: [red, green, blue], alpha: alpha / 255 }
}

function toHex([red, green, blue]: Rgb): string {
  return `#${[red, green, blue].map((value) => value.toString(16).padStart(2, "0")).join("")}`
}

function channel(value: number): number {
  const scaled = value / 255
  return scaled <= 0.040_45 ? scaled / 12.92 : ((scaled + 0.055) / 1.055) ** 2.4
}

function luminance([red, green, blue]: Rgb): number {
  return 0.2126 * channel(red) + 0.7152 * channel(green) + 0.0722 * channel(blue)
}

function contrast(first: Rgb, second: Rgb): number {
  const [lighter, darker] = [luminance(first), luminance(second)].sort((a, b) => b - a)
  return (lighter + 0.05) / (darker + 0.05)
}

/** Flatten a translucent colour onto the page, so the ratio matches what the browser paints. */
function over({ rgb, alpha }: Color, backdrop: Rgb): Rgb {
  const mix = (index: number) => Math.round(rgb[index] * alpha + backdrop[index] * (1 - alpha))
  return [mix(0), mix(1), mix(2)]
}

function scale([red, green, blue]: Rgb, factor: number): Rgb {
  const shrink = (value: number) => Math.round(value * factor)
  return [shrink(red), shrink(green), shrink(blue)]
}

/**
 * Darken toward black, keeping the hue. Contrast rises as the colour darkens, so a
 * binary search finds the lightest shade that still clears the minimum.
 */
function darkenTo(fg: Rgb, backdrop: Rgb, min: number): Rgb {
  if (contrast(fg, backdrop) >= min) return fg

  let passing = 0
  let failing = 1
  for (let step = 0; step < 24; step += 1) {
    const middle = (passing + failing) / 2
    if (contrast(scale(fg, middle), backdrop) >= min) passing = middle
    else failing = middle
  }

  return scale(fg, passing)
}

function readable(foreground: string, backdrop: Rgb): string | null {
  const color = parseHex(foreground)
  if (!color) return null

  return toHex(darkenTo(over(color, backdrop), backdrop, MIN_CONTRAST))
}

/**
 * Vitesse, with the token colours that fail AA against its own background darkened
 * just enough to pass. Keeps the palette's hues, so the light theme still looks like
 * vitesse rather than a generic high-contrast theme.
 */
export function readableCodeTheme(theme: ThemeRegistration): ThemeRegistration {
  const background = theme.colors?.["editor.background"]
  const backdrop = background ? parseHex(background)?.rgb : undefined
  if (!backdrop || !Array.isArray(theme.tokenColors)) return theme

  const tokenColors = theme.tokenColors.map((rule) => {
    const foreground = rule.settings?.foreground
    if (typeof foreground !== "string") return rule

    const fixed = readable(foreground, backdrop)
    if (!fixed) return rule

    return { ...rule, settings: { ...rule.settings, foreground: fixed } }
  })

  return { ...theme, tokenColors }
}
