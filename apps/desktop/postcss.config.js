const path = require('node:path')

module.exports = {
  plugins: {
    // Caminho absoluto: o Tailwind resolve o config a partir do cwd
    // (raiz do repo), onde não há tailwind.config.js.
    tailwindcss: { config: path.join(__dirname, 'tailwind.config.js') },
    autoprefixer: {},
  },
}
