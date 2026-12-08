# Changelog — Atlas (recomeço)

Histórico de mudanças por versão. Cada fase do recomeço é uma versão `0.x`:
quando uma fase é entregue, o que mudou entra aqui — e no espaço
"Atlas - Melhorias e Futuro", para ficar certo no GitHub depois.

## 0.2.2 — Correções do segundo teste no Windows

O laderic testou a 0.2.1 no Windows e pediu mais 3 coisas — todas aqui,
sem mudar a versão dos dados (o banco continua o mesmo; a coluna nova da
capa é criada sozinha na abertura, até em bancos do Atlas antigo).

### Corrigido

- **A menção @ agora fica no texto ao apertar Enter.** Antes, ao escolher
  o card na sugestão, a menção ia para um parágrafo separado que o campo
  de texto não mostrava — ela existia no banco, mas sumia da tela. Agora a
  menção vive em linha no texto, como `@Mago`, e continua lá ao reabrir o
  card, com o backlink funcionando. Apagar o `@rótulo` do texto desfaz a
  menção (que é o comportamento certo).
- **A tag # agora fica no texto também — mesmo bug do @.** Antes, ao
  escolher a tag na sugestão, o `#tag` digitado era apagado do texto e a
  tag ia só para a área de tags, que o campo de texto não mostra — ela
  existia nos chips, mas sumia do texto. Agora a tag vive em linha no
  texto, como `#vivo`, e continua lá ao reabrir o card; apagar o `#rótulo`
  do texto tira a tag, e tirar a tag pelos chips tira ela do texto também.
  Sem duplicar: se a tag já estava na área de tags, ela passa a viver no
  texto (fonte única).
- **A quantidade só existe no tipo Item.** Antes, os tipos do Atlas antigo
  tinham o campo quantidade em todos eles. Agora ele só aparece nos cards
  do tipo Item (opções Único/Muitos); nos outros tipos ele não aparece nem
  é pedido. O dado antigo de quantidade continua guardado no banco, só não
  é mostrado. Mundos novos já nascem assim e os antigos são corrigidos na
  abertura, sem apagar nada.

### Adicionado

- **Imagem de capa nos cards + biblioteca de mídia.** Todo card pode ter
  uma capa: imagem, gif ou vídeo (até 20 MB, dedup por hash — arquivos
  iguais são guardados uma só vez). A capa aparece no editor, na lista e
  na galeria. A Biblioteca de mídia lista tudo o que já foi enviado, com
  miniatura, tipo e tamanho — dá para reutilizar uma mídia como capa e
  excluir as que não estão em uso (a exclusão é bloqueada se a mídia for
  capa de um mundo ou de um card).
- **Galeria.** Grade de cards do mundo ativo, como no Atlas antigo: capa
  ou letra inicial, filtros por tipo com contagem, filtros por #tag, busca
  por nome e ordenação por nome ou mais recentes. Clicar num card abre o
  editor dele.
- **Pomodoro.** Timer funcional dentro do app: 25 min de foco, 5 de pausa
  curta, 15 de pausa longa, com iniciar/pausar/recomeçar e contagem de
  ciclos. O timer é só da sessão — fechar o app zera a contagem.
- **Escolha do tipo ao criar um card.** Em vez de criar direto, abre uma
  grade visual com um cartão por tipo (símbolo e nome embaixo); clicar
  cria o card daquele tipo. Tipos customizados aparecem também, com um
  símbolo genérico. Vale para o botão "+ Card" da lista e para o
  "+ Novo card" da home do mundo.
- **Inventário no editor do card.** Uma seção "Inventário" no editor: só
  entram cards do tipo Item, e um Item único que já está no inventário de
  outro card não aparece nas opções — item único não pode estar em dois
  inventários ao mesmo tempo.
- **Barra lateral ampliada.** Abaixo de um traço fino, depois das áreas do
  mundo: Pomodoro, Metas (em breve), Rádio (em breve), Galeria, Biblioteca
  de mídia, Wiki (em breve), Configurações (em breve) e Importar (em
  breve). Tradução e Oficina não entram na barra, como o laderic pediu.

