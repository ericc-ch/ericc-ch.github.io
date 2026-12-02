import { readFileSync } from "node:fs"
import { basename } from "node:path"
import { fileURLToPath } from "node:url"

type VisitContext = { readonly fileURL: URL | undefined }

type HastElement = {
  properties?: Record<string, unknown>
}

type RawNode = { type: "raw"; raw: string; value: string }

/** Prefix every id, so several inlined diagrams can share one page. */
function scopeIds(markup: string, prefix: string): string {
  const ids = new Set([...markup.matchAll(/\bid="([^"]+)"/g)].map((match) => match[1]))

  return markup
    .replace(
      /\baria-(labelledby|describedby)="([^"]*)"/g,
      (_match, kind: string, list: string) =>
        `aria-${kind}="${list
          .split(/\s+/)
          .map((id) => (ids.has(id) ? `${prefix}-${id}` : id))
          .join(" ")}"`,
    )
    .replace(/\bid="([^"]+)"/g, (_match, id: string) => `id="${prefix}-${id}"`)
    .replace(/\bhref="#([^"]+)"/g, (_match, id: string) => `href="#${prefix}-${id}"`)
    .replace(/\burl\(#([^)]+)\)/g, (_match, id: string) => `url(#${prefix}-${id})`)
}

/** Drop the per-file styles, then keep the authored width for the page to size it. */
function prepare(markup: string): string {
  return markup
    .replace(/<\?xml[\s\S]*?\?>/, "")
    .replace(/<style>[\s\S]*?<\/style>\s*/, "")
    .replace(/<svg\b([^>]*)>/, (_match, attributes: string) => {
      const width = /\bwidth="(\d+)"/.exec(attributes)?.[1]
      const scaled = attributes.replace(/\s+(?:width|height)="[^"]*"/g, "")
      const style = width ? ` style="--diagram-width:${width}px"` : ""
      return `<svg${scaled} class="diagram"${style}>`
    })
}

const svgFigures = {
  name: "svg-figures",
  element: {
    filter: ["img"],
    visit(node: HastElement, ctx: VisitContext): RawNode | undefined {
      const src = node.properties?.src
      if (typeof src !== "string" || src.startsWith("/") || !src.endsWith(".svg")) return
      if (!ctx.fileURL) throw new Error(`Cannot inline ${src}: the document URL is unknown`)

      const file = fileURLToPath(new URL(src, ctx.fileURL))

      let svg: string
      try {
        svg = readFileSync(file, "utf8")
      } catch (error) {
        throw new Error(`Cannot inline ${src}: ${String(error)}`)
      }

      const html = scopeIds(prepare(svg), basename(file, ".svg"))
      return { type: "raw", raw: html, value: html }
    },
  },
}

export default svgFigures
