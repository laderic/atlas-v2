# Atlas (recomeço) — 0.6.0

App offline de worldbuilding para escritores e mestres de RPG. Recomeço do zero
com arquitetura limpa, corrigindo desde a fundação os problemas da revisão
técnica do Atlas original: autosave que perdia edição, falta de backup
automático, restore destrutivo e zero testes.

> Status: Fase 5 — polimento e distribuição (0.6.0). Sistema de design em
> todas as telas, home do mundo com o mapa em destaque, tema pergaminho
> completo, tela Sobre/Licença, ícone novo (pena e bússola) e instalador
> pronto para assinar quando houver certificado.

## Estrutura

```
packages/core/          Núcleo compartilhado (tipos, banco, backup, autosave)
  src/types.ts          Tipos de mundos, cards, mídia e IPC
  src/db/               SQLite: migrações versionadas + integrity_check
  src/services/         store (mundos/cards/tipos/pastas), backup, media,
                        autosave, undo, content (Tiptap), links (menções/busca)
  src/__tests__/        Vitest: migrações, backup/restore, autosave, undo,
                        conteúdo, menções, busca, tipos/pastas (Fase 1)
apps/desktop/           Casca Electron + React + TypeScript
  src/main/             Janela, CSP, IPC tipado, backup automático, protocolo atlas-media://
  src/preload/          contextBridge (sem expor Node ao renderer)
  src/renderer/         React: home do mundo com banner, lista de cards com
                        busca/filtros, editor de card, paleta Ctrl+K
```

O núcleo não importa Electron: é o mesmo código que o mobile (Capacitor, Fase 6)
vai usar depois. Nada de duas bases divergindo.

## Rodar em desenvolvimento

```bash
npm install
npm run dev
```

Requisitos: Node.js 22 LTS ou superior. Os dados ficam na pasta de dados do usuário
(`%APPDATA%\atlas-v2\dados\` no Windows, com `atlas.db` e `media/`).

## Testes e verificação de tipos

```bash
npm test          # Vitest: migrações, backup/restore, autosave, undo, conteúdo,
                  # menções/backlinks/tags, busca FTS5, tipos/pastas, estatísticas
npm run typecheck # tsc --noEmit (main/preload + renderer)
npm run build:js  # só compila main/preload/renderer (sem empacotar)
```

> Nota de plataforma: o `better-sqlite3` é nativo e tem uma ABI por runtime.
> O `npm run dev` recompila o binário para o Electron (`predev`); o
> `npm test` prepara sozinho uma cópia com o binário do Node
> (`scripts/setup-test-sqlite.mjs`, via `pretest`). Não é preciso fazer
> nada manualmente — só não rode `npm rebuild` à mão.

## Gerar o instalador Windows

```bash
npm run build
```

O instalador sai em `dist/`. **O build do instalador precisa ser feito no
Windows** (o `electron-builder --win` não empacota no Linux).

### Assinatura de código (instalador assinado)

O `electron-builder` assina o instalador quando houver um certificado de
assinatura de código, pelas variáveis de ambiente:

```bash
CSC_LINK=caminho/para/certificado.pfx CSC_KEY_PASSWORD=senha-do-certificado npm run build
```

Sem elas, a build segue sem assinatura — o SmartScreen do Windows avisa na
primeira instalação, e basta clicar em "Mais informações > Executar mesmo
assim". O certificado ainda não existe: ele precisa ser comprado de uma
autoridade certificadora (nenhum foi comprado, pedido ou gerado). Quando
houver, basta rodar a mesma build com as duas variáveis definidas — nada
muda no app.

### Ícone do app

Pena e bússola (rosa-dos-ventos verde-sálvia com pena cruzada, fundo
pergaminho — opção 3, escolhida em 2026-12-09). Os arquivos são conversões
do arquivo-fonte, sem mudar o desenho: `build/icon.ico` (Windows),
`build/icon.png` (Linux, 512 px) e `atlas-icon.png` (dentro do app, no
cabeçalho e na tela Sobre).

## Backup

- **Automático:** ao abrir o app (e best-effort ao fechar), com `db.backup()`
  — nunca cópia do arquivo `.db` aberto — e no máximo os 7 mais recentes.
- **Exportar:** backup em `.zip` (tabelas + mídia como entradas, sem base64).
- **Restaurar:** atômico, com checkpoint do estado atual antes de apagar
  qualquer coisa; um backup corrompido não destrói os dados.
- **Compatibilidade:** o Atlas novo lê backups JSON v1 do Atlas antigo.

## Licença

PolyForm Noncommercial 1.0.0. Ver `LICENSE` (código) e `LICENSES.md` (imagens, fontes e dependências).
O Atlas é gratuito: pode usar, copiar, modificar e distribuir, mas ninguém pode vender o app nem uma versão modificada dele.
Os 100 carimbos de mapa e o ícone do app são arte original feita para o Atlas.