### Testes

- 16 testes novos (menção em linha + Enter, capa e biblioteca de mídia,
  quantidade só em Item, inventário e regra do único): 56/56 passando.

## 0.2.1 — Correções do primeiro teste no Windows

O laderic instalou a 0.2.0 e testou no Windows (build #5). O app abriu,
e ele reportou 4 problemas — todos corrigidos aqui, sem mudar a versão
dos dados (o banco continua o mesmo).

### Corrigido

- **@menções e #tags agora funcionam ao digitar no texto do card.**
  Antes, digitar `@` ou `#` dentro do texto não abria nada — a menção
  só existia pelo botão "+ Mencionar card". Agora, ao digitar `@`, abre
  uma sugestão com os cards do mundo (filtrando pelo que foi digitado);
  Enter, Tab ou clique insere a menção, que vira link e backlink como já
  existia. Ao digitar `#`, sugere as tags existentes ou cria a tag nova.
  Setas navegam na lista, Esc fecha. O editor continua sendo o textarea
  simples (o editor rico chega na Fase 3).
- **A lista de cards agora mostra as pastas primeiro, com os cards dentro.**
  Antes a lista mostrava só os cards, quebrando o uso das pastas. Agora
  ela é uma árvore expansível: pastas com subpastas aninhadas (cada uma
  com a contagem de cards), e os cards dentro de cada pasta; cards sem
  pasta ficam na seção "Sem pasta" no fim. Dá para criar pasta e subpasta
  direto na lista (botões "+ Pasta" e "+" na pasta). Com busca ou filtro
  ativo, a lista achata (o filtro manda), como antes.
- **Backup falhava com "no such table: meta" — corrigido na causa raiz.**
  O banco do laderic era o do Atlas ANTIGO: ele não tem a tabela `meta`,
  mas tem `user_version = 10`, e o recomeço abre esse mesmo arquivo
  (mesmo `productName`, mesmo caminho de dados). A migração v1 era pulada
  (1 não é > 10) e a `meta` nunca era criada, então o backup quebrava
  no `setMeta`. Agora a abertura do banco cria as tabelas da v1 que
  estiverem faltando (`ensureBaseSchema`, sem depender do
  `user_version`), sem apagar nenhum dado antigo; o backup automático e
  o export também se auto-curam, e o `readTables` registra vazio em vez
  de quebrar se uma tabela estiver ausente. O backup automático da
  abertura/fechamento não pode mais quebrar o app por isso.
- **Barra lateral de ícones, como no Atlas antigo.** Uma coluna estreita
  à esquerda, com um ícone por área: globo = Mundos, documento = Cards,
  mapa = Mapas, relógio = Linha do tempo, os 3 símbolos = Quadro
  (canvas), livro aberto = Escrever livros, etiqueta = Tags,
  nota = Eventos. Mundos e Cards funcionam (Cards esconde a lista de
  mundos e mostra um seletor de mundo no topo, para dar mais espaço à
  lista); o resto aparece desabilitado com o aviso "Em breve" e chega
  nas próximas fases.

### Testes

- 7 testes novos (sugestão de @/#, banco antigo sem `meta` + backup):
  40 no total, todos passando.

## 0.2.0 — Fase 1: Mundos e cards

O coração do Atlas, completo. Mundos com home e banner, cards com tipos,
pastas, campos, menções, tags e busca — tudo sobre a fundação da 0.1.0, sem
nenhuma regressão (os 15 testes da Fase 0 continuam passando).

### Adicionado

- **Mundos completos**: criar, renomear, editar descrição, trocar de mundo
  e excluir com confirmação — a exclusão faz backup automático antes, para
  poder restaurar se mudar de ideia. Mundo novo já nasce com os 5 tipos
  padrão do Atlas antigo (Personagem, Lugar, Facção, Item, Criatura).
- **Home do mundo com banner** (direção Campfire): imagem de capa
  importada da mídia do mundo (dedup por hash) ou gradiente do tema quando
  não há capa; visão geral com total de cards, contagem por tipo, total de
  tipos/pastas e os 5 cards recentes.
- **Temas por mundo**: escuro, claro e pergaminho, aplicados ao app inteiro
  ao trocar de mundo.
- **Cards completos**: criar, editar, excluir com desfazer no toast (undo
  por id estável; o card restaurado volta a aparecer na busca).
- **Tipos de card customizados**: criar/editar/excluir, com schema de campos
  (texto, número, seleção, card e chips) validado e limpo; excluir um tipo
  deixa os cards "Sem tipo" em vez de apagá-los.
- **Pastas**: criar (com subpastas), renomear e excluir; cards da pasta
  excluída ficam sem pasta.
- **Editor de card com autosave seguro**: título, texto, tipo, pasta,
  campos do tipo e tags, com status de salvamento sempre visível.
- **@menções e #tags com backlinks**: menções são relações de verdade no
  banco (`card_links`), sincronizadas na mesma transação da escrita; o
  editor mostra quem o card menciona e quem menciona o card, com link para
  abrir.
- **Busca FTS5 na interface**: busca por título, corpo e tags (sem acento),
  com a consulta higienizada e `MATCH ?` parametrizado; filtros por tipo,
  pasta e tag na lista de cards.
- **Paleta de comandos (Ctrl+K)**: buscar cards, trocar de mundo, criar
  card, fazer backup e ir para a home — com navegação por teclado.
- **Protocolo `atlas-media://`**: as capas são servidas da pasta de mídia
  sem expor o disco inteiro (caminho conferido; CSP atualizada).
- **Correções da fundação**: `createCard` agora valida `properties` contra
  o schema do tipo (antes só o update validava); trocar o tipo e as
  properties no mesmo patch valida contra o tipo novo; o restore do undo
  reindexa o card (antes o card restaurado sumia da busca); ordem da lista
  de cards determinística em empates de `updated_at`; capa com id de mídia
  inexistente é recusada com erro claro em vez de "FOREIGN KEY failed".
- **18 testes novos** (conteúdo Tiptap, menções/backlinks/tags, busca,
  tipos/pastas, estatísticas e undo com reindexação): 33 no total.

### Pendências conhecidas (não são bugs — são as próximas fases)

- Corte fino do MVP: se decide ao fim da Fase 1 (pendência do plano).
- Importação seletiva dos mundos do Atlas antigo (um mundo por vez): a
  fundação já lê backups JSON v1 inteiros; a importação por mundo entra
  junto com a exportação de mundo único (Fase 4).
- Editor de texto ainda é simples (textarea): o editor rico (Quill/Tiptap)
  chega na Fase 3. Menções e tags já usam o formato Tiptap, então nada se
  perde na transição.
- Sem mapas, canvas livre, linha do tempo, escrita, wiki, exportações ou
  mobile — chegam nas Fases 2 a 6.
- Instalador Windows **sem assinatura**: o SmartScreen avisa na primeira
  instalação. Precisa de certificado (Fase 5). O `.exe` precisa ser gerado
  no Windows.

### Corrigido (após a primeira build Windows da 0.2.0)

- **O app não abria no Windows** ("A JavaScript error occurred in the main
  process — Unexpected token 'export'"): o `package.json` do `@atlas/core`
  apontava `main` para `./src/index.ts` (TypeScript cru) e o
  `externalizeDepsPlugin` deixava o core fora do bundle do Electron, então
  o app empacotado tentava carregar o `.ts` como JavaScript. Agora o core é
  compilado para JavaScript (`packages/core/dist/`, via `npm run
  build:core`, rodado antes de todo build do Electron) e `main`/`types`
  apontam para o compilado. Comprovado empacotando e abrindo o app no
  Linux: o processo principal inicia e cria o banco normalmente.
- **O app abria, mas caía na tela "Não foi possível abrir o Atlas"**
  ("Cannot read properties of undefined (reading 'worlds')"): o preload
  fazia `require('@atlas/core')`, mas a janela roda com `sandbox: true` e,
  no renderer em sandbox, o `require` do preload só carrega `electron` —
  o preload quebrava antes de expor `window.atlas`. Agora o preload é
  embutido (bundle) e importa só o contrato IPC (`@atlas/core/ipc`, que é
  só um mapa de strings, sem dependências em runtime). Comprovado
  empacotando e abrindo o app no Linux: `window.atlas` existe, criar e
  listar mundos funcionam, e a tela inicial aparece sem erro.

## 0.1.0 — Fase 0: Fundação

Primeira versão do recomeço. O objetivo é nunca mais perder dados — sem
interface bonita ainda.

### Adicionado

- **Repositório novo do zero**, com núcleo compartilhado (`packages/core`) e
  casca Electron (`apps/desktop`). O núcleo não importa Electron e será o
  mesmo no mobile (Capacitor, Fase 6).
- **SQLite com migrações versionadas** (v1: meta, mundos, mídia, pastas,
  tipos de card, cards, links, índice FTS5), WAL + FK, e `integrity_check`
  na abertura — se o banco estiver corrompido, o app oferece restaurar o
  backup automático mais recente em vez de escrever em silêncio.
- **Backup automático** com `db.backup()` (nunca cópia do `.db` aberto),
  ao abrir o app, guardando os 7 mais recentes, com a pasta de mídia junto.
- **Export em ZIP** (formato v2: `tables.json` + mídia como entradas, sem
  base64) e **restore atômico com checkpoint**: valida o arquivo antes de
  apagar qualquer coisa, extrai a mídia para pasta temporária, restaura o
  banco em transação e só então move a mídia. Backup corrompido não destrói
  os dados atuais.
- **Verificação de backup sem aplicar** (`backup:verify`) e leitura de
  backups JSON v1 do Atlas antigo (compatibilidade).
- **Autosave seguro para cards**: o pendente só é limpo depois do `await`
  com sucesso (e só as chaves que não mudaram durante o `await`); em erro,
  o status vira "não salvo" e nada se perde. Flush síncrono no
  `beforeunload`, e flush em `visibilitychange` e `blur`.
- **IPC tipado** (`atlas:worlds:*`, `atlas:cards:*`, `atlas:backup:*`) com
  `IpcResult`, helper `safeApi` no renderer e **tela de erro global com
  botão "Tentar de novo"** — nunca tela vazia silenciosa.
- **Undo por `id` estável** (nunca `rowid`): o snapshot de exclusão de card
  guarda links e referências por `id`, então restaurar não aponta para o
  card errado.
- **Mídia por conteúdo**: dedup global por hash (`<hash[0:2]>/<hash><ext>`),
  um único arquivo físico por conteúdo, apagado só quando ninguém mais usa.
- **Índice de busca dentro da transação** e verificação de órfãos/faltantes
  por conteúdo (não só por contagem), com reconstrução.
- **Validação de `properties` contra o schema do tipo** em `cards:update`.
- **Vitest desde o dia 1**: testes de migrações, backup/restore, autosave e
  undo. `npm test` e `npm run typecheck` passam.
- **Mundos e cards mínimos funcionando**: criar/listar mundo e card, com
  status de salvamento visível e botão "Fazer backup agora".
- **Sistema de design inicial**: tokens, temas escuro/claro/pergaminho,
  verde-sálvia de destaque (direção visual aprovada).

### Pendências conhecidas (não são bugs — são as próximas fases)

- Instalador Windows **sem assinatura**: o SmartScreen avisa na primeira
  instalação. Precisa de certificado (Fase 5).
- Licença das imagens de estoque: o novo Atlas não inclui nenhuma imagem de
  estoque até a licença ser resolvida (Fase 5).
- Sem mapas, linha do tempo, escrita, wiki, importação ou mobile — chegam
  nas Fases 1 a 6.
