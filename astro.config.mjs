import mdx from "@astrojs/mdx"
import { satteri } from "@astrojs/markdown-satteri"
import { defineConfig } from "astro/config"
import vitesseLight from "shiki/themes/vitesse-light.mjs"
import blocks from "./src/lib/blocks.ts"
import { readableCodeTheme } from "./src/lib/shiki-theme.ts"
import svgFigures from "./src/lib/svg-figures.ts"

export default defineConfig({
  site: "https://ericc.ch/",
  compressHTML: true,
  integrations: [mdx()],
  markdown: {
    processor: satteri({ hastPlugins: [...blocks, svgFigures] }),
    shikiConfig: {
      defaultColor: "light-dark()",
      themes: {
        // vitesse-light's comments and punctuation sit below AA on white; darken only
        // those tokens until they pass, so the palette stays vitesse.
        light: readableCodeTheme(vitesseLight),
        dark: "vitesse-black",
      },
    },
  },
})
