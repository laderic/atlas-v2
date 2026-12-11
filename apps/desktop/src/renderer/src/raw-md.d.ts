/**
 * Texto cru embutido na build (0.6.14): o `CHANGELOG.md` da raiz do
 * repositório entra no app com o sufixo `?raw` do Vite e alimenta a
 * seção "Novidades" das Configurações.
 */
declare module '*.md?raw' {
  const content: string
  export default content
}
