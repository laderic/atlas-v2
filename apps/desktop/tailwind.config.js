const path = require('node:path')

/** @type {import('tailwindcss').Config} */
module.exports = {
  // Caminhos absolutos: o Tailwind resolve os globs a partir do cwd
  // (raiz do repo), não do diretório deste config.
  content: [
    path.join(__dirname, 'src/renderer/index.html'),
    path.join(__dirname, 'src/renderer/src/**/*.{ts,tsx}'),
  ],
  theme: {
    extend: {
      colors: {
        bg: 'var(--bg)',
        panel: 'var(--panel)',
        // `surface` é o mesmo painel (0.6.2): o cartão do tutorial usava
        // `bg-surface` e a cor NÃO existia aqui — o Tailwind gerava classe
        // vazia e o cartão ficava transparente, deixando o fundo vazar.
        surface: 'var(--panel)',
        raised: 'var(--raised)',
        line: 'var(--line)',
        ink: 'var(--text)',
        muted: 'var(--muted)',
        accent: 'var(--accent)',
        'accent-ink': 'var(--accent-ink)',
        'accent-text': 'var(--accent-text)',
        tag: 'var(--tag)',
        mention: 'var(--mention)',
        danger: 'var(--danger)',
        'on-danger': 'var(--on-danger)',
      },
      fontFamily: {
        serif: ['var(--font-serif)'],
        sans: ['var(--font-sans)'],
      },
      borderRadius: {
        sm: 'var(--radius-sm)',
        md: 'var(--radius-md)',
        lg: 'var(--radius-lg)',
        xl: 'var(--radius-xl)',
      },
      boxShadow: {
        sm: 'var(--shadow-sm)',
        md: 'var(--shadow-md)',
        lg: 'var(--shadow-lg)',
      },
    },
  },
  plugins: [],
}
