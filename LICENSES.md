# Licenças — Atlas

O que cada parte do Atlas pode e não pode fazer, num só lugar.

## Código — PolyForm Noncommercial 1.0.0

O código do Atlas (núcleo, app desktop e build) é distribuído sob a
licença PolyForm Noncommercial 1.0.0 — ver `LICENSE` na raiz do projeto.
Pode usar, copiar, modificar e distribuir, só de graça: ninguém pode
vender o Atlas nem uma versão modificada dele. Quem mudar o código tem
que manter o app gratuito e manter o aviso da licença junto.

## Imagens — arte original do Atlas

- **Os 100 carimbos de mapa** (montanhas, floresta, cidades, costa, água,
  construções, terreno, marcadores, estradas e ornamentos) são arte
  original feita para o Atlas, no traço de pergaminho do app.
- **O ícone do app** (rosa-dos-ventos verde-sálvia com uma pena cruzada,
  sobre fundo pergaminho — opção 3, escolhida em 2026-12-09) é arte
  original feita para o Atlas. O arquivo-fonte é o `.webp` escolhido;
  o `.ico` (Windows), o `icon.png` (Linux) e o `atlas-icon.png` (dentro
  do app) são conversões dele, sem nenhuma alteração no desenho.
- **Não há imagem de estoque nem imagem de terceiros sem licença dentro
  do app.** As imagens que o usuário importa para os seus mundos (capas,
  mapas, mídia da biblioteca) continuam sendo dele — o Atlas só as
  guarda localmente.

## Fontes

Só fontes do sistema: serifada de livro (Palatino/Georgia) para a lore
e a escrita, sans limpa (Segoe UI/system-ui) para a interface. Nenhuma
fonte é baixada e nenhuma fonte licenciada é embutida — o app continua
offline.

## Dependências (código de terceiros)

As bibliotecas que o Atlas usa (Electron, React, better-sqlite3, pdf.js,
exceljs, pdf-lib, entre outras) mantêm as licenças próprias de cada uma
— ver `package-lock.json` e os arquivos `LICENSE` dentro de
`node_modules/<pacote>/`. Nada aqui muda a licença delas.
