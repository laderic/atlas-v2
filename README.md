# Atlas — app de worldbuilding

O Atlas é um app para criar e organizar mundos de fantasia — para escritores
e mestres de RPG. Personagens, lugares, mapas, linhas do tempo, livros e
fichas, tudo ligado e guardado num só lugar.

- **Offline:** o Atlas funciona sem internet. (Só o Rádio com YouTube precisa
  de internet — o resto, não.)
- **Sem conta:** não precisa criar login nem senha.
- **Seus dados ficam no seu computador:** nada é enviado para nenhum servidor.
- **Gratuito:** o Atlas é grátis, e continua grátis — ver
  [Licença](#licença).

Versão atual: **1.0.44** — interface em português e inglês.

_English? See [Atlas in English](#atlas-in-english) below._

## Baixar e instalar

Baixe o instalador na página de Releases:

**[github.com/laderic/atlas-v2/releases](https://github.com/laderic/atlas-v2/releases)**

- **Windows:** baixe o arquivo `.exe` e execute. Na primeira instalação, o
  Windows pode mostrar o aviso do SmartScreen ("O Windows protegeu seu PC")
  porque o instalador não é assinado — clique em **"Mais informações"** e
  depois em **"Executar mesmo assim"**.
- **Linux:** baixe o arquivo `.AppImage`, marque como executável e execute.

A primeira instalação é manual, como acima. **A partir desta versão, as
próximas atualizações chegam dentro do app**: em **Configurações →
Atualização** você verifica se há versão nova, baixa e reinicia para
atualizar, sem precisar voltar ao GitHub. Ao abrir, o Atlas também avisa
discretamente se houver versão nova — mas **nada baixa nem instala sem o
seu clique**.

Seus mundos ficam na pasta de dados do app (`%APPDATA%\atlas-v2\dados\` no
Windows). Você pode trocar a pasta de dados em Configurações — ver
[Seus dados e backup](#seus-dados-e-backup).

## O que o Atlas faz

### Mundos

- Crie quantos mundos quiser, cada um com nome, descrição e capa.
- A **home do mundo** mostra o mapa em destaque, os cards em destaque
  (com capa), os cards fixados com a estrela e os mais recentes, com as
  contagens por tipo.
- **Tema por mundo:** Escuro, Claro ou Pergaminho — o tema vale para o app
  inteiro e fica gravado no mundo.
- Excluir um mundo faz um backup automático antes, para poder voltar atrás.
- **Continuar de onde parou (1.0.27):** a home mostra o último card,
  capítulo ou mapa aberto naquele mundo, com nome e quando — um clique
  volta direto para ele.
- **Prateleira "Seus livros" (1.0.29):** na home do mundo, as lombadas
  dos livros lado a lado (título na vertical, cor/arte da capa, grossura
  pelas palavras) — clique numa lombada para abrir o livro, no **+**
  para criar um novo dali, e a faixa **Continuar [livro] · [capítulo]**
  volta ao capítulo onde você parou, com a contagem de palavras do livro.
- **Tamanho de letra por trecho (1.0.30):** selecione um pedaço do texto
  do card ou do capítulo e use os botões **Trecho — Pequeno, Normal,
  Grande, Maior**: só aquele pedaço muda de tamanho, o resto fica como
  estava (Ctrl+Z desfaz). Aparece maior/menor enquanto escreve, na Wiki
  e no livro (PDF/EPUB). O **Aa** de tela inteira continua valendo junto.
- **Títulos de verdade (1.0.31):** com o cursor na linha do card ou do
  capítulo, os botões **Título — Parágrafo, H1, H2, H3** deixam a linha
  com cara de título enquanto escreve, na Wiki, na leitura do modo
  jogador e no livro (PDF/EPUB). Ctrl+Z desfaz.
- **Renomear atualizando as menções (1.0.32):** editar o título de um
  card mostra em quantos lugares o nome muda — menções **@** e o nome
  escrito em cards, capítulos e Wiki — e só troca com a sua
  confirmação. O nome antigo fica como apelido (busca e @ continuam
  achando) e o aviso traz **Desfazer**.
- **Construtores guiados (1.0.33; um para cada tipo na 1.0.40;
  abrangendo tudo na 1.0.42):** ao lado do **+ Card**, guias por
  perguntas em **etapas — básico, detalhes, história e ligações** —
  **um para cada tipo de card** (Personagem, Lugar, Facção, Item,
  Criatura, Lendas, Conhecimentos, Magia, Doença, Idioma, Flora,
  Artefatos, Profissão e Religião) mais os temas **ecossistema,
  cultura, panteão e facções** — um de cada vez, podendo pular
  pergunta ou **etapa inteira** e voltar. Cada guia abrange **todas
  as propriedades da ficha** (no Personagem, título, idade,
  nascimento e morte no calendário do mundo, pai, mãe, cônjuge,
  arco, passado, hábitos e comportamento) e as **seções de texto**
  do tipo — resposta de propriedade vai **só para a ficha**, sem
  despejar no texto do card (1.0.44) — e no fim
  nascem **cards ligados e completos**; nas perguntas de card ligado
  dá para **escolher um card que já existe** (busca, foto e tipo) ou
  escrever um nome curto e nasce um novo ligado. Card que já
  existe também **passa pelo construtor de novo** (1.0.43): no card
  aberto, **🧭 Passar pelo construtor** abre o guia do tipo já
  preenchido com o que o card tem hoje e, na revisão, você **marca
  mudança por mudança** o que entra — nada é aplicado sem você
  escolher, pular mantém o que já tinha e o texto próprio fora das
  seções fica intacto.
- **Texto na escrita inventada (1.0.34):** no card e no capítulo, o
  botão **Ver na escrita** desenha o texto com os símbolos da língua
  do mundo — palavra do dicionário com símbolo próprio vira um glifo
  só, letra sem símbolo aparece apagadinha — e **exporta a imagem em
  PNG** (handout, inscrição, capa).
- **Decorar o card (1.0.35):** no card aberto, **🎨 Decorar** põe
  **moldura, cor de fundo e adesivo** (os carimbos originais do Atlas),
  escolhidos **pela grade de miniaturas**, com prévia ao vivo. Na lista
  aparece só um toque, sem poluir; card secreto decorado continua fora
  do modo jogador.
- **Modelos de personagem mais profundos (1.0.36):** ao criar um card
  de **Personagem**, ao lado do **Simples** de sempre, os modelos
  **Profundo, Vilão, Mentor e Coadjuvante vivo** fazem o card nascer
  com seções guiadas (motivação, medo, segredo, arco, passado,
  hábitos, comportamento) — e esses viraram **campos do tipo
  Personagem** também nos mundos antigos, no idioma do mundo.

### Cards

Os cards são as peças do mundo: personagens, lugares, magias, criaturas e
muito mais. Cada card tem título, texto, capa, pasta, tipo e campos próprios
do tipo.

**14 tipos fixos** (não dá para criar tipo novo, de propósito — para não
ficar bagunçado), cada um com seus campos:

| Tipo | Campos |
| --- | --- |
| Personagem | Título, Idade, Nascimento, Ocupação, Motivação, Medo, Segredo, Arco, Passado, Hábitos, Comportamento |
| Lugar | Região, População |
| Facção | Líder, Sede |
| Item | Raridade, Valor, Quantidade (Único/Muitos) |
| Criatura | Habitat, Nível de perigo |
| Lendas | Origem |
| Conhecimentos | Fonte |
| Magia | Tipo, Elemento, Efeito, Custo, Dificuldade |
| Doença | Sintomas, Transmissão, Cura, Letalidade |
| Idioma | Alfabeto, Falado por, Origem |
| Flora | Habitat, Uso, Efeito, Raridade |
| Artefatos | Poder, Origem, Dono atual, Estado |
| Profissão | Função, Ferramentas, Requisitos |
| Religião | Divindade, Crença, Rituais, Símbolo |

Também dá para criar um card **Sem tipo**. O tipo Personagem tem ainda o
campo **Nascimento**, com dia e mês no calendário de fantasia do mundo (e
ano opcional), que alimenta os aniversários da linha do tempo.

- **Pastas:** organize os cards em pastas e subpastas, com ordem própria e
  contagem de cards.
- **@menções e #tags:** digite `@` no texto para mencionar outro card e `#`
  para marcar uma tag. A menção vira link (e backlink: o card mencionado
  mostra quem menciona ele) e a tag vira filtro. É **um texto só**: a
  menção fica azul e a tag laranja no próprio texto (no card, no
  capítulo, na Wiki e no documento de texto), e **passar o mouse abre
  um cartãozinho** com foto, tipo, resumo e os botões Editar aqui e
  Abrir card — na tag, quantos cards têm ela. **Clicar na menção**
  abre o card (e na tag, a visão Tags dos Cards), como um hyperlink.
- **Apelidos e ligação automática (0.6.48):** cada card pode ter
  **apelidos** (vários, separados por vírgula, no editor do card) — a
  busca (inclusive o Ctrl+K) e a sugestão do `@` acham pelo apelido. E
  nem precisa do `@`: o **nome ou apelido escrito no texto** do card, do
  capítulo ou da Wiki ganha um **sublinhado pontilhado discreto** e liga
  sozinho — passar o mouse abre o cartãozinho (com os apelidos) e
  clicar abre o card. Só palavra/frase inteira, sem ligar o próprio
  card nele mesmo, nome curto/comum demais ou apelido repetido em dois
  cards; no modo jogador, segredo não liga. Dá para **desligar em
  Configurações** (a busca pelo apelido continua).
- **Busca:** busca por título, apelidos, texto e tags (sem acento), com filtros por
  tipo, pasta e tag. **Ctrl+K** abre a paleta de comandos: buscar cards,
  trocar de mundo, criar card e fazer backup.
- **Canon/Rascunho:** cada card é Canon (oficial no mundo) ou Rascunho
  (ideia ainda). Dá para filtrar a lista por isso. Cards novos começam como
  Rascunho.
- **Histórico de versões:** cada edição relevante guarda a versão anterior
  do card (título, texto, propriedades e tipo). Dá para ver, restaurar e
  apagar versões. São guardadas **até 5 versões por card** — na 6ª, a mais
  antiga sai.
- **Capa:** todo card pode ter uma capa (imagem, GIF ou vídeo). Dá para
  enviar do PC, escolher da biblioteca ou importar por link. Com foto,
  o botão **🖼️ Ajustar capa** deixa **arrastar a foto e dar zoom**
  para enquadrar a parte importante (1.0.41) — o ajuste vale onde a
  capa aparece (card, lista, galeria, home e Wiki), com
  **Centralizar** para voltar ao corte de sempre.
  Card sem foto mostra a **imagem base do tipo dele** (estátua dourada
  em pergaminho, uma para cada tipo) — colocar foto troca, tirar volta
  a base.
- **Inventário:** no editor do card, a seção Inventário lista os cards do
  tipo Item. Um Item único não pode estar no inventário de dois cards ao
  mesmo tempo.
- **Fixar:** a estrela fixa o card na home do mundo.
- **Imprimir ficha:** imprime o card limpo (nome, capa, tipo, propriedades,
  texto, tags, inventário e menções) em PDF, sem a interface do app.
- **Tabela, Colunas e Galeria dos cards (0.6.49):** na seção de Cards,
  abas **Lista | Tabela | Colunas | Galeria** (a Lista é a de sempre e
  a escolha fica lembrada). Na **Tabela**, foto circular, nome e as
  **propriedades do tipo escolhido em colunas**, com selo
  **Canon/Rascunho** — **clicar no título da coluna ordena** (número
  como número, card ligado pelo nome). Nas **Colunas**,
  **Rascunho e Canon** com cartões de foto: **arrastar para a outra
  coluna muda o status e salva na hora**; com um tipo que tem
  propriedade de escolha, dá para **agrupar por ela**; e dá para
  **criar conjuntos seus (0.6.52)** — nome e colunas próprios ("Arcos da
  história", "Mortos e vivos"), vários por mundo, arrastando os cards
  entre as colunas, com o mesmo card em conjuntos diferentes e uma
  entrada **Sem coluna** para quem ainda não foi organizado. Apagar
  conjunto ou coluna nunca apaga card. Na **Galeria**,
  grade de fotos com nome e tipo. As três buscam por **nome ou
  apelido** e filtram por **tipo, tag e status**; clicar abre o card.
  No modo jogador, segredo não aparece e as Colunas não arrastam.
  A seção de Cards é só cards (0.6.51): a home do mundo — banner,
  mapa em destaque, Fixados e grafo — fica na seção **Mundos**, e a
  Galeria não tem aba própria na barra lateral; gerenciar imagens
  continua em **Arquivos → Mídia**.

### Mapas

- **Mapa de imagem:** importa qualquer imagem de fundo e coloca pins sobre
  ela. Cada pin é ligado a um card — clicar no pin abre o card (1 clique
  mostra o menu, 2 cliques abrem direto). O pin mostra a capa do card.
- **Mapa desenhado:** fundo em pergaminho, sem imagem, em vários tamanhos
  (de 800×600 até 3200×2400, ou personalizado).
- **Editor de pergaminho com 100 carimbos** desenhados no mesmo traço, em
  10 categorias: montanhas, floresta, cidades, costa, água, construções,
  terreno, marcadores, estradas e ornamentos. Escolhe o carimbo, ajusta
  tamanho e rotação, e coloca no mapa — dá até para pintar vários de uma
  vez, arrastando como um pincel. E os **pincéis de Floresta e
  Montanha** espalham os carimbos arrastando, variando desenho, tamanho
  e posição, com tamanho do pincel e densidade ajustáveis — um Ctrl+Z
  desfaz a passada inteira.
- **Pincel de terreno com costa automática:** pinte Terra arrastando o
  mouse e a ilha se monta enquanto você desenha — a costa nasce sozinha
  na borda, com praia, águas rasas e ondinhas no mar, no estilo de mapa
  de fantasia em pergaminho. Mar ou borracha apaga de volta para a água.
  Também pinte Floresta, Deserto e Neve sobre a terra.
- **Caminhos:** desenhe trilhas, estradas e rios à mão livre, com largura
  ajustável. **Balde** preenche uma região com um terreno. **Marcação**
  desenha polígonos, retângulos e círculos para marcar áreas.
- **Zoom, pan e desfazer:** roda do mouse para zoom, botão do meio do
  mouse para mover o mapa, Ctrl+Z para desfazer.
- **Mapa aninhado (0.6.39):** um pin pode abrir outro mapa — a cidade
  dentro do mundo, a masmorra dentro da cidade (2 cliques no pin entram;
  a trilha no topo, mundo › cidade › masmorra, volta).
- **Regiões (0.6.39):** desenhe áreas nomeadas e coloridas sobre o mapa
  (clique nos cantos), com card ligado opcional; mostrar/ocultar quando
  quiser. Pelo menu do pin, **Criar zona deste card** (0.6.42) desenha
  a zona já ligada àquele card. Zona pronta dá para **editar**
  (0.6.44): arraste os pontos para diminuir/aumentar, clique numa borda
  para colocar ponto novo, apague ponto e arraste a zona inteira para
  outro lugar — nome, cor e card ligado também editam.
- **Névoa / fog of war (0.6.39):** pinte névoa sobre o que os jogadores
  não podem ver, com pincel e borracha. No modo mestre ela fica
  translúcida para editar; no **modo jogador esconde de verdade**
  (inclusive pins) e vai junto na cópia do jogador.
- **Tamanho do mapa, régua e tempo de viagem (0.6.47):** você define
  quanto a **largura inteira do mapa** mede — em **km, léguas, milhas
  ou uma unidade própria do mundo** (ex.: "passos de gigante") — e a
  **régua muda junto**: clique nos pontos da rota (vários trechos
  somando) para ver a **distância** e o **tempo de viagem a pé, a
  cavalo e de barco/carroça**, com as **velocidades editáveis** (por
  dia). Dá para **calibrar por um trecho conhecido** (dois cliques +
  quanto ele mede) e a **barra de escala** no canto acompanha o zoom
  e o tamanho customizado. No modo jogador dá para medir, mas mudar o
  tamanho/velocidades é do mestre.
- **Exportar mapa em PNG.**

### Quadro (canvas livre)

- Canvas livre em tema pergaminho, com zoom e minimapa.
- Puxe cards já feitos da lista para o quadro, arraste livremente e **ligue
  um card ao outro** — a ligação vira uma relação de verdade no banco, não
  só um desenho.
- **Card em branco:** o botão "+ Card em branco" cria um item vazio no
  quadro. **Dois cliques nele e ele vira texto** editável; **arrastar uma
  foto** da biblioteca para cima dele (ou o botão "Colocar foto") e ele
  **vira foto**. Soltar uma foto no canvas vazio cria o item de imagem
  direto, sem passar pelo card em branco.
- **Ligações entre qualquer item:** no modo Ligar, card, card em branco,
  texto e foto ligam em qualquer combinação, com rótulo na linha. A
  ligação de card com card continua sendo relação de verdade; as outras
  vivem só no quadro. Dá para apagar uma ligação pelo botão ou pela tecla
  Delete — e **editar o rótulo de uma ligação que já existe**: clique na
  linha e mude o texto no campo que aparece.
- **Ligar pelos "+":** passe o mouse sobre um item e aparecem
  botõezinhos **"+" nos quatro lados** dele. Clique num "+" e o
  **traçado tracejado segue o mouse** — clique em outro item e a ligação
  nasce (ou arraste do "+" até ele e solte). Esc ou clique no vazio
  cancela; se os dois já estiverem ligados, nada duplica.
- **Redimensionar texto e foto:** arraste a borda direita (largura) ou o
  canto inferior direito (largura e altura) de um item de texto, foto ou
  card em branco. O texto quebra as linhas na nova largura e a foto
  mantém a proporção, aparecendo inteira, sem distorcer nem cortar. O
  tamanho fica salvo no item.
- Dá para ter **vários quadros** por mundo (um para relações, outro para um
  plano, outro para o que quiser), com busca de cards por nome, tipo e tag.
- Ctrl+Z desfaz (criar, mover e apagar itens e ligações), e clicar num
  item abre o menu dele (abrir, ligar, apagar do quadro).

### Linha do tempo

- **Calendário de fantasia configurável:** nomes e duração dos meses, dias
  da semana e luas (com nome e ciclo em dias). Um mundo novo já nasce com
  12 meses de 30 dias, semana de 7 dias e 1 lua de 28 dias.
- **Linha do tempo visual (0.6.34):** os eventos viram **cards com capa**
  (própria ou do card ligado) num eixo vertical, com a data e o **salto de
  tempo escrito** entre um e outro ("1.437 anos depois"). Evento pode ter
  **duração** (começo e fim — guerra, era, viagem), **cor própria** e
  **card ligado** (clicar abre o card). A **vista horizontal** mostra os
  eventos como **barras** sobre a grade do tempo, em faixas separadas onde
  se sobrepõem, com zoom que comprime milênios ou aproxima nos dias — e o
  **nome do evento sempre visível**, dentro da barra ou ao lado da marca.
  A capa do evento (e a do card e a do mundo) é escolhida na **grade de
  miniaturas da biblioteca**, vendo a imagem, não só o título.
- **Aniversários em linha separada (0.6.35):** aba própria na Linha do
  tempo — cada personagem é um ponto no ano em que nasceu, com etiqueta
  de foto + nome empilhada sem sobrepor e selo "+N" quando junta gente
  demais (clicar mostra todos). A lista continua mostrando quantos dias
  faltam e a idade que farão, a partir da data atual do mundo.
- **Grade de calendário e eras (0.6.36):** aba **Calendário** com o mês
  desenhado em grade — eventos e aniversários dentro dos dias, navegar
  entre meses, voltar para a data atual do mundo e clicar num dia para
  preparar um evento novo. Para anos distantes, **"Ir para"** (ano
  absoluto ou da era, tipo 501 11E), **busca pelo nome** do evento ou
  aniversário e saltos de ±1/±10/±100 anos pulam direto ao mês certo,
  com o dia destacado. Em **Configurar calendário**, **eras** com
  sigla e nome (Primeira Era, Segunda Era…): a data passa a mostrar o
  ano dentro da era ("ano 501 11E"), com era regressiva para os anos de
  antes, e **calendários prontos** (gregoriano e um de fantasia) para
  começar sem digitar mês por mês.
- **Quests e sessões** (subaba Missões e sessões da Mesa): quests com status Ativa, Concluída
  ou Falhada e cards ligados; registro de sessões de campanha com data,
  resumo e quest ligada.

### Escrever livros

- Livros com capítulos, contador de palavras e **autosave seguro** (nada se
  perde ao fechar o app).
- O editor sugere @menções e #tags ao digitar, e o painel **"Coisas do
  mundo"** deixa inserir um card ou um evento no texto com um clique.
- **Corretor ortográfico:** sublinha a palavra errada nos textos (cards,
  capítulos e outros campos de escrita); o botão direito mostra as
  sugestões e a opção "Adicionar ao dicionário". O corretor segue o
  idioma da interface — pt-BR em português, en-US em inglês. O dicionário
  baixa na primeira vez que você usa com internet e depois funciona
  offline.
- **Revisões de capítulo:** cada mudança relevante guarda um snapshot com
  data e contagem de palavras. Dá para restaurar e apagar revisões. São
  guardadas **até 5 revisões por capítulo** — na 6ª, a mais antiga sai.
- **Diagramação e capa (0.6.17):** o livro sai com cara de livro publicado.
  Tamanho da página (14×21, 16×23, A5, A4, 6×9 pol), margens com lombada,
  fonte, tamanho, alinhamento justificado, abertura de capítulo com
  ornamento, página de título, sumário com nº de página, cabeçalho e
  número de página — com **prévia paginada fiel** ao PDF.
- **Imagens dentro do livro:** adicione imagem a um capítulo, **arraste
  para qualquer lugar da página** e **redimensione puxando o canto** — o
  texto se acomoda ao redor dela, inclusive dos dois lados.
- **Capa e contracapa:** arte, título, autor e sinopse, com prévia da
  **capa aberta** (contracapa + lombada calculada pelo nº de páginas +
  capa, orelhas opcionais) e exportação em **PDF para a gráfica** (com
  sangria e marcas de corte) e **PNG**.
- **Exportar livro** em **PDF diagramado** (o miolo) e em **EPUB** com a
  capa embutida e as imagens flutuando no texto.
- **Editorial brasileiro (0.6.50):** na diagramação, a seção **Editorial**
  traz o **ISBN do livro** (com/sem hífens, ISBN-10 vira 978, dígito
  verificador conferido — inválido não salva) com **código de barras
  EAN-13 de verdade** na contracapa (prévia, capa em PDF/PNG e botão para
  **exportar o código como imagem PNG**), a **ficha catalográfica** no
  padrão brasileiro (entrada pelo sobrenome, cidade/editora/ano, páginas,
  assuntos numerados, CDD/CDU) com prévia e opção de **incluir como
  página do livro** no PDF e no EPUB, e o **molde Amazon KDP** (tamanhos
  de miolo do KDP, margens e sangria de 3,2 mm aplicadas ao escolher,
  lombada pela fórmula do KDP conforme páginas e papel branco/creme, com
  o aviso honesto de conferir as regras atuais do KDP).

### Wiki

- A wiki é a visão de leitura dos cards: barra lateral com busca e árvore
  de artigos por tipo, e a página do card como uma wiki de verdade —
  **banner de capa** com o título sobreposto, texto principal com links
  internos sublinhados e, à direita, a **caixa de informações** com
  imagem, propriedades e **blocos próprios** (texto com rótulo, imagem
  da biblioteca, link para outro card) pelo **"+ Adicionar bloco"**.
  Clicar num link abre a página daquilo, com botão de voltar. O texto se
  edita no card; a caixa se monta na própria wiki.
- **Exportar a wiki em PDF** — a "bíblia do mundo": capa, sumário com o
  número da página de cada artigo e todos os cards organizados por tipo.

### Grafo de relações

- Na **home do mundo** (sem aba própria), os cards como uma **rede**: cada card é um ponto (foto ou
  imagem base, cor do tipo, nome) e cada linha é uma **ligação real**
  — menção no texto, ligação do quadro, propriedade que aponta para
  outro card e bloco de link da Wiki. A rede se organiza sozinha;
  arraste para mover a vista, use a roda do mouse para zoom, arraste
  um ponto para afastar, passe o mouse para destacar os vizinhos e
  clique para abrir o card. Filtro por tipo, busca por nome,
  legenda das cores e botão para **expandir em tela cheia**; no modo
  jogador, card secreto não aparece.

### Retrato do mundo — Visão geral

- O **retrato do que você já fez** (0.6.38), no ícone de barras da
  barra lateral: **palavras escritas** (cards + capítulos), cards
  (canon/rascunho/secretos), **ligações e menções**, **anos de
  história** que a linha do tempo cobre, **cards por tipo** com barra,
  **destaques** clicáveis (card mais ligado e mais mencionado, card
  com mais palavras, tipo com mais cards, tag mais usada, personagem
  mais velho, evento mais antigo e mais recente), **atividade** dos
  últimos 7/30 dias e dos últimos 12 meses em gráfico, e a lista de
  tudo que tem no mundo (mapas, pins, quadros, eventos, documentos,
  imagens, fichas, livros, quests, sessões, tabelas, jogadas de
  dados…). No **modo jogador** as estatísticas saem filtradas: card
  secreto não entra em nenhuma contagem.

### Retrato do mundo — Contradições e Família; língua inventada

- **Contradições (0.6.39):** o Atlas cruza cards, textos e eventos e
  aponta **furos prováveis sem IA** — morte antes do nascimento, idade
  escrita que não bate, personagem em evento antes de nascer ou depois
  de morrer, pai/mãe novo demais ou morto antes do filho, e aparência
  diferente entre card e texto (olhos verdes × azuis). Clique leva ao
  lugar; se foi de propósito, **dispense o aviso**.
- **Árvore de família (0.6.39):** os campos **Pai, Mãe e Cônjuge** do
  Personagem (novos, junto da **data de Morte**) viram a árvore desenhada
  por gerações, com foto e nome — clique abre o card.
- **Palavras repetidas (0.6.39):** botão discreto no card e no capítulo
  lista as palavras repetidas demais no texto, com contagem, sinônimos
  em português e os trechos onde aparecem. Nada de popup sozinho.
- **Língua inventada (0.6.39):** **dicionário** (palavra, significado,
  pronúncia, classe), **alfabeto próprio** (símbolo digitado ou imagem
  por letra), **tradutor** frase a frase pelo dicionário (palavra sem
  tradução fica marcada, nunca inventada) e **gerador de nomes** com as
  sílabas da língua — tudo ligado ao card de Idioma.
- **Símbolo recortado, inteiro ou desenhado (0.6.42):** o símbolo de
  cada **letra** e de cada **palavra** do dicionário (um símbolo para
  "lar", outro para "religião") pode ser **recortado de uma imagem**
  (folha com vários símbolos: arraste o retângulo e pegue só o
  pedaço), uma **imagem inteira** escolhida na grade de miniaturas da
  biblioteca ou **desenhado por você** no editor de símbolos (pincel,
  borracha, linha, retângulo, círculo, balde, cores, tamanhos,
  desfazer/refazer, fundo transparente ou pergaminho). O símbolo
  aparece no dicionário e no tradutor.
- No **modo jogador**, revisão, família e língua saem filtradas na
  origem: segredo não vaza.

### Mesa de RPG (0.6.46)

- As ferramentas de mesa moram numa **seção só, a Mesa**, com subabas —
  **Combate / Iniciativa**, **Tela do mestre**, **Dados e geradores**,
  **Missões e sessões** e **Fichas**. As seções próprias Fichas, Dados
  e Eventos saíram da barra lateral, que ficou visivelmente menor;
  atalhos internos (abrir ficha do card, metas diárias, tutorial)
  abrem a Mesa já na subaba certa.
- **Combate / Iniciativa:** adicione combatentes à mão ou **a partir de
  um card** (nome e, se houver, vida/iniciativa das propriedades),
  **role a iniciativa** de um ou de todos (d20 + bônus, pelo sistema
  de dados, registrado no histórico), ordem automática da maior para
  a menor com empate estável, **próximo turno** com rodada contando e
  destaque de quem é a vez, **dano/cura rápidos**, vida/condição/
  iniciativa editáveis, remover e limpar o combate. Tudo salvo no
  mundo, recarregando igual.
- **Sons de ambiente em camadas (1.0.28):** na Tela do mestre, misture
  **chuva, vento, floresta, taverna, fogueira e rio** com **volume por
  camada**, mais **efeitos pontuais** (trovão, porta, espada, sino,
  rugido) — tudo **gerado no app**, sem baixar nada. A mistura fica
  guardada e o interruptor desliga sem perdê-la.
- **Tela do mestre:** consulta rápida com **dados rápidos**,
  **geradores e tabelas** a um clique, **notas rápidas da sessão**
  salvas por mundo e **fichas rápidas de monstro/NPC** (nome, vida,
  defesa/CA, ataque/dano e notas) com botão **mandar para a
  iniciativa**.
- No **modo jogador**, combate e tela do mestre ficam escondidos (o
  app recusa até a leitura) e a **cópia do jogador não leva** combate,
  notas nem fichas rápidas; os dados continuam rolando e missões/
  sessões seguem filtradas como sempre.

### Fichas de personagem (subaba Fichas da Mesa)

- **Modelos prontos:** Ficha de Personagem RPG, Ficha de NPC simples,
  Ficha de Criatura e os **modelos completos** — **Herói clássico**
  (atributos, PV/PM, Defesa calculada, perícias e ataques com botão de
  rolar), **Investigador de horror** (vida, sanidade, esforço, condições
  marcáveis), **Exploração simples** (provisões e tochas em caixinhas) e
  **Personagem narrativo** (traços, vínculos, fôlego) — já montados com
  recurso, caixinhas, tabela, calculado e rolagem, só preencher. Dá para ligar a ficha a um card — o app cria uma
  cópia com o nome do card, e a base continua intacta como modelo. As
  cópias ficam na pasta **"Fichas de cards"**.
- **Campos de vários tipos:** texto, bloco de notas, bolinhas (1 a 10
  círculos clicáveis), número, data, caixa de seleção (Sim/Não), lista de
  opções, **recurso atual/máximo** (PV, PM, Sanidade… com botões − e +,
  valor temporário que gasta primeiro e barrinha de quanto resta) e
  **caixinhas de uso** (até 60: provisões, tochas, espaços de magia, com
  **Restaurar tudo**) e **tabela de linhas** (colunas de texto, número ou
  caixinha que você escolhe; linhas que adiciona, apaga e reordena — a
  base de perícias, ataques, magias e inventário) e **campo calculado**
  (a conta em português simples pelo nome dos outros campos —
  `10 + Destreza + Armadura` — mudando sozinha). Em campo de número,
  calculado ou tabela dá para ligar o **botão de rolar 🎲**: rola o dado
  escolhido já com o bônus somado (na tabela, da coluna de bônus de cada
  linha) e a jogada entra no histórico da Mesa. Dá para adicionar e
  remover campos e seções.
- **Importar ficha pronta:** PDF preenchível (os campos são editáveis em
  cima do PDF renderizado, e os valores ficam salvos na ficha e dentro do
  arquivo) ou planilha Excel (.xlsx).
- **Planilhas com fórmulas em português:** SOMA, MÉDIA, MÁXIMO, MÍNIMO,
  CONT.NÚM, CONT.VALORES, SE, E, OU, NÃO, CONCATENAR, ARRED, ABS, INT,
  ARRED.PARA.BAIXO e ARRED.PARA.CIMA — com referências (A1), intervalos
  (A1:A5), `;` separando argumentos e vírgula como decimal. A planilha
  importada preserva mesclas, larguras, estilos e nomes definidos, e
  exporta de volta para `.xlsx`.
- **Imprimir ficha** com prévia limpa.

### Arquivos — Documentos

- Ferramenta nova na barra lateral do mundo para **colocar documentos e
  consultar sem sair do Atlas**: **PDF, Word (.docx), texto (.txt/.md)
  e imagens** (PNG, JPG, GIF, WebP, AVIF), pelo botão **Adicionar
  documento** (vários de uma vez) ou **arrastando os arquivos** para a
  tela. O mesmo arquivo duas vezes não duplica.
- Dá para ver em **Lista** enxuta (linhas fininhas com nome, tipo,
  tamanho, data e ações) ou em **Grade** de cartõezinhos (miniatura
  da imagem quando houver) — a escolha fica lembrada. **Busca pelo
  nome**, **renomear** e **apagar com confirmação** nos dois modos.
- **Consultar dentro do app:** PDF página a página com zoom, imagem com
  zoom, texto legível e o **texto do Word extraído e limpo** (com os
  títulos marcados). Para ver o arquivo original com a formatação
  completa, o botão **Abrir no programa do sistema** abre no Word, no
  leitor de PDF etc.
- Os documentos ficam guardados no seu computador, junto do mundo, e
  vão junto no **save do mundo (.zip)** e no **backup**.

### Dados e geradores (subaba da Mesa)

- **Sistema de dados para mestrar sem sair do Atlas:** ative na subaba
  **Dados e geradores** da Mesa (ou nas Configurações) e uma **bolinha flutuante** aparece
  sobre a tela — arrastável, com a posição salva. **Passar o mouse nela
  abre um menu radial** com **d20, d12, d10, d8, d6, d4 e d100** e,
  numa parte separada, os **Dados Assimilação** (especial d6, d10 e
  d12): ao passar o mouse aparecem os três, e cada face mostra os
  **símbolos de sucesso, fracasso e mudança** da tabela do sistema —
  ou nada, na face em branco.
- Escolha **quantos dados jogar** (clique soma, o botão − tira), com
  **modificador**, **limpar** e **repetir a última jogada** — na bolinha
  ou na subaba Dados e geradores da Mesa, que tem o mesmo montar-e-jogar.
- Ao jogar, os dados são **lançados na tela girando, com física**: batem
  uns nos outros, ricocheteiam para os lados, param sem se sobrepor
  mostrando os valores e o **total**, e somem depois de alguns segundos.
- Cada jogada fica no **histórico** da subaba Dados e geradores da Mesa, com **data, horário,
  quais dados foram jogados e o resultado** — guardado no mundo e
  viajando no save (.zip) e no backup.
- Os dados fazem **som ao cair, bater e rolar** (gerado no app, com a
  força de cada batida) — dá para desligar no interruptor **Som dos
  dados**, na subaba Dados e geradores da Mesa ou nas Configurações.
- **Geradores e tabelas** na mesma subaba: sorteie **nomes** (de pessoa,
  de lugar e de taverna), **NPC rápido** (ocupação, traço marcante, o
  que quer e um segredo leve), **loot**, **clima**, **rumor** e
  **gancho de aventura** — gerar de novo, **copiar** o resultado ou
  **criar um card** a partir dele (o NPC vira card de Personagem, o
  loot vira Item…). E monte **suas próprias tabelas** (encontros,
  tesouros, nomes da campanha): nome e itens um por linha, **rolar**
  sorteia um item e a rolagem entra no **histórico** junto das
  jogadas de dados. As tabelas ficam no mundo e viajam no save e no
  backup.

### Modo jogador com segredos

- Marque um **card inteiro como segredo** (botão no card, com selo 🔒
  na lista) ou só um **trecho do texto**: selecione o pedaço e clique
  em **Marcar trecho secreto** — ele fica entre `|| ||`, destacado na
  leitura, e o resto do card continua aparecendo.
- O botão **👁 Modo jogador** na barra do topo mostra o mundo como os
  jogadores veem: cards secretos e trechos marcados somem da lista, da
  home, da busca, do card aberto, das menções, do quadro, dos pins do
  mapa, da linha do tempo e da wiki — e a tela vira **só leitura**,
  com uma faixa bem visível e botão para sair. Desligar volta tudo
  exatamente como estava; reabrir o Atlas sempre começa no modo do
  mestre.
- Em **Configurações → Dados e backup**, **Exportar cópia do jogador (sem
  segredos)** gera o save `.zip` do mundo sem cards secretos, sem
  trechos, sem histórico e sem as imagens que só os segredos usam —
  é o arquivo para mandar para os jogadores importarem. O save normal
  e o backup continuam levando tudo.

### Cards — visão Tags

- Visão Tags dos Cards, compacta, com os modos **Grade** (cartõezinhos em
  colunas) e **Lista** (linhas fininhas em duas colunas), a escolha
  lembrada: cada tag mostra quantos cards usam ela e tem uma
  descrição editável (o que ela significa no seu mundo). Clicar numa
  tag mostra a descrição; o botão **Ver cards** filtra os cards dela.

### Arquivos — Mídia

- Todas as imagens, GIFs, vídeos e PDFs do mundo num só lugar, com
  miniaturas, pastas, filtros por tipo e busca.
- **Importar por link:** cola a URL de uma imagem, GIF ou vídeo e o app
  baixa e guarda localmente (até 20 MB).
- **Dedup por conteúdo:** arquivos iguais são guardados uma só vez.
- Dá para renomear, mover de pasta e excluir (a exclusão é bloqueada se a
  mídia for capa de um mundo ou de um card).

### Foco — Metas diárias

- Todo dia, uma meta aleatória diferente para fazer no app (criar cards,
  escrever palavras, colocar pins, concluir uma quest, entre outras — são
  **30 metas**). A meta vale até as 00:00, quando vira outra.
- O progresso é real: só conta o que você faz depois que o dia começa. A
  tela mostra a meta de hoje com barra de progresso, o botão "Ir para lá"
  e o histórico dos últimos 7 dias.

### Foco — Rádio

- Ouça música dentro do Atlas, sem deixar outro app aberto. O player fica
  no topo do app, do lado oposto ao Pomodoro, e a música continua enquanto
  você usa o app.
- **Músicas do PC:** escolha arquivos de áudio (mp3, ogg, wav, flac, m4a,
  aac, opus, webm). Só o caminho fica guardado — os arquivos continuam no
  seu computador. Se um arquivo sumir, a faixa aparece como indisponível
  em vez de travar.
- **Playlists do YouTube:** cole o link de uma playlist ou de um vídeo e
  ouça dentro do app (precisa de internet). Dá para ter **várias
  playlists**, cada uma com o nome dela, e apagar qualquer uma. A barra
  mostra o **título da música que está tocando** e troca sozinha quando a
  playlist avança. Se um vídeo não puder tocar dentro do app (privado,
  apagado ou com incorporação desativada), o Rádio pula sozinho para o
  próximo e avisa — e o botão "Assistir no YouTube" abre no navegador.
- **Player de verdade na aba Rádio:** o painel **"Tocando agora"** mostra
  a **lista de músicas** da playlist ativa (clicar numa faixa toca ela) e
  os controles de player: **aleatório, repetir** (tudo ou só esta faixa),
  **próxima/anterior, barra de progresso arrastável e volume** — vale
  para as músicas do PC e para o YouTube, e as escolhas ficam salvas. Numa
  playlist grande do YouTube, os nomes das músicas vão aparecendo aos
  poucos, do começo da lista, com um indicador de quantos já carregaram.
  O player do topo continua simples.

### Foco — Pomodoro

- Timer de foco dentro do app: 25 min de foco, 5 de pausa curta e 15 de
  pausa longa (tudo configurável, inclusive a cada quantos ciclos vem a
  pausa longa).
- O **mini Pomodoro fica fixo no topo** do app, sempre visível, com o tempo
  restante e pausar/continuar ali mesmo. Ele não reinicia ao trocar de
  seção — e, se você fechar o app no meio de um ciclo, continua de onde
  parou ao reabrir.
- **Aviso ao trocar de fase:** quando o foco acaba e vai para a pausa (e
  na volta), o Atlas toca um sino curto e mostra um aviso na tela — se a
  janela estiver minimizada, aparece também a notificação do sistema. Se
  tiver música tocando no Rádio, **a música pausa para o sino ser ouvido
  e retoma sozinha depois**. O som pode ser desligado nas configurações
  do Pomodoro; o aviso visual continua.

### Tutorial guiado

- Guia passo a passo das áreas principais (32 passos, atualizado na 0.6.46 com a Mesa de RPG): cada passo abre a
  seção que ensina e destaca onde clicar, com spotlight. Dá para voltar,
  pular a qualquer momento (botão "Pular" ou tecla Esc) e rever quando
  quiser, pelo botão "Ver tutorial" em Configurações → Sobre e novidades. Na
  primeira abertura, ele aparece sozinho.

### Temas

- Três temas: **Escuro**, **Claro** e **Pergaminho**. Dá para trocar na
  home do mundo e em Configurações — aplica no app inteiro na hora e fica
  gravado.

### Idioma

- O Atlas fala **português e inglês**. Em **Configurações → Idioma**, dá
  para trocar entre Português e English — a interface inteira muda na
  hora, sem reiniciar, e a escolha fica salva. Só a interface muda de
  idioma: o que você escreveu (títulos, textos, nomes de mundos e livros)
  continua como está. Mundos novos criados em inglês já nascem com os 14
  tipos em inglês; mundos antigos mantêm os nomes em português. O
  corretor acompanha o idioma: em português corrige em pt-BR, em inglês
  corrige em en-US.

### Atualização e Novidades

- **Atualização dentro do app:** em **Configurações → Geral → Atualização**, o
  Atlas verifica se há uma versão nova publicada, baixa com o progresso
  na tela e reinicia para atualizar — sem precisar ir ao GitHub baixar o
  instalador na mão. Ao abrir, ele verifica sozinho e avisa discretamente
  se houver versão nova, mas **nada baixa nem instala sem o seu clique**.
  A primeira instalação continua manual, pelo Release.
- **Novidades:** em **Configurações → Sobre e novidades**, o histórico do que cada
  versão foi colocando, da mais nova para a mais antiga, com a versão
  instalada destacada — só as novidades, sem os bastidores. (O histórico
  está em português mesmo com o app em inglês.)

### Dados e backup

- Em **Configurações → Dados e backup**: **Backup completo** guarda todos
  os mundos de uma vez e **Exportar mundo** gera o .zip de um mundo só,
  para guardar ou passar para outro computador. Restaurar/importar traz
  de volta — o mundo sozinho entra sem apagar o que já existe.
- **Lixeira do mundo (1.0.25):** card, pasta e mapa apagados vão para a
  lixeira daquele mundo, aqui em Dados e backup — **restaurar** traz de
  volta com links, pins e versões; **apagar de vez** e **esvaziar** são
  sem volta. No modo jogador ela não aparece e a cópia do jogador não a
  leva.
- **Procurar e substituir (1.0.24)** no texto do card e do capítulo
  (botão ou **Ctrl+F**), com **trava de trecho selecionado**; e o botão
  **Aa** muda o **tamanho da letra só daquela tela** — card, capítulo e
  Wiki guardam cada um o seu (1.0.26).
- **Exportar livro em PDF e EPUB**, **wiki em PDF** e **mapa em PNG** (ver
  as seções acima).
- **Markdown (0.6.36):** exporte os cards de um mundo como arquivos
  **.md num .zip** (um por card, com tipo, tags, propriedades, menções
  como **[[links]]** e capas na pasta `anexos/`) para abrir no Obsidian
  e afins — no modo jogador sai sem segredos. E **importe notas .md**,
  um .zip de notas ou uma pasta inteira: cada nota vira um card,
  [[links]] viram menções, #tags viram tags e título repetido segue a
  sua escolha (pular, atualizar ou criar outro).

### Seus dados e backup

- **Backup automático:** ao abrir o app (e ao fechar, quando dá), com os
  7 backups mais recentes guardados. Dá para fazer backup na hora pelo
  botão "Fazer backup agora" e restaurar qualquer backup — o restore é
  atômico, com checkpoint do estado atual antes de apagar qualquer coisa:
  um backup corrompido não destrói seus dados.
- **Pasta de dados:** em Configurações, dá para escolher onde ficam o
  banco, a mídia e os backups. Serve para sincronizar por Dropbox ou
  Google Drive, sem conta e sem servidor. Se a pasta escolhida sumir, o
  app volta sozinho para a pasta padrão e avisa.
- **Reconstruir índice de busca:** em Configurações, refaz o índice de
  busca do zero sem apagar nada.

## Licença

O código do Atlas é distribuído sob a **PolyForm Noncommercial 1.0.0** —
ver o arquivo `LICENSE` na raiz. Em resumo: **o Atlas é gratuito e continua
gratuito**. Você pode usar, copiar, modificar e distribuir, mas só de
graça — **ninguém pode vender o Atlas nem uma versão modificada dele**.
Quem modificar tem que manter gratuito e manter o aviso da licença.

Os 100 carimbos de mapa e o ícone do app (pena e bússola) são arte original
feita para o Atlas. As dependências de terceiros mantêm as licenças próprias
de cada uma — ver `LICENSES.md`.

## Reportar um erro ou sugerir algo

Achou um bug ou tem uma ideia? Abra uma
[issue no GitHub](https://github.com/laderic/atlas-v2/issues) contando o
que aconteceu (o que você clicou, o que esperava e o que apareceu — um
print ajuda muito).

## Para desenvolvedores

O Atlas v2 é um recomeço do zero, com núcleo compartilhado e casca Electron:

```
packages/core/          Núcleo compartilhado (tipos, banco SQLite, backup,
                        autosave, serviços) — não importa Electron
apps/desktop/           Casca Electron + React 18 + TypeScript + Tailwind
```

```bash
npm install
npm run dev        # roda o app em desenvolvimento
npm test           # Vitest (1009 testes na 1.0.23)
npm run typecheck  # tsc --noEmit
npm run build      # gera o instalador Windows (precisa ser no Windows)
```

O núcleo não importa Electron: ele guarda tipos, banco, backup e as
regras do app, e a casca Electron cuida da janela. Detalhes do
histórico por versão estão no [CHANGELOG.md](CHANGELOG.md).

> Nota: o `better-sqlite3` é nativo e tem uma ABI por runtime. Nunca rode
> `npm rebuild better-sqlite3` à mão — o `predev` e o `pretest` já
> preparam o binário certo para cada caso.

## O que vem depois

O Atlas é um app de computador (Windows e Linux): o foco é deixar a
versão de PC cada vez melhor. Mundos continuam viajando por arquivo
`.zip` — inclusive um mundo exportado pelo antigo app de celular,
que saiu do projeto na 0.6.59, continua importando normalmente.

---

## Atlas in English

**Atlas** is an offline worldbuilding app for writers and RPG game masters.
Create and organize fantasy worlds — characters, places, maps, timelines,
books and character sheets, all linked and stored in one place.

- **Offline:** Atlas works without internet. (Only YouTube playback in the
  Radio needs internet.)
- **No account:** no login, no password.
- **Your data stays on your computer:** nothing is sent to any server.
- **Free:** Atlas is free, and it stays free — see [License](#license).

Current version: **1.0.44** — the interface is available in Portuguese and
English.

### Download and install

Download the installer from the Releases page:

**[github.com/laderic/atlas-v2/releases](https://github.com/laderic/atlas-v2/releases)**

- **Windows:** download the `.exe` file and run it. On first install,
  Windows may show the SmartScreen warning ("Windows protected your PC")
  because the installer is unsigned — click **"More info"** and then
  **"Run anyway"**.
- **Linux:** download the `.AppImage` file, mark it as executable and run
  it.

The first install is manual, as above. **From this version on, updates
arrive inside the app**: in **Settings → Update** you can check for a new
version, download it and restart to update, without going back to GitHub.
Atlas also lets you know discreetly on startup when a new version is
available — but **nothing downloads or installs without your click**.

Your worlds are stored in the app's data folder. You can change the data
folder in Settings — this also lets you sync through Dropbox or Google
Drive, with no account and no server.

### What Atlas does

- **Worlds:** create as many worlds as you like, each with a name,
  description and cover. The world home shows the featured map,
  highlighted and pinned cards, and recent cards — plus **Continue
  where you left off (1.0.27)**: the last card, chapter or map opened
  in that world, with its name and when, one click to go back.
  Plus the **"Your books" shelf (1.0.29)**: the world's book spines side
  by side on the home (vertical title, cover color/art, thickness by
  word count) — click a spine to open the book, the **+** to create a
  new one from there, and the **Continue [book] · [chapter]** strip
  takes you back to the chapter where you left off, with the book's
  word count.
- **Text size per selection (1.0.30):** select part of card or chapter
  text and use the **Selection — Small, Normal, Large, Bigger** buttons:
  only that part changes size, the rest stays as it was (Ctrl+Z undoes).
  It shows bigger/smaller while writing, in the Wiki and in the book
  (PDF/EPUB). The whole-screen **Aa** still works alongside it.
- **Real headings (1.0.31):** with the cursor on a card or chapter line,
  the **Heading — Paragraph, H1, H2, H3** buttons give the line a
  heading look while writing, in the Wiki, in player-mode reading and
  in the book (PDF/EPUB). Ctrl+Z undoes.
- **Rename updating mentions (1.0.32):** editing a card title shows how
  many places the name changes in — **@mentions** and the name written
  in cards, chapters and Wiki — and only changes after you confirm.
  The old name stays as an alias (search and @ keep finding it) and the
  notice offers **Undo**.
- **Guided builders (1.0.33; one for each type in 1.0.40; covering
  everything in 1.0.42):** next to **+ Card**, question guides in
  **stages — basics, details, history and links** — **one for each
  card type** (Character, Place, Faction, Item, Creature, Legends,
  Lore, Magic, Disease, Language, Flora, Artifacts, Profession and
  Religion) plus the **ecosystem, culture, pantheon and factions**
  themes — one at a time, and you can skip a question or a **whole
  stage** and go back. Each guide covers **every property on the
  sheet** (for a Character, title, age, birth and death on the world
  calendar, father, mother, spouse, arc, past, habits and behavior)
  and the type's **text sections** — a property answer goes **only
  to the sheet**, never dumped into the card text (1.0.44) — and at
  the end **complete linked cards** are born;
  on linked-card questions you can **pick a card that already
  exists** (search, photo and type) or write a short name and a new
  linked card is born. An existing card can also **run through
  the builder again** (1.0.43): on the open card, **🧭 Run through
  the builder** opens the type guide filled in with what the card
  has today and, in the review, you **mark change by change** what
  goes in — nothing is applied without you choosing, skipping
  keeps what was already there and your own text outside the
  sections stays untouched.
- **Text in the invented script (1.0.34):** on a card and a chapter,
  the **View in the script** button draws the text with the symbols of
  the world language — a dictionary word with its own symbol becomes a
  single glyph, a letter without a symbol shows faded — and **exports
  the image as PNG** (handout, inscription, cover).
- **Adjust the cover (1.0.41):** with a cover photo, **🖼️ Adjust
  cover** lets you **drag the photo and zoom** to frame the important
  part — the framing applies wherever the cover shows (card, list,
  gallery, home and Wiki), with **Center** to go back to the usual
  crop.
- **Decorate the card (1.0.35):** on the open card, **🎨 Decorate**
  adds a **frame, background color and sticker** (Atlas's original
  stamps), picked **from the thumbnail grid**, with a live preview. In
  lists only a touch shows, without clutter; a decorated secret card
  stays out of player mode.
- **Deeper character models (1.0.36):** when creating a **Character**
  card, next to the usual **Simple**, the **Deep, Villain, Mentor and
  Living side character** models make the card be born with guided
  sections (motivation, fear, secret, arc, past, habits, behavior) —
  and those became **Character type fields** in old worlds too, in the
  world's language.
- **Cards:** the building blocks of a world — characters, places, magic,
  creatures and more. **14 fixed card types**, each with its own fields,
  plus folders, @mentions and #tags with backlinks (blue mention and
  orange tag right in the one text, with a hover card showing photo,
  type and summary; clicking a mention opens the card), **aliases and
  automatic linking (0.6.48)** — each card can have several aliases
  (comma-separated, in the card editor); search (Ctrl+K included) and
  the `@` suggestion find it by alias, and a name or alias written in
  card, chapter or Wiki text gets a discreet dotted underline and
  links itself (hover card with the aliases, click opens the card; no
  `@` needed, whole word/phrase only, never the card inside itself,
  too-short/common names or an alias shared by two cards, and secrets
  never link in player mode; can be turned off in Settings), full-text search
  (Ctrl+K), Canon/Draft status, version history (up to 5 versions per
  card), covers, inventory and printable card sheets. **Table, Columns
  and Gallery views (0.6.49):** in the Cards section, **List | Table |
  Columns | Gallery** tabs (List is the usual one and your choice is
  remembered). The **Table** shows a round photo, the name and the
  **chosen type's properties as columns**, with a **Canon/Draft**
  badge — **clicking a column title sorts** (numbers as numbers,
  linked cards by name). The **Columns** view has **Draft and Canon**
  columns with photo cards: **dragging to the other column changes
  the status and saves right away**; with a type that has a choice
  property, you can **group by it**; and you can **create your own
  sets (0.6.52)** — your own name and columns ("Story arcs", "Dead
  and alive"), several per world, dragging cards between columns,
  with the same card in different sets and a **No column** entry
  for whatever is not organized yet. Deleting a set or column
  never deletes a card. The **Gallery** is a photo grid
  with name and type. All three search by **name or alias** and
  filter by **type, tag and status**; clicking opens the card. In
  player mode, secrets never show and the Columns do not drag.
  The Cards section is cards only (0.6.51): the world home — banner,
  featured map, Pinned and the graph — lives in the **Worlds**
  section, and the Gallery has no sidebar tab of its own; managing
  images stays in the **Media library**.
- **Maps:** image maps with pins linked to cards (the pin shows the card's
  cover), and drawn parchment maps with a terrain brush whose coastline forms itself as you paint land, 100 hand-drawn
  stamps in 10 categories, freehand paths, and PNG export.
  **Nested maps (0.6.39):** a pin can open another map — the city inside
  the world, the dungeon inside the city — with a trail at the top to go
  back. **Regions (0.6.39):** draw named, colored areas over the map with
  an optional linked card, shown or hidden as you like; from a pin's
  menu, **Create zone for this card** (0.6.42) draws the zone already
  linked to that card. A finished zone can be **edited** (0.6.44): drag
  its points to shrink/grow, click an edge to add a point, delete a
  point and drag the whole zone elsewhere — name, color and linked
  card edit too. **Fog of war
  (0.6.39):** paint fog over what players must not see; translucent for
  the master to edit, truly hiding (pins included) in player mode, and
  it travels in the player copy. **Map size, ruler and travel time
  (0.6.47):** you set how wide the **whole map** is — in **km,
  leagues, miles or a custom unit of your world** (e.g. "giant
  steps") — and the **ruler changes with it**: click the route points
  (legs add up) to see the **distance** and the **travel time on
  foot, on horseback and by boat/cart**, with **editable speeds**
  (per day). You can **calibrate from a known stretch** (two clicks +
  how long it is) and the **scale bar** in the corner follows the zoom
  and the custom size. In player mode you can measure, but changing
  size/speeds belongs to the GM.
- **Boards:** a free canvas where you can pull in existing cards and link
  them — a card-to-card link becomes a real relationship in the database.
  A **blank card** can be dropped on the board: double-click it to write
  text, or drag a photo from the library onto it to turn it into an image
  (dropping a photo on the empty canvas works too). Any item — card,
  blank card, text or image — can be linked to any other, with a label on
  the line, and the label of an existing link can be edited by clicking
  the line. **Link from the "+":** hover an item and **"+" buttons appear
  on its four sides** — click one and the **dashed trace follows your
  mouse**; click another item and the link is born (or drag from the "+"
  to it and let go). Esc or clicking empty space cancels, and an
  existing link is never duplicated. Text, photo and blank-card items can be **resized by dragging
  the edge or corner**; photos keep their proportions and are shown
  whole, without distortion or cropping.
- **Visual timeline (0.6.34):** a configurable fantasy calendar (months,
  weekdays, moons) with events as **cards with covers** on a vertical axis,
  the **time gap written** between them ("1,437 years later"), optional
  **duration** (start and end), **own color** and **linked card** (click to
  open). The **horizontal view** shows events as **bars** in separate lanes
  where they overlap, with zoom from millennia down to days — and the
  **event name always visible**, inside the bar or beside the mark. Event,
  card and world covers are picked from the **library thumbnail grid**,
  seeing the image, not just its title. Birthdays get their **own timeline tab (0.6.35)**: a point per character
  in their birth year, photo-and-name labels stacked without overlapping
  and a "+N" badge when too many gather. A **calendar grid tab (0.6.36)**
  draws the month with events and birthdays inside the days, and
  **eras** (First Era, Second Era…) make dates show the year inside the
  era ("year 501 11E"), with ready-made calendars to start from. For
  far-off years, **"Go to"** (absolute or era year, like 501 11E),
  **search by name** and ±1/±10/±100 year jumps land straight on the
  right month, with the day highlighted. Quests and campaign sessions live on the **Quests and sessions
  subtab of the Game table** (below).
- **Writing:** books with chapters, word count, safe autosave, chapter
  revisions (up to 5 per chapter). A spellchecker underlines misspelled
  words, with suggestions on right-click.
- **Book layout and cover (0.6.17):** page size (14×21, 16×23, A5, A4,
  6×9 in), spine-aware margins, font, justified text, chapter openings
  with ornaments, title page, contents with page numbers, running header
  and page numbers — with a **paginated preview faithful to the PDF**.
  Images go inside chapters: **drag them anywhere on the page, resize by
  the corner**, and the text flows around them. Front/back cover with art,
  author and synopsis, a **full-cover preview** (back + spine computed
  from the page count + front, optional flaps), print-ready **cover PDF**
  (bleed and crop marks), cover PNG, typeset interior PDF and EPUB with
  embedded cover and floating images.
- **Brazilian publishing tools (0.6.50):** in the layout screen, the
  **Publishing** section brings the **book ISBN** (with/without hyphens,
  ISBN-10 becomes 978, check digit verified — invalid is not saved) with
  a **real EAN-13 barcode** on the back cover (preview, cover PDF/PNG and
  a button to **export the barcode as a PNG image**), the **Brazilian
  cataloguing record (CIP)** (surname entry, city/publisher/year, pages,
  numbered subjects, DDC/UDC) with preview and the option to **include
  it as a page of the book** in PDF and EPUB, and the **Amazon KDP
  template** (KDP trim sizes, margins and 3.2 mm bleed applied on
  choosing, spine from the KDP formula by page count and white/cream
  paper, with the honest warning to check the current KDP rules).
- **Wiki:** your cards as wiki pages, organized by type — cover banner
  with the title over it, main text with underlined internal links and
  an **info box** on the side with image, properties and your own
  **blocks** (labeled text, library image, link to another card) via
  **"+ Add block"**. Links open that card's page, with a back button.
  PDF export included — the "world bible".
- **Relationship graph:** on the **world home** (no tab of its own),
  your cards as a **network** — each card is a
  dot (photo or base image, type color, name) and each line is a
  **real connection**: a mention in the text, a board link, a
  property pointing to another card, or a Wiki link block. The
  network lays itself out; drag to pan, mouse wheel to zoom, drag a
  dot to pull it away, hover to highlight neighbors, click to open
  the card. Filter by type, search by name, color legend and a
  button to **expand it to full screen**; in player mode, secret
  cards never appear.
- **World statistics (0.6.38):** a portrait of what you have already
  made, from the bar-chart icon in the sidebar: **words written**
  (cards + chapters), cards (canon/draft/secret), **connections and
  mentions**, **years of history** the timeline covers, **cards by
  type** with bars, clickable **highlights** (most connected and most
  mentioned card, longest card, biggest type, most used tag, oldest
  character, oldest and newest event), **activity** over the last
  7/30 days and 12 months as a chart, and everything in the world
  (maps, pins, boards, events, documents, images, sheets, books,
  quests, sessions, tables, dice rolls…). In **player mode** the
  statistics are filtered: secret cards count nowhere.
- **World review (0.6.39):** likely **contradictions without AI** —
  death before birth, written age that does not add up, a character in
  an event before birth or after death, a parent too young or dead
  before the child, appearance differing between card and text (green
  vs blue eyes) — each warning clickable and dismissible. The
  **family tree** is drawn from the Character **Father/Mother/Spouse**
  fields (new, with **Death** date), generations stacked, photo and
  name, click to open. **Repeated words:** a discreet button on cards
  and chapters lists overused words with counts, synonyms and snippets.
- **Invented language (0.6.39):** **dictionary** (word, meaning,
  pronunciation, class), **your own alphabet** (typed symbol or image
  per letter), a phrase-by-phrase **translator** from the dictionary
  (unknown words marked, never invented) and a **name generator** from
  the language's syllables — all tied to the Language card. Player mode
  filters review, family and language at the source.
- **Cropped, whole or drawn symbols (0.6.42):** the symbol of each
  **letter** and each dictionary **word** (a symbol for "home",
  another for "religion") can be **cropped from an image** (a sheet
  full of symbols: drag the rectangle and take just that part), a
  **whole image** picked from the library thumbnail grid or **drawn
  by you** in the symbol editor (brush, eraser, line, rectangle,
  circle, fill bucket, colors, sizes, undo/redo, transparent or
  parchment background). The symbol shows in the dictionary and the
  translator.
- **Game table (0.6.46):** your tabletop tools live in a **single
  section, the Game table**, with subtabs — **Combat / Initiative**,
  **GM screen**, **Dice and generators**, **Quests and sessions** and
  **Sheets**. The old Sheets, Dice and Events sidebar sections are
  gone, so the sidebar is visibly shorter; internal shortcuts (open a
  card's sheet, daily goals, tutorial) open the Game table on the
  right subtab. **Combat / Initiative:** add combatants by hand or
  **from a card** (name and, when present, HP/initiative from its
  properties), **roll initiative** for one or everyone (d20 + bonus,
  through the dice system, recorded in the history), automatic order
  highest first with stable ties, **next turn** with round counting
  and the current turn highlighted, **quick damage/healing**,
  editable HP/condition/initiative, remove and clear combat — all
  saved in the world. **GM screen:** quick dice, generators and
  tables one click away, **quick session notes** saved per world and
  **quick monster/NPC sheets** (name, HP, defense/AC, attack/damage
  and notes) with a **send to initiative** button. In **player
  mode**, combat and the GM screen stay hidden (the app refuses even
  reading them) and the **player copy does not carry** combat, notes
  or quick sheets; dice keep rolling and quests/sessions stay
  filtered as always.
- **Character sheets (Sheets subtab of the Game table):** ready-made templates, many field types,
  fillable-PDF and Excel import, spreadsheet formulas and `.xlsx` export.
- **Documents:** a sidebar tool to keep reference files inside the
  world — **PDF, Word (.docx), text (.txt/.md) and images** — added by
  picker or drag-and-drop, with search, rename and delete, in a thin
  **List** or a **Grid** of little cards (image thumbnails included),
  your choice remembered. Read them
  inside Atlas (PDF page by page with zoom, image zoom, clean text,
  extracted Word text) or open the original in your system program.
  Documents travel with the world save (`.zip`) and the backup.
- **Dice:** an optional floating ball over the screen — hover it to open
  a radial menu with d20, d12, d10, d8, d6, d4, d100 and the
  **Assimilação dice** (special d6, d10 and d12, whose faces show
  success, failure and change symbols — or nothing). Pick how many
  dice to roll, add a
  modifier, and the dice are thrown on screen with 2D physics: they
  collide, ricochet, settle showing their values and the total, then
  fade away. Every roll is kept in the history on the Dice and generators subtab of the Game table (date,
  time, dice rolled and result) and travels with the save and backup.
  The dice **clatter as they fall, hit and roll** (generated in the
  app, following each impact) — turn it off with the **Dice sound**
  switch on the Dice and generators subtab of the Game table or in Settings.
- **Generators and tables** on the same subtab: roll up **names**
  (person, place and tavern), a **quick NPC** (occupation, striking
  trait, what they want and a small secret), **loot**, **weather**, a
  **rumor** and an **adventure hook** — generate again, **copy** the
  result or **create a card** from it (the NPC becomes a Character
  card, the loot an Item…). And build **your own tables**
  (encounters, treasure, campaign names): a name and items one per
  line; **rolling** picks one item and the roll lands in the same
  **history** as the dice rolls. Tables live in the world and travel
  with the save and backup.
- **Player mode with secrets:** mark a whole **card as secret**
  (button on the card, 🔒 badge in lists) or just an **excerpt of its
  text** — select the part and click **Mark secret excerpt**; it goes
  between `|| ||`, highlighted while reading, and the rest of the card
  still shows. The **👁 Player mode** button in the top bar shows the
  world as players see it: secret cards and marked excerpts disappear
  from lists, home, search, the open card, mentions, boards, map pins,
  timeline and wiki, and the screen becomes **read-only** with a clear
  banner and an exit button. Turning it off brings everything back;
  reopening Atlas always starts in the master's view. Under **Import
  or Export**, **Export players' copy (no secrets)** writes the world
  save `.zip` without secret cards, excerpts, history or images only
  secrets use — the file to send players. The normal save and backup
  still carry everything.
- **Media library:** images, GIFs, videos and PDFs in one place, with
  import by link (up to 20 MB) and content-based deduplication.
- **Daily goals:** a different random goal every day (30 goals), with real
  progress and a 7-day history.
- **Radio:** listen to music inside Atlas — audio files from your PC, or
  YouTube playlists and videos (internet required), with the current song
  title in the bar. The Radio tab has a real player panel, **"Now
  playing"**: the track list of the active playlist (click a track to
  play it), shuffle, repeat (all or one), previous/next, a draggable
  progress bar and volume — for both PC music and YouTube. In a large
  YouTube playlist, track names load progressively from the start of the
  list.
- **Pomodoro:** a focus timer with a mini timer pinned to the top of the
  app. When a phase ends, a short chime and an on-screen notice tell you
  it is break time (or back to focus); if music is playing in the Radio,
  it pauses for the chime and resumes on its own. The sound can be turned
  off in the Pomodoro settings.
- **Guided tutorial:** a 31-step tour of the app, updated in 0.6.39 with the new features, with a spotlight on each
  step.
- **Themes:** Dark, Light and Parchment.
- **Import and export:** world saves as `.zip` files, book PDF/EPUB, wiki
  PDF and map PNG export. **Markdown (0.6.36):** export a world's cards
  as **.md files in a .zip** (one per card, mentions as **[[links]]**,
  covers in `anexos/`) for Obsidian and friends — filtered in player
  mode — and **import .md notes**, a notes .zip or a whole folder, each
  note becoming a card with mentions and tags.
- **Data and backup:** automatic backups (7 most recent), atomic restore,
  **world trash (1.0.25)** for deleted cards, folders and maps (restore,
  delete forever, empty — never in player mode or the player copy),
  **find and replace (1.0.24)** in card and chapter text with a
  selected-text lock, **per-screen text size (1.0.26)** for card,
  chapter and Wiki, and **layered ambient sounds (1.0.28)** on the GM
  screen — rain, wind, forest, tavern, campfire and river with a volume
  per layer plus thunder, door, sword, bell and roar effects, all
  generated in the app with the mix remembered,
  a custom data folder, and a search-index rebuild.
- **Updates and what's new:** **Settings → Update** checks for a new
  published version, downloads it with progress on screen and restarts to
  update — nothing downloads or installs without your click, and the
  first install stays manual, from the Release. **Settings → What's
  new** shows what each version added, newest first, with the installed
  version highlighted (the history itself is written in Portuguese).

### Language

Atlas speaks **Português and English**. To switch, go to **Settings →
Language** and choose your language — the whole interface changes
instantly, without restarting, and your choice is saved. Only the
interface changes language: everything you wrote (card titles, texts,
world names, books) stays exactly as you wrote it. New worlds created in
English are born with the 14 card types in English; existing worlds keep
the names they already have. The spellchecker follows the language:
pt-BR in Portuguese, en-US in English.

### License

Atlas is distributed under the **PolyForm Noncommercial License 1.0.0** —
see the `LICENSE` file. In short: **Atlas is free and stays free**. You
may use, copy, modify and distribute it, but only for free — **nobody may
sell Atlas or a modified version of it**. Modifications must stay free and
keep the license notice.

Found a bug or have an idea? Open an
[issue on GitHub](https://github.com/laderic/atlas-v2/issues).
