/**
 * Declaração de tipos do worker do pdf.js (0.4.2): o `pdfjs-dist` não
 * traz tipos para o `pdf.worker.min.mjs`, que o `PdfViewer` importa
 * para rodar o worker na thread principal (sem Worker por `file://`).
 */
declare module 'pdfjs-dist/build/pdf.worker.min.mjs' {
  export const WorkerMessageHandler: unknown
}
