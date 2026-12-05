import { writePaletteDefaultsCss } from "../../scripts/marketplace/palette-tokens.mjs"

writePaletteDefaultsCss()

const config = {
  plugins: {
    "@tailwindcss/postcss": {},
  },
}

export default config
