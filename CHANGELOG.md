# Changelog — Atlas (recomeço)

Histórico de mudanças por versão. As fases do recomeço foram versões
`0.x`; com o celular fora do projeto e o foco só no PC, o Atlas virou
**1.0** na 1.0.0. Quando uma fase é entregue, o que mudou entra aqui —
e no espaço "Atlas - Melhorias e Futuro", para ficar certo no GitHub
depois.

Convenção (desde a 0.6.15): este arquivo continua completo aqui no GitHub,
com Limitações, Testes e Pendências de cada versão. Dentro do app, a seção
Configurações → Sobre e novidades mostra só as novidades — subseções `### Novo`,
`### Adicionado`, `### Corrigido`, `### Alterado` e `### Confirmado`
(variantes com parêntese valem). O resto é bastidor e o app esconde.

## 1.0.44 — Propriedade na ficha, sem despejar no textão (2026-12-30)

### Corrigido

- **Construtor não manda mais resposta de propriedade para o texto do card** (achado do laderic testando o Passar pelo construtor: "ao refazer ele manda para parte de historia tudo ate oq era para ir para as propriedades" e "nos que ja começam tambem manda as coisas da propriedades para a parte do textao"): pergunta de propriedade — aparência, passado, segredo, efeito, custo e as outras — agora vai **só para a ficha**, nos dois caminhos, **criando card novo e passando card existente**; **seção de texto é só para pergunta de seção** (descrição, história do lugar, limites da magia…). Card antigo que já tinha a **seção duplicada** da propriedade (ex.: `# História` repetindo o passado da ficha) ganha, ao passar pelo construtor, a **remoção dessa seção como item marcável** na revisão — nada entra direto, como ele pediu — e resposta que **só estava na seção migra para a ficha**, também marcável. Seção com texto diferente do da ficha é texto da pessoa e fica intacta, sem proposta. A exceção continua sendo a propriedade curta da cultura, onde a ficha guarda o nome curto da região e a seção guarda o texto inteiro. Tutorial atualizado no passo dos cards.

### Testes

- Núcleo 1191/1191 com testes novos em `v144.test.ts` (personagem novo sem propriedade no texto, nenhum guia despejando propriedade em seção, seção de verdade continuando seção, propriedade curta da cultura, refazer propondo só ficha + limpeza marcável, desmarcar mantendo a seção, duplicada antiga limpa sem mudar resposta, migração da seção para a ficha, seção diferente intacta, seção do lugar na seção certa, versão) e testes da 1.0.42/1.0.43 ajustados ao comportamento certo; typecheck e `build:core` verdes; sonda no app empacotado 13/13 com gestos reais provando os dois caminhos: Personagem novo pelo construtor com ficha cheia e textão só com cards ligados, passar o mesmo card pelo construtor mudando idade/segredo/passado com a revisão propondo só propriedades, card antigo duplicado ganhando só a limpeza marcável das seções e Lugar novo com população na ficha e Descrição/História nas seções.

## 1.0.43 — Passar card existente pelo construtor, escolhendo (2026-12-29)

### Adicionado

- **Card já criado passa pelo construtor de novo, escolhendo o que entra** (pedido do laderic: "os construtores criam novos cards e eles ja criados n da para passar os construtorres denovo" + "coloca para poder escolher ta, n ser direto"): no card aberto, o botão **🧭 Passar pelo construtor** abre o **guia do tipo daquele card já preenchido com o que ele tem hoje** — propriedades atuais nas perguntas, seções de texto reconhecíveis de volta nas respostas (nos dois idiomas) e ligações atuais marcadas (pai/mãe/cônjuge pelo card guardado, as outras pela propriedade ou pela seção de cards ligados). Vale para os **14 tipos**; os temas de mundo continuam criando. **Nada entra direto:** na revisão, **cada mudança proposta** — nome, propriedade, seção de texto e ligação, com antes/depois — tem sua **caixinha para marcar ou desmarcar** (nada marcado de saída, com **Marcar tudo**/**Desmarcar tudo** e o botão de aplicar travado sem marcação), e **só o marcado é aplicado, no mesmo card**. Propriedade e seção da mesma pergunta são itens separados: dá para aceitar uma e recusar a outra. **Pular pergunta ou etapa mantém o que o card já tinha** e não apaga nada; apagar uma resposta de propósito propõe a remoção como item marcável. Ligação marcada liga no card escolhido ou nasce um novo ligado; desmarcada não cria nem liga nada, e ligação que já existia não duplica. O **texto próprio fora das seções do construtor fica intacto**, nome novo marcado entra pelo renomear que propaga às menções (o antigo fica como apelido) e cancelar na revisão não muda nada. Modo jogador continua sem botão e save antigo abre igual. Tutorial atualizado no passo dos cards.

### Limitações

- Apagar a resposta de uma ligação no guia não desliga o card (para não sumir menção do texto próprio sem querer) — desligar continua sendo no próprio card. Seção de texto com título muito diferente do que o construtor escreve não é reconhecida de volta na pergunta; ela fica intacta no texto e a resposta nova, se marcada, entra como seção nova.

### Testes

- Núcleo 1180/1180 com testes novos em `v143.test.ts` (construtor pelo ícone de cada tipo, prefill de propriedades/data/seções/ligações, linha de ligados com menções grudadas, seção em inglês reconhecida, ida e volta sem mudança, só pergunta alterada propondo item, propriedade e seção separadas, pular sem apagar, só o marcado entrando com texto próprio intacto, nada marcado nada mudando, remoção marcável, ligação nova/trocada sem duplicar, nome marcável, tela/textos/tutorial/versão), typecheck e `build:core` verdes; sonda no app empacotado 31/31 com gestos reais: card existente com texto próprio fora das seções, guia abrindo preenchido (nome, idade, passado e ligações marcadas), revisão com nada marcado de saída e aplicar travado, marcando só idade/seção da história/mãe e conferindo o mesmo card atualizado, propriedade desmarcada intacta, aliado desmarcado sem nascer, nada duplicado, marcar/desmarcar tudo, cancelar sem mudar e modo jogador sem botão.

## 1.0.42 — Construtores abrangendo tudo (2026-12-29)

### Alterado

- **Construtores guiados refeitos abrangendo tudo** (pedido do laderic: "o sistema para contrutores de cards ta bom porem vi que tem coisas da ficha que ele n abrange como propriedades e tudo mais como historia e tals, tem como refazer mas dessa vez abranger tudo para os cards ficarem melhores"): cada guia agora cobre **todas as propriedades do tipo** e as **seções de texto** que fazem sentido para ele, organizado em **etapas — básico, detalhes, história e ligações** — com a etapa visível na tela e botão **Pular etapa** (pular pergunta e voltar continuam valendo, para não virar interrogatório). O **Personagem** ganhou o que faltava da ficha: **título, idade, nascimento e morte** (no **calendário do mundo**, como no card), **pai, mãe e cônjuge** (cada um ligando no card de verdade), **arco, passado/história, hábitos e comportamento**, além de aliado ou rival. Os outros tipos ganharam as seções que faltavam: **Lugar** com descrição, economia, costumes, defesa e história; **Facção** com tamanho, métodos, como entrar e história; **Item** com descrição, uso, defeito, história e quem fez; **Criatura** com tamanho, alimentação, sinais, origem e predador ou presa; **Lendas** com a história contada, outras versões e quem aparece nela; **Conhecimentos** com o que é, preço e risco, o que escondem, história e autor; **Magia** com como se manifesta, limites e falhas, como se aprende, origem e escola; **Doença** com duração e evolução, quem pega, prevenção, sequelas e origem e surtos; **Idioma** com jeito de falar, dialetos, onde é falada e língua parente; **Flora** com aparência, estação, cultivo, perigo e lenda; **Artefatos** com descrição, limites do poder, história, quem criou e quem procura; **Profissão** com dia a dia, hierarquia, riscos, segredos, história e guilda; **Religião** com festa principal, tabu, quem guia os fiéis, mito e história, fé rival e livro sagrado. Os **temas de mundo** (ecossistema, cultura, panteão e facções) foram aprofundados junto, com história, segredo e mais ligações. Resposta continua preenchendo a **propriedade de verdade** — número vira número, escolha vira escolha, data vira data, card ligado liga sem duplicar (escolhendo um existente ou nascendo um novo) — e o resto vira **seção nomeada** no texto do card (História, Aparência, Segredo…), sem duplicar no texto o que a ficha já mostra. Modo jogador continua sem construtor, save antigo abre igual e nenhum tipo novo foi criado. Tutorial atualizado no passo dos cards.

### Testes

- Núcleo 1164/1164 com testes novos em `v142.test.ts` (cobertura de todas as propriedades de cada tipo sem sobrar nem inventar, Personagem completo, quatro etapas agrupadas com seção de história em todo guia, pt/en com as mesmas perguntas, plano do Personagem com ficha cheia e família ligada, data inválida fora e data sem ano dentro, Lugar e Magia com história, pular tudo, tela com etapa/pular etapa/data, textos, tutorial e versão), typecheck e `build:core` verdes; sonda no app empacotado 25/25 com gestos reais: Lugar rápido pulando etapas, Personagem do começo ao fim (etapas visíveis, título, idade, nascimento no calendário, aparência, comportamento, hábitos, história, arco, pai/mãe/cônjuge novos e lugar existente sem duplicar, ficha cheia e seções nomeadas no texto), Magia aprofundada (sinais, limites, origem e escola, ligando em quem já existe sem duplicar) e modo jogador sem construtor.

## 1.0.41 — Ajustar a capa do card (2026-12-29)

### Adicionado

- **Ajustar o enquadramento da foto de capa** (pedido do laderic: "a foto da capa dos card poder ser redimensionada para ficar mais correta"): no card aberto, embaixo da capa, o botão **🖼️ Ajustar capa** abre uma janela onde dá para **arrastar a foto** para escolher o foco (o arrasto segue o dedo) e **dar zoom** pelo controle ou pela **roda do mouse**, com prévia no formato da capa e mini prévias da lista (quadrada) e da galeria/Wiki (larga). **Salvar** grava, **Cancelar**/Esc volta como estava e **Centralizar** reseta para o corte de sempre. O ajuste **vale onde a capa aparece** — card aberto, lista, galeria, home, Wiki (banner e caixa), quadro, cartãozinho da menção, seletor de card, linha do tempo, pin do mapa, família, grafo e ficha impressa — mesmo foco em todo lugar, sem deformar a foto. Trocar a foto limpa o enquadramento antigo; capa de vídeo não ajusta; sem foto, nada muda. Save antigo abre igual (sem ajuste é o corte do meio de sempre), o ajuste viaja no save/backup/exportar e o modo jogador só vê a capa enquadrada, sem botão. Tutorial atualizado no passo dos cards.

### Limitações

- No grafo, o foco vira o alinhamento mais perto (esquerda/centro/direita) — o círculo é pequeno demais para o ajuste fino fazer diferença. A capa própria de um evento da linha do tempo não ajusta (o ajuste é do card; quando o evento usa a capa do card ligado, ela vem enquadrada).

### Testes

- Núcleo 1153/1153 com testes novos em `v141.test.ts` (valores e faixa, arrastar seguindo o dedo, sobra da foto, salvar com e sem tipo, padrão não ocupando o save, jogador vendo enquadrado e secreto fora, grafo e família carregando o ajuste, telas, textos pt/en, tutorial e versão), typecheck e `build:core` verdes; sonda no app empacotado 17/17 com gestos reais: foto com o assunto fora de centro, arrastar + zoom pela roda, salvar e conferir o foco novo no card, na lista, na galeria e na Wiki, cancelar e Esc sem mudar, centralizar limpando e modo jogador sem botão vendo a capa enquadrada.

## 1.0.40 — Construtor para cada tipo de card (2026-12-29)

### Adicionado

- **Um construtor guiado para cada tipo de card** (pedido do laderic: "um para cada tipo de card e n só aqueles"): ao lado do **+ Card**, os **Construtores guiados** agora listam **Por tipo de card** — **Personagem, Lugar, Facção, Item, Criatura, Lendas, Conhecimentos, Magia, Doença, Idioma, Flora, Artefatos, Profissão e Religião** — e **Temas de mundo**, com os quatro de sempre (**ecossistema, cultura, panteão e facções**) funcionando igual. Cada guia faz perguntas boas para o seu tipo (magia pergunta tipo, elemento, efeito, custo e dificuldade; doença pergunta sintomas, transmissão, cura e letalidade…), podendo **pular e voltar**, com **revisão** no fim. As respostas **preenchem as propriedades que o tipo já tem** — inclusive número (população, valor, nível de perigo) e escolha (raridade, Único/Muitos) — e o resto vira seções no texto do card. Nas perguntas de card ligado (líder, sede, habitat, dono, família…) dá para **escolher um card que já existe** pelo seletor de sempre, com busca, foto e tipo — aí o construtor **liga nele sem criar outro nem mexer no texto dele** — ou escrever um nome curto e **nasce um novo ligado** por menção real. Família do Personagem guarda o card de verdade no campo Pai. Modo jogador continua sem construtor, e save antigo abre igual. Tutorial atualizado no passo dos cards.

### Testes

- Núcleo 1143/1143 com testes novos em `v140.test.ts` (14 tipos + 4 temas pt/en com as mesmas perguntas, cada tipo nascendo no tipo fixo certo, propriedades só em campos que o tipo já tem, plano de Personagem/Magia/Lugar/Item, pular tudo, temáticos iguais, lista agrupada e escolher existente na tela, textos, tutorial e versão), typecheck e `build:core` verdes; sonda no app empacotado 16/16 com gestos reais: lista com os 18 construtores, Magia do começo ao fim (opções, propriedades e ligados novos), Personagem com família nova e lugar existente escolhido no seletor sem duplicar, Criatura com habitat existente e perigo numérico, e modo jogador sem construtor.

## 1.0.39 — Sugestão do @ não reabre depois de aceitar (2026-12-28)

### Corrigido

- **Depois de escolher o card no @ e apertar Enter, continuar escrevendo ficava querendo fazer card novo** (achado pelo laderic no editor, com print: "Silká, criado pela @A chama ssssss"): a menção entrava certa, mas ao digitar o resto da frase a sugestão voltava oferecendo criar um card com a frase inteira. A causa: a consulta do `@` aceita espaços (título de card tem espaços), então ela relia a menção completa mais o texto seguinte como se fosse um nome novo sendo digitado. Agora **menção conhecida completa seguida de texto comum não reabre a sugestão** — vale aceitando com **Enter, Tab ou clique**, criando card novo pelo `@` e também para menção que já estava no texto; o que vem depois é frase comum. Digitar um nome novo com espaços com a sugestão aberta continua podendo criar, título conhecido mais longo ainda sendo digitado mantém a sugestão aberta, e uma nova menção `@` ou tag `#` depois abre normalmente. Tag aceita e continuar escrevendo também não reabre. Menção, tag, cartãozinho no hover, procurar e substituir, trecho secreto e Ctrl+Z continuam como estavam, no card e no capítulo.

### Testes

- Núcleo 1132/1132 com testes novos em `v139.test.ts` (caso do print, apelido completo, digitando o nome, título mais longo, nome novo com espaços, nova menção/tag depois, tag aceita, card e capítulo ligados, versão), typecheck e `build:core` verdes; sonda no app empacotado digitando de verdade: `@` + nome, Enter para escolher, continuar a frase sem a sugestão reabrir nem oferecer card novo, e o mesmo aceitando com clique e Tab, criando pelo `@` e com `#tag`.

## 1.0.38 — Escrever sem segurar o mouse (2026-12-28)

### Corrigido

- **Só dava para escrever segurando o mouse** (achado pelo laderic no editor de texto, com print): clicar no texto do card e soltar entregava o foco ao botão **Marcar trecho secreto**, então as letras não entravam; com o botão do mouse pressionado o foco ainda estava no editor, por isso segurar funcionava. A causa: o editor morava dentro de um `<label>` junto dos botões da barra, e o navegador entrega o clique solto ao primeiro botão do label. Agora card e capítulo usam uma caixa comum em volta do editor: **clicar, soltar e digitar** funciona, inclusive no meio do texto, com Enter e duplo clique para selecionar. O **Enter no fim do texto** também ficou: a linha vazia final não some mais e a próxima linha não gruda na anterior. Menção, tag, cartãozinho no hover, procurar e substituir, trecho secreto, Ctrl+Z e corretor continuam como estavam.

### Testes

- Núcleo 1123/1123 com testes novos em `v138.test.ts` (editor do card e do capítulo fora de label, linha vazia final guardada, versão), typecheck e `build:core` verdes; sonda no app empacotado 25/25 clicando, soltando o mouse e digitando frase inteira no card e no capítulo, com clique no meio, Enter, duplo clique, menção, tag, hover, procurar e substituir, segredo e Ctrl+Z.

## 1.0.37 — Vírgula que não entrava (2026-12-28)

### Corrigido

- **Campo "separados por vírgula" engolia a vírgula** (achado pelo laderic no calendário, com print): em **Dias da semana (separados por vírgula)**, digitar `Deh,` voltava para `Deh` na hora e o próximo dia não entrava — só ficavam as vírgulas que já estavam lá. A causa: o campo fazia split/trim/filter e **re-juntava a lista a cada tecla**, apagando a vírgula recém-digitada no fim. Agora o **texto fica cru enquanto digita** (vírgula no fim, espaço a mais, item vazio no meio) e só se arruma ao sair do campo; a lista limpa continua salvando a cada tecla. O mesmo conserto vale para os campos irmãos com o mesmo bug: **chips do card** e **opções do campo de escolha da ficha**. Apelidos e assuntos da ficha catalográfica já guardavam o texto cru e não tinham o problema.

### Testes

- Núcleo com testes novos em `v137.test.ts` (`Deh, Ronuh, Kel` guarda os três, vírgula no fim não vira item, teto de itens, os três campos usando o componente novo, versão), typecheck e `build:core` verdes; sonda no app empacotado digitando de verdade no campo do calendário.

## 1.0.36 — Modelos de personagem mais profundos (2026-12-28)

### Adicionado

- **Modelos de personagem mais profundos** (ideia da análise de concorrentes do X, escolhida pelo laderic): ao criar um card de **Personagem** pelo **+ Card**, ao lado do **Simples** de sempre, os modelos **Profundo** (motivação, medo, segredo, arco, passado, hábitos, relações), **Vilão** (plano, justificativa, fraqueza), **Mentor** (o que ensina, o que esconde) e **Coadjuvante vivo** (desejo próprio, problema, marca) fazem o card **nascer com seções guiadas** no texto, em pt/en — apague o que não servir. E **motivação, medo, segredo do personagem, arco, passado, hábitos e comportamento viraram campos do tipo Personagem**, chegando também aos **mundos antigos** pelo caminho de sempre, **no idioma do mundo** (tipo nomeado em inglês ganha rótulo em inglês — antes campo novo entrava em português). Cards antigos mantêm tudo; a Wiki mostra os campos novos na caixa de informações. Tutorial atualizado no passo dos cards.

### Testes

- Núcleo com testes novos em `v136.test.ts` (modelos pt/en, mundo novo com campos profundos, mundo antigo em pt e em en ganhando os campos no idioma certo, passo de modelo na criação, textos pt/en, tutorial e versão), typecheck e `build:core` verdes.

## 1.0.35 — Decorar o card (2026-12-28)

### Adicionado

- **Decorar o card** (ideia da análise de concorrentes do X, escolhida pelo laderic): no card aberto, o botão **🎨 Decorar** abre **moldura** (pergaminho, ouro, noite, musgo, vinho, simples), **cor de fundo** (7 tons) e **adesivo** (12 carimbos originais do Atlas — coroa, dragão, rosa dos ventos, caveira…), tudo escolhido **pela grade de miniaturas** (regra dele), com **prévia ao vivo**. No card aberto a decoração aparece inteira; **na lista e na home aparece só um toque** (moldura fina, fundo leve, adesivo pequeno), sem poluir. A decoração mora em `properties.decor` só com ids de catálogo validados ao salvar — save antigo sem decor abre igual, e **card secreto decorado continua fora do modo jogador** (a decoração não carrega texto nenhum). Cores com transparência, boas no tema escuro, claro e pergaminho. Tutorial atualizado no passo dos cards.

### Testes

- Núcleo com testes novos em `v135.test.ts` (catálogo limpo, decor sobrevive ao salvar com tipo, tudo "nenhum" não ocupa o save, grade de miniaturas nas três escolhas, lista e editor com decoração, textos pt/en, tutorial e versão), typecheck e `build:core` verdes.

## 1.0.34 — Texto na escrita inventada (2026-12-28)

### Adicionado

- **Ver na escrita** (ideia da análise de concorrentes do X, escolhida pelo laderic): botão no **card**, no **capítulo** e no tradutor da língua inventada que desenha o texto com os **símbolos da língua do mundo** (alfabeto e símbolo de palavra que já existem), em pergaminho, para ver como ficaria escrito lá. Palavra do dicionário com símbolo próprio vira **um glifo só**; o resto vai letra a letra (acento cai na letra-base); **letra sem símbolo aparece como ela mesma, apagadinha**, com aviso de quantas faltam — nunca inventada. O texto pode ser ajustado no próprio modal e a língua escolhida pelo seletor de cards de sempre. **Exportar imagem (PNG)** gera o pergaminho desenhado para handout/inscrição. No modo jogador, língua secreta já vem filtrada da origem e o texto é o que a tela já mostrava. Tutorial atualizado no passo da língua inventada.

### Testes

- Núcleo com testes novos em `v134.test.ts` (glifo de palavra, letra a letra, acento na base, faltante marcada, espaço/pontuação preservados, botão nas três telas, exportar PNG, textos pt/en, tutorial e versão), typecheck e `build:core` verdes.

## 1.0.33 — Construtores guiados (2026-12-28)

### Adicionado

- **Construtores guiados de mundo** (ideia da análise de concorrentes do X, escolhida pelo laderic): ao lado do **+ Card**, guias por perguntas para **ecossistema, cultura, panteão e facções** — **um guia de cada vez, pular pergunta pode, voltar pode**, com revisão antes de criar. No fim nascem **cards ligados por menções reais** (a planta e o animal do ecossistema, a tradição/ofício/língua da cultura, a divindade e o mito do panteão, o líder/sede/rival da facção), todos nos **tipos fixos que já existem**, com as respostas em seções no card principal e propriedades que já existem preenchidas (líder, sede, divindade, rituais, símbolo, habitat). Resposta pulada não vira card nem seção. No modo jogador o botão não aparece. Tutorial atualizado no passo dos cards.

### Testes

- Núcleo com testes novos em `v133.test.ts` (quatro guias pt/en com as mesmas perguntas, plano com relacionados e propriedades, pular não cria, título curto da resposta, botão/modal com voltar/pular/revisar, textos pt/en, tutorial e versão), typecheck e `build:core` verdes.

## 1.0.32 — Renomear atualizando as menções (2026-12-28)

### Adicionado

- **Renomear card atualizando as menções** (ideia da análise de concorrentes do X, escolhida pelo laderic): editar o título do card — no editor ou no "Editar aqui" — e sair do campo mostra a **prévia com quantos lugares mudam** (menções **@** e o nome escrito como texto em **cards, capítulos e Wiki**) e só troca depois da **confirmação**; cancelar volta o título. O **nome antigo fica como apelido**, para a busca e o @ continuarem achando — a menos que outro card já tenha esse nome/apelido: aí o nome escrito como texto comum é ambíguo e **fica como está** (só as menções ligadas por id mudam), com aviso na prévia. O aviso depois de renomear traz **Desfazer**, que volta título, apelidos e cada texto ao que era. Frase inteira, caixa ignorada e acento respeitado. No modo jogador os canais são recusados. Tutorial atualizado no passo de menções.

### Testes

- Núcleo com testes novos em `v132.test.ts` (frase inteira/caixa/acento/@, prévia sem mudar nada, propagação card+capítulo+Wiki, apelido guardado, desfazer completo, ambiguidade só menção, canais recusados no jogador, diálogo nos dois editores, textos pt/en, tutorial e versão), typecheck e `build:core` verdes.

## 1.0.31 — Títulos de verdade H1, H2, H3 (2026-12-28)

### Adicionado

- **Títulos de verdade no texto** (o laderic quis os dois: tamanho por trecho e títulos): com o cursor na linha do **card** ou do **capítulo** — ou com várias linhas selecionadas — os botões **Título — Parágrafo, H1, H2, H3** deixam a linha com **cara de título enquanto escreve** (maior e em negrito, o resto do texto como estava), e **um Ctrl+Z desfaz**. O título aparece igual na **Wiki**, na leitura do **modo jogador** e no **livro (PDF diagramado, PDF simples e EPUB, como h2/h3/h4)**; no Markdown já era o `#` de sempre. A marca é o `# ` no começo da linha: **save e texto antigos abrem igual**, `#tag` continua sendo tag e o prefixo não conta como palavra. Convive com o tamanho por trecho (1.0.30) e com o Aa de tela inteira. Tutorial atualizado no passo dos cards.

### Testes

- Núcleo **1079/1079** (128 arquivos; 12 novos em `v131.test.ts`: H1/H2/H3 na linha do cursor, troca de nível sem duplicar, Parágrafo tirando, várias linhas, linha vazia, `#tag` não sendo título, contagem sem prefixo, diagramação em negrito maior e EPUB h2/h3/h4 sem o `#`, botões na barra e `data-heading` no editor/leitura, textos pt/en, tutorial e versão), typecheck e `build:core` verdes. Sonda no app empacotado aplicando título com o cursor na linha e conferindo o resto intacto.

## 1.0.30 — Tamanho de letra por trecho (2026-12-28)

### Adicionado

- **Tamanho de letra por trecho selecionado** (pedido do laderic testando o Aa: "so aumenta o texto todo e n amenta so uma parte e deixar a outras como estavam"): selecione um pedaço do texto do **card** ou do **capítulo** e use os botões **Trecho — Pequeno, Normal, Grande, Maior** — só aquele pedaço muda de tamanho, o resto fica como estava, e **um Ctrl+Z desfaz** a aplicação. O trecho aparece maior/menor **enquanto escreve**, na **Wiki**, na leitura do modo jogador e no **livro (PDF diagramado, PDF simples e EPUB)**; no Markdown exportado vira `<small>`/`<span>`. A marca mora no próprio texto (`{+grande+}`, `{-pequeno-}`), como o segredo `||…||`: **save e texto antigos abrem igual**, sem tabela nova, e o marcador não conta como palavra nem aparece em resumo. O **Aa de tela inteira continua** valendo junto. Tutorial atualizado no passo dos cards.

### Alterado

- **O editor de texto virou contenteditable** (antes: textarea transparente sobre fundo pintado): com trecho maior a linha cresce, e no textarea o cursor desalinharia do texto. Menção azul, tag laranja, ligação automática, cartãozinho no hover, clique na menção, sugestão do @/#, procurar e substituir, marcar segredo e corretor continuam iguais; o **desfazer/refazer agora é do próprio editor** (digitar seguido é um passo só; formatar, substituir e marcar segredo são um passo cada).

### Testes

- Núcleo **1067/1067** (127 arquivos; 18 novos em `v130.test.ts`: aplicar/trocar/tirar tamanho sem aninhar, várias linhas, bordas, marcador sem fechamento como texto comum, contagem sem marcador, diagramação e EPUB com o tamanho e sem marcadores, editor rico e barra nas duas telas, leitura sem marcadores, textos pt/en, tutorial e versão), typecheck e `build:core` verdes. Sonda no app empacotado com seleção real aplicando tamanho e conferindo o resto intacto.

## 1.0.29 — Prateleira "Seus livros" na home (2026-12-28)

### Adicionado

- **Prateleira "Seus livros" na home do mundo** (pedido do laderic com print de referência): as **lombadas dos livros do mundo lado a lado**, com o título na vertical, a **cor e a arte da capa** quando houver (sem cor escolhida, cada livro ganha uma cor de couro estável) e a **grossura pela contagem de palavras**. Clicar numa lombada **abre o livro** na Escrita; o **"+" tracejado** cria um livro novo direto dali e já abre ele. Embaixo, a faixa **"Continuar [livro] · [capítulo]"** com a **contagem de palavras do livro** volta direto ao capítulo onde você parou. Sem livro nenhum, a prateleira mostra só o "+" e um convite curto. No **modo jogador** não há "+" nem criar livro, e a faixa de continuar só aparece se o capítulo estiver visível para o jogador — segredo não vaza nem pelo nome. Tutorial atualizado nos passos dos mundos e de escrever.

### Testes

- Núcleo **1049/1049** (126 arquivos; 8 novos), com testes novos em `v129.test.ts` (palavras do livro somando capítulos, grossura da lombada presa nos limites, faixa de continuar resolvendo só capítulo presente nas listas filtradas — secreto/apagado/card/mapa não aparecem —, cor da lombada da capa ou da paleta estável, prateleira na home com jogador sem criar, textos pt/en, tutorial e versão), typecheck e `build:core` verdes. Sonda no app empacotado criando livro pelo "+", abrindo pela lombada e continuando pelo atalho.

## 1.0.28 — Sons de ambiente em camadas na Mesa (2026-12-28)

### Adicionado

- **Sons de ambiente em camadas na Tela do mestre** (ideia vinda da análise do Cythera): **🌧 Chuva, 🍃 Vento, 🌲 Floresta, 🍺 Taverna, 🔥 Fogueira e 🏞 Rio** misturados com **volume por camada** — chuva com fogueira, taverna com vento — mais **efeitos pontuais**: ⛈ trovão, 🚪 porta, ⚔ espada, 🔔 sino e 🐉 rugido. Os sons são **gerados no próprio app** (como o som dos dados): nada é baixado de servidor e não há licença de terceiros. O interruptor **liga/desliga rápido** sem perder a mistura, que **fica guardada** e volta como estava; sair da Mesa não para o som. Tutorial atualizado no passo da Mesa.

### Testes

- Núcleo **1041/1041** (125 arquivos; 32 novos nesta leva em `v124`–`v128.test.ts`), com testes novos em `v128.test.ts` (camadas/efeitos combinados, mistura gravada e lida com volume preso em 0–100, lixo virando silêncio, painel na Tela do mestre, motor gerado sem arquivo nem rede, textos pt/en, tutorial e versão), typecheck e `build:core` verdes. Sonda no app empacotado provando cada função nova desta leva (1.0.24–1.0.28).

## 1.0.27 — Continuar de onde parou (2026-12-28)

### Adicionado

- **"Continuar de onde parou" na home do mundo** (ideia vinda da análise do Cythera): um bloco no topo da home mostra o **último card, capítulo ou mapa aberto** naquele mundo, com nome e quando foi (agora há pouco, hoje, ontem ou a data) — um clique volta direto para ele, no capítulo certo do livro certo. O registro é um por mundo e fica guardado ao fechar e abrir; se o item foi apagado, o bloco some sozinho. Tutorial atualizado no passo dos mundos.

### Testes

- Núcleo com testes novos em `v127.test.ts` (registro por mundo sem misturar, lixo/formato antigo virando vazio, baldes do quando, banner na home, anotação ao abrir card/capítulo/mapa, textos pt/en, tutorial e versão), typecheck e `build:core` verdes. Sonda no app empacotado provando cada função nova desta leva (1.0.24–1.0.28).

## 1.0.26 — Tamanho de letra por tela (2026-12-28)

### Adicionado

- **Tamanho de letra por tela** (ideia vinda da análise do Cythera): o botão **Aa** no texto do **card**, do **capítulo** e da **Wiki** aumenta e diminui a letra **só daquela tela** (12–28), e a escolha fica guardada ao fechar e abrir. O **pontinho no Aa** mostra qual tela tem ajuste próprio; clicar no número volta ao tamanho padrão da tela. O fundo pintado do editor (menção azul, tag laranja) acompanha o tamanho, sem desalinhar. Tutorial atualizado no passo dos cards.

### Testes

- Núcleo com testes novos em `v126.test.ts` (padrões de cada tela, limites, chave guardada por tela, pontinho de ajuste próprio, botão Aa nas três telas, fundo pintado acompanhando, textos pt/en, tutorial e versão), typecheck e `build:core` verdes. Sonda no app empacotado provando cada função nova desta leva (1.0.24–1.0.28).

## 1.0.25 — Lixeira de verdade (2026-12-28)

### Adicionado

- **Lixeira do mundo** (ideia vinda da análise do Cythera): **card, pasta e mapa apagados não somem mais** — vão para a lixeira daquele mundo, em **Configurações → Dados e backup**, com **Restaurar** (volta com links, pins, versões, subpastas e cards na pasta, com os mesmos ids), **Apagar de vez** e **Esvaziar a lixeira** com confirmação. O Desfazer do aviso de card apagado continua igual. A lixeira viaja no save do mundo e no backup, mas é **só do mestre**: no modo jogador ela nem aparece e a cópia do jogador não a leva — nem o nome de um segredo apagado vaza. Save e banco antigos abrem igual (a tabela nova nasce vazia). Tutorial atualizado no passo das Configurações.

### Testes

- Núcleo com testes novos em `v125.test.ts` (card apaga/lista/restaura com links, pasta volta com subpasta e cards dentro, mapa volta com pin, esvaziar, canais recusados no modo jogador, cópia do jogador sem lixeira e save normal com, banco antigo sem a tabela, painel/textos/tutorial/versão), typecheck e `build:core` verdes. Sonda no app empacotado provando cada função nova desta leva (1.0.24–1.0.28).

## 1.0.24 — Procurar e substituir (2026-12-28)

### Adicionado

- **Procurar e substituir no texto do card e do capítulo** (ideia vinda da análise do Cythera): botão **🔎 Procurar e substituir** (ou **Ctrl+F** dentro do texto) abre a barra com procurar, **Anterior/Próximo** com contagem de ocorrências, **Substituir** uma, **Substituir todos**, **Diferenciar maiúsculas** e a **trava Só no trecho selecionado** — ligada, procurar e substituir só enxergam dentro do pedaço selecionado, então um "substituir todos" nunca mexe no texto inteiro sem querer. A troca entra como edição nativa do texto: o autosave salva igual e **um Ctrl+Z desfaz** a troca inteira. Tutorial atualizado no passo das menções.

### Testes

- Núcleo com testes novos em `v124.test.ts` (ocorrências com/sem maiúsculas, trava de trecho sem vazar pelas bordas, próximo/anterior dando a volta, substituir todos contando e sem tocar fora da trava, barra nas duas telas com edição nativa, textos pt/en, tutorial e versão), typecheck e `build:core` verdes. Sonda no app empacotado provando cada função nova desta leva (1.0.24–1.0.28).

## 1.0.23 — Pincéis de floresta e montanha (2026-12-28)

### Adicionado

- **Pincéis de Floresta e Montanha no mapa desenhado**: na barra lateral de Mapas, escolha **Floresta** ou **Montanha** e arraste no mapa — os carimbos de pergaminho que o app já tem se espalham ao longo do caminho variando desenho, tamanho, posição, rotação leve e espelho, para a mata e a cordilheira não virarem fileira de carimbo repetido. **Tamanho do pincel** e **Densidade** ajustáveis, com anel de prévia seguindo o mouse; arrasto rápido não deixa buraco e fora do mapa não espalha. Um **Ctrl+Z desfaz a passada inteira**, igual ao pincel de terreno. O que foi espalhado continua sendo carimbo normal: selecionar, mover, apagar e exportar PNG como sempre, sem formato novo — save e mapa antigos abrem igual. No modo jogador o pincel não aparece (só leitura). Tutorial atualizado no passo dos carimbos.

### Testes

- Núcleo **1009/1009** (11 novos em `v123.test.ts`: desenhos existentes sem lugar especial, variação de desenho/tamanho/rotação sem empilhar no mesmo centro, borda sem nascer fora nem grudado nela, densidade e tamanho do pincel mudando o resultado, centros intermediários no arrasto rápido, botão do meio continuando a mover, painel/passada única no Ctrl+Z/modo jogador sem pincel, carimbo espalhado gravando/movendo/apagando como normal, textos pt/en e tutorial, versão), typecheck e `build:core` verdes. Sonda no app empacotado (tema escuro) com arrasto real pintando floresta e montanha, desfazendo a passada e conferindo o resultado.

## 1.0.22 — Modo jogador blindado contra esquecimento (2026-12-28)

### Alterado

- **Fase 5 da otimização, item 35**: todos os **243 canais** entre a tela e o processo principal agora têm uma classificação explícita no núcleo (`PLAYER_CHANNEL_CLASS` em `ipc.ts`): **65 de leitura filtrada** (o segredo é filtrado na origem antes de responder), **148 recusados no modo jogador** (escrita e a Mesa do mestre) e **30 permitidos no jogador** (rolar dado e tabela, medir com a régua, ligar/desligar o modo, Rádio, configurações e atualização). A trava é **fail-closed**: no modo jogador, canal sem classificação é recusado — e canal novo sem classificar quebra a compilação, então função nova nunca vaza segredo por esquecimento. A lista antiga de canais recusados que morava no processo principal foi apagada; vale uma classificação só, e os canais de atualização (que eram registrados por fora) passaram pela mesma trava. **Nada muda para quem usa**: o jogador continua rolando dado e tabela, medindo e lendo sem segredo; escrita continua recusada; desligar volta tudo. Três furos achados na auditoria foram fechados do lado seguro: rolar numa tabela devolvia o item sorteado cru (trecho secreto do item aparecia na tela — agora sai limpo, igual à lista de tabelas), reconstruir o índice de busca escrevia no banco com o modo ligado (agora recusado) e a lista de mundos mostrava trecho secreto do nome de outro mundo (agora sai limpa com o modo ligado). Mesmo save, mesma tela, nenhum texto novo.

### Testes

- Núcleo **998/998** (9 novos em `v122.test.ts`: exaustividade da classificação — canal novo sem classe quebra o teste —, contagem por classe, canal fictício sem classificação recusado no modo jogador, o que o jogador podia fazer continua podendo e escrita/Mesa/autosave continuam recusados, trava única no processo principal e no atualizador, segredo fora de lista/card/busca/cópia do jogador, rolagem de tabela limpa e dado rolando), typecheck e `build:core` verdes. Sonda no app empacotado (tema escuro) com cliques reais: ligar o modo jogador, segredo some da tela e da busca, tentar escrever não tem efeito, dado ainda rola e desligar volta tudo.

## 1.0.21 — Um motor de conta só (2026-12-28)

### Alterado

- **Fase 5 da otimização, item 34**: a calculadora da planilha (`=SOMA(A1:A3)`) e a do campo calculado da ficha (`10 + Destreza`, `[Bônus de ataque]`) eram dois motores separados e viraram **um motor só** (`services/calcEngine.ts`): um tokenizador, uma precedência e um avaliador, com as duas sintaxes como dialetos. `formula.ts` e `sheetCalc.ts` ficaram adaptadores finos (o `=` e a grade com referência circular de um lado; achar o campo pelo nome e o valor de cada tipo de campo do outro). **Nada muda para quem usa**: toda conta já escrita dá o mesmo resultado nas duas sintaxes — valores, precedência, funções, referências e intervalos, nomes com colchetes, célula vazia em branco, campo vazio/texto e os erros explicados em português (e inglês onde já existia), com os mesmos códigos de antes. Mesmo save, mesma tela, nenhum texto novo.

### Testes

- Núcleo **989/989** (14 novos em `v121.test.ts` capturando o comportamento das duas sintaxes como era antes da junção — rodados contra o código antigo primeiro — e provando idêntico depois, incluindo divisão por zero, ciclo, erro duplo e a mesma conta nas duas sintaxes), typecheck e `build:core` verdes. Sonda no app empacotado (tema escuro) com cliques reais: planilha com fórmula calculando e ficha com campo calculado calculando.

## 1.0.20 — Telas gigantes quebradas em partes menores (2026-12-28)

### Alterado

- **Fase 5 da otimização, item 33**: as telas maiores do app foram quebradas em arquivos menores, só organização interna — **nada muda para quem usa**: mesmos botões, mesmos textos, mesmo comportamento, mesmo save. **Mapas** (era o maior arquivo, 3630 linhas) virou a tela mais as partes em `components/maps/`: tipos partilhados, traço de caminho, seções da barra lateral (carimbos, terreno e caminhos), painel de escala/régua, e os manipuladores de escala/régua, edição de zona, pins/carimbos e exportação PNG em arquivos próprios — a tela em si ficou com 2545 linhas. **Fichas de personagem** (1534 linhas) virou a tela mais as partes em `components/sheets/`: inputs dos campos, editor da ficha simples, painel do PDF e impressão — a tela em si ficou com 464 linhas. Quadro (2118), Livro (1893) e Linha do tempo (1488) ficaram para uma próxima fatia: são um componente único muito entrelaçado, e quebrar sem risco pede uma passagem própria para cada um.

### Testes

- Núcleo **975/975** (4 novos em `v120.test.ts` provando a estrutura nova, a redução das telas, a superfície de Mapas preservada nas partes e a versão), typecheck e `build:core` verdes. Sonda no app empacotado (tema escuro) clicando em Mapas: pin, zona, terreno, carimbo e régua.

## 1.0.19 — Registro único das tabelas (2026-12-28)

### Alterado

- **Fase 4 da otimização, item 22**: as listas de tabelas que cada caminho escrevia à mão — backup completo, save de um mundo, tabelas opcionais de save antigo, ordem de importação, tabelas só do mestre na cópia do jogador e os ensures antes de importar/restaurar — agora são **geradas de um registro único** (`db/tableRegistry.ts`), onde cada tabela declara como entra no save do mundo, se save antigo pode não tê-la, o que acontece com ela na cópia do jogador e a posição na importação. Tabela nova no futuro entra num lugar só, em vez de precisar lembrar de todas as listas. **Nada muda para quem usa**: mesmo save, mesma cópia do jogador, mesmo backup.

### Testes

- Núcleo **971/971** (7 novos em `v119.test.ts` provando a equivalência: listas geradas idênticas às antigas na mesma ordem, save do mundo importado de volta reproduzindo todas as tabelas linha a linha, cópia do jogador sem segredo/Mesa/histórico, banco antigo sem as tabelas novas lendo vazio e importando com as tabelas recriadas, manifesto antigo sem opcional válido e sem obrigatória recusado), typecheck e `build:core` verdes. Sonda no app empacotado exportando/importando mundo e cópia do jogador.

## 1.0.18 — Lista leve de cards, texto só ao abrir (2026-12-28)

### Alterado

- **Fase 4 da otimização, item 19**: abrir o mundo não carrega mais o texto inteiro de todos os cards para a tela. Lista, galeria, tabela, colunas, home, busca, menções, backlinks e grafo recebem o **resumo leve** do card (título, tipo, pasta, capa, propriedades, apelidos, status, trecho inicial e tags); o texto completo só vem quando o card abre no editor, quando a página da Wiki mostra ou no "Editar aqui" do cartãozinho da menção. A busca da Wiki continua achando palavra do texto inteiro, pelo índice de busca. Modo jogador igual: card secreto fora, trecho secreto fora do resumo e da busca, tag de segredo não vaza.

### Testes

- Núcleo **964/964** (7 novos em `v118.test.ts`), typecheck e `build:core` verdes. Medido com 3.000 cards de texto grande: a lista que vai para a tela caiu de 23,24 MB para 1,41 MB (−94%) e o tempo de montar a lista caiu de ~300 ms para ~150 ms. Sonda no app empacotado abrindo card da lista, editando, Wiki e modo jogador.

## 1.0.17 — Miniaturas e listas que só desenham o visível (2026-12-28)

### Alterado

- **Fase 4 da otimização, item 18**: grade e lista não carregam mais a imagem cheia para mostrar pequena — a biblioteca de mídia, a galeria e a tabela de cards, os documentos e as fotinhas de card (lista, seletor, menção, família, linha do tempo, quadro, símbolos) pedem a **miniatura**, gerada uma vez e guardada em cache fora da pasta de mídia (não entra em backup nem save; GIF, vídeo, PDF e imagem já pequena voltam como estão). E as listas grandes **só desenham o que está na tela**: Lista de cards (com a árvore de pastas), grade de mídia, documentos em lista e grade, galeria e tabela de cards — a tabela e a galeria perderam o botão de mostrar mais, porque rolar já mostra tudo. Tags e colunas do quadro pulam o desenho do que está fora da tela sem sair do lugar.

### Testes

- Núcleo **957/957** (6 novos em `v117.test.ts`), typecheck e `build:core` verdes. Medido no app empacotado com 3.000 cards: a Lista desenhava os 3.000 cartões de uma vez (30.187 nós na página) e passou a desenhar só os visíveis (379 nós). Sonda com cliques reais rolando a lista até o fim, abrindo card, trocando para galeria/tabela e conferindo a miniatura gerada em cache.

## 1.0.16 — Abrir sem esperar o backup (2026-12-28)

### Alterado

- **Fase 4 da otimização, item 17**: a janela abre primeiro e o backup automático roda depois, sem segurar a abertura do app. A mídia do backup só copia o que falta — arquivo igual ao do backup anterior é reaproveitado sem copiar os bytes de novo (apagar o backup antigo ou a mídia do app não apaga o arquivo no backup novo). A pasta de backups ganhou teto de tamanho (2 GB, além do máximo de 7): os mais antigos saem até caber, e o mais recente fica sempre, restaurável como antes. Backup que falha no meio não fica na pasta fingindo ser válido, e backups simultâneos (abertura, fechamento, manual) rodam um de cada vez.

### Testes

- Núcleo **951/951** (6 novos em `v116.test.ts`), typecheck e `build:core` verdes. Medido com 1.500 arquivos de mídia (96 MB): o segundo backup, sem mudança nenhuma, caiu de 590 ms copiando tudo para 200 ms reaproveitando tudo, com zero bytes copiados. Sonda no app empacotado abrindo com mundo grande e conferindo o backup criado depois da janela.

## 1.0.15 — Fechar da família e capítulo sem + Ligar card (2026-12-28)

### Corrigido

- **O botão Fechar do seletor de Pai, Mãe e Cônjuge não fechava** (uso real do laderic): o modal do seletor de card morava dentro do `<label>` do campo, e qualquer clique nele — Fechar, fundo escuro, até escolher o card — era repassado ao botão do campo e reabria o seletor na hora; só o Esc fechava. O modal agora abre fora do label (portal), e fechar pelo botão, clicando fora ou com Esc funciona em todo lugar que usa o seletor (família, evento, ficha, língua, mapa, missão).

### Alterado

- **O capítulo do livro não tem mais o botão + Ligar card** (pedido do laderic): a tela de escrita já tem o painel da direita com os cards para ligar, então o botão era repetição. No card ele continua, e criar card novo pela sugestão do `@` continua nos dois lugares.

### Testes

- Núcleo **945/945** (4 novos em `v115.test.ts`), typecheck e `build:core` verdes. Sonda no app empacotado com cliques reais: o bug foi reproduzido na 1.0.14 (Fechar e clique fora não fechavam) e, na 1.0.15, Pai fecha pelo botão, Mãe pelo Esc, Cônjuge pelo clique fora, escolher o Pai fecha e mostra o nome; capítulo sem + Ligar card, painel da direita presente e criar pelo `@` funcionando.

## 1.0.14 — Gesto escondido ganha botão visível (2026-12-28)

### Alterado

- **Fase 3 da otimização, item 25**: os gestos que só quem decorava conhecia ganharam botão visível equivalente, sem tirar o gesto de quem já usa. Nas **Colunas** dos Cards, cada cartão tem **Mover para…** — muda de coluna sem arrastar. Nos **Mapas**, o botão **Selecionar vários carimbos** soma e tira carimbos da seleção clicando, sem precisar do Shift (apagar juntos e desfazer já tinham botão). No **Quadro**, o menu do item ganhou **Aumentar tamanho** e **Diminuir tamanho**, sem arrastar a borda. O resto da auditoria já tinha botão: zoom de mapa/quadro/grafo/linha do tempo, abrir card do grafo e do quadro, editar texto e trocar foto do item, apagar zona e carimbo, busca do Atlas e modo foco da escrita.

### Testes

- Núcleo **941/941** (5 novos em `v114.test.ts`), typecheck e `build:core` verdes. Sonda no app empacotado movendo card pelo Mover para….

## 1.0.13 — Ligar card sem decorar o @ (2026-12-28)

### Alterado

- **Fase 3 da otimização, item 24**: ligar um card não depende mais de decorar o `@`. No card, o botão virou **+ Ligar card**; no capítulo do livro, o mesmo **+ Ligar card** fica visível no topo e abre o seletor de sempre (busca, foto e tipo), inserindo a menção no cursor. E quem digita `@` ganha o caminho de volta: se o nome ainda não existe, a sugestão oferece **+ Criar card “nome” e ligar** — cria o card e já deixa a menção pronta, sem sair do texto e sem duplicar card que já existe pelo título ou apelido.

### Testes

- Núcleo **936/936** (5 novos em `v113.test.ts`), typecheck e `build:core` verdes. Sonda no app empacotado criando card pelo @ e ligando pelo botão.

## 1.0.12 — Trilhas curtas e Novidades desta versão (2026-12-28)

### Alterado

- **Fase 3 da otimização, item 13**: em Configurações → Sobre e novidades, o tutorial de 32 passos ganhou **trilhas curtas por assunto** — Começar, Cards e Tags, Mapas e tempo, Livros e Wiki, Mesa de RPG, Arquivos e backup, Foco e Configurações — para rever só o que você quer, sem refazer o passeio inteiro (que continua lá, no botão Ver tutorial inteiro). Logo acima fica **Novidades desta versão**, só o que mudou na versão instalada, com o histórico completo abaixo. Quem já fez o tutorial continua sem ser interrompido: ele só abre sozinho na primeira abertura de quem nunca viu.

### Testes

- Núcleo **931/931** (5 novos em `v112.test.ts`), typecheck e `build:core` verdes. Sonda no app empacotado abrindo Sobre e novidades e uma trilha curta.

## 1.0.11 — Uma busca só para o Atlas inteiro (2026-12-28)

### Alterado

- **Fase 3 da otimização, item 12**: o Ctrl+K virou a **busca única do Atlas**, com botão visível **Buscar no Atlas…** no topo. Ela acha card (pelo texto inteiro), tela, tag, livro, evento, mapa, documento, mundo e ação, com **escopo escolhível** nas caixinhas (Tudo, Cards, Telas, Tags, Livros, Eventos, Mapas, Arquivos, Mundos, Ações) e **resultados agrupados**, cada um com a ação dele — abrir o card, ir para a tela, abrir o mapa. Antes ela só achava card/mundo/ação e mostrava as ações mesmo quando não casavam com o que foi digitado. As buscas dentro de cada tela continuam, mas agora dizem o escopo no próprio campo: “Buscar só nos cards…”, “Buscar só na Wiki…”, “Buscar só nos documentos…”. No modo jogador, tudo vem das leituras já filtradas na origem.

### Testes

- Núcleo **926/926** (5 novos em `v111.test.ts`), typecheck e `build:core` verdes. Sonda no app empacotado abrindo a busca pelo botão, filtrando por escopo e abrindo resultado.

## 1.0.10 — Busca e filtros não se perdem entre visões (2026-12-28)

### Alterado

- **Fase 3 da otimização, item 10**: a busca e os filtros dos Cards viraram **um estado só para as cinco visões** (Lista, Tabela, Colunas, Galeria e Tags). Antes a Lista tinha a busca dela e Tabela/Colunas/Galeria tinham outra, que sumia ao trocar de aba. Agora filtrar por tipo, pasta, tag ou status — ou buscar um nome — vale em todas: trocar de visão mantém tudo, a busca de texto inteiro da Lista acompanha, a visão Tags filtra as tags pela mesma busca, e o botão **Limpar filtros** volta tudo ao normal de qualquer visão. O filtro de pasta, que só existia na Lista, entrou também nas outras visões.

### Testes

- Núcleo **921/921** (5 novos em `v110.test.ts`), typecheck e `build:core` verdes. Sonda no app empacotado filtrando e trocando de visão sem perder.

## 1.0.9 — Escolher card sempre do mesmo jeito (2026-12-28)

### Alterado

- **Fase 3 da otimização, item 9**: escolher card agora é **um seletor só** no app inteiro — busca por nome ou apelido e cada linha com foto (capa ou imagem base do tipo), nome e tipo. Saíram as listas de texto puro sem busca do campo de referência do card (Pai/Mãe/Cônjuge e afins), zona do mapa (criar e editar), evento da linha do tempo, missão, ficha vinculada e troca de card de língua; e as listas próprias do pin do mapa, bloco de link da Wiki, combatente da Mesa, menção/inventário do editor e cópia de ficha. A lateral do quadro (clicar e arrastar) e o painel de escrita reusam a mesma linha com foto e tipo. Valor vazio, salvar ao escolher na zona, dois passos na missão e o cadeado de secreto na Wiki continuam como eram; modo jogador sem porta nova.

### Testes

- Núcleo **916/916** (5 novos em `v109.test.ts`), typecheck e `build:core` verdes. Sonda no app empacotado escolhendo card pelo seletor novo.

## 1.0.8 — Imagem sempre pela mesma grade (2026-12-28)

### Alterado

- **Fase 3 da otimização, item 8**: escolher imagem agora é **sempre o mesmo seletor** — o modal grande com a grade de miniaturas da biblioteca, busca, filtro, pastas, enviar imagem nova e importar por link. Livro (capa, contracapa e imagem de capítulo), bloco de imagem da Wiki, fundo de mapa novo e foto do quadro saíram das grades próprias e entraram no seletor que já servia capa de card, banner do mundo e capa de evento. Onde só imagem parada serve, vídeo/PDF/documento nem aparecem (antes o fundo de mapa podia oferecer PDF e o quadro ignorava o clique em vídeo/PDF em silêncio). O símbolo da língua usa o mesmo filtro dentro do editor dele.

### Testes

- Núcleo **911/911** (5 novos em `v108.test.ts`), typecheck e `build:core` verdes. Sonda no app empacotado abrindo o seletor no livro, na Wiki, no mapa e no quadro.

## 1.0.7 — Botão "+ Tag" e tutorial sem loop (2026-12-27)

### Adicionado

- **Botão "+ Tag" na visão Tags dos Cards** (pedido do laderic no uso real: "na parte de tags tem que ter o +tags para fazer novas"): no topo da visão, no mesmo estilo do "+ Card" e valendo na Grade e na Lista. A caixinha do app pede nome e descrição opcional; a tag nova **nasce sozinha, sem card nenhum**, já aparece na grade/lista com 0 cards e fica pronta para usar num card (a sugestão do editor a conhece). Nome repetido — na lista ou usado num card, com ou sem `#` — avisa na caixinha em vez de duplicar. No modo jogador o botão não aparece, o main recusa a criação e tag sozinha não vaza para a tela compartilhada nem para a cópia do jogador. Save e banco antigos intactos (a tag mora na tabela `tags` de sempre, que já viaja no backup/exportação).

### Corrigido

- **Tutorial guiado em loop** (visto pelo laderic testando: avançava até Mundos e voltava ao início, sem conseguir passar): o efeito que reinicia o tutorial ao abrir dependia da função de abrir seção, que o App recriava a cada renderização — trocar de seção no passo de Mundos reiniciava o passeio. Agora só a abertura reinicia o passo e a função tem identidade estável; os 32 passos apontam para as telas novas da Fase 2 (sub-abas e Tags dentro de Cards).

### Testes

- Núcleo **906/906** (7 novos em `v107.test.ts`: tag sozinha com 0 cards e uso depois, repetido avisando, modo jogador sem vazar, banco sem a tabela, botão/caixinha/jogador, tutorial sem loop com alvos existentes, versão), typecheck e `build:core` verdes. Sonda no app empacotado criando tag na Grade e na Lista, usando num card, e clicando o tutorial do primeiro ao último passo sem loop.

## 1.0.6 — Tags dentro dos Cards (2026-12-27)

### Alterado

- **Fase 2 da otimização, item 5**: Tags saiu da barra lateral e virou a quinta visão dos Cards — **Lista | Tabela | Colunas | Galeria | Tags** (14 → 13 ícones na barra; a **Wiki continua separada**, como o laderic decidiu). **Ver cards** filtra a Lista sem sair da seção, clicar numa tag em qualquer lugar abre os Cards já na visão Tags, e a escolha de visão continua lembrada. Atalho antigo e tutorial apontam para o lugar novo.

### Testes

- Núcleo **899/899** (5 novos em `v106.test.ts` (barra sem Tags e Wiki separada, quinta visão lembrada, Ver cards sem sair, atalho/tutorial, versão), typecheck e `build:core` verdes. Sonda no app empacotado abrindo Tags nos Cards e usando Ver cards.

## 1.0.5 — Arquivos: Mídia e Documentos juntos (2026-12-27)

### Alterado

- **Fase 2 da otimização, item 4**: Biblioteca de mídia e Documentos viraram a seção **Arquivos**, com sub-abas **Mídia | Documentos** — um ícone a menos na barra lateral (15 → 14), **sem juntar os dados**: cada sub-aba é a tela de sempre, com as regras dela. Atalhos antigos (inclusive a meta diária de mídia) e o tutorial abrem direto na sub-aba certa.

### Testes

- Núcleo **894/894** (5 novos em `v105.test.ts` (barra com Arquivos, sub-abas, jogador só leitura, atalhos/tutorial, versão), typecheck e `build:core` verdes. Sonda no app empacotado clicando nas duas sub-abas.

## 1.0.4 — Retrato do mundo: Estatísticas e Revisão juntas (2026-12-27)

### Alterado

- **Fase 2 da otimização, item 3**: Estatísticas e Revisão viraram a seção **Retrato do mundo**, com sub-abas **Visão geral | Contradições | Família** — um ícone a menos na barra lateral (16 → 15). Atalhos antigos e o tutorial abrem direto na sub-aba certa; no modo jogador continua tudo filtrado e só leitura.

### Testes

- Núcleo **889/889** (5 novos em `v104.test.ts` (barra com Retrato, sub-abas, Revisão controlada sem cabeçalho duplicado, atalhos/tutorial, versão), typecheck e `build:core` verdes. Sonda no app empacotado clicando nas três sub-abas.

## 1.0.3 — Foco: Pomodoro, Metas e Rádio juntos (2026-12-27)

### Alterado

- **Fase 2 da otimização, item 2**: Pomodoro, Metas diárias e Rádio viraram a seção **Foco**, com sub-abas — dois ícones a menos na barra lateral (18 → 16). O **mini Pomodoro e a barrinha do Rádio continuam fixos no topo**, como sempre; clicar neles abre a sub-aba certa. Atalhos antigos e o tutorial também.

### Testes

- Núcleo **884/884** (5 novos em `v103.test.ts` (barra com Foco, sub-abas, topo intacto, atalhos/tutorial, versão), typecheck e `build:core` verdes. Sonda no app empacotado clicando nas três sub-abas.

## 1.0.2 — Configurações numa seção só (2026-12-27)

### Alterado

- **Fase 2 da otimização, item 1**: Configurações, Sobre e Importar/Exportar viraram uma seção só, com sub-abas **Geral | Dados e backup | Sobre e novidades** — dois ícones a menos na barra lateral (20 → 18). Atalhos antigos e o tutorial abrem direto na sub-aba certa.
- **Novidades e tutorial sem duplicação**: antes estavam em Configurações e em Sobre; agora moram só em **Sobre e novidades**.
- **Nome claro**: **Backup completo** guarda todos os mundos de uma vez; **Exportar mundo (.zip)** é um mundo só; **Restaurar backup ou importar mundo** traz de volta.

### Testes

- Núcleo **879/879** (6 novos em `v102.test.ts` (barra sem Sobre/Importar, sub-abas, Novidades/tutorial num lugar só, atalhos antigos, nomes Backup × Exportar mundo pt/en, versão), typecheck e `build:core` verdes. Sonda no app empacotado clicando nas três sub-abas.

## 1.0.1 — Criar card em todas as visões (2026-12-27)

### Corrigido

- **Botão "+ Card" em todas as visões dos Cards**: ele só existia dentro da Lista — na Tabela, nas Colunas e na Galeria não dava para criar card. Agora o botão fica no topo da seção Cards, ao lado das abas Lista | Tabela | Colunas | Galeria, no mesmo lugar nas quatro visões: clicar abre a grade de tipos, escolher cria o card e abre o editor, como sempre. Na Lista o botão não se repete; em Mundos, com um card aberto, a lista continua com o botão dela. No modo jogador continua sem criar. Tags e Documentos foram conferidos e já estavam certos: a ação principal aparece nas duas visões dos dois.

### Testes

- Núcleo **873/873** (6 novos em `v101.test.ts`: botão no topo da seção fora do corpo das visões, grade de tipos + criar + abrir editor, modo jogador sem botão, Lista sem repetir dentro da seção e com botão fora dela, Tags/Documentos com ação nas duas visões, tutorial pt/en, versão), typecheck e `build:core` verdes. Sonda no app empacotado **23/23**: clicando em criar card nas quatro visões (botão único, grade de tipos, card criado e editor aberto em cada uma) e modo jogador sem botão nas quatro.

## 1.0.0 — Atlas 1.0: foco só no PC (2026-12-27)

### Alterado

- **O Atlas virou 1.0.** O app de celular saiu do projeto (0.6.59) — o projeto ficou grande demais para um celular — e o foco agora é só o computador (Windows e Linux). Com a virada, a versão saiu da linha `0.6.x` para **1.0.0**: é o mesmo Atlas completo de sempre, com o nome que ele já merecia. Quem está numa versão antiga recebe a 1.0.0 pela atualização dentro do app, como qualquer versão nova — mundos, cards, mapas, Mesa, fichas, backup e save `.zip` continuam iguais, e mundo exportado pelo antigo app de celular continua importando normalmente.
- Junto vem a **Fase 1 da otimização** (0.6.60–0.6.66): barra lateral com nomes e ícones claros e banner só na home, caixinhas do app num jeito só, digitar sem reconstruir o índice do mundo todo, abertura e home lendo os cards uma vez só, banco com índices, apagar imagem em uso bloqueado e save sem surpresa ao restaurar/exportar.

### Testes

- Núcleo com testes novos em `v100.test.ts` (versão raiz 1.0.0, 1.0.0 mais nova que 0.6.58 na comparação do atualizador, workflow aceitando tag `v1.*`, entrada no CHANGELOG e versão no README), typecheck e `build:core` verdes. Sonda no app empacotado abrindo o app e conferindo 1.0.0 na tela Sobre.

## 0.6.66 — Save sem surpresa (2026-12-28)

### Corrigido

- **Busca certa depois de restaurar backup completo**: o índice de busca não vem no save e não era refeito — a busca achava card que não existe mais e não achava o card restaurado. Agora restaurar refez a busca do zero.
- **Exportar avisa se falta imagem**: se um arquivo de mídia sumiu da pasta de dados, o save saía incompleto em silêncio. Agora a exportação para e avisa quantos arquivos faltam, antes de gravar o zip.
- **Caminho dentro do zip conferido**: save pode vir de outra pessoa — entrada com `../` ou caminho absoluto é recusada na verificação, para nunca escrever fora da pasta de mídia ao importar/restaurar.

### Testes

- Núcleo **863/863** (4 novos em `v0666.test.ts`: restaurar refez a busca achando o restaurado e não o fantasma, exportar avisando imagem faltando sem gravar zip, caminho de zip mau recusado, versão), typecheck e `build:core` verdes. Sonda no app empacotado **4/4**: home, Estatísticas e Tags abrindo.

## 0.6.65 — Apagar mídia sem quebrar tela (2026-12-28)

### Corrigido

- **Apagar imagem em uso agora bloqueia em todos os lugares**: no PC dava para apagar o **fundo de um mapa**, a **imagem do quadro**, a **capa de um evento** e o **símbolo da língua** pela Biblioteca — e essas telas ficavam quebradas. A regra completa já existia; o PC usava uma lista menor. Agora é uma regra só, e banco antigo sem alguma coluna não quebra a conferência.
- **Capa de evento público aparece no modo jogador**: ela sumia na tela do jogador, embora a cópia exportada levasse a capa. Capa de evento ligado a card secreto continua escondida.

### Testes

- Núcleo **859/859** (5 novos em `v0665.test.ts`: fundo de mapa e capa de evento bloqueando apagar, mídia solta apagando normal, capa pública visível e secreta escondida no jogador, regra única, versão), typecheck e `build:core` verdes. Sonda no app empacotado **4/4**: home, Estatísticas e Tags abrindo.

## 0.6.64 — Banco com índices (2026-12-28)

### Alterado

- **Listas e apagamentos mais rápidos em mundo grande**: o banco tinha só meia dúzia de índices, então listar pins/carimbos do mapa, nós do quadro, eventos e documentos — e apagar mundo, mapa ou quadro — varria a tabela inteira. Agora são **38 índices** nas buscas de sempre (por mundo, mapa, quadro e card), criados sozinhos na abertura. Índice não entra no save nem no backup: ao restaurar ou importar, ele se recria ao abrir. Banco antigo abre igual — cada índice só nasce se a tabela e as colunas existirem.

### Testes

- Núcleo **854/854** (5 novos em `v0664.test.ts`: banco novo com todos os índices na migração v33, idempotente e seguro em banco hostil sem tabelas/colunas, criar/listar/apagar mundo igual, índice nascendo na abertura, versão; testes antigos da versão do banco atualizados para v33), typecheck e `build:core` verdes. Sonda no app empacotado **4/4**: home com os cards, Estatísticas e Tags abrindo.

## 0.6.63 — Abrir o mundo sem ler tudo duas vezes (2026-12-28)

### Alterado

- **Abrir mundo, home e Estatísticas mais leves**: abrir um mundo lia todos os cards duas vezes (uma para a lista, outra só para contar as tags), a home lia três vezes para recentes/fixados/destaques e as Estatísticas relia para tags e grafo. Agora cada caminho lê **uma vez só** e reaproveita. Nada muda no que aparece — inclusive no modo jogador, que continua sem ver segredo nem na contagem.

### Testes

- Núcleo **849/849** (5 novos em `v0663.test.ts`: contagem de tags igual à de sempre e limpa no modo jogador, home com recentes/fixados sem segredo, Estatísticas contando tags, nenhum caminho relendo os cards, versão), typecheck e `build:core` verdes. Sonda no app empacotado **4/4**: home com os cards, Estatísticas e Tags abrindo.

## 0.6.62 — Digitar sem reconstruir o mundo (2026-12-28)

### Alterado

- **Digitar ficou mais leve em mundo grande**: a ligação automática de nomes (sublinhado pontilhado) reconstruía o índice com todos os cards a cada tecla. Agora o índice só reconstrói quando um **nome ou apelido muda**, ou quando card entra/sai — digitar o texto não mexe mais nisso. A ligação continua igual.

### Testes

- Núcleo **844/844** (5 novos em `v0662.test.ts`: assinatura ignora texto/status, muda com título/apelido/card novo ou removido, índice reusado ligando igual, renderer memoizando pela assinatura, versão), typecheck e `build:core` verdes. Sonda no app empacotado **3/3**: digitar "Ana chegou cedo" no card do Bruno ligando o nome, e continuar digitando tecla a tecla mantendo as ligações.

## 0.6.61 — Caixinhas do app num jeito só (2026-12-28)

### Alterado

- **Confirmação sempre na caixinha do Atlas**: apagar mapa, pin, carimbo, quadro, ligação, conjunto e coluna usava a caixinha cinzenta do sistema; agora é a mesma caixinha do resto do app, no tema — **Esc ou clicar fora cancela**, e o foco começa no Cancelar.
- **Escolher cor num jeito só**: região do mapa, evento da Linha do tempo (com amostras e "sem cor"), capa do livro (com o código da cor ao lado) e desenho de símbolo usam o mesmo seletor, do mesmo tamanho.
- **Abas num jeito só**: Cards, Mesa, Linha do tempo, Livros, diagramação, Revisão e Wiki usam o mesmo componente de abas (a Revisão ganhou nome para leitor de tela, que não tinha).
- **Data de fantasia num jeito só**: a Linha do tempo (data atual, começo e fim do evento) usa o mesmo campo dia/mês/ano dos cards, respeitando os meses do calendário do mundo.

### Testes

- Núcleo **839/839** (5 novos em `v0661.test.ts`: nenhuma tela com confirmação do sistema, cor só pelo seletor único, abas só pelo componente único com os atributos de sempre, data só pelo campo único, versão), typecheck e `build:core` verdes. Sonda no app empacotado **12/12**: criar conjunto nas Colunas, apagar abrindo a caixinha do app, Esc e clique fora cancelando sem apagar, confirmar apagando de verdade, abas e cor com amostras na Linha do tempo, abas da Mesa trocando.

## 0.6.60 — Barra lateral arrumada (2026-12-27)

### Alterado

- **Nome embaixo de cada ícone** da barra lateral (Mundos, Cards, Mapas, Tempo, Quadro, Livros, Mesa, Docs…), para não precisar adivinhar pelo desenho. O nome completo continua ao passar o mouse.
- **Ícones diferentes para os parecidos**: Livros virou uma pena, Mídia virou imagem, Wiki virou elos de ligação e Linha do tempo virou uma linha com pontos — antes eram três livros quase iguais e dois relógios.
- **Banner do mundo só na home**: ele ocupava um pedaço grande de 13 telas; agora fica só na seção Mundos, e as outras telas ganham esse espaço.
- **Seletor de mundo fixo na barra do topo**: dá para trocar de mundo de qualquer tela, sem voltar para Mundos. No modo jogador e no modo foco ele some.
- **Quadro dos Cards virou Colunas** (e os quadros próprios viraram conjuntos), para não confundir com o **Quadro** canvas livre. Nada do que você organizou muda — só o nome.

### Testes

- Núcleo **834/834** (5 novos em `v0660.test.ts`: nomes curtos pt/en na barra, ícones próprios, banner só na home, seletor único no topo fora do modo jogador, Colunas × Quadro; testes antigos de rótulo atualizados), typecheck e `build:core` verdes. Sonda no app empacotado **7/7**: 20 nomes na barra, seletor de mundo no topo, abas Lista/Tabela/Colunas/Galeria, Tags e Configurações sem banner e com o seletor.

## 0.6.59 — Foco só no PC: o celular sai do projeto (2026-12-27)

### Alterado

- **O Atlas agora é só de computador** (Windows e Linux). Decisão do laderic: o projeto ficou grande demais para um celular, então o app de celular saiu do projeto — junto com a entrada portátil do núcleo e os textos dele. Nada muda no uso do PC: mundos, cards, mapas, Mesa, fichas, backup e save `.zip` continuam iguais, e **mundo exportado pelo antigo app de celular continua importando normalmente**.
- Quem já tem o Atlas instalado no celular continua com ele funcionando como está — só não sai versão nova para celular. Para trazer um mundo de lá, é exportar o `.zip` no celular e importar no PC, como sempre.

### Testes

- Núcleo **829/829** (5 novos em `v0659.test.ts`: app/workflow do celular fora, sem entrada portátil nem textos `mobile.*`, nenhuma dependência do celular no lock, README sem promessa de celular, versão; testes antigos do celular enxutados para os serviços que ficam — transferência de mundo, quadros, mapas, mídia e calendário continuam provados), typecheck do desktop e `build:core` verdes. Sonda no app empacotado **5/5**: criar mundo, abrir Cards e o card no editor, backup/exportar `.zip` verificado sem problemas e reabrir com mundo e cards intactos.

## 0.6.58 — Quadro: ligar pelos "+" (2026-12-27)

### Novo

- **Ligação rápida pelos botõezinhos "+"** no quadro (canvas livre), do jeito da imagem que o laderic mandou: **passar o mouse sobre um item mostra "+" nos quatro lados** dele. **Clicar num "+"** arma o **traçado tracejado seguindo o mouse** — aí é só **clicar em outro item** e a ligação nasce. Também dá para **arrastar do "+" até o outro item e soltar**. O tracejado gruda no lado mais perto do item sob o mouse, que fica destacado.
- **Esc, clique no vazio ou clique direito cancelam** o traçado. Se os dois **já estiverem ligados**, nada duplica: a ligação existente é selecionada e um aviso aparece.
- A ligação criada é **a mesma de sempre** (card com card vira relação de verdade no banco, com o rótulo do campo se houver, Ctrl+Z desfaz) e o **modo Ligar continua existindo** como caminho alternativo. No **modo jogador** não aparecem os "+" nem o botão Ligar — só leitura. **Tutorial**: o passo do Quadro explica os "+".

### Testes

- Núcleo **834/834** (8 novos em `v0658.test.ts`:os "+" nos quatro lados ao passar o mouse, clique que arma e completa, arrasto, Esc/vazio cancelando, mesmo caminho de criação do modo Ligar sem duplicar, modo jogador sem "+", textos pt/en, tutorial, versão; testes antigos renumerados para a versão nova), mobile **60/60**, typechecks desktop/mobile e `build:core` verdes. Sonda no app empacotado com mouse de verdade **25/25**: passar sobre o card e ver os "+" nos quatro lados, clicar no "+", mover até o outro card vendo o tracejado, clicar e conferir a ligação criada, duplicada avisando sem duplicar, arrastar do "+" ligando, Esc e clique no vazio cancelando, modo Ligar antigo ligando, modo jogador sem "+" nem botão Ligar e tudo salvo ao reabrir.

## 0.6.57 — Fichas: modelos completos (2026-12-26)

### Novo

- **Quatro modelos completos** ao lado dos de sempre, já montados com recurso, caixinhas, tabela, calculado e botão de rolar — só preencher (inspirados nos jeitos das 5 fichas que o laderic mandou, sem copiar arte nem texto de nenhum sistema):
  - **Herói clássico**: identidade, seis atributos, PV/PM, **Defesa calculada** (10 + Destreza), Iniciativa com 🎲, tabela de perícias e de ataques rolando d20 com o bônus da linha, equipamento.
  - **Investigador de horror**: Corpo/Mente/Presença, Vida, **Sanidade**, Esforço em caixinhas, perícias de investigação e **condições marcáveis** (Ferido, Abalado, Exausto).
  - **Exploração simples**: Vida, **Provisões e Tochas em caixinhas**, perícias rolando d6, equipamento com espaços e mapa/rumos.
  - **Personagem narrativo**: traços e vínculos em tabela, **Fôlego** e **Pontos de história** em caixinhas, aparência/personalidade/objetivo.
- Em inglês, os modelos nascem traduzidos por inteiro — nomes, colunas, linhas das tabelas e até a conta da Defesa apontando para o campo certo (10 + Dexterity). **Tutorial**: o passo das Fichas apresenta os modelos completos.

### Testes

- Núcleo 826/826 (7 novos em `v0657.test.ts`: os 4 modelos ao lado dos antigos sem seção vazia, herói usando recurso/calculado/tabela/rolagem, criar pelo modelo sem mexer nele, inglês completo com a conta certa, tutorial, versão; teste antigo de modelos por tipo de card atualizado), mobile 60/60, typechecks e `build:core` verdes. Sonda no app empacotado com gestos reais 21/21: criar pelo Herói clássico, Defesa calculada mudando com a Destreza, PV com −/+ e temporário, tabela de perícias com linha nova e reordenar, rolar Furtividade d20+7 e ver no histórico, caixinhas da Exploração com restaurar, reabrir com tudo salvo.

## 0.6.56 — Fichas: campo calculado e rolar da ficha (2026-12-26)

### Novo

- **Campo calculado** na ficha simples: a conta em português simples pelo nome dos outros campos — **Defesa = 10 + Destreza + Armadura** — mudando sozinha quando um valor da conta muda. Nome com espaço vai entre **[colchetes]**, sem se importar com acento; operadores + − × ÷, parênteses e **MÍNIMO/MÁXIMO/MÉDIA/SOMA**. Recurso entra pelo atual, bolinhas/caixinhas pelas marcadas, e um calculado pode usar outro calculado. Erro aparece explicado embaixo (campo que não existe, conta incompleta, ciclo, divisão por zero) e a impressão mostra o resultado.
- **Botão de rolar 🎲 na ficha**: em campo de **número, calculado ou tabela**, a configuração **Rolar:** escolhe o dado (d20, d12, d10, d8, d6, d4, d100). Clicar rola já com o **bônus somado** — o valor do campo, ou, na tabela, o número da **coluna de bônus** daquela linha (perícia, ataque…) — usando os dados da Mesa, com o resultado na hora embaixo do campo e a jogada **guardada no histórico** com o nome da ficha e do campo/linha.
- **Tutorial**: o passo das Fichas explica o calculado e o botão de rolar. Sem migração (JSON da ficha); modo jogador rola como sempre e a ficha continua só leitura.

### Testes

- Núcleo 819/819 (9 novos em `v0656.test.ts`: conta pelo nome com precedência/parênteses/colchetes/funções, erros claros, valor numérico por tipo, normalização da rolagem, histórico com rótulo e bônus, tela e IPC, textos pt/en e tutorial, versão), typechecks e `build:core` verdes.

## 0.6.55 — Fichas: tabela de linhas (2026-12-26)

### Novo

- **Campo Tabela de linhas** na ficha simples: **colunas que a pessoa escolhe** (nome e tipo — texto, número ou caixinha, até 8) e **linhas que adiciona, apaga e reordena** (setas ↑ ↓, até 100). É a base para montar **perícias, ataques, magias e inventário** de verdade, em vez de um campo de texto para cada coisa — como nas fichas que o laderic mandou.
- A tabela imprime como tabela na prévia da ficha, viaja no save/backup (JSON da ficha, sem migração) e no modo jogador continua só leitura, com trecho secreto limpo das células. **Tutorial**: o passo das Fichas explica a tabela.

### Testes

- Núcleo 810/810 (6 novos em `v0655.test.ts`: normalização de colunas/linhas e tetos, viagem no save, cópia do jogador sem segredo, tela e impressão, textos pt/en e tutorial, versão), typechecks e `build:core` verdes.

## 0.6.54 — Fichas: recursos e caixinhas de uso (2026-12-26)

### Novo

- **Campo de recurso atual/máximo** na ficha simples (o laderic mandou 5 fichas de sistemas diferentes — Tormenta 20, Pathfinder, Ordem Paranormal, Oblívio e NoteQuest — e delegou a escolha das melhorias): PV, PM, PE, Sanidade e afins com botões **− e +** (o − gasta o **valor temporário** primeiro, como na mesa; o + cura até o máximo), atual/máximo/temporário editáveis e **barrinha de quanto resta** (vermelha quando está acabando).
- **Caixinhas de uso**: provisões, tochas, espaços de magia — até **60 caixinhas** (mais que as 10 bolinhas), clicar marca o que já usou e **Restaurar tudo** limpa as marcas.
- Os dois tipos novos entram no **+ Campo** da ficha, imprimem na prévia da ficha e viajam no save/backup (moram no JSON da ficha, sem migração; save antigo importa como antes). Modo jogador continua só leitura, com segredo fora. **Tutorial**: o passo das Fichas explica os dois campos.

### Testes

- Núcleo 804/804 (7 novos em `v0654.test.ts`: normalização de recurso/caixinhas com tetos, salvar e reler, viagem no save do mundo, save antigo, tela com −/+ e restaurar, textos pt/en e tutorial, versão), typechecks e `build:core` verdes.

## 0.6.53 — Tags e Documentos compactos: Grade e Lista (2026-12-26)

### Alterado

- **Tags sem o blocozão vazio** (print e pedido do laderic: "elas pegam muito espaço ficando vazio"; ele escolheu as opções 2 e 3 das imagens de exemplo): como nos Cards, a tela tem opções de visualização — **Grade** de cartõezinhos em colunas (tag, quantidade, descrição curta e **Ver cards**) e **Lista** enxuta em duas colunas (linhas fininhas com tag, quantidade, descrição e Ver cards na mesma linha; em tela estreita, uma coluna). A escolha fica lembrada. Clicar numa tag continua mostrando e editando a descrição no painel de cima, e **Ver cards** continua filtrando os cards da tag.
- **Documentos com o mesmo tratamento** (pedido dele: "faça isso para a aba dos documentos também"): alternância **Lista | Grade** lembrada — Lista enxuta (linhas fininhas com nome, tipo, tamanho, data e ações) e Grade de cartõezinhos (miniatura da imagem quando houver, selo do tipo nos outros, nome, tipo/tamanho/data). Todas as ações continuam nos dois modos: **Consultar** dentro do Atlas, **Renomear**, **Apagar** com confirmação, busca pelo nome e arrastar arquivos para adicionar. No modo jogador, continua só leitura.
- **Tutorial**: os passos de Documentos e Tags explicam as duas visualizações. Sem migração (a preferência fica salva como as outras visões); celular sem mudança.

### Testes

- Núcleo 797/797 (4 novos em `v0653.test.ts`: grade/lista compactas das Tags sem o blocozão, alternância lembrada dos Documentos com miniatura e ações nos dois modos, textos pt/en e tutorial, versão), mobile 60/60, typechecks desktop/mobile e `build:core` verdes. Sonda no app empacotado com cliques reais 21/21: Tags em Lista (duas colunas, linha fininha) e Grade (cartõezinhos), descrição editada e salva, Ver cards filtrando, escolha lembrada ao reabrir; Documentos em Lista e Grade (miniatura da imagem), documento abrindo com o texto e escolha lembrada ao reabrir.

## 0.6.52 — Quadros livres dos cards (2026-12-26)

### Novo

- **Criar quadros novos na visão Quadro dos Cards** (pedido do laderic: "na parte de quadros deixe que possa criar quadros novos na parte de cards, aí a pessoa pode organizar em quadros que ela quer"): botão **+ Novo quadro** com o nome que a pessoa quiser — "Arcos da história", "Mortos e vivos", "Facções em guerra" — **vários quadros por mundo**, trocando entre eles no seletor **Quadro**, com **renomear** e **apagar** (com confirmação, **sem apagar card nenhum**). O quadro escolhido fica lembrado, como a visão.
- **Colunas que a pessoa cria** dentro de cada quadro (**+ Nova coluna**), com nome próprio, **renomear, apagar e reordenar** (setas ← → no cabeçalho). **Arrastar um cartão entre as colunas salva em qual coluna ele está naquele quadro** — e o **mesmo card pode estar em quadros diferentes, em colunas diferentes**, ao mesmo tempo. Card novo ou ainda não organizado aparece na entrada **Sem coluna**, pronto para arrastar; apagar uma coluna devolve os cards dela para Sem coluna.
- Os **quadros automáticos continuam como estão**: Rascunho/Canon e o agrupamento por propriedade de escolha seguem no mesmo seletor, ao lado dos quadros livres.
- **Modo jogador**: os quadros livres aparecem só para leitura — sem criar, renomear, apagar nem arrastar (arrastar e soltar longe também não abre o card sem querer), card secreto fora e nome de quadro/coluna limpo de trecho secreto. A escrita é travada também no processo principal, e a cópia do jogador leva os quadros sem posição de card secreto.
- Save do mundo e backup carregam quadros, colunas e posições; save antigo importa sem quadro nenhum; migração v32 com ensure idempotente (banco antigo, inclusive tabela de mesmo nome em formato velho, abre sem perder nada). No celular, núcleo e banco compatíveis (os quadros viajam), sem tela nova por enquanto.
- **Tutorial**: o passo dos Cards explica os quadros livres.

### Limitações

- A ordem dos cartões dentro da coluna é a ordem em que foram arrastados para ela; não dá para reordenar cartão dentro da mesma coluna arrastando (soltar na mesma coluna manda para o fim). Quadros são por mundo e a tela nova é só no PC por enquanto.

### Testes

- Núcleo 793/793 (10 novos em `v0652.test.ts`: criar vários quadros/colunas, renomear, reordenar, apagar sem apagar card, mesmo card em dois quadros, Sem coluna, modo jogador sem posição de segredo, save carregando, cópia do jogador filtrada, save antigo importando, banco antigo hostil), mobile 60/60, typechecks desktop/mobile e `build:core` verdes. Sonda no app empacotado com gestos reais de mouse/teclado 21/21: criar quadro e colunas pela tela, arrastar cards, mesmo card em outro quadro, trocar de quadro, renomear/reordenar/apagar coluna, reabrir com tudo salvo e modo jogador sem segredo, sem criar e sem arrastar.

## 0.6.51 — Cards só com cards; Galeria sem aba própria (2026-12-26)

### Alterado

- **Seção Cards é só cards** (print e pedido do laderic): ao abrir os Cards, a home do mundo não aparece mais junto — sem banner, mapa em destaque, Fixados e grafo ocupando a tela. Ficam só as visões **Lista | Tabela | Quadro | Galeria** ocupando a tela, como na imagem aprovada; na Lista, sem card selecionado, o painel ao lado só convida a escolher um card. A home continua inteira na seção **Mundos**.
- **Galeria sem aba própria na barra lateral**: a aba Galeria de baixo saiu (barra menor, como ele vem pedindo) e a galeria fica como **opção de visualização dos cards**, na aba Galeria da seção Cards. A tela antiga era a grade de cards — a mesma coisa — e foi removida sem perder função: **gerenciar mídia** (enviar, renomear, mover e apagar imagem) continua na **Biblioteca de mídia**, que segue na barra.
- **Tutorial**: o passo dos Cards explica a organização nova (Cards só com cards, home nos Mundos, Galeria como visão).

### Testes

- Núcleo 783/783 (3 novos em `v0651.test.ts`), mobile 60/60, typechecks desktop/mobile e `build:core` verdes. Sonda no app empacotado com cliques reais 18/18: barra sem Galeria e com Biblioteca, home intacta nos Mundos, Cards sem banner/Fixados/grafo e com as 4 visões, Galeria em grade abrindo o card, Biblioteca alcançável e home de volta ao clicar em Mundos.

## 0.6.50 — Editorial brasileiro: ISBN, ficha catalográfica e molde KDP (2026-12-25)

### Novo

- **ISBN do livro** (item 8 escolhido pelo laderic): na diagramação, a seção **Editorial (ISBN, ficha e KDP)** tem o campo de ISBN, guardado no livro (viaja no save do mundo e no backup; migração v31, banco antigo abre sem ISBN e save antigo importa sem). Aceita ISBN-13 com ou sem hífens e ISBN-10 (convertido para 978, dígito X vale), com o **dígito verificador conferido** — inválido é recusado com aviso claro e nada é salvo.
- **Código de barras EAN-13 de verdade**: com o ISBN preenchido, as barras (com guardas e números legíveis embaixo) são desenhadas na **contracapa, na caixinha do ISBN** — na prévia da capa aberta, no **PDF da capa para a gráfica** (vetorial) e no **PNG da capa**. Botão **Exportar código de barras (PNG)** salva a imagem do código sozinha, para usar fora. Sem ISBN, a caixinha continua sendo só o espaço reservado, como antes.
- **Ficha catalográfica**: formulário simples no livro (autor e título pré-preenchidos dos dados do livro, subtítulo, cidade, editora, ano, páginas no automático pela diagramação ou fixas, assuntos/palavras-chave, CDD/CDU opcional) gerando a ficha no **padrão brasileiro** — caixa com recuo, entrada pelo sobrenome do autor, título/autor, cidade: editora, ano, páginas, ISBN, assuntos numerados e CDD/CDU — com **prévia na tela**. Ligando **Incluir a ficha como página do livro**, ela entra após a página de título no **PDF do miolo e no EPUB** (que também leva o ISBN nos metadados); desligada, não entra.
- **Molde Amazon KDP**: na mesma seção, ligar o molde aplica os **tamanhos de miolo do KDP** mais usados (5×8 até 8,5×11 pol), as **margens que o KDP pede** (lombada pela tabela de páginas) e a **sangria de 3,2 mm** (com/sem sangria no miolo; a página do arquivo cresce como o KDP pede), sem orelhas. A **capa é calculada com a lombada pela quantidade de páginas** na fórmula do KDP, com escolha de **papel branco ou creme**, e o texto na lombada só entra com 79+ páginas. Aviso honesto na tela: sem ISBN nosso o KDP coloca o código de barras dele, com ISBN vai o nosso — e conferir as regras atuais do KDP, porque o molde não garante aprovação.
- **Modo jogador**: livro já vinha filtrado; título/autor e os textos da ficha saem limpos de trecho secreto na leitura, nas exportações e na cópia do jogador, e a escrita continua travada no processo principal. No celular, núcleo e banco compatíveis (ISBN e ficha viajam), sem tela nova por enquanto.
- **Tutorial**: o passo Escrever explica a diagramação e a seção Editorial (ISBN, ficha e molde KDP).

### Limitações

- A ficha é um **modelo simplificado** do padrão brasileiro: a ficha oficial (CIP) é a emitida pela biblioteca/editora — confira com um bibliotecário ou com a editora antes de imprimir. O ISBN é mostrado só com dígitos, sem hífens de grupo (a separação depende da faixa da editora).
- As medidas do KDP seguem as regras públicas conhecidas (sangria 0,125 pol, tabela de margens da lombada, fórmula da lombada por papel); as regras do KDP podem mudar — confira antes de enviar. O PDF simples antigo do livro não leva a ficha; quem leva é o PDF diagramado, como já era com a diagramação.

### Testes

- Teste novo em `v0650.test.ts`: ISBN-13 válido com/sem hífens, dígito verificador recusando o errado, ISBN-10 (inclusive X) convertendo para 978, vazio/tamanho/letra/prefixo recusados, salvar normalizado/recusar sem salvar lixo/limpar; EAN-13 com 95 módulos, guardas, paridade do primeiro dígito e barras juntadas; caixinha na contracapa com/sem ISBN e PDF da capa válido; ficha montada no padrão (entrada pelo sobrenome, assuntos numerados sem repetir, CDD), campo vazio fora, página da ficha após a de título com caixa e páginas automáticas contando a ficha, PDF e EPUB com a ficha e ISBN nos metadados, desligada fora; KDP com tamanhos, tabela de margens, lombada por papel, aplicar/desligar o molde, capa do molde (lombada, sem orelha, caixinha no tamanho do KDP, texto na lombada só com 79+) e miolo com sangria deslocando o conteúdo; migração v31 e banco antigo sem as colunas, save levando ISBN/ficha, save antigo importando sem, modo jogador e cópia do jogador sem vazar trecho secreto da ficha, textos pt/en, tutorial e versão na raiz e no lock. Testes de migração/versão antigos atualizados (v31, 0.6.50).

## 0.6.49 — Tabela, Quadro e Galeria dos cards (2026-12-25)

### Novo

- **Quatro visões dos cards** (item 1 aprovado pelo laderic vendo a imagem de referência): na seção de Cards, abas **Lista | Tabela | Quadro | Galeria**, no tema do mundo (pergaminho incluído). A **Lista** é a de sempre (pastas e editor ao lado, sem mudar nada); a visão escolhida fica **lembrada** ao sair e voltar, e abrir um card de qualquer visão mostra o editor na Lista sem apagar a escolha.
- **Tabela**: foto circular (capa ou imagem base do tipo), nome e apelidos, **colunas das propriedades do tipo escolhido** no seletor de tipo (sem tipo/todos: tipo, status, tags e atualizado) e **selo Canon ✓ / Rascunho ✎**. **Clicar no título da coluna ordena** (de novo inverte): número ordena como número (9, 10, 112), propriedade que aponta para outro card ordena e mostra pelo **nome do card ligado**, vazio fica por último. Filtros por **tipo, tag e status** e busca pelo **nome ou apelido**. Linha clicável abre o card; mundo grande mostra 60 por vez, com contagem e "Mostrar mais".
- **Quadro**: colunas **Rascunho e Canon** com cartões de foto, nome e dado curto — **arrastar um cartão para a outra coluna muda o status e salva na hora** (destaque na coluna alvo, Esc ou soltar fora não muda nada, clique sem arrastar abre o card). Com um tipo que tem **propriedade de escolha**, o seletor **Agrupar por** troca as colunas pelas opções dela (com coluna "Sem valor" para limpar), e arrastar muda a propriedade preservando o resto.
- **Galeria dos cards**: grade de fotos (capa ou imagem base) com nome, tipo, selo Canon/Rascunho e tags, com os mesmos filtros da Tabela/Quadro; clique abre o card. (A seção Galeria que já existia continua como está.)
- **Modo jogador**: nenhuma visão mostra card nem trecho secreto (a lista já vem filtrada na origem), e o Quadro não arrasta — a escrita também é recusada no processo principal, como as outras. Sem migração (status e propriedades já existiam); no celular, núcleo compatível, sem tela nova por enquanto.
- **Tutorial**: o passo de Cards explica as quatro visões, ordenar pela coluna e arrastar no Quadro.

### Testes

- Teste novo em `v0649.test.ts`: filtrar por tipo/sem tipo, tag, status e busca por nome/apelido sem acento; colunas com tipo (propriedades + status) e sem tipo (comuns); propriedade-card mostrando o nome do ligado; ordenar número como número com vazio por último nos dois sentidos, texto e card ligado, clicar invertendo; agrupar o quadro por status e por propriedade de escolha (com "sem valor"); mover mudando status/propriedade **no banco** (preservando o resto, limpando na coluna sem valor, mesma coluna/opção inválida não mudando nada); modo jogador sem card secreto nas visões; visão lembrada; textos pt/en; tutorial; superfícies ligadas e versão na raiz e no lock.

## 0.6.48 — Apelidos e ligação automática (2026-12-25)

### Novo

- **Apelidos do card** (item 5 escolhido pelo laderic): no editor do card, o campo **Apelidos** aceita vários nomes separados por vírgula (ex.: card "Hildoberto Bravo" com apelidos "Hildo, o Ferreiro"). Os apelidos aparecem de forma discreta no cartãozinho do hover e sob o título na Wiki.
- **Busca e `@` pelo apelido**: a busca de cards (inclusive o **Ctrl+K**) acha pelo apelido, sem acento; a sugestão ao digitar `@` no card e no capítulo sugere pelo apelido (mostrando qual apelido casou) e insere a menção certa, com o título. `@apelido` escrito à mão também é reconhecido como menção do card certo. As buscas locais (Wiki, galeria, quadro, mapa, Mesa, painel do capítulo e a sugestão do `@` no celular) também acham pelo apelido.
- **Ligação automática**: o nome ou apelido escrito no texto vira ligação discreta (**sublinhado pontilhado**, diferente do azul da `@menção`), com o cartãozinho no hover e clique abrindo o card — **sem precisar do `@`** — no texto do card, no capítulo (inclusive no modo foco) e na Wiki. Cuidados: só palavra/frase inteira (nunca dentro de outra palavra); acento e caixa não impedem (`Hildo` = `hildo`) e o texto original não muda; nome mais longo vence apelido curto sobreposto; nome/apelido curto demais (menos de 3 letras) ou palavra comum demais ("para", "the"…) não liga; apelido repetido em dois cards não liga para nenhum (nunca liga errado); o próprio card não liga dentro dele mesmo; não liga dentro de `@menção`/`#tag` já existentes nem dentro de trecho secreto `||…||`; no **modo jogador**, nome/apelido de card secreto não liga (a lista que alimenta a ligação já vem filtrada na origem, e apelido com trecho secreto é limpo).
- **Desligar nas Configurações**: a seção **Ligação automática de nomes** desliga o sublinhado na hora em todas as superfícies (padrão: ligado). A busca e a sugestão do `@` pelo apelido continuam valendo desligada.
- Save do mundo e backup levam os apelidos (migração v30, com a mesma garantia de banco antigo: banco sem a coluna abre com card sem apelido); save antigo sem apelidos importa sem apelido; na **cópia do jogador**, apelido de card secreto não vaza e trecho secreto dentro de apelido é limpo na origem. No celular, núcleo e banco compatíveis (os apelidos viajam e a busca/sugestão acham por eles), sem tela nova por enquanto.
- **Tutorial**: os passos de Cards e de Menção mencionam apelidos e ligação automática (com o caminho para desligar).

### Testes

- Teste novo em `v0648.test.ts`: limpar/salvar/relêr apelidos, busca FTS pelo apelido (e índice atualizando na edição), sugestão do `@` casando título/apelido sem acento, `@apelido` como menção certa, segmentação (palavra inteira, acento/caixa preservando o texto, nome longo vencendo apelido curto, curto/comum não ligando, ambíguo não ligando, próprio card não ligando e bloqueando o curto sobreposto, dentro de menção/tag/segredo não ligando, fundo do editor preservando menção), mundo com 2000 cards segmentando rápido pelo índice pré-computado, migração v30 e banco antigo sem a coluna, save/backup levando apelidos, save antigo importando sem, cópia do jogador e modo jogador sem vazar apelido secreto (busca e ligação), configuração ligada por padrão e persistindo, textos pt/en, tutorial e superfícies ligadas.

## 0.6.47 — Mapa com escala customizável, régua e tempo de viagem (2026-12-25)

### Novo

- **Tamanho do mapa customizável** (item 4 escolhido pelo laderic, detalhe dele: "a régua deixe para poder customizar o tamanho do mapa para assim a régua mudar também" — nada de escala fixa escondida): na tela do mapa, o painel **Tamanho do mapa e régua** deixa definir **quanto a largura inteira do mapa mede**, com unidade escolhível — **km, léguas, milhas ou unidade própria do mundo** (nome livre, ex.: "passos de gigante") — salvo **por mapa**. Mudou o tamanho ou a unidade, régua, distâncias, barra de escala e tempos **recalculam na hora**; entre unidades conhecidas o valor converte (800 km ≈ 497 milhas, o mapa continua do mesmo tamanho de verdade) e na unidade própria os números ficam para ajustar na mão. Mapa que nunca teve tamanho definido usa o padrão (1000 km) até o usuário ajustar.
- **Calibrar por trecho conhecido**: marque dois pontos no mapa e diga quanto aquele trecho mede — o tamanho da largura inteira se ajusta sozinho e a régua fica mostrando o trecho para conferir.
- **Régua**: ferramenta própria, funciona em **mapa de imagem e desenhado**, com zoom/pan corretos; cada clique soma um **trecho da rota**, a linha desenhada mostra a **distância escrita** no mapa e no painel, **Limpar medida** apaga e **Esc cancela**.
- **Tempo de viagem**: da distância medida, o tempo **a pé, a cavalo e de barco/carroça**, com **velocidades editáveis por mapa** em unidade **por dia** (padrões 30/60/40) — mudar a velocidade recalcula na hora.
- **Barra de escala visual** no canto do mapa (segmento redondo com rótulo, ex.: "50 km"), mudando com o **zoom** e com o **tamanho customizado**.
- **Modo jogador**: medir pode (régua, distância e tempos funcionam, e a escala vai na **cópia do jogador** — não é segredo), mas mudar tamanho/unidade/velocidades não — os campos ficam travados e o app recusa a escrita no modo jogador.
- Save do mundo e backup levam tamanho, unidade e velocidades (migração v29, com a mesma garantia de banco antigo das 0.6.40/0.6.43: banco sem a tabela usa o padrão e tabela antiga de mesmo nome sem colunas ou com coluna extra obrigatória é completada/reconstruída sem apagar dado); save antigo sem a escala importa com o padrão. No celular, núcleo e banco compatíveis (os dados viajam), sem tela nova por enquanto.
- **Tutorial**: o passo dos mapas menciona tamanho customizável, régua, tempo de viagem e calibração.

### Testes

- Teste novo em `v0647.test.ts`: distância pelo tamanho customizado (metade da largura, altura pela proporção, diagonal), customizar 800 → 400 cortando a medida pela metade, rota somando trechos, tempos pelas velocidades editáveis, formatos pt/en, barra de escala com zoom/tamanho, conversão km ↔ milhas/léguas, unidade própria, calibração por trecho, salvar por mapa, migração v29 e banco antigo (sem tabela e com tabela de mesmo nome bloqueando), save/backup levando a escala, cópia do jogador levando sem o trecho secreto do nome da unidade, save antigo importando com o padrão, textos pt/en, tutorial e main recusando salvar no modo jogador.

## 0.6.46 — Mesa de RPG numa aba só (2026-12-25)

### Novo

- **Mesa de RPG** (pedido do laderic: ferramentas de mesa numa aba só, porque há abas demais): nova seção lateral única **Mesa**, com subabas internas — **Combate / Iniciativa**, **Tela do mestre**, **Dados e geradores**, **Missões e sessões** e **Fichas**. As entradas próprias **Fichas**, **Dados** e **Eventos** saíram da barra lateral, que ficou visivelmente menor; atalhos internos (abrir ficha do card, metas diárias, tutorial) abrem a Mesa já na subaba certa.
- **Combate / Iniciativa** persistido por mundo: combatentes com nome, card ligado opcional, iniciativa, bônus, vida atual/máxima e condição/texto; ordem automática da maior iniciativa para a menor (empate estável, quem não rolou fica no fim); adicionar **manualmente** ou **a partir de card** (busca pelo nome; vida e bônus vêm de propriedade reconhecível do card, senão padrão editável); **rolar iniciativa** de um ou de todos pelo sistema de dados do app (d20 + bônus, registrado no histórico como "Iniciativa: Nome"); **próximo turno** com rodada contando e destaque de quem é a vez; **dano/cura rápidos** com valor e botões; editar vida/condição/iniciativa, remover e **limpar combate**. O estado (combatentes, rodada, vez) fica salvo no mundo e recarrega igual.
- **Tela do mestre**: painel de consulta rápida em cartões — **dados rápidos** (a jogada entra no histórico), **geradores e tabelas** a um clique (subaba Dados e geradores, sem duplicar lógica), **notas rápidas da sessão** persistidas por mundo e **fichas rápidas de monstro/NPC** (nome, vida, defesa/CA, ataque/dano e notas; salvar, listar, editar, apagar e **mandar para a iniciativa** com a vida da ficha).
- **Modo jogador**: a Mesa é do mestre — combate e tela do mestre ficam escondidos, o app recusa leitura e escrita deles no modo jogador e a **cópia do jogador não leva** combate, notas nem fichas rápidas. Os dados continuam rolando como sempre; missões e sessões seguem filtradas como antes.
- **Tutorial** com 32 passos: passo novo da Mesa e os passos de Fichas, Dados, geradores e Missões e sessões apontando as subabas certas.
- Save do mundo e backup levam combate, notas e fichas rápidas (migração v28, com a mesma garantia de banco antigo das 0.6.40/0.6.43: tabela antiga de mesmo nome sem colunas ou com coluna extra obrigatória é completada/reconstruída sem apagar dado); save antigo sem a Mesa importa com a Mesa vazia. No celular, núcleo e banco compatíveis, sem tela nova por enquanto.

### Testes

- Teste novo em `v0646.test.ts`: ordem/empate estável, turno/rodada, dano/cura com tetos, rolar iniciativa de um/todos com histórico, adicionar de card com/sem propriedade de vida, limpar combate, notas e ficha rápida (salvar/editar/apagar/mandar para a iniciativa), migração v28 e banco antigo com tabela de mesmo nome bloqueando, save/backup levando a Mesa, cópia do jogador sem vazar, save antigo importando, atalhos/metas apontando as subabas, barra sem Fichas/Dados/Eventos, textos pt/en e tutorial de 32 passos.

## 0.6.45 — Pontos da zona menores (2026-12-25)

### Corrigido

- **Pontos da zona bem menores** (pedido do laderic testando a edição: "faça os pontos menores eles ficam muito grande e n da para acertar pontas tao bem"): na edição da zona, cada ponto virou uma **alcinha pequena e precisa** que não tapa o desenho, com uma **área invisível maior por baixo** para pegar e arrastar — acertar a ponta ficou fácil sem o ponto ficar gigante. O ponto sob o mouse **destaca um pouquinho** (cresce e ganha a cor da zona) para saber qual vai arrastar. A alça do meio (mover a zona inteira) seguiu o mesmo critério, e os pontos do **desenho de região nova** e da **marcação de terreno** também ficaram menores.

## 0.6.44 — Editar zona do mapa (2026-12-25)

### Novo

- **Editar zona já criada** (pedido do laderic: "para as zonas adicione para poder editar e assim diminuir e aumentar ele ou realocar para outro lugar"): clique na zona e em **Editar zona** (ou 2 cliques nela) e os **pontos viram alças** — **arraste um ponto para diminuir ou aumentar** a forma, **clique numa borda para colocar um ponto novo** ali, **Delete** (ou o botão **Apagar ponto**) tira o ponto selecionado sem deixar a zona com menos de 3, e **arraste a zona inteira** (ou a alça do meio) para **realocar para outro lugar** sem deformar — encostou na borda do mapa, para. **Nome, cor e card ligado** editam no mesmo painel. Cada ajuste salva ao soltar; **Ctrl+Z volta ajuste por ajuste** enquanto edita (Ctrl+Y refaz) e **Esc cancela a edição voltando ao que era**. No **modo jogador** continua só leitura, sem editar.
- **Tutorial**: o passo dos mapas aninhados/regiões/névoa menciona editar a zona pronta.

### Testes

- Teste novo em `v0644.test.ts`: lógica pura (arrastar vértice preso no mapa, ponto novo na aresta inclusive na que fecha, apagar nunca abaixo de 3, mover sem deformar parando na borda, Ctrl+Z/Ctrl+Y ajuste por ajuste) e salvar no banco (forma, nome, cor e card editam; regras da criação valem; textos pt/en).

## 0.6.43 — Adicionar palavra em banco antigo (2026-12-25)

### Corrigido

- **Adicionar palavra na língua inventada em mundo que já existia** (bug achado pelo laderic testando): a língua abria, mas ao adicionar a palavra o aviso mostrava "NOT NULL constraint failed: language_words.language_id" e o dicionário continuava vazio. O banco dele tinha a tabela `language_words` em formato de outra época, com uma coluna `language_id` obrigatória que o código novo não conhece nem preenche — completar as colunas que faltavam (0.6.40) não bastava, porque a coluna que sobrava bloqueava todo cadastro novo. Agora, na abertura, qualquer tabela das garantias automáticas (língua, letras, regiões, névoa, contradições dispensadas, blocos da Wiki, documentos, dados, tabelas próprias, imagens de capítulo, ligações e nós do quadro, fichas, metas, músicas do Rádio, versões de card e eventos da linha do tempo) que esteja em formato antigo bloqueando o cadastro novo é **reconstruída no formato novo preservando as linhas** — palavra antiga continua no dicionário e a nova entra. Vale também ao restaurar backup e importar mundo.

### Testes

- Teste novo em `v0643.test.ts`: banco antigo com coluna extra obrigatória sem padrão em todas as tabelas auditadas — adicionar a palavra "casa", letra, região, névoa e dispensar contradição salvam sem erro, o dado antigo fica, e abrir de novo não quebra nem duplica. Reproduzido antes da correção com o mesmo erro do print.

## 0.6.42 — Símbolo da língua recortado, inteiro ou desenhado (2026-12-25)

### Novo

- **Editor de símbolos da língua inventada** (pedido do laderic): o símbolo de cada **letra** do alfabeto e de cada **palavra** do dicionário — um símbolo para "lar", outro para "religião" — pode vir de três jeitos. **Recortar de uma imagem**: escolha a imagem na grade de miniaturas da biblioteca (nunca pelo nome; dá para enviar imagem nova ali dentro) e **arraste o retângulo de recorte** sobre ela, movendo e ajustando pelo canto, para pegar só o pedaço do símbolo de uma folha cheia deles. **Imagem inteira direto**: a mesma imagem escolhida na grade vira o símbolo sem recorte. **Desenhar o símbolo**: editor de desenho próprio com **pincel, borracha, linha, retângulo, círculo, balde de preenchimento, cores (paleta + cor livre), tamanhos, desfazer/refazer (Ctrl+Z/Ctrl+Y), limpar e fundo transparente ou pergaminho**.
- Recorte e desenho viram **imagem nova na biblioteca do mundo** e viajam no save/backup como qualquer imagem; a biblioteca não deixa apagar símbolo em uso. O símbolo aparece **junto da palavra no dicionário** e **no tradutor**, ao lado da palavra traduzida. Dá para escolher o símbolo já ao adicionar a palavra nova, trocar e tirar depois.
- **Modo jogador** continua só leitura e filtrado na origem: palavra e símbolo de língua secreta não aparecem nem vão na cópia do jogador. Banco antigo sem a coluna nova do símbolo é completado na abertura, sem apagar palavra (mesma garantia da 0.6.40); save antigo sem símbolo importa como antes.
- **Tutorial**: o passo da língua inventada menciona recortar, usar imagem inteira e desenhar o símbolo.
- **Zona a partir do pin do card** (pedido do laderic): no menu do pin de um card no mapa, **Criar zona deste card** entra direto no desenho de região já **ligada àquele card**, com o nome do card e a cor do tipo pré-preenchidos. Ao fechar, a zona já nasce sendo do card — clicar nela mostra e abre o card, igual à região ligada manualmente. Ctrl+Z por ponto continua valendo no desenho. O passo de mapas do tutorial menciona o caminho.

### Limitações

- O recorte é retangular (sem recorte livre nem remoção de fundo); o desenho é um quadrado de 512×512 sem camadas nem texto. Trocar de aba no editor não apaga o desenho, mas fechar o editor descarta o que não foi usado.

### Testes

- Teste novo em `v0642.test.ts`: palavra guarda/troca/tira símbolo, banco antigo sem a coluna completado sem apagar a palavra, save levando o símbolo, cópia do jogador só com o de língua pública, save antigo e símbolo sem imagem importando, textos pt/en.

## 0.6.41 — Ctrl+Z na região e grafo na home do mundo (2026-12-25)

### Corrigido

- **Desenhando região, Ctrl+Z agora volta o último ponto** (pedido do laderic testando as regiões: "enquanto eu estou fazendo as regioes do mapa n da para da ctrl z para voltar partes da regiao"). Um ponto por vez, até o começo, **sem sair do modo de desenhar**; **Ctrl+Y** (ou Ctrl+Shift+Z) refaz o ponto, ponto novo limpa o refazer e **Esc cancela o desenho inteiro**. Botões **Desfazer ponto / Refazer ponto** na barra da região, para quem não usa teclado, e a dica na tela avisa os atalhos.
- A **marcação de terreno** (polígono/retângulo/círculo, o outro desenho por cliques) ganhou o mesmo gesto: Ctrl+Z volta o vértice, Ctrl+Y refaz, Esc cancela (já cancelava) e botões de desfazer/refazer ponto sob a dica. Caminho/rio é arrasto à mão livre e a névoa já tem borracha — esses seguem como estavam. Fora de desenho, o Ctrl+Z do mapa continua desfazendo terreno/caminho/carimbo como antes.
- **Tutorial**: o passo dos mapas aninhados/regiões/névoa menciona o Ctrl+Z do ponto.
- **Grafo de relações saiu da barra lateral e foi para a home do mundo** (pedido do laderic: "acho melhor os grafos de relações invés de ter uma aba dele, você faça ele aparecer só na home do app"). O bloco fica na home, depois do mapa em destaque, com **busca, filtro por tipo, zoom, hover destacando vizinhos e clique no ponto abrindo o card** — e botão **Expandir grafo** para ver em tela cheia a partir da home (Esc ou **Fechar grafo** volta, sem recarregar a rede). Embutido, a roda do mouse rola a home e o zoom é **Ctrl + roda**, para o bloco não prender a rolagem. Mundo sem cards mostra o estado vazio digno dentro do bloco, sem quebrar a home; no **modo jogador** o grafo segue filtrado na origem (card secreto não é ponto nem linha). O passo do grafo no tutorial agora aponta para a home.

### Testes

- Teste novo em `v0641.test.ts` da lógica pura do desenho por pontos: desfazer um por vez até o começo, refazer na ordem, ponto novo limpando o refazer e textos pt/en dos botões/dica/tutorial.

## 0.6.40 — Língua inventada abre em mundo que já existia (2026-12-25)

### Corrigido

- **"Não consegui carregar a língua: no such column: world_id"** ao abrir a **Língua inventada** num mundo que já existia antes da 0.6.39. O banco antigo já tinha tabelas com os mesmos nomes das tabelas novas (língua, regiões, névoa, avisos dispensados) em formato antigo, sem as colunas novas — e a garantia só criava a tabela quando ela não existia, sem completar o que faltava. Agora a abertura do app **completa as colunas que faltam em todas essas tabelas, sem apagar dado**: a palavra antiga continua no dicionário (e ganha o mundo do card dela), a região e a névoa antigas continuam no mapa, e a **Revisão do mundo** abre no banco antigo também. A mesma garantia entrou nos caminhos de restaurar backup e importar mundo.

### Testes

- Teste novo em `v0640.test.ts` reproduzindo o banco antigo atualizado por cima (tabelas da v25 em formato antigo, com dado dentro): língua abre mantendo a palavra antiga e aceita palavra nova, revisão abre e dispensa aviso, mapa abre região/névoa antigas e aceita novas + pin aninhado, e abrir de novo é idempotente. Antes da correção, os 4 testes falhavam com o mesmo "no such column: world_id" do print. Núcleo **663/663**, mobile **60/60**, typechecks desktop e mobile verdes; sonda no app empacotado **10/10** partindo de banco voltado ao formato antigo: língua abre com a palavra antiga no dicionário, revisão e mapa abrem, sem erros de console.

## 0.6.39 — Revisão do mundo, mapas aninhados e língua inventada (2026-12-25)

### Novo

- **Revisão do mundo — Contradições** (item 1 da comparação com concorrentes, sem IA): o Atlas cruza cards, textos e eventos e aponta **furos prováveis** — morte antes do nascimento, idade escrita que não bate com nascimento + data atual, personagem em evento antes de nascer ou depois de morrer, pai/mãe novo demais ou morto antes do filho nascer, e aparência diferente entre card e texto (olhos verdes no card, azuis no capítulo). Cada aviso mostra onde está, clique abre o card/lugar, e **"Foi de propósito"** dispensa o aviso (fica guardado no mundo). Regras poucas e honestas, sem falso positivo em massa.
- **Árvore de família**: campos novos no Personagem — **Morte, Pai, Mãe, Cônjuge e Aparência** (mundos antigos ganham os campos sozinhos) — viram a árvore desenhada por **gerações empilhadas**, foto + nome + anos, cônjuge ao lado com linha tracejada, arrastar/zoom e clique abre o card. Personagem sem família não quebra nada.
- **Palavras repetidas**: botão discreto no **card e no capítulo** lista as palavras repetidas demais no texto, com **contagem, sinônimos em português** (lista própria) e os trechos onde aparecem ao clicar. Nada de popup sozinho atrapalhando a escrita.
- **Mapa aninhado** (item 3): um pin pode abrir outro mapa — cidade dentro do mundo, masmorra dentro da cidade. No menu do pin escolhe o mapa ligado; **2 cliques no pin entram** e a **trilha no topo** (mundo › cidade › masmorra) volta.
- **Regiões do mapa**: desenhe **áreas nomeadas e coloridas** clicando nos cantos, com card ligado opcional; mostrar/ocultar regiões, clicar numa região mostra nome/card e dá para apagar.
- **Névoa (fog of war)**: **pincel e borracha de névoa** com tamanho ajustável. No mestre ela fica translúcida para editar; no **modo jogador esconde de verdade** (inclusive pins, com borda borrada de névoa) e **vai junto na cópia do jogador**.
- **Língua inventada** (item 6), ligada ao card de **Idioma**: **dicionário** (palavra, significado, pronúncia, classe, com busca), **alfabeto próprio** (símbolo digitado ou imagem da biblioteca por letra), **tradutor** frase a frase nos dois sentidos pelo dicionário (palavra sem tradução fica marcada em vermelho, nunca inventada) e **gerador de nomes** com as sílabas das palavras do dicionário.
- **Modo jogador em tudo**: contradição, família, dicionário/alfabeto e regiões saem filtrados na origem — card secreto não gera aviso, não entra na árvore, língua secreta some e região de card secreto não aparece. Escritas novas travadas no modo jogador.
- **Tutorial** com 3 passos novos (revisão/família, mapas aninhados/regiões/névoa, língua inventada) — **31 passos**; quem já fez não é interrompido.

### Limitações

- Migração **v25** idempotente (tabelas de dispensas, regiões, névoa, dicionário e alfabeto + mapa aninhado no pin); tudo viaja no save .zip/backup e **save antigo importa** sem as tabelas novas. Mobile sem telas novas, núcleo e save compatíveis.
- Contradição de aparência lê a cor de olhos/cabelo da propriedade (campo Aparência) contra textos que mencionam o personagem pelo nome/menção — texto que não cita o nome não é cruzado. Idade só é conferida para personagem vivo.
- Tradutor é palavra/expressão a palavra pelo dicionário (sem gramática); alfabeto é A–Z. Névoa é grade de 128 colunas com borda borrada — esconde, mas não é máscara vetorial.

### Testes

- Núcleo **659/659** (10 testes novos em `v0639.test.ts`: contradições achadas/dispensadas/restauradas e modo jogador sem segredo, gerações da família, palavra repetida com sinônimos, pin aninhado com validação, região + filtro do jogador, névoa pintar/apagar/salvar, dicionário/alfabeto/tradutor/nomes, save + save antigo + cópia do jogador, migração idempotente, textos pt/en e tutorial), mobile **60/60**, typechecks desktop e mobile verdes.
- Sonda no app empacotado com cliques reais **25/25**: contradição achada e dispensada na tela, árvore desenhada, "casa" 12× com sinônimo no card, dicionário montado pela tela traduzindo "luz de escuridão segredo" → "sila na mor [segredo]", nomes gerados, região desenhada com 4 cliques, névoa pintada arrastando e salva (839 células), pin abrindo o mapa da cidade e trilha voltando, névoa opaca no modo jogador (pixel alfa 255), estatísticas da 0.6.38 seguindo vivas, sem erros de console.

## 0.6.38 — Estatísticas do mundo (2026-12-25)

### Novo

- **Estatísticas do mundo** (pedido do laderic: "uma forma de ver estatisticas do mundo do que vc fez"): ícone de barras na barra lateral abre o retrato do que já foi feito — **palavras escritas** (cards + capítulos), **cards** (canon/rascunho/secretos), **ligações e menções** entre cards e **anos de história** que a linha do tempo cobre, em números grandes.
- **Cards por tipo** com barra e palavras de cada tipo; **destaques clicáveis**: card mais ligado, mais mencionado e com mais palavras, tipo com mais cards, tag mais usada, **personagem mais velho** (com a idade na data atual do mundo), evento mais antigo e mais recente.
- **Atividade**: cards criados/editados nos últimos 7 e 30 dias, gráfico de barras dos últimos 12 meses e os cards mexidos por último — só o que as datas guardadas provam, sem histórico inventado.
- **Tudo que tem no mundo**: mapas, pins, quadros, eventos, aniversários, documentos, imagens, vídeos, tags, fichas, livros, capítulos, quests, sessões, tabelas próprias, jogadas de dados, pastas e tipos.
- No **modo jogador** as estatísticas saem filtradas na origem: card secreto não entra em nenhuma contagem nem destaque, e palavra de trecho secreto não conta.
- **Tutorial** com passo novo das estatísticas (28 passos; quem já fez não é interrompido).

### Limitações

- Sem migração nem tabela nova: é leitura do banco existente — save .zip e backup não mudam. Mobile sem tela nova, núcleo compatível.
- Palavras contam o texto dos cards e dos capítulos (propriedades de texto não entram); atividade usa a data de criação/edição dos cards.

### Testes

- Núcleo com 4 testes novos em `v0638.test.ts` (contagens/palavras/por tipo/destaques, modo jogador sem segredo, mundo vazio e atividade criado × editado, textos pt/en e passo do tutorial), mobile **60/60**, typechecks desktop e mobile verdes.
- Sonda no app empacotado com cliques reais **15/15**: tela abre com os números certos (7.381 anos de história), destaque clicado abre o card, modo jogador conta 3 cards e 0 secretos, tutorial com 28 passos e o passo 13 nas estatísticas, sem erros de console.

## 0.6.37 — Ir direto ao mês certo na grade do calendário (2026-12-24)

### Novo

- **"Ir para" na grade do calendário** (pedido do laderic: em mundo de anos longos, passar mês a mês apertando o botão não serve): na aba **Calendário** da Linha do tempo, digite o **dia (opcional), o mês e o ano** e aperte **Ir** (ou Enter) para pular direto àquele mês, com o dia digitado **destacado** na grade. O ano pode ser o **absoluto** (7501) ou o **ano dentro da era** — pelo seletor ("Ano da era 11E") ou digitando do jeito que a data aparece na tela (**501 11E**). Ano fora da era ou texto que não é ano mostra aviso e **não pula** para o mês errado.
- **Busca de evento/aniversário na grade**: campo de busca pelo nome (sem diferenciar acento nem maiúscula — "coroacao" acha "A coroação"), com lista de resultados mostrando a data de cada achado; clicar num resultado leva a grade ao mês dele e destaca o dia. Aniversário sem ano conhecido pula para o mês, no ano que está na tela. No **modo jogador**, a busca só enxerga o que o jogador pode ver — trecho secreto não aparece nem é achado.
- **Saltos rápidos de ano**: botões **−100, −10, −1, +1, +10 e +100 anos** ao lado de mês anterior/seguinte e "Hoje no mundo".
- **Tutorial**: o passo da grade de calendário agora menciona o "Ir para", a busca e os saltos (continua com 27 passos; quem já fez não é interrompido).

### Limitações

- A busca mostra até 12 resultados por vez, os que começam com o texto buscado primeiro; refine o nome se houver muitos achados.
- Sem migração: é só navegação na grade — banco, save .zip e backup não mudam. Mobile sem tela nova, núcleo/banco/save compatíveis.

### Testes

- Núcleo **645/645** (10 novos em `v0637.test.ts`: ano de era virando ano absoluto inclusive era regressiva, ano fora da era recusado, campo digitado aceitando "501 11E" e recusando texto, busca sem acento com ordem e limite, textos pt/en), mobile **60/60**, typechecks desktop e mobile verdes.
- Sonda no app empacotado com cliques/teclas reais **20/20**: digitar 120 e cair em Janeiro do ano 120 de uma vez, voltar digitando "501 11E" com o dia destacado, seletor de era (ano 1 da 11E), ano inválido avisando sem pular, saltos ±100 anos, busca "coroacao" levando ao mês do evento com destaque, busca de aniversariante levando ao mês/ano dele e modo jogador sem vazar o trecho secreto na busca.

## 0.6.36 — Markdown e grade de calendário com eras (2026-12-24)

### Novo

- **Importar/exportar Markdown** (item 1 da lista dos concorrentes, escolha do laderic junto com o item 2): na tela **Importar ou Exportar**, a seção **Markdown (Obsidian e afins)** exporta os cards de um mundo como **arquivos .md num .zip** — um por card, com frontmatter (título, tipo, tags), propriedades legíveis, texto com menções virando **[[links]]** e tags #tag, e as capas na pasta **`anexos/`** referenciadas no arquivo. No **modo jogador a exportação sai filtrada**: card secreto e trecho `||…||` não entram.
- **Importar notas Markdown**: arquivos **.md** (vários de uma vez), um **.zip de notas** ou uma **pasta inteira** viram cards — título do frontmatter, do primeiro `# Título` ou do nome do arquivo; **[[links]] viram menções** quando o card existe ou entra junto na mesma importação; **#tags viram tags**; frontmatter simples (**tipo/type, tags**) é respeitado. Título repetido segue a escolha na tela: **pular, atualizar ou criar outro**. Arquivo ruim entra na lista de falhas do resumo e **não derruba a importação inteira**. No modo jogador, importar é recusado (só leitura).
- **Grade de calendário** (a outra metade do reel do LegendKeeper): aba **Calendário** na Linha do tempo com o **mês desenhado em grade** — dias da semana do calendário do mundo, **eventos e aniversários dentro dos dias**, navegar mês anterior/seguinte, voltar para a **data atual do mundo**, clicar num evento abre o card ligado (ou a edição) e clicar num dia prepara um evento novo naquela data. Evento com duração aparece no dia em que começa dentro do mês.
- **Eras**: em **Configurar calendário**, lista de eras com **sigla, nome e ano em que começa** (ex.: 1E Primeira Era, 11E Décima Primeira Era) — a data passa a mostrar o **ano dentro da era** ("ano 501 11E") na linha do tempo, nos aniversários e na grade. **Era regressiva** cobre os anos de antes, contando para trás. Mundo sem eras continua exatamente como antes.
- **Calendários prontos**: botões para aplicar um calendário **gregoriano** (o real) ou um **de fantasia** (13 meses de 28 dias, duas luas) no rascunho da configuração — eras e data atual ficam, e só vale depois de salvar.
- **Tutorial atualizado**: de 25 para **27 passos**, com a grade de calendário/eras e o Markdown. Quem já fez não é interrompido.

### Limitações

- Markdown exporta os **cards** do mundo (não mapas, quadros, livros nem fichas); a capa vai em `anexos/`, mas imagens dentro do texto do card não existem no modelo atual. Importar não traz imagens das notas — `![[imagem]]` fica como texto.
- Na importação, a formatação Markdown (negrito, listas, títulos internos) fica **como texto** no card; o que vira estrutura é título, tipo, tags e [[links]]. Link para card que não existe fica escrito `[[Nome]]`, sem inventar card.
- A grade mostra o evento no dia em que ele começa dentro do mês (não pinta todos os dias da duração).
- Sem migração nova: as eras moram na configuração do calendário do mundo (JSON), viajam no save .zip e no backup, e save antigo importa sem eras. Mobile sem tela nova, núcleo/banco/save compatíveis.

### Testes

- Núcleo **635/635** (11 novos em `v0636.test.ts`: exportar .md com frontmatter/[[menção]]/#tag/capa em anexos, modo jogador sem segredo, importar com links entre notas e tipo do frontmatter, título repetido nos três modos, pasta e .zip de notas com arquivo ruim sem derrubar, era formatando a data e regressiva, grade com o dia 1 no dia da semana certo, presets válidos, eras no save e configuração antiga sem quebrar, textos e passos novos; testes do tutorial da 0.6.26/0.6.35 acompanharam a renumeração); mobile **60/60**; typechecks do desktop e do mobile verdes.
- Sonda no app empacotado com cliques reais: exportar Markdown e conferir o arquivo, importar .md de exemplo virando card com menção, abrir a grade e navegar meses, configurar era e ver a data com sigla, modo jogador sem segredo — capturas conferidas.

## 0.6.35 — Capa por miniaturas, título sempre visível, aniversários em linha separada e tutorial atualizado (2026-12-24)

### Corrigido

- **Capa escolhida vendo a imagem** (print do laderic testando a 0.6.34: "capa de evento deve aparecer uma interface semelhante ao da biblioteca, só o título da imagem é ruim, no card também"): a capa do **evento** saiu da lista de títulos e agora abre a **biblioteca com grade de miniaturas** — busca, filtro, enviar imagem nova ou importar por link dentro do próprio seletor, imagem atual destacada e botão de ficar sem capa. O mesmo seletor vale para a **capa do card** e ganhou botão também no **banner do mundo** (antes só dava para enviar arquivo). Bloco da Wiki, imagem do livro, fundo de mapa e quadro já escolhiam por miniatura e continuam iguais.
- **Título do evento sempre visível na vista horizontal** (outro print dele: o evento pequeno virava uma marquinha sem nome): quando o nome não cabe dentro da barra, ele aparece **escrito ao lado da marca** — à direita, ou à esquerda perto da borda — em qualquer zoom, e clicar no nome abre o evento igual à barra. O título ao lado também conta como espaço: eventos vizinhos **descem de faixa** em vez de um nome ficar por cima do outro.

### Novo

- **Aniversários em linha do tempo separada** (referência que ele mandou): a Linha do tempo ganhou abas **Eventos / Aniversários**. Na de aniversários, cada personagem é um **ponto no ano em que nasceu**, com **etiqueta em pílula de foto + nome** ligada ao ponto por uma linhazinha, **empilhada em alturas diferentes** quando as datas são próximas. Juntando gente demais, o excedente vira um **selo "+N"** — clicar mostra todos, com botão de recolher. Zoom com botões e Ctrl+roda, marcas de ano no eixo, clicar na etiqueta abre o card, e a lista de aniversários (quantos dias faltam, idade) continua embaixo. Quem não tem ano de nascimento aparece só na lista, com aviso. **Modo jogador**: personagem secreto não aparece na linha nem na lista.
- **Tutorial atualizado** (lembrete dele: "lembre-se de atualizar o tutorial com novas funções"): o passeio foi de 20 para **25 passos curtos e puláveis**, com as funções desde a 0.6.26 — **geradores e tabelas, modo jogador com segredos, Wiki nova com blocos, grafo de relações, menção com cartãozinho, linha do tempo visual, aniversários em linha separada e capa por miniaturas** — em português e inglês. Quem já fez o tutorial **não é interrompido**; rever pelo botão mostra o tour atualizado.

### Limitações

- A etiqueta de aniversário mostra foto e nome; a data completa está no balãozinho ao passar o mouse e na lista abaixo.
- Grade de calendário mensal e eras/calendários prontos continuam para uma próxima rodada, como combinado.

### Testes

- Núcleo **624/624** (9 novos em `v0635.test.ts`: título dentro/fora da barra, título sem sobrepor o vizinho descendo de faixa, título à esquerda na borda, zoom trazendo o título para dentro, linha de aniversários com etiquetas empilhadas sem cruzar, selo +N e expandir mostrando todos, sem ano fora do eixo, textos pt/en e passos novos do tutorial; teste do tutorial da 0.6.26 acompanhou a renumeração); mobile **60/60**; typechecks do desktop e do mobile verdes. Sem migração nova; banco e save intactos.
- Sonda no app empacotado com cliques reais: capa do evento escolhida **pela grade de miniaturas** (sem lista de títulos), capa do card idem, vista horizontal com o evento pontual mostrando **o título visível ao lado da marca** e o longo com o título na barra, aba de aniversários separada com etiquetas de foto+nome empilhadas, selo +N expandindo, clique na etiqueta abrindo o card, modo jogador sem aniversário secreto, tutorial abrindo com **25 passos** e passando pelos novos — capturas conferidas de perto.

## 0.6.34 — Linha do tempo visual: cards, duração e barras (2026-12-24)

### Novo

- **Linha do tempo visual** (referência: reel do LegendKeeper que o laderic mandou, escolha dele "Faz a linha do tempo visual completa"): os eventos viram **cards num eixo vertical** com marcador em losango, a **data à esquerda do eixo** e o **salto de tempo escrito** entre um evento e o anterior ("1.437 anos depois", "5 meses depois", "no mesmo dia"), calculado pelo **calendário de fantasia do mundo**. Cada card tem **imagem de capa** (capa própria do evento ou a do card ligado; sem foto, a imagem base do tipo), ícone, título, data e descrição — no tema pergaminho do Atlas. Evento antigo sem capa continua aparecendo normal, sem imagem quebrada.
- **Evento com duração**: no criar/editar, marcar **"Evento com duração (tem fim)"** e escolher a data do fim — guerra de **2 anos**, era de **504 anos**. A duração aparece escrita no card ("Sexta, 1 de Janeiro, ano 2560 – Quinta, 1 de Janeiro, ano 2562 (2 anos)"). Fim antes do começo é recusado com aviso. Evento pontual continua igual.
- **Vista horizontal de duração e sobreposição**: alternador **Vertical/Horizontal** nos eventos. Na horizontal, cada evento vira uma **barra sobre a grade do tempo** (marcas de ano tracejadas), os longos ocupam faixas compridas, os pontuais viram marcas curtas e os que **se sobrepõem ficam em faixas separadas**, sem esconder um ao outro. **Zoom** com botões −/+/⛶ (e Ctrl+roda do mouse) comprime milênios na tela ou aproxima até os dias, rolando para o lado.
- **Evento ligado a card com cor própria**: no formulário, **card ligado**, **capa do evento** (da biblioteca de imagens) e **cor do evento** (cores prontas ou cor livre) — a cor aparece no marcador, no topo do card e na barra. **Clicar no evento abre o card ligado** (na vertical e na horizontal); sem card, clicar abre a edição. Agora também dá para **editar um evento** existente (botão ✎), não só criar e apagar.
- **Modo jogador**: trecho `||secreto||` do título/descrição some, evento ligado a **card secreto perde o vínculo e a capa** na vista do jogador e na **cópia exportada** (a imagem nem viaja no arquivo), e a tela fica **só leitura** (sem formulário nem configurar calendário). Aniversários, missões, sessões e o calendário (meses, dias da semana, luas, data atual) continuam como estavam. Passo da linha do tempo do **tutorial atualizado**.

### Limitações

- Na vista horizontal com milênios na tela, um evento curto (2 anos numa história de 5.000) vira uma marquinha sem nome dentro — o nome está no balãozinho ao passar o mouse e aparece ao aproximar o zoom. É a compressão honesta da escala.
- A capa do evento é escolhida entre as imagens já na biblioteca do mundo; para uma imagem nova, adicione antes na Galeria/Biblioteca.
- Grade de calendário mensal e eras/calendários prontos (do mesmo vídeo) ficam para uma próxima rodada, como combinado.

### Testes

- Núcleo **615/615** (6 novos em `v0634.test.ts`: migração v24 e ensure idempotente, duração/salto escritos em pt/en, barras com sobreposição em faixas e zoom, criar/editar com duração/cor/capa/card e recusas, save levando tudo, save antigo sem as colunas importando pontual, modo jogador e cópia sem vazar card/capa/trecho secretos, textos pt/en); mobile **60/60**; typechecks do desktop e do mobile verdes. Migração **v24** (colunas anuláveis em `timeline_events`; evento antigo continua pontual, sem cor e sem capa).
- Sonda no app empacotado com cliques reais: criar evento com duração/cor/capa/card ligado **pela tela**, card com capa e "(2 anos)", salto "4.436 anos depois", alternar para horizontal e ver as barras, zoom esticando, enquadrar, clicar na barra e abrir o card ligado, modo jogador sem card/trecho secretos e sem formulário, sair e o formulário voltar — **18/18**, sem erros de console. Capturas conferidas.

## 0.6.33 — Ctrl+Z desfaz a marcação de trecho secreto (2026-12-23)

### Corrigido

- **Ctrl+Z agora desfaz a marcação de trecho secreto até o texto inicial** (o laderic testou a 0.6.32 e achou: depois de selecionar um pedaço e clicar em **Marcar trecho secreto**, o Ctrl+Z não voltava ao texto de antes). A marcação era feita trocando o texto por código, o que apagava a pilha de desfazer do editor. Agora ela entra como uma edição normal do texto: **um Ctrl+Z tira os `|| ||` de uma vez**, voltando ao texto exatamente como estava, e o **Ctrl+Y refaz** a marcação. O salvamento automático continua igual — marcar, desfazer e refazer salvam do mesmo jeito.

### Testes

- Sonda no app empacotado com teclado e mouse reais: selecionar o trecho com Shift+setas, clicar em Marcar trecho secreto, conferir os `|| ||` e o salvamento, **Ctrl+Z voltando ao texto inicial exato**, **Ctrl+Y reaplicando**, Ctrl+Z de novo, marcar outra vez e desfazer — **14/14**, sem erros de console. Capturas conferidas.
- Núcleo 609/609 e mobile 60/60; typechecks do desktop e do mobile verdes. Sem migração nova; banco e save intactos.

## 0.6.32 — Cartãozinho da menção abrindo de verdade e clique como hyperlink (2026-12-23)

### Corrigido

- **Passar o mouse na menção agora abre o cartãozinho no uso real** (o laderic testou a 0.6.31 no PC dele e não abria): no editor do card e no capítulo, mexer o mouse dentro da menção cancelava a abertura antes dela acontecer — só abria se o mouse chegasse e ficasse perfeitamente parado, que foi como a sonda antiga testava. Agora o movimento natural até a menção (e a tremidinha em cima dela) abre o cartão numa pausa curta, mover para dentro do cartão não fecha, tirar o mouse fecha e **Esc fecha** — no card, no capítulo (inclusive foco), na Wiki e no documento, para menção azul e tag laranja. O cursor vira mãozinha sobre a menção, como link.
- **Clicar na menção funciona como hyperlink**: clique na menção azul **vai para o card** e na tag laranja **vai para a tela de Tags**, também dentro do editor do card e do capítulo (antes, no editor, clicar só colocava o cursor). Clicar fora da menção continua colocando o cursor para editar, e **arrastar para selecionar texto não navega**. Para editar o nome dentro de uma menção, clique ao lado dela e use as setas do teclado.
- **Modo jogador** continua igual: menção a card secreto sem link nem cartão, e o cartão de card público sem o botão Editar aqui.

### Limitações

- Como clicar na menção navega, não dá para posicionar o cursor clicando bem no meio do nome dela; clique ao lado e entre com as setas.
- A sensação no Windows com os mundos dele só o teste do laderic prova; aqui foi reproduzido o defeito no pacote da 0.6.31 e conferida a correção no pacote novo, com movimento de mouse natural.

### Testes

- Sonda no app empacotado com **movimento de mouse natural** (caminho em vários passos com tremida e pausas, mexendo dentro da menção): na 0.6.31 o cartão **não abria** no editor/capítulo/tag e o clique não navegava (12/18); na 0.6.32, **20/20** — hover abre no card, tag, capítulo, Wiki e modo jogador, mover para dentro não fecha, tirar fecha, arrastar selecionando não navega, clique fora só coloca o cursor, clique na menção vai para o card, clique na tag vai para Tags, segredo fora no modo jogador, sem erros de console. Capturas conferidas.
- Núcleo 609/609 e mobile 60/60; typechecks do desktop e do mobile verdes. Sem migração nova; banco e save intactos.

## 0.6.31 — Menção em linha com cartãozinho e fim da importação da v1 (2026-12-23)

### Novo

- **Um texto só, com a menção colorida no próprio texto** (pedido do laderic a partir da referência do app "The Autor"): antes eram **dois textos** — o editor em cima e um bloco "Leitura" embaixo repetindo tudo só para a menção ficar clicável. Agora o card e o capítulo têm **um texto único editável**: a **menção fica azul** e a **tag laranja** no lugar, enquanto escreve. **Passar o mouse** sobre a menção abre um **cartãozinho flutuante** no estilo da referência (tema pergaminho do Atlas): **foto de capa ou imagem base do tipo**, **tipo em caixa-alta**, **nome**, **resumo curto** e os botões **Editar aqui** (título e texto editáveis no próprio cartão, com o mesmo autosave, sem sair da tela) e **Abrir card**. O cartão não pisca ao mover o mouse para dentro dele, some ao tirar o mouse, **Esc fecha** e ele não sai da tela nas bordas. Na **tag**, o cartão mostra a descrição (se tiver), **quantos cards têm a tag** e a lista curta clicável. Vale no **card**, no **capítulo** (inclusive no modo foco), na **Wiki** e no **documento de texto**; clicar na menção continua abrindo o card/artigo e na tag continua indo para a tela de Tags. No editor, clicar continua colocando o cursor para editar — abrir é pelo cartão.
- **Modo jogador**: menção a card secreto **não vira link nem cartão** em nenhuma superfície, o resumo do cartão sai **limpo de trecho secreto** em qualquer modo, o botão **Editar aqui some** no modo jogador e a menção `@CardSecreto` em texto puro (capítulo) **sai inteira** da leitura do jogador e da cópia exportada — o nome do segredo não aparece.

### Removido

- **Importação do Atlas antigo (v1)**: as opções "backup JSON da v1" e "banco atlas.db da v1" saíram da tela **Importar ou Exportar**, junto com o importador, os canais internos e os textos — o Atlas v1 foi apagado do GitHub e ninguém mais tem acesso a ele (decisão do laderic). **Nada muda** para quem já usa: importar **save .zip** (completo e de um mundo), **cópia do jogador**, **backup automático** e os **mundos já importados** continuam exatamente iguais, e o banco não foi tocado (sem migração nova).

### Limitações

- No editor, a cor da menção/tag é pintada num fundo alinhado ao texto; o corretor ortográfico continua funcionando, mas o sublinhado dele pode ficar menos visível sobre a menção colorida.
- "Editar aqui" edita título e texto do card; tipo, pasta, propriedades e capa continuam no editor do card (botão Abrir card).
- A sensação do hover com os mundos dele no Windows só o teste do laderic prova; aqui foi verificado no app empacotado com mouse real.

### Testes

- 6 testes novos no núcleo (`v0631.test.ts`: separar menção/tag do texto puro com título mais longo primeiro e juntar de volta igual, card fora da lista — secreto no modo jogador — não virando menção, fundo do editor espelhando o texto editável com o id da menção, resumo do cartão limpo de segredo e sem `@`, menção secreta saindo do texto puro, textos pt/en). Testes do importador da v1 removidos junto com ele.
- Sonda no app empacotado com mouse real: card sem bloco de leitura duplicado, menção azul e tag laranja no texto único, hover abrindo o cartão (foto base, tipo, resumo sem segredo), mover o mouse para dentro sem fechar, Editar aqui salvando, Esc fechando, cartão da tag com contagem, Abrir card, capítulo e Wiki com hover, modo jogador sem nome/link/cartão do segredo e sem Editar aqui. Capturas conferidas.

## 0.6.30 — Grafo de relações (2026-12-23)

### Novo

- **Grafo de relações** (da lista da pesquisa de concorrentes — Obsidian, Codex Cryptica, World Anvil e Campfire têm; o Atlas não tinha): nova seção na barra lateral mostrando os cards do mundo como uma **rede** — cada card é um ponto com a **foto ou imagem base do tipo**, cor do tipo e nome, e cada linha é uma **ligação de verdade**: **menção no texto**, **ligação do quadro**, **propriedade que aponta para outro card** (campo de card e inventário) e **bloco de link da Wiki**, cada tipo de ligação com seu traço na legenda. Card sem vínculo aparece como ponto solto — nada é inventado. A rede **se organiza sozinha** (layout por forças, sem biblioteca nova): **arrastar move a vista**, **roda do mouse dá zoom** (com botões +/− e enquadrar), **arrastar um ponto afasta ele** e a rede se ajeita em volta, **passar o mouse destaca o card e os vizinhos** esmaecendo o resto, **clicar seleciona** e mostra tipo, nº de ligações e botão **Abrir card** (duplo clique abre direto). **Filtro por tipo** nos chips da legenda (com a cor de cada tipo) e **busca por nome** destacando o ponto. Mundo grande não trava: acima de 250 cards a tela mostra os **mais ligados**, avisa o corte e o filtro por tipo traz os outros. **Modo jogador respeitado**: card secreto não aparece como ponto nem linha (filtrado na origem, como o resto), e a tela é só leitura. No celular não há tela nova, mas núcleo, banco e save são compatíveis — nenhuma migração nova.

### Limitações

- O grafo mostra as ligações que já existem; criar ligação continua sendo no texto (@), no quadro, na propriedade ou no bloco da Wiki — não dá para desenhar linha nova direto no grafo.
- Acima de 250 cards visíveis, o corte mostra os mais ligados; cards isolados de mundo enorme só aparecem filtrando por tipo.
- A sensação da rede com os mundos dele no Windows só o teste do laderic prova; aqui foi verificado no app empacotado com cliques e arrastos reais.

### Testes

- 5 testes novos no núcleo (`v0630.test.ts`: montagem dos 4 vínculos reais sem inventar linha e mesmo par por dois caminhos virando uma linha só, modo jogador sem nó/linha secreta e título limpo com ligação pública intacta, filtro por tipo/vizinhos/busca/corte nos mais ligados, layout por forças assentando e respeitando nó segurado, textos pt/en).
- Sonda no app empacotado com cliques e arrastos reais: abrir o grafo com mundo de exemplo, zoom, arrastar vista e nó, passar o mouse destacando vizinhos, clicar no nó e abrir o card, filtrar por tipo, ligar o modo jogador e conferir o segredo fora. Capturas conferidas.

## 0.6.29 — Wiki com página e caixa de informações (2026-12-20)

### Novo

- **Wiki redesenhada** (referência do LegendKeeper que o laderic mandou — "essa é a aparência e forma de fazer que queria que a Wiki parecesse e funcionasse"): a página do card na Wiki agora abre com **banner de capa** (foto do card ou imagem base do tipo) com o **título sobreposto** e degradê para o fundo, e o conteúdo em **duas colunas** — o texto principal à esquerda, com respiro, fonte serifada e **links internos sublinhados** no meio do texto, e à direita a **caixa de informações**: cartão de borda fina com a imagem, as **propriedades do tipo virando blocos rotulados em caixa-alta** e os blocos próprios, separados por linhas finas. Clicar num link (menção no texto, propriedade de card ou bloco de link) **abre a página daquilo no mesmo layout**, com botão **Voltar**. O tema continua o do Atlas (pergaminho, escuro ou claro) — a referência é a forma, não as cores.
- **"+ Adicionar bloco" na caixa**: monte a caixa do seu jeito com bloco de **texto livre com rótulo próprio** (ex.: "Frase de efeito", "Descrição física"), bloco de **imagem da biblioteca do mundo** e bloco de **link para outro card** (ex.: "Classe" apontando para o card da classe). Blocos **editáveis, removíveis (com confirmação) e reordenáveis** pelas setinhas, salvos no mundo (migração v23, tabela `wiki_blocks`) e viajando no **save .zip e no backup**; save antigo sem a tabela continua importando. As propriedades existentes aparecem sozinhas, sem remontar nada. A imagem de um bloco fica protegida na biblioteca (não apaga por acidente) e os blocos de texto/link também entram na **wiki em PDF**.
- **Modo jogador respeitado**: card secreto não aparece na Wiki no modo jogador nem devolve bloco nenhum, **trecho `||…||` some do texto, do rótulo e do bloco**, bloco de link para card secreto sai da caixa, a caixa vira só leitura e a **cópia do jogador exportada não vaza bloco secreto** (a imagem de bloco de card público vai junto). No celular não há tela nova, mas núcleo, banco e save são compatíveis.

### Limitações

- O texto do card continua se editando no card — na Wiki só a caixa de informações é montável. Bloco de imagem não entra na wiki em PDF (só texto e link, como rótulo/valor).
- A sensação da página nova com os cards dele no Windows só o teste do laderic prova; aqui foi verificado no app empacotado com cliques reais.

### Testes

- 8 testes novos no núcleo (`v0629.test.ts`: migração v23 e ensure idempotente, blocos de texto/imagem/link criando/listando/editando/reordenando/removendo e morrendo com o card, recusas de bloco sem rótulo/texto/imagem/destino, modo jogador sem bloco de card secreto nem trecho nem link para segredo com a mídia do bloco público visível, save levando os blocos e importando de volta, cópia do jogador sem vazamento, save antigo sem `wiki_blocks` importando, blocos na wiki em PDF, textos pt/en). Expectativas de versão de migração atualizadas para a v23 nos testes antigos.
- Sonda no app empacotado com cliques reais: abrir a Wiki, ver banner + duas colunas + caixa, clicar link interno e voltar, adicionar bloco de texto e de imagem, editar, remover, ligar o modo jogador e conferir o segredo fora.

## 0.6.28 — Modo jogador com segredos (2026-12-19)

### Novo

- **Segredos no card** (pedido do laderic depois da pesquisa de concorrentes — LegendKeeper, Kanka e World Anvil têm modo jogador/leitor, o Atlas não tinha): marque um **card inteiro como segredo** pelo botão no editor (**Marcar como segredo**), com selo **🔒 Segredo** na lista, na home e na galeria. Ou marque só um **trecho do texto**: selecione o pedaço e clique em **🔒 Marcar trecho secreto** — o trecho fica entre `|| ||`, visível editando e **destacado com 🔒 na leitura**, e o resto do card continua aparecendo. A marcação vale também em propriedades de texto e, por segurança, em outros textos do mundo (evento, quest, sessão, capítulo, ficha, tabela própria, rótulo de ligação): onde houver `||…||`, o jogador não vê. Menção ou tag dentro de trecho secreto não vira link nem entra na lista de tags; menção a card secreto também sai da visão do jogador.
- **👁 Modo jogador**: botão na barra do topo que mostra o mundo **como os jogadores veem**, com **faixa bem visível** ("Modo jogador ligado — segredos escondidos, só leitura") e botão **Sair do modo jogador**. Ligado, cards secretos e trechos marcados somem de verdade — filtrados na origem, não só escondidos na tela — da **lista de cards, home do mundo (Destaques/Fixados/Recentes e contagens), busca (nem o resultado nem o trecho vazam), card aberto, menções e backlinks, tags, quadro (nós e ligações), pins e contagem do mapa, linha do tempo e aniversários, quests e sessões, wiki, biblioteca de mídia, fichas, livros e capítulos, documentos de texto, histórico de versões e revisões, metas diárias e paleta de comandos (Ctrl+K)**. A tela vira **só leitura** (o processo principal recusa escritas), para nunca gravar o texto limpo por cima do segredo; **rolar dados e tabelas continua**, porque é o jogo acontecendo. Exportações geradas com o modo ligado saem filtradas. Desligar volta tudo exatamente como estava, sem perder nada; **reabrir o Atlas sempre começa no modo do mestre** e trocar de mundo sai do modo.
- **Exportar cópia do jogador (sem segredos)**: em **Importar ou Exportar**, ao lado do save de um mundo, o novo botão gera o **save .zip do mundo sem os segredos** — cards secretos fora, trechos removidos, e nada vazando por **histórico de versões/revisões, mídia que só os segredos usam (ou solta na biblioteca), ligações, nós do quadro, pins, vínculos de quest/evento ou índice de busca**. É o arquivo para mandar para os jogadores importarem no Atlas deles (inclusive no celular: o segredo não está no arquivo). O **mundo original não muda**, e o save normal e o backup continuam levando tudo, segredos incluídos. Migração v22 (`cards.secret`); no celular não há tela nova, mas núcleo, banco e save são compatíveis.

### Limitações

- Segredo só é protegido onde foi marcado: texto livre que nomeia o segredo sem `||…||` (num capítulo, quest ou evento) continua visível — marque o trecho. Documento PDF/imagem e ficha PDF importada não têm marcação própria: o conteúdo interno do arquivo não é filtrado (abrir no programa externo fica bloqueado no modo jogador).
- Mídia solta na biblioteca fica fora do modo jogador e da cópia exportada, mesmo sem ser secreta, porque não dá para saber se é arte de um segredo. Histórico de versões e revisões somem no modo jogador e na cópia.
- A cópia do jogador mantém o mesmo mundo: importar no mesmo Atlas onde o mundo original já existe é pulado, como qualquer save de mundo repetido — ela é para o Atlas dos jogadores.
- A sensação de mestrar compartilhando a tela no Windows só o teste do laderic prova; aqui foi verificado no app empacotado com cliques reais.

### Testes

- 7 testes novos no núcleo (`v0628.test.ts`: migração v22 e ensure idempotente, trecho `||…||` removido e sem fechamento escondendo até o fim, menção/tag dentro de trecho não virando link/tag, modo jogador escondendo card e trecho em lista/home/busca/card/menções/tags com desligar restaurando, quadro e mapa sem nó/ligação/pin secretos, histórico e mídia só de segredo fora, cópia do jogador em manifesto e ZIP sem card/trecho/mídia/histórico secretos importada num banco limpo sem a busca achar segredo, save normal e backup completo com modo ligado filtrando só aquele mundo). Expectativas de versão de migração atualizadas para a v22 nos testes antigos.
- Núcleo 597/597, mobile 60/60, typechecks do desktop e do mobile verdes.
- Sonda no app empacotado com cliques reais (23 conferências): criar mundo e cards, marcar trecho pela seleção e conferir o destaque, marcar card secreto e ver o selo, ligar o modo jogador e conferir faixa, lista, busca por trecho e por título secreto, card aberto só leitura, quadro, mapa, wiki e home sem segredo, tela de exportação com a cópia do jogador, desligar e ver card e trecho de volta. Capturas conferidas.

## 0.6.27 — Geradores e tabelas próprias (2026-12-18)

### Novo

- **Geradores e tabelas** na aba **Dados** (pedido do laderic depois da pesquisa de concorrentes — World Anvil, Kanka, Codex Cryptica, Azgaar e One Tools Pro têm geradores e tabelas, o Atlas não tinha): uma seção nova na mesma aba, perto da bolinha flutuante e do histórico, sem lotar a barra lateral com mais um ícone. **Geradores prontos** em português (e inglês na interface en), com conteúdo original escrito para o Atlas: **nome de pessoa**, **nome de lugar**, **nome de taverna**, **NPC rápido** (nome, ocupação, traço marcante, o que quer e um segredo leve), **loot/tesouro** (item, detalhe e valor), **clima** (céu e o efeito na prática), **rumor/boato** e **gancho de aventura** (quem pede, o problema e a recompensa). Cada resultado tem **gerar de novo** com um clique, **copiar** o texto e, onde faz sentido, **criar card** a partir do resultado — o NPC vira card de Personagem com o texto dentro, o loot vira Item, os nomes viram Personagem/Lugar e o rumor vira Lendas (clima e gancho são só para copiar). Tudo offline, sorteio honesto.
- **Tabelas próprias do usuário**: criar tabela com **nome e itens um por linha** (encontros, tesouros, nomes da campanha, o que quiser), **rolar** e sair um item sorteado, **editar**, **duplicar** e **apagar** com confirmação. As tabelas moram no mundo (migração v21, tabela `roll_tables`) e **viajam no save .zip e no backup** como o resto. Rolar numa tabela entra no **mesmo histórico da aba Dados**, com data, horário e o rótulo "nome da tabela: item sorteado" ao lado das jogadas de dados. Tabela sem nome ou sem itens é recusada com aviso nos dois idiomas. No celular ainda não há a tela, mas o núcleo, o banco e o save são compatíveis — as tabelas viajam e voltam sem perder nada.

### Limitações

- Os geradores são listas que combinam pedaços, não um catálogo infinito: com o tempo um nome ou traço pode repetir, e é aí que as tabelas próprias entram. Não dá para editar o conteúdo dos geradores prontos (só criar tabelas suas).
- Criar card a partir do resultado usa o tipo padrão correspondente (Personagem, Lugar, Item, Lendas); se o tipo foi apagado do mundo, o card nasce sem tipo.
- A sensação de usar mestrando, com os nomes e tabelas dele no Windows, só o teste do laderic prova; aqui foi verificado no app empacotado com cliques reais.

### Testes

- 8 testes novos no núcleo (`v0627.test.ts`: migração v21 e ensure idempotente, todo gerador devolvendo título e texto válidos em pt/en com variedade, NPC/loot/nomes/rumor virando card e clima/gancho só copiando, tabela criando/listando/editando/duplicando/apagando no mundo certo, recusas de tabela sem nome ou vazia, rolagem sorteando com todas as posições alcançáveis e gravando no histórico, save do mundo levando as tabelas e a importação trazendo de volta com o rótulo, textos pt/en). Expectativas de versão de migração atualizadas para a v21 nos testes antigos.
- Sonda no app empacotado com cliques reais: gerar NPC, gerar de novo, copiar, criar card do resultado, criar tabela própria, rolar nela e ver no histórico, editar e apagar.

## 0.6.26 — Tutorial guiado atualizado com as coisas novas (2026-12-16)

### Novo

- **Tutorial guiado atualizado** (pedido do laderic: "atualiza o tutorial com as coisas novas"): o passeio foi de 16 para **20 passos curtos**, na ordem da barra lateral e ainda pulável a qualquer momento (botão Pular ou Esc). O passo de **Cards** agora conta que card sem foto mostra a **imagem base do tipo** e que a foto própria ganha; o de **Mapas** ganhou o **pincel de terreno com costa automática** (pintar a terra monta a ilha, a borracha corta baías) e um passo novo de **carimbos** (Shift+clique/Shift+arrastar seleciona vários, Delete apaga juntos, Ctrl+Z desfaz). Entraram os passos de **Documentos** (guardar PDF/Word/texto/imagem, consultar dentro do Atlas e copiar texto do PDF com Ctrl+C) e de **Dados** (ativar, bolinha flutuante com menu radial, quantidade/modificador, rolagem com física e som), com um passo para os **Dados Assimilação** (símbolos de sucesso, fracasso e mudança) e o **histórico** na aba. Textos em português e inglês. Quem já viu o tutorial antigo não é interrompido: rever pelo botão na tela Sobre ou em Configurações mostra o passeio inteiro, já com os passos novos no caminho.

### Testes

- Sonda no app empacotado com cliques reais percorrendo o tutorial atualizado: os 20 passos aparecendo na ordem, os passos novos de Documentos e Dados abrindo as seções e destacando os botões, pular funcionando e textos em português e inglês.
- 4 testes novos no núcleo (`v0626.test.ts`: os 20 passos com título e texto nos dois idiomas, imagem base/terreno/carimbos nos textos, Documentos e Dados com Assimilação e histórico, e a tela do tutorial abrindo as seções novas mantendo o pular).

## 0.6.25 — Imagem base por tipo de card, carimbos visíveis e som dos dados (2026-12-16)

### Novo

- **Imagem base por tipo de card** (pedido do laderic, de um app semelhante que ele viu: "quando o personagem n tem foto ele n fica sem foto ele fica com essas fotos base, vamos fazer assim tambem, ai vc faz essas imagens e faz uma para cada tipo de card"): card **sem foto** agora mostra uma **imagem base do tipo dele** — estátua dourada em pergaminho, desenhada para o Atlas — em vez de ficar vazio ou só com a letra inicial. São **14 imagens, uma para cada tipo fixo** (Personagem, Lugar, Facção, Item, Criatura, Lendas, Conhecimentos, Magia, Doença, Idioma, Flora, Artefatos, Profissão e Religião), aparecendo na lista de cards, na home do mundo (Destaques/Fixados/Recentes), no card aberto, na galeria, no quadro e dentro do pin do mapa (inclusive no PNG exportado) — e também no celular, na lista e no card aberto. **Colocou foto própria, a foto ganha; tirou a foto, volta a base.** A imagem base é recurso do app: **não vira arquivo do mundo nem entra no save** — o mundo continua leve e o save igual. O tipo é reconhecido pelo ícone padrão (mesmo se o tipo foi renomeado) ou pelo nome em português/inglês; tipo criado pelo usuário sem ícone padrão continua com o desenho/letra de antes.
- **Dados Assimilação** (ajuste do laderic, com a tabela e os símbolos que ele mandou): o dado especial único virou os **3 dados especiais do sistema Assimilação — especial d6, d10 e d12**. Cada face mostra a **combinação de símbolos da tabela dele** (sucesso, a máscara redonda; fracasso, o rosto quadrado; mudança, o Y de chifres — desenhados no estilo do Atlas), podendo ser **nenhum símbolo (face em branco = nada)**, um, ou vários juntos (ex.: a face 11 do d12 é sucesso + mudança + mudança + fracasso). No **menu radial**, a opção **Dados Assimilação** abre os 3 dados ao passar o mouse, para somar quantidade como os outros; na aba Dados, a seção **Dados Assimilação** tem os três com +/−. Ao jogar, eles giram com a mesma física e param mostrando os símbolos da face; o cartão do resultado e o histórico **resumem os símbolos da jogada** (quantos sucessos, fracassos e mudanças no total). O nome do grupo deixa espaço para outros sistemas entrarem depois com o nome deles. O histórico antigo do especial único continua legível.
- **Som dos dados caindo e rolando** (pedido do laderic: "lembra de colocar caso n tenha o som dos dados caindo e rolando"): ao jogar, os dados fazem barulho de verdade — o lançamento e **cada batida da física** (dado × dado e borda) viram um estalo gerado no app, sem arquivo externo, com a força da batida mandando no volume. Muitos dados não viram metralhadora: só as batidas mais fortes de cada quadro soam, em cadência limitada e volume contido. **Interruptor "Som dos dados"** na aba Dados e nas Configurações, escolha salva; desligado, a jogada é silenciosa.

### Corrigido

- **Carimbos visíveis na escolha** (print do laderic: "fica basicamente impossivel ver que carimbo é"): as miniaturas da grade de Carimbos do mapa desenhado agora têm **fundo pergaminho claro, como no mapa**, em todas as categorias (Água, Cidades, Construções, Costa, Estradas, Floresta, Marcadores, Montanhas, Ornamentos e Terreno) — o desenho de tinta se diferencia do fundo em vez de sumir no escuro. O carimbo escolhido ganha anel de destaque em volta.

### Limitações

- As imagens base são fixas por tipo (não dá para trocar a base de um tipo por outra imagem — para isso continua a foto própria do card). Tipo personalizado sem ícone padrão não tem imagem base.
- O som é sintetizado (estalo + corpo de mesa), não gravação de dados reais; o volume acompanha a força da batida, sem controle de volume separado — só liga/desliga.
- A sensação das imagens nos cards dele e do som no Windows dele só o teste do laderic prova; aqui foi verificado no app empacotado com cliques reais.

### Testes

- Sonda no app empacotado com mouse real — **23/23 checks**, sem erro de console, capturas conferidas: cards sem foto de 4 tipos mostrando a imagem base certa na lista/home e grande no card aberto, card com foto mostrando a foto; miniaturas de carimbo com fundo pergaminho claro em Água e Montanhas, desenhos carregando; aba Dados com a seção **Dados Assimilação** e os 3 especiais, radial com a opção Dados Assimilação abrindo os 3 dados no hover, jogada montada (1d20 + 1 assimilação d6 + 2 assimilação d12) parando com símbolos e cartão resumindo (3× Sucesso, 2× Fracasso, 2× Mudança), histórico registrando, som ligado com batidas soando e desligado em silêncio. A sonda pegou o submenu dos especiais nascendo para baixo e saindo da tela com o menu na metade inferior — agora ele abre para cima nesse caso.
- 12 testes novos no núcleo (`v0625.test.ts`: os 14 tipos fixos com imagem base no desktop e no mobile, conjunto leve para embutir, reconhecimento pelo ícone renomeado e pelo nome pt/en, tipo do usuário sem imagem, física entregando a força das batidas, textos pt/en do som; cada face dos 3 Dados Assimilação batendo com a tabela dele, face em branco onde a tabela manda, resumo de símbolos somando certo, especial antigo fora da escolha mas legível no histórico, nome do grupo em pt/en).

## 0.6.24 — Sistema de dados com bolinha flutuante, menu radial e física (2026-12-16)

### Novo

- **Sistema de dados para mestrar sem sair do Atlas** (pedido do laderic): uma **opção para ativar** (na aba Dados e nas Configurações; a escolha fica salva) e, ligado, uma **bolinha flutuante menor** sobre a tela — parecida com a do app de trabalho dele, só que menor — que **ao passar o mouse abre um menu radial** com os dados convencionais **d20, d12, d10, d8, d6, d4 e d100** e, numa parte separada, o **dado especial**, que cai em **sucesso, fracasso ou mudança**. A bolinha é **arrastável** (posição salva) e desligado o sistema ela some sem atrapalhar nada.
- **Quantidade com + e −**: clicar num dado do radial soma, o botão − (ou o botão direito) tira; a jogada montada aparece no centro do menu (ex.: "2d20 + 1d6 + 1 especial + 2"), com **modificador**, **limpar** e **repetir a última jogada**. A aba **Dados** na barra lateral tem o mesmo montar-e-jogar com +/− por dado, o especial em seção própria.
- **Animação de jogar os dados na tela, com física** (ajuste do laderic com um GIF do Baldur's Gate 3: "se os dados se tocarem enquanto batem eles tem fisica e vao para os lados"): os dados são lançados girando como dado de RPG, cada um com a forma do seu tipo no estilo do Atlas, **colidem uns com os outros e ricocheteiam para os lados**, batem nas bordas da área de jogo, o atrito para tudo **sem sobreposição** e eles assentam mostrando os valores sorteados (o especial mostra sucesso/fracasso/mudança), com o **total** na tela. Depois de alguns segundos, **desaparecem**. Quantidade maior (8–12 dados) continua fluida e legível: os dados nascem menores e a física roda em subpassos.
- **Histórico na aba Dados**: cada jogada fica registrada com **data, horário, quais dados foram jogados e o resultado** de cada um (e o total, com o modificador), a mais recente primeiro, com **limpar histórico** com confirmação. O sorteio é de verdade, cada dado no seu intervalo, e o resultado da animação é exatamente o que fica gravado. O histórico mora no banco do mundo (migração v20, tabela `dice_rolls`) e viaja no **save do mundo (.zip)** e no **backup**; o celular continua abrindo o mesmo banco e o mesmo save (a tela de Dados no celular fica para depois).

### Limitações

- A física é 2D (mesa vista de cima, dados como círculos que giram), não o 3D do GIF de referência — o efeito de bater, ricochetear e parar legível é o mesmo, sem pesar no app. Ele disse que vai ajustando com o tempo ("vamos ver como fica e vou mudando com o tempo"), então quantidade, tempos e o dado especial podem ganhar ajustes nas próximas versões.
- Teto de 20 dados de um mesmo tipo e 50 por jogada, para a animação continuar legível; o histórico mostra as 100 jogadas mais recentes.
- A sensação de usar mestrando, com o mouse dele no Windows, só o teste do laderic prova; aqui foi verificado no app empacotado com mouse real.

### Testes

- Sonda no app empacotado com mouse real: ativar na aba Dados faz a bolinha aparecer, hover abre o radial com os 8 dados, montar 2d20 + 1d6 + 1 especial com modificador +2 (e tirar quantidade com o −), rolar — dados girando com física assentam em **1,4 s** mostrando valores e total sem sobrepor, somem em ~4–5 s —, histórico com data/horário/dados/resultado, **12 dados** de uma vez assentando em **1,4 s** legíveis e sem sobrepor, repetir a última jogada, arrastar a bolinha e desativar sumindo com ela — **28/28 checks**, sem erro de console, capturas conferidas. A sonda pegou a bolinha nascendo no canto dos toasts (o aviso cobria os dados de baixo do radial); ela agora nasce acima desse canto.
- 9 testes novos no núcleo (`v0624.test.ts`: migração v20, cada dado dentro do intervalo com todas as faces alcançáveis, especial só nos três resultados, total com modificador, seleção/limites, histórico gravando e limpando por mundo, save levando o histórico, física com 12 dados colidindo/ricocheteando e parando sem sobrepor, textos pt/en) — **566 testes** no total, todos verdes. Mobile: **60 testes** verdes, typecheck e build web limpos, sem mudança no celular.

## 0.6.23 — Copiar texto do PDF nos Documentos (2026-12-16)

### Novo

- **Selecionar e copiar o texto do PDF**, como num leitor de PDF comum (pedido do laderic depois de aprovar a 0.6.22: "quero que possa copiar os textos do pdf como um pdf geralmente pode usar para caso alguem queria pegar um documento com historia de personagem e copiar"). Cada página desenhada ganha a **camada de texto invisível do pdf.js** por cima do desenho, na posição exata de cada trecho: arrastar o mouse sobre o texto marca a seleção e **Ctrl+C copia o texto limpo** para colar num card ou onde quiser. A barra do visualizador avisa: "selecione o texto com o mouse para copiar" (pt/en).
- A camada de texto **nasce e é liberada junto com o desenho da página** (só páginas perto da tela, como na 0.6.22) — livro de 240 páginas continua abrindo rápido e rolando sem travar. O **zoom vale para a seleção**: o texto selecionável acompanha o tamanho da página em qualquer zoom.
- Na **ficha em PDF** (mesmo visualizador), os **campos editáveis ficam por cima** da camada de texto: clicar e digitar no campo continua funcionando como antes, e o texto da ficha fora dos campos também dá para selecionar e copiar.

### Limitações

- PDF **escaneado** (só imagem, sem texto embutido) não tem o que selecionar — sem erro nem aviso, simplesmente não marca nada.
- A precisão da seleção depende das métricas de texto do próprio PDF: em PDFs bem formados ela cai exata sobre as letras; num PDF de teste gerado aqui, o título tinha a caixa de texto mais larga que o desenho e selecionar até o fim visível pegava só parte do título (as linhas do corpo selecionavam exatas). O documento real do laderic, no Windows dele, só o teste dele prova.

### Testes

- Sonda no app empacotado com mouse/teclas reais: história de personagem em PDF — arrastar marca a seleção sobre a linha, **Ctrl+C e colar traz o texto limpo** ("Vicente nasceu na vila de Pedra Alta, filho de ferreiro."); zoom 125% amplia a camada junto e selecionar continua exato; livro grande gerado (26,8 MB, 240 páginas) abre com texto selecionável em **0,9 s** e a linha seleciona exata; ficha em PDF com campo preenchível — digitar no campo funciona por cima da camada e o texto fora do campo seleciona — **18/18 checks**, sem erro de console, capturas conferidas.
- 1 teste novo no núcleo (`v0623.test.ts`: texto da dica pt/en) — **557 testes** no total, todos verdes. Mobile: **60 testes** verdes e typecheck limpo, sem mudança no celular.

## 0.6.22 — Livro grande em PDF abre nos Documentos (2026-12-16)

### Corrigido

- **PDF grande não fica mais preso em "Abrindo o PDF…"** (bug que o laderic achou testando a 0.6.21 com um livro de RPG de 26,2 MB: dentro do Atlas nunca abria; pelo botão de abrir no programa do sistema, abria normal). A causa: o visualizador desenhava **todas as páginas do livro** (e guardava cada uma como imagem na memória) antes de mostrar a primeira — num livro de centenas de páginas, isso levava minutos e podia estourar a memória. Agora o documento abre na hora, os espaços das páginas aparecem com o tamanho certo e **só as páginas perto da tela são desenhadas**; rolando, as próximas nascem e as que ficaram longe são liberadas da memória. Vale também para a ficha em PDF, que usa o mesmo visualizador (campos editáveis continuam sobrepostos, com a contagem exata).
- **Nunca mais preso sem saída**: se um PDF não abrir dentro do Atlas (arquivo quebrado ou abertura demorando demais), a tela mostra o erro com **Tentar de novo** e, nos Documentos, o botão **Abrir no programa do sistema** como saída — em vez do "Abrindo…" eterno.

### Limitações

- O arquivo exato do laderic (o livro dele, no Windows dele) só o reteste dele prova; aqui foi verificado com um livro gerado do mesmo tamanho (26,8 MB, 240 páginas com imagem de página inteira) no app empacotado.
- Página longe da tela é liberada da memória e redesenhada ao voltar — rolar muito rápido pode mostrar por um instante o espaço da página com o número dela, até o desenho nascer.

### Testes

- Sonda no app empacotado com o livro gerado (26,8 MB, 240 páginas): na 0.6.21 ele levava **59,8 s** preso em "Abrindo o PDF…" antes da primeira página; na 0.6.22 a primeira página aparece em **1,0 s** desde o clique, a contagem de páginas e a rolagem funcionam desde a abertura, rolar até o meio desenha a página de lá, o zoom amplia (100% → 125%), o PDF pequeno de 3 páginas continua abrindo e um PDF quebrado mostra erro claro com **Tentar de novo** e o botão de abrir no programa do sistema — **15/15 checks**, sem erro de console, capturas conferidas.
- 1 teste novo no núcleo (`v0622.test.ts`: textos pt/en da tela de erro com saída) — **556 testes** no total, todos verdes. Mobile: **60 testes** verdes e typecheck limpo, sem mudança no celular.

## 0.6.21 — Documentos do mundo para consultar (2026-12-16)

### Novo

- **Ferramenta nova de Documentos nos ícones da barra lateral do mundo** (pedido do laderic: "adiciona tambem outra ferramenta, agora ela vai para os icones da barra lateral, é uma ferramenta de documentos, quero que nela a pessoa pode colocar documentos para consultar, como pdf, word entre outros de texto e imagem, acho daora ter"). Dá para **colocar documentos do computador** — **PDF, Word (.docx), texto (.txt/.md) e imagens** (PNG, JPG, GIF, WebP, AVIF) — pelo botão **Adicionar documento** (vários de uma vez) ou **arrastando os arquivos para a tela**. O mesmo arquivo duas vezes não duplica (dedup por conteúdo).
- **Lista para consultar**: nome, tipo, tamanho e data de cada documento, com **busca pelo nome**, **renomear** e **apagar com confirmação** (o arquivo guardado sai junto, sem deixar lixo na pasta do mundo).
- **Consultar dentro do Atlas, sem abrir outro programa**: PDF página a página, rolável e com zoom (o mesmo visualizador das fichas, agora também em modo só leitura); imagem com zoom; texto legível (inclusive .txt antigo do Windows, com acentos); e **Word com o texto extraído e limpo**, com os títulos do documento marcados. O botão **Abrir no programa do sistema** abre o arquivo original no Word, no leitor de PDF etc., para quem quiser.
- **Guardado no aparelho, como tudo no Atlas**: os documentos ficam na pasta de dados do mundo e vão junto no **save do mundo (.zip)** e no **backup** — importar o save em outro computador traz os documentos de volta. Documento não vaza para a Biblioteca de mídia nem para os seletores de capa, e a mídia de um documento não pode ser apagada pela biblioteca sem aviso. Migração versionada nova no núcleo (v19, tabela `documents`); o celular continua abrindo o mesmo banco e o mesmo save (a tela de Documentos no celular fica para depois).

### Limitações

- No Word, o Atlas mostra o **texto** do documento, limpo e legível — não a formatação fiel (fontes, cores, imagens e o desenho das tabelas ficam no arquivo original, que abre no Word pelo botão). Word antigo (`.doc`) não entra; só `.docx`.
- Documento de até **50 MB**; arquivo vazio, extensão não suportada ou PDF/Word falso são recusados com aviso, sem guardar nada.
- A tela de Documentos é do PC por enquanto; no celular os documentos viajam no save, mas ainda não há tela para consultá-los.
- Os arquivos reais do laderic (PDFs e Words dele, com tabelas e imagens de verdade) só o teste dele no Windows prova; aqui foi verificado com arquivos de exemplo no app empacotado.

### Testes

- 10 testes novos no núcleo (`v0621.test.ts`: migração v19 e ensure idempotente, adicionar PDF/Word/texto/imagem com lista/tipo/tamanho, documento fora da Biblioteca e protegido de exclusão por ela, dedup do mesmo arquivo, recusas de extensão/PDF falso/Word falso/vazio, renomear e apagar tirando o arquivo junto, texto do Word com título e tabulação, .txt Latin-1 e UTF-8, save do mundo levando os documentos e a importação trazendo de volta, textos pt/en) — **555 testes no total**, todos verdes. Mobile: **60 testes** verdes, typecheck limpo e build gerado, sem mudança de tela no celular.
- Sonda no app empacotado (mouse e teclas reais via CDP): ícone Documentos na barra lateral, lista com os 4 documentos de exemplo (PDF, .docx, .txt e imagem) com tipo e tamanho, busca filtrando pelo nome, PDF aberto dentro do app página a página (3 páginas), Word com o texto extraído, .txt legível, imagem aberta, renomear mudando o nome exibido, apagar pedindo confirmação e tirando da lista — **16/16 checks**, sem erro de console. A sonda pegou dois travamentos de tela (lista presa em "Carregando…" e visualizador de PDF reiniciando sem parar), corrigidos antes da entrega.

## 0.6.20 — Ctrl+Z nos carimbos e selecionar vários para apagar juntos (2026-12-16)

### Novo

- **Ctrl+Z agora funciona nos marcadores/carimbos do mapa desenhado** (pedido do laderic depois de aprovar a 0.6.19: "foi suave, porem queria que colocasse para o ctrl z funcionasse nos marcadores e ter como selicionar varios deles para apagar juntos"). Colocar carimbo com o pincel (a pincelada inteira conta como uma ação só), mover, ajustar tamanho/rotação e apagar — tudo entra na mesma pilha do Ctrl+Z do terreno e dos caminhos, na ordem em que aconteceu. Desfazer uma exclusão traz o carimbo de volta exatamente como era.
- **Selecionar vários carimbos**: **Shift+clique** soma (ou tira) um carimbo da seleção e **Shift+arrastar** no fundo desenha um retângulo que seleciona todos os carimbos dentro dele — sem brigar com pintar terreno, mover a vista nem colocar pin (sem Shift, tudo continua como antes). A seleção aparece contornada nos carimbos e um painel mostra quantos estão selecionados.
- **Apagar juntos**: **Delete** (ou Backspace, ou o botão "Apagar selecionados") apaga todos os selecionados de uma vez, sem confirmação — e **um Ctrl+Z traz todos de volta**. **Esc** ou clicar fora limpa a seleção sem apagar nada.

### Limitações

- Não há refazer (Ctrl+Y) no editor de mapa — não existia antes e não foi inventado agora; o Ctrl+Z continua sendo só desfazer, como no resto do mapa.
- Arrastar um carimbo de uma seleção múltipla move só ele; mover o grupo inteiro de uma vez não entrou nesta versão.
- A sensação de selecionar com o mouse dele só o teste do laderic no Windows prova; aqui foi verificado com mouse e teclas de verdade no app empacotado.

### Testes

- 6 testes novos no núcleo (`v0620.test.ts`: restaurar carimbo apagado com o mesmo id e os mesmos valores, apagar vários e restaurar todos, recusas de mapa inexistente/de imagem/asset inválido, retângulo de seleção pegando só o centro dentro com cantos em qualquer ordem, Shift+clique somando/tirando, textos pt/en) — **545 testes no total**, todos verdes. Mobile: **60 testes** verdes e typecheck limpo, sem mudança no celular.
- Sonda no app empacotado (mouse e teclas reais via CDP): colocar 3 carimbos com o pincel, Ctrl+Z desfazendo a colocação, Shift+arrastar selecionando os 2 restantes com contorno visível, Esc limpando sem apagar, Shift+clique somando os dois, Delete apagando juntos, um Ctrl+Z trazendo todos de volta, arrastar movendo e Ctrl+Z voltando a posição — **18/18 checks**, sem erro de console.

## 0.6.19 — Terreno que se monta enquanto desenha: costa automática (2026-12-15)

### Novo

- **Pintar terra forma a ilha sozinha.** Pedido do laderic vendo um vídeo do One Tools Pro ("principalmente como ele faz os terrenos"; só o terreno primeiro, sem 3D). No editor de mapa desenhado, arrastar o pincel de **Terra** monta a ilha enquanto desenha e a **costa nasce automática** na borda entre terra e água: linha de tinta orgânica (sem degrau de grade), faixa de praia por dentro, águas rasas e uma segunda linha fina de eco no mar, com ondinhas discretas perto da costa — tudo no estilo pergaminho do Atlas. **Mar ou borracha** apaga de volta para a água, abrindo baías e estreitos com a costa acompanhando o corte. Lago dentro da terra ganha costa própria.
- **Anel de prévia do pincel** seguindo o mouse, do tamanho exato da pincelada, e pincel mais fino no mínimo (10 px) para baía e península estreitas. Pintar continua contínuo e o redesenho acompanha o quadro da tela, sem travar em mapa grande.
- **Grade de terreno mais fina** (célula de 4 px, era 8): dá para desenhar detalhe de costa que antes a grade engolia. Mapas desenhados antigos abrem reamostrados para a grade nova **sem perder o desenho** — e ganham a costa automática na hora.
- Carimbos, caminhos, pins, balde, marcação, desfazer (Ctrl+Z) e exportar PNG continuam como estavam, agora sobre o terreno novo. No celular, o mapa desenhado aparece com a mesma costa (só ver e tocar nos pins, como decidido).

### Limitações

- Pincéis de espalhar floresta/montanha e visualização 3D ficaram de fora, por decisão do laderic ("só o terreno primeiro", "o 3d n precisa").
- A costa é gerada do desenho pintado: ilhazinha menor que o pincel mais fino pode sair arredondada demais; pintar um pouco maior resolve.
- A sensação de pintar com o mouse dele só o teste do laderic no Windows prova; aqui foi verificado com mouse de verdade no app empacotado.

### Testes

- 12 testes novos no núcleo (`v0619.test.ts`: ilha pintada vira anel de costa fechado com área fiel ao pincel, águas rasas/eco maiores que a costa nessa ordem, sem terra não há costa, apagar com água separa a ilha, lago ganha anel próprio, terra na borda fecha sem sair do mapa, ilhazinha de pincel fino e península fina não somem, campo de terra dentro/fora/borda, reamostragem preserva o desenho e a proporção, mapa antigo de grade 8 px abre reamostrado e gravado no tamanho novo, textos pt/en) — **539 testes no total**, todos verdes. Mobile: **60 testes** verdes e build gerado, com o mesmo desenho de costa.
- Sonda no app empacotado com mouse de verdade: criar mundo e mapa desenhado, pintar ilha com península (costa automática conferida em captura), apagar um corte com a borracha e a costa acompanhar, Ctrl+Z trazendo a terra de volta, carimbo de montanha e pin sobre a ilha, canvas exportando PNG com conteúdo, sem erros de console.

## 0.6.18 — Modo foco para escrever o livro (2026-12-14)

### Novo

- **Modo foco na escrita.** Pedido do laderic: "colocar uma versão de foco para a parte de escrever livro, tipo esconder tudo para ficar só para escrever e ao apertar esc volta". Na tela de escrita, o botão **Foco** (ou **Ctrl+Shift+F**) esconde tudo — barra de ícones, lista de livros e capítulos, painel do mundo, banner, Rádio, leitura e revisões — e deixa **só o texto do capítulo**, numa página limpa e centralizada no tema do mundo, com o título do capítulo no topo. **Esc volta** exatamente como estava; ao entrar, uma dica discreta ("Modo foco — aperte Esc para voltar") aparece e some sozinha, e há um ✕ discreto no canto para quem prefere o mouse.
- **O mini Pomodoro fica visível** no cantinho dele, discreto, funcionando normal — contagem, sino e aviso ao trocar de fase. Nas palavras do laderic: "também é bom tá com ele ali".
- Escrever no foco é escrever de verdade: mesmo capítulo e mesmo autosave, corretor pt-BR e sugestões @/# funcionando (o Esc fecha primeiro a sugestão, se ela estiver aberta; outro Esc sai do foco). A contagem de palavras e o estado de salvamento ficam discretos no rodapé da página. Cursor, seleção e rolagem são preservados ao entrar e sair — nada se perde nem duplica.
- O atalho é Ctrl+Shift+F e não F11 de propósito: o F11 é a tela cheia do Electron e o Esc brigaria com ela.

### Limitações

- O modo foco é da escrita de capítulos no PC; o mobile 0.7.6 não muda.
- A sensação de escrever no foco, com o teclado e o mouse dele, só o teste do laderic no Windows prova; aqui foi verificado com cliques e teclas reais no app empacotado.

### Testes

- 2 testes novos no núcleo (`v0618.test.ts`: textos do modo foco em pt/en, com atalho e Esc na explicação do botão). Suíte completa do núcleo e do mobile verdes, typechecks limpos.
- Sonda no app empacotado com cliques/teclas reais: entrar pelo botão e pelo Ctrl+Shift+F, entorno escondido com o mini Pomodoro visível, escrever no foco com autosave gravando, sugestão @ abrindo e o Esc fechando só ela, Esc voltando ao normal com texto, cursor e rolagem preservados.

## 0.6.17 — Livro diagramado: capa, contracapa e imagens na página (2026-12-14)

### Novo

- **Diagramação de verdade no livro.** Pedido do laderic, vendo uma ferramenta de diagramação: o livro do Atlas era bem simplificado ao fazer. Agora, em **Escrever → Diagramação e capa**, o livro ganha tamanho de página (14×21, 16×23, A5, A4, 6×9 pol), margens com lado da lombada, fonte (serifada, sem serifa ou monoespaçada), tamanho da letra, altura da linha, espaçamento e recuo de parágrafo, alinhamento justificado, abertura de capítulo (página nova ou contínua, "Capítulo N", ornamento), página de título, **sumário com o nº da página de cada capítulo**, cabeçalho corrido e número de página. A **prévia é paginada e fiel**: o mesmo motor que pagina a tela gera o PDF, linha a linha.
- **Imagens dentro do livro, livres na página.** Nas palavras do laderic: "quero que possa adicionar imagem ao livro e a imagem tem que poder mudar o tamanho, ela tem que ser livre para ficar em qualquer lugar da página e no lugar que ela fica o texto dá espaço para ela indo para os lados". Adicione uma imagem a um capítulo (da biblioteca ou importada), **arraste para qualquer lugar da página** — inclusive para outra página do capítulo — e **redimensione puxando o canto**; o texto se acomoda ao redor, inclusive dos dois lados quando a imagem está no meio, na prévia e no PDF. Legenda opcional sob a imagem.
- **Capa e contracapa.** Arte da capa e da contracapa (biblioteca ou importar), título, autor e sinopse atrás, cores de fundo e texto, orelhas opcionais e caixinha de ISBN. A prévia mostra a **capa aberta** (contracapa + lombada + capa), com a **lombada calculada pelo nº de páginas do miolo diagramado** (ajustável à mão) e título/autor girados nela. Exporta em **PDF para a gráfica**, nas medidas reais com sangria e marcas de corte, e em **PNG** em alta resolução.
- **Exportações do livro refeitas**: o **PDF do miolo** sai diagramado (título, sumário, capítulos, imagens contornadas, folio e cabeçalho) e o **EPUB** leva a capa embutida, autor, sinopse e as imagens flutuando no texto com legenda. Imagem em webp/gif é convertida na exportação.
- O save de um mundo (.zip) leva junto autor, sinopse, artes, diagramação e as imagens dos capítulos — e volta igual. Imagem usada na capa/contracapa ou num capítulo não apaga da biblioteca por acidente. O mobile 0.7.6 continua lendo e escrevendo livros normalmente (a diagramação em si é do PC, por enquanto).

### Limitações

- As fontes são as três famílias padrão do PDF (Times, Helvetica, Courier) — sem embutir fonte própria ainda; caracteres fora do Latin-1 (emoji, outros alfabetos) saem do PDF, como antes, mas continuam no EPUB e no texto do capítulo.
- Sem hifenização automática: palavra muito longa pode deixar a linha justificada com espaços maiores (o motor limita o espaçamento para não abrir "rios" no texto).
- A imagem mora numa página do capítulo: se o texto crescer muito e a paginação mudar, ela continua na mesma página do capítulo (e é presa à última se o capítulo encurtar) — arraste de novo se quiser outro lugar. No EPUB, a posição vira flutuação à esquerda/direita conforme o lado da página, como os leitores suportam.
- A lombada automática usa a estimativa comum de papel offset 75 g/m² (~0,055 mm por página); gráfica com papel diferente pode pedir outro valor — dá para fixar à mão na tela da capa.
- Arrastar/redimensionar com o mouse e o PNG da capa só o teste no Windows do laderic prova de verdade; o motor, as medidas e os arquivos gerados são testados e conferidos aqui.

### Testes

- 13 testes novos no núcleo (`v0617.test.ts`: migração v18 e padrões para livro antigo, normalização do design, autor/sinopse/artes/design salvos, CRUD de imagem no capítulo com limites e proteção de mídia, imagem indo e voltando no save de um mundo, paginação com título/sumário/aberturas/folio/cabeçalho, **texto contornando a imagem dos dois lados sem atravessar**, imagem além da última página presa e repaginada, geometria da capa aberta com lombada/orelhas/sangria nas medidas, PDF da capa na medida exata em pt, PDF do miolo no formato escolhido, EPUB com capa/autor/sinopse/imagem flutuando, textos pt/en e motor no entry portátil) — **525 testes no total**, todos verdes. Mobile: typecheck limpo e **60 testes** verdes, sem mudança de comportamento.
- Livro de exemplo gerado e conferido visualmente página a página (PDF renderizado): página de título, sumário com pontilhado e nºs certos, abertura de capítulo com ornamento, imagem no meio da página com o texto dos dois lados e legenda, cabeçalho e folio; capa aberta com arte, sinopse, lombada girada, ISBN e marcas de corte — medidas conferidas no arquivo (capa de 295,9 × 216 mm para miolo 14×21 com lombada de 9,9 mm e sangria de 3 mm). A conferência achou e corrigiu um defeito real: imagem JPEG vinda de arquivo podia falhar ao embutir no PDF ("SOI not found") pelo Buffer com offset — agora os bytes são copiados antes de embutir, no miolo, na capa e no PDF antigo.

## 0.6.16 — Confiabilidade dos dados: restauração guiada e lembrete de backup (2026-12-13)

### Novo

- **Se o banco de dados corromper, o Atlas oferece restaurar o backup automático mais recente** já na abertura, com diálogo claro em português ou inglês. O arquivo corrompido **não é apagado**: fica guardado ao lado, renomeado (`atlas-corrompido-<data>.db`), para o caso de precisar dele. Se não houver backup automático, o aviso explica e nada é tocado.
- **Lembrete de backup antigo**: se o último backup automático tiver mais de 7 dias (ou nunca tiver havido um) e já existirem mundos, um aviso discreto na abertura sugere exportar um save (.zip) para fora do computador, com botão direto para exportar. Aparece uma vez por abertura.

### Corrigido

- A verificação de integridade do banco agora roda **antes de qualquer escrita** na abertura — um banco corrompido não recebe migração nem alteração antes de você decidir restaurar.

## 0.7.6 — Mobile: quadro completo, imagens de uma vez e instalação por cima (2026-12-11)

### Novo

- **Quadro completo no celular, igual ao PC.** Pedido do laderic: as ligações do quadro só apareciam no celular, não dava para criar. Agora o botão **⛓ Ligar** liga um modo claro (faixa na tela dizendo o que tocar, com campo de **rótulo** e botão para sair): toque num item, toque noutro, e a ligação nasce — qualquer combinação de card, card em branco, texto e foto. **Card com card continua relação de verdade** (aparece no card, como no PC); com item novo, a ligação é só do quadro. Duplicada no mesmo sentido e ligar um item nele mesmo são recusadas com aviso, como no PC. **Tocar numa linha** abre a folha da ligação: editar o rótulo (salvar vazio tira o rótulo) e **apagar a ligação**, nos dois tipos. Arrastar a vista e pinça nunca selecionam nem criam ligação sem querer (máquina de gestos da 0.7.4).
- **Redimensionar no quadro.** Segurar um texto, foto ou card em branco abre o menu com **Redimensionar**: aparecem duas alças grandes para o dedo (borda direita e canto), o quadro enquadra para elas nascerem dentro da tela, e arrastar muda o tamanho com os mesmos limites do PC — foto mantém a proporção e aparece inteira, card normal continua fixo. Tocar fora termina. O menu do item também ganhou **Ligar a outro item** e **Colocar/trocar foto** no card em branco e na foto.
- **Botão Desfazer no quadro** (o Ctrl+Z do PC): desfaz ligar, apagar ligação, editar rótulo, mover, redimensionar, adicionar e tirar item do quadro (com as ligações dele de volta), até 50 passos.
- **Minimapa e botões de zoom** no quadro, como no PC: tocar no minimapa leva a vista para lá; **+**/**−** aproximam e afastam sem pinça.
- **Importar várias imagens de uma vez.** Pedido do teste da 0.7.5: na biblioteca de imagens (e no seletor de capa/banner/fundo de mapa/foto do quadro), a galeria agora aceita **escolher várias de uma vez** e importa todas, com dedup pela mesma foto e limite de 20 MB por imagem. No fim, o aviso resume: quantas entraram, quantas já estavam e quantas foram recusadas e por quê — uma ruim não derruba as outras. Onde a escolha é de uma imagem só (capa, banner, mapa, quadro), todas entram na biblioteca e a **primeira** é a escolhida.
- **Assinatura fixa do APK de teste — instalar por cima volta a funcionar.** O conflito de instalação voltou na 0.7.5 mesmo com o versionCode crescente: cada build no GitHub assinava o APK com uma chave gerada na hora, e assinatura diferente da instalada faz o Android recusar a atualização por cima. Agora toda build assina com a **mesma chave de teste**, versionada no repositório (`apps/mobile/resources/android-signing/`, senha padrão de debug — não é chave de loja; publicação futura usaria chave oficial fora do repositório). Da 0.7.6 em diante, versão nova instala por cima sem desinstalar e sem perder os mundos.

### Corrigido

- **Mapa estourando a largura da tela no modo Colocar pin** (print do laderic na 0.7.5: mapa maior que a tela, dica cortada à esquerda e até o menu de baixo cortado). A causa era o botão que mudava de nome para "Toque no lugar do mapa" e empurrava a barra inteira além da largura da tela, alargando a página toda. Agora o botão continua **Colocar pin** (aceso quando o modo está ligado, e a dica embaixo explica), a barra nunca passa da tela e a página não tem rolagem horizontal: menu de baixo inteiro e dica legível, com mapa de imagem grande ou não.

### Limitações

- **Uma última desinstalação**: como a assinatura mudou, a 0.7.6 ainda conflita com a versão instalada hoje (assinada com a chave antiga). É **exportar os mundos, desinstalar uma vez, instalar a 0.7.6 e importar** — daí em diante, toda versão nova instala por cima para sempre, sem perder dados.
- Do quadro do PC, o que **não** veio: a barra lateral de busca com filtros de tipo/tag para puxar cards (no celular a folha de adicionar já busca por texto e marca quem já está no quadro) e arrastar foto da biblioteca para o quadro (no celular é pelo menu do item e pelo botão **+**, do jeito do toque). Card normal continua sem redimensionar, como no PC.
- **Mapa desenhado continua só no PC e Rádio fora do celular**, como decidido. Dependências do PC que continuam: fichas de personagem, wiki, quests/sessões, metas diárias e Pomodoro, exportar livro em PDF/EPUB, pastas e vídeo na biblioteca de imagens.
- Ligar, redimensionar com o dedo e a galeria de várias imagens só o celular do laderic prova de verdade; a lógica é testada e a sonda exercitou os gestos, mas o toque real é o teste final.

### Testes

- 2 testes novos no núcleo (`v076.test.ts`: serviços de ligação/redimensionar do quadro no entry portátil com os limites do PC, textos novos do quadro em pt/en) — **505 testes no total**, todos verdes; desktop intocado na 0.6.15 (typecheck limpo, `build:core` verde).
- 14 testes novos do mobile (**60 no total**): ligar card-card como relação de verdade e texto-card só no quadro, duplicada/auto-ligação recusadas, editar/apagar ligação nos dois tipos, linha mais perto do toque, redimensionar com limites e proporção da foto, desfazer (rótulo, mover, tamanho, tirar item com ligações), importar várias imagens com dedup e recusadas sem derrubar as outras, assinatura fixa (bloco no build.gradle, chave versionada, versionCode 706). Typecheck do mobile limpo e build web gerado.
- Sonda visual com gestos reais (build web servido no Chromium do Electron, seletor de arquivo interceptado): importar 4 arquivos de uma vez (2 entraram, 1 repetida, 1 gigante recusada), quadro com ligar card-card com rótulo, duplicada recusada, ligar com texto, tocar na linha e editar rótulo, desfazer rótulo, segurar → redimensionar arrastando o canto, desfazer tamanho, apagar ligação e desfazer, minimapa, mapa de imagem grande (2400×1600) com modo Colocar pin sem estourar a largura (menu e dica inteiros) e pin colocado — **32/32 checks**, sem erro de console. A sonda achou e corrigiu dois defeitos reais: salvar rótulo não fechava a folha (o próximo toque caía nela) e a alça do canto podia nascer escondida atrás da dica (agora o quadro enquadra com folga ao redimensionar).

## 0.7.5 — Mobile: o celular funciona sozinho — imagens, mapas e calendário (2026-12-11)

### Novo

- **Biblioteca de imagens no celular.** Princípio novo do laderic, com print da tela de Mapas vazia ("Mapas nascem no Atlas de PC"): **o mobile tem que funcionar por si só, sem depender do PC**. Agora cada mundo tem a tela **Imagens** (pelo "Mais" ou pelo menu ⋯ do mundo): ver a biblioteca, **adicionar foto da galeria ou tirar foto com a câmera**, renomear, usar como banner do mundo e apagar. A foto entra no **mesmo modelo de mídia do PC** — arquivo por conteúdo em `media/<hh>/<hash>`, dedup pela mesma foto, linha na mesma tabela — então o `.zip` do mundo leva e traz sem tradução. Imagem em uso (capa de card ou do mundo, fundo de mapa, foto de quadro) **não apaga** por acidente. O seletor é o do próprio Android (galeria/câmera do sistema), sem permissão extra.
- **Capa e banner nascem no celular.** Na tela do card, **Trocar capa**; no menu do mundo, **Trocar banner** — escolhendo da biblioteca, da galeria ou da câmera, com opção de tirar a capa/banner. No quadro, o botão **+** ganhou **Uma foto**: foto nova entra no quadro direto do celular (antes só aparecia a que já vinha do PC).
- **Mapa de imagem nasce no celular, com pins.** A tela de Mapas não diz mais que mapa nasce no PC: o botão **+** cria mapa a partir de uma imagem (galeria, câmera ou biblioteca, com a proporção da imagem), e dá para **renomear e apagar** mapa aqui. Dentro do mapa, o botão **Colocar pin** liga um modo claro — toque no lugar, escolha o card na folha de baixo (com busca) e o pin nasce ali; **arrastar um pin move ele**, **segurar um pin** abre o menu para tirar, e tocar continua abrindo o card. Arrastar a vista e pinça nunca colocam pin sem querer (máquina de gestos da 0.7.4). Mapa desenhado que veio do PC aparece com o mesmo desenho e aceita pins igual.
- **Calendário do mundo no celular.** Em **Mais → Calendário**: meses (nome e dias, adicionar/tirar), dias da semana, luas e a **data atual do mundo** — o mesmo calendário do PC, pelo mesmo serviço do núcleo. Sem data atual não havia idade nem contagem de aniversários para quem só tem celular; agora nasce aqui. A linha do tempo aponta para cá em vez de mandar para o PC.
- **Toque sobre o texto escrito do quadro** (detalhe novo do reporte do texto solto: apertar em cima do texto quebrava, apertar fora abria a escrita): o alvo do gesto agora é sempre o nó, nunca o texto/foto dentro dele — sem seleção de texto do Android brigando com o toque. Toque curto exatamente sobre o texto abre o editor uma vez só e ele fica aberto; toque fora do nó não abre escrita nenhuma; arrastar pelo texto move o nó sem abrir o editor.

### Limitações

- **Mapa desenhado (editor de pergaminho) continua só no PC** — confirmação do laderic nesta fase: não precisa no celular. Aqui o mapa desenhado aparece e aceita pins; desenhar, carimbar e pintar terreno seguem no PC. **Rádio também continua fora do celular**, como decidido.
- **Galeria e câmera só o celular dele prova**: o seletor é o do Android (o WebView abre galeria/arquivos e, para a câmera, pede a foto ao sistema) — sem plugin novo nem permissão no manifesto. Se no aparelho dele a câmera abrir a galeria em vez da câmera, ou o contrário, ajustamos na próxima fase.
- Dependências do PC que **continuam** (próximas fases, se ele quiser): fichas de personagem, wiki, quests/sessões na linha do tempo, metas diárias e Pomodoro no celular, exportar livro em PDF/EPUB, ligar/redimensionar nós do quadro, pastas e vídeo na biblioteca de imagens. Tipos de card continuam fixos, decisão dele para os dois lados.

### Testes

- 7 testes novos no núcleo (`v075.test.ts`: biblioteca de mídia pura no entry portátil — registrar por hash no caminho do PC com dedup e renomear, imagem em uso não apaga e arquivo compartilhado entre mundos não some, mapa de imagem criado com pins colocar/mover/tirar/renomear/apagar, foto nova no quadro segurando a imagem, calendário salvo com meses/semana/luas/data atual pelo mesmo serviço do PC, textos novos em pt/en sem "nasce no PC") — **503 testes no total**, todos verdes, `typecheck` do desktop limpo e `build:core` verde: o desktop não mudou de comportamento (só ganhou a biblioteca pura e duas mensagens de erro traduzidas).
- 2 testes novos do mobile (46 no total): extensão de imagem pelo nome/tipo e importar bytes no SQLite WASM do celular registrando por hash sem duplicar a mesma foto. Typecheck do mobile limpo e build web gerado.
- Sonda visual com cliques reais (build web servido, Chromium do Electron empacotado, seletor de arquivo interceptado): criar mundo e card, adicionar imagem pela biblioteca, criar mapa de imagem escolhendo da biblioteca, modo Colocar pin tocando no mapa e escolhendo o card (pin com rótulo na tela), definir data atual e salvar o calendário — **18/18 checks**, sem erro de console, capturas conferidas. Sonda separada do texto solto: toque exatamente sobre o texto escrito abre o editor e fica aberto, cancelar não muda, toque fora do nó não abre escrita, arrastar pelo texto move sem abrir editor — **7/7 checks**.

## 0.7.4 — Mobile: o texto solto do quadro sem brigar com o dedo (2026-12-11)

### Corrigido

- **Texto solto do quadro bugado no celular.** Reporte do laderic testando a 0.7.3: o texto solto parecia tentar entrar numa interface e escrever ao mesmo tempo. Eram três brigas no mesmo gesto: ao soltar o dedo, o navegador ainda dispara um clique sintético no mesmo lugar — e ele caía na folha do editor que o toque tinha acabado de abrir (fechando no fundo, focando o campo ou apertando um botão); a vista e o nó já se mexiam desde o primeiro pixel, antes de saber se era toque ou arrasto, e o nó ainda pulava o limiar inteiro de uma vez ao começar a arrastar; e segurar um tempo intermediário (mais que toque curto, menos que segurar) abria o editor sem querer. Para completar, ao soltar um item arrastado, o deslocamento era apagado antes de ser salvo — **o item voltava para o lugar** em vez de ficar onde foi largado. Agora um gesto tem um desfecho só: **arrastar move** (o nó ou a vista) e nunca abre nada ao soltar; **toque parado e curto** abre o editor do texto, o card ou o pin, uma vez só, com o teclado subindo sem a vista pular; **segurar** abre o menu do item, sem o balão de seleção do Android por cima. O clique fantasma pós-toque é engolido, e a folha de edição ganhou botão **Cancelar** (fechar sem salvar não muda nada; salvar vazio volta a card em branco, como no PC). O mesmo cuidado vale para o card em branco, para o nó de card e para o pin do mapa.

### Limitações

- O toque de verdade — arrastar o texto solto devagar, tocar para editar com o teclado subindo, segurar para o menu — só o dedo no celular do laderic prova; a lógica de gesto é testada e a sonda visual exercitou cliques e arrastos reais, mas o clique sintético do Android e o teclado do aparelho dele são o teste final.

### Testes

- 10 testes novos do mobile (`gesture.test.ts`: limiar de arrasto, toque curto abre, arrastou nunca abre, segurar é menu, faixa morta não faz nada, cancelado não faz nada, deslocamento sem pulo inicial e clique fantasma engolido só no mesmo lugar e na janela certa) — 44 testes do mobile no total. Núcleo sem mudança de comportamento; desktop intocado na 0.6.15.

## 0.7.3 — Mobile: quadros, mapas e o ícone pena-e-bússola (2026-12-11)

### Novo

- **Quadros no celular.** Pedido do laderic depois de aprovar a 0.7.2: os quadros do mundo agora abrem no celular (pelo "Mais" ou pelo menu ⋯ do mundo), em tela cheia — **arrastar move a vista, pinça dá zoom**, e os itens aparecem como no PC: card (com capa e tipo), card em branco, texto solto e foto, com as **ligações e os rótulos** entre eles. **Arrastar um item move ele** e salva pelo mesmo núcleo do PC; tocar num card abre o card; segurar um item abre o menu para tirar ele do quadro. Criação leve, no espírito de anotar rápido: pelo botão **+** dá para **puxar um card do mundo** (com busca), criar **card em branco** e **texto solto**; tocar no texto ou no card em branco abre a edição. Criar quadro novo, renomear e excluir também dá pelo celular.
- **Mapas no celular, só para ver.** Como o laderic decidiu (nada de desenhar/editar mapa no celular), os mapas do mundo abrem em tela cheia com **pinça para zoom e arrastar para mover**, e os **pins tocáveis** — com a capa do card dentro do pin, como no PC — **abrem o card ligado**. O **mapa desenhado no PC aparece com o mesmo desenho**: pergaminho, terreno pintado, caminhos e carimbos, renderizado no celular a partir dos mesmos dados. Mapa de imagem importada aparece igual. Criar mapa, colocar pin e desenhar continuam no PC.
- **Ícone pena-e-bússola no celular.** Sai o ícone padrão, entra o ícone oficial do Atlas — o mesmo do PC — na tela inicial do celular, gerado nos tamanhos que o Android pede (incluindo o formato adaptativo, que não corta as pontas da bússola) e aplicado na build do APK, já que o projeto Android nasce no GitHub a cada build.

### Limitações

- **Ligar nós e redimensionar no quadro continuam no PC** nesta fase: no celular dá para ver as ligações com rótulo, mover os itens, adicionar card/texto/card em branco e tirar item do quadro. Foto nova no quadro também continua no PC (a que já está lá aparece).
- **Mapa no celular é só para ver**: sem criar mapa, sem colocar/mover pin, sem pincel nem carimbo — decisão do laderic, registrada na 0.7.1. Rádio também continua fora do celular.
- Os 100 carimbos do mapa entram no APK em WebP pequeno (2,6 MB gerados na build a partir dos PNG do desktop), então um carimbo muito ampliado pode ficar levemente macio no zoom máximo — o desenho continua o mesmo.
- O toque de verdade — pinça, arrastar item do quadro, segurar para abrir o menu, tocar no pin e o ícone novo na tela inicial — só o celular do laderic prova.

### Testes

- 4 testes novos no núcleo (`v073.test.ts`: o entry portátil exporta quadros/mapas/caminhos/terreno sem Node; textos novos em pt/en; fluxo do quadro — criar, puxar cards sem duplicar, texto, ligações com rótulo dos dois tipos, mover e tirar nó levando a ligação junto; mapa desenhado com pin, carimbo, caminho e grade de terreno) — 496 testes no total, todos verdes, `typecheck` do desktop limpo e `build:core` verde: o desktop não mudou.
- 10 testes novos do mobile (34 no total): conta de pan/pinça/enquadrar, script do ícone (copia os 16 arquivos, falha alto se faltar, ícones versionados completos) e quadros/mapas rodando pelos serviços do núcleo no mesmo SQLite WASM do celular. Typecheck do mobile limpo e build web gerado com os 100 carimbos WebP.
- Sonda visual com cliques reais (build web servido, banco de exemplo com quadro e mapa desenhado): lista de quadros, canvas enquadrado com nós/ligações/rótulos, arrastar a vista, lista de mapas, mapa desenhado renderizado com terreno/carimbos/caminhos/pins (capa dentro do pin) e tocar no pin abrindo o card — sem erro de console.

## 0.7.2 — Mobile: atualizar sem desinstalar e escrever sem o app fechar (2026-12-11)

### Corrigido

- **Atualizar o app do celular sem desinstalar.** Reporte do laderic: instalar a 0.7.1 por cima da 0.7.0 deu erro de conflito, ele desinstalou a antiga — e o mundo de teste que tinha feito no celular sumiu, porque desinstalar apaga os dados do app. A causa: o APK nascia sempre com o mesmo código de versão interno (o projeto Android é gerado na build), e o Android conflita ao instalar por cima. Agora o código vem da versão do app (0.7.2 vira 702, sempre maior que o da anterior) e o nome da versão aparece certo: **cada versão nova instala por cima da anterior, sem desinstalar e sem perder os mundos**. No "Mais" do app entrou também o aviso: atualizar por cima não apaga nada, mas desinstalar apaga os mundos do celular — exporte antes o que quiser guardar.
- **O app fechou sozinho escrevendo um capítulo.** Escrever gerava uma sequência pesada a cada pausa de digitação: autosave do capítulo, o app inteiro re-renderizando e o **banco inteiro sendo serializado e gravado** de novo, sem limite de frequência — além da contagem de palavras recalculando o texto todo a cada tecla. Agora o autosave espera uma pausa maior (2,5s), não re-renderiza as telas, a contagem atualiza na pausa, e a gravação do banco junta mudanças seguidas com **intervalo mínimo entre gravações** durante o uso. Sair da tela, pausar ou minimizar o app continua gravando na hora, então nada do texto se perde.
- **Endurecimento geral do celular.** Se uma tela quebrar, o app mostra um aviso com caminho de volta em vez de fechar; erro fora de tela avisa sem derrubar nada. A gravação do banco virou **atômica com cópia de segurança**: escreve num arquivo temporário e só então troca, guardando a gravação anterior — se o app for encerrado no meio de uma gravação, a próxima abertura recupera a cópia em vez de não abrir. O cache de imagens ganhou teto (sessão longa não cresce sem fim) e o botão voltar na tela inicial grava o que estiver pendente antes de sair.

### Limitações

- O mundo de teste perdido na desinstalação **não volta** — desinstalar apaga a pasta do app e isso é do Android. A correção impede que atualizar exija desinstalar de novo; mundos importantes continuam merecendo exportação para o PC de vez em quando.
- A causa exata do fechamento escrevendo não foi reproduzida fora do celular dele: o gargalo corrigido é o que o código mostrava (serialização do banco inteiro a cada autosave + re-renderização + contagem a cada tecla). Se voltar a fechar, o relato do que ele estava fazendo na hora ajuda a fechar o diagnóstico — e agora uma tela que quebra mostra aviso em vez de fechar o app.

### Testes

- 10 testes novos do mobile (24 no total): código de versão derivado e crescente (0.7.2 → 702, maior que o padrão dos APKs anteriores), ajuste do projeto Android gerado, agenda de gravação (10 autosaves em sequência viram no máximo 4 gravações; flush grava na hora; sem mudança não serializa; falha tenta de novo) e cache de imagens com teto.
- 2 testes novos no núcleo (`v072.test.ts`: textos do aviso/erro em pt/en; 30 autosaves num capítulo de ~20 mil palavras mantêm no máximo 5 revisões) — 492 testes no total. Typechecks limpos e build web do mobile gerado; desktop intocado na 0.6.15.
- O que só o celular do laderic prova: instalar a 0.7.2 por cima da 0.7.1 sem conflito e sem perder os mundos, e escrever um capítulo por um tempo sem o app fechar.

## 0.7.1 — Mobile: menções e tags, nascimento, linha do tempo e escrita (2026-12-11)

### Novo

- **Menções e tags de verdade no celular.** Pedido do laderic testando a fundação: as menções só apareciam nos chips de Ligações e as tags não apareciam em tela nenhuma. Agora, na leitura do card, a **menção dentro do texto fica destacada e tocável** (abre o card mencionado) e a **tag em linha também** (filtra o mundo pela tag). Editando o texto, digitar **@** abre as sugestões de cards do mundo e digitar **#** abre as tags existentes (com opção de criar) — tocar insere a menção/tag de verdade no texto, do mesmo jeito que o editor do PC, sem quebrar a ligação. As **tags do card aparecem em chips** na tela dele, e a tela do mundo ganhou uma **fileira de chips de tags** para filtrar os cards por tag, junto dos filtros por tipo.
- **Nascimento nos cards.** Quem tem data de nascimento (campo Nascimento do Personagem) ganha uma seção própria na tela do card: a data no calendário do mundo, a **idade** e quantos dias faltam para o próximo aniversário, quando o mundo tem data atual definida. Dá para **adicionar e editar a data pelo celular** (dia, mês e ano opcional, em folha de baixo) — é a mesma propriedade `nascimento` que o PC guarda, então o aniversário aparece igual dos dois lados ao importar/exportar o mundo.
- **Linha do tempo no celular.** Tela nova dentro do mundo (pelo "Mais" ou pelo menu ⋯ do mundo): eventos em ordem de data no calendário de fantasia, agrupados por ano, com descrição e card ligado; criar, editar e excluir evento em folha de baixo, com o card ligado opcional. Os **aniversários dos personagens aparecem junto**, como no PC, com idade, dias que faltam e o próximo aniversário destacado — tocar abre o card. Configurar o calendário (meses, data atual) continua no PC.
- **Escrita no celular.** Livros do mundo e capítulos de cada livro, também pelo "Mais" ou pelo menu do mundo: criar livro e capítulo, renomear, excluir e **escrever no capítulo com autosave** (grava sozinho depois de uma pausa curta e ao sair da tela, com as mesmas revisões do PC — no máximo 5 por capítulo) e contagem de palavras. Exportar PDF/EPUB continua no PC.
- Decisões do laderic para o mobile, registradas: **nada de desenhar/editar mapa no celular** e **nada de Rádio no celular** (música fica para os outros apps).

### Limitações

- **O teclado e o toque só o celular dele prova**: a caixa de sugestões do @/# aparece embaixo do campo de texto (acima dos botões de salvar), não flutuando sobre o teclado; se ficar escondida atrás do teclado no aparelho dele, ajustamos na próxima fase.
- **Quests e sessões de campanha** ainda não estão na linha do tempo do celular — só eventos e aniversários, que já vinham prontos do núcleo.
- **Configurar o calendário** (meses, luas, data atual do mundo) continua só no PC; sem data atual definida, o celular mostra a data de nascimento e os aniversários, mas não a idade nem os dias que faltam.
- O menu de baixo continua Mundos / Cards / Buscar / Mais: linha do tempo e escrita moram dentro do "Mais" (e no menu ⋯ do mundo), para não quebrar a navegação aprovada.

### Testes

- 8 testes novos no núcleo (`v071.test.ts`: o entry portátil exporta linha do tempo/aniversários/escrita; textos novos em pt/en; o fluxo de inserir menção pela sugestão vira nó em linha e ligação de verdade; tag criada pelo # vira nó e aparece nas tags do mundo; nascimento na propriedade alimenta idade e próximo aniversário; eventos em ordem cronológica com editar/excluir e data inválida recusada; livro/capítulo com autosave, revisão e contagem de palavras) — 490 testes no total, todos verdes, `typecheck` do desktop limpo e `build:core` verde: o desktop não mudou.
- 8 testes novos do mobile (15 no total): helpers puros de inserir menção/tag no rascunho (meio da frase sem duplicar espaço, cursor certo), agrupar eventos por ano, idade atual a partir do aniversário, e os serviços novos (eventos, aniversários, livro/capítulo) rodando no mesmo SQLite WASM do celular. Build web do mobile gerado.
- O que só o celular do laderic prova: instalar o APK novo, o autocompletar @/# com o teclado dele, o toque nas menções dentro do texto e o autosave do capítulo no uso real.

## 0.7.0 — Atlas no celular: fundação do mobile (2026-12-11)

### Novo

- **O Atlas ganhou um app de celular (Android).** Depois do desktop aprovado e do Release v0.6.15, começou o mobile: um app prático e rápido para consultar e criar no celular, com os mundos guardados no próprio aparelho — offline, sem conta e sem servidor, como no PC. Nesta primeira entrega (fundação) ele tem a **lista de mundos** em cartões grandes com banner, nome, número de cards e data da última edição; **dentro do mundo**, banner no topo, busca em destaque, filtros por tipo de card em chips deslizantes e a lista de cards com miniatura, nome e tipo; **tela do card** com capa, título, propriedades em linhas simples, texto e ligações em chips tocáveis; criar e editar card (título, tipo, estado Canon/Rascunho, propriedades e texto); e o **menu de navegação embaixo**, no alcance do polegar (Mundos / Cards / Buscar / Mais), com menus subindo de baixo e o tema pergaminho com verde-sálvia do ícone. Interface em português e inglês, seguindo o mesmo dicionário do desktop.
- **Passar mundos entre o celular e o PC por arquivo.** O mobile importa o `.zip` que o Atlas de PC gera em "Exportar mundo" e exporta o mundo de volta no mesmo formato, pela folha de compartilhar do Android — o mundo entra sem apagar nada e sem duplicar se já estiver lá, com as capas e imagens junto. É o mesmo formato e a mesma regra de mescla do desktop, agora compartilhados no núcleo.
- **O mesmo núcleo nos dois lados.** Os serviços do Atlas (mundos, cards, busca, transferência) passaram a falar com o banco por uma interface única: no PC continua o better-sqlite3 de sempre, sem mudar comportamento; no celular, o SQLite oficial em WebAssembly roda os mesmos serviços, o mesmo esquema e as mesmas migrações. O desktop continua na 0.6.15 — esta versão é só a fundação do mobile, distribuída como APK de teste pelo GitHub (sem Play Store).

### Limitações

- **Fundação, não o app inteiro:** mapas, quadros, linha do tempo, escrita/livros, rádio, Pomodoro, wiki e fichas ainda não estão no celular — vêm nas próximas fases do mobile, com telas pensadas para toque (mapa em tela cheia, pinça para zoom).
- **Propriedades de data de fantasia, card ligado e chips** aparecem no card, mas ainda não dá para editar esses tipos de campo no celular (o valor é preservado ao salvar). Título, tipo, estado, texto e propriedades de texto, número e escolha já editam.
- **O banco do celular é gravado inteiro a cada mudança** (serializado na pasta do app). Para mundos de texto isso é rápido; se um dia o banco ficar muito grande, a gravação vai precisar ficar mais esperta.
- **Se o Atlas mobile antigo ainda estiver instalado**, o Android pode pedir para desinstalar ele antes de instalar este (mesmo nome de pacote, assinatura diferente). Os mundos vêm do PC pelo arquivo `.zip`, então nada se perde.
- O ícone do APK ainda é o padrão do Capacitor; o ícone pena e bússola entra numa próxima fase, junto com a pasta Android versionada.

### Testes

- 5 testes novos no núcleo (`v070.test.ts`: abertura compartilhada do banco idempotente sem apagar dados; manifesto de um mundo importando em outro banco com o card buscável e sem duplicar na reimportação; exportar mundo inexistente é erro claro; validação do manifesto por códigos; textos do mobile em pt/en) — 482 testes no total, todos verdes, e o `typecheck` do desktop limpo: a troca da interface do banco não mudou o comportamento do PC.
- 7 testes novos do mobile (`apps/mobile`, rodando o mesmo SQLite WASM do celular): criar mundo e card pelos serviços do núcleo com busca FTS5, pragmas como os do better-sqlite3, transação com rollback e aninhamento, serializar e reabrir dos bytes com os dados intactos, bytes corrompidos recusados, e o `.zip` do mundo exportado e importado de volta sem duplicar. Build web do mobile gerado com o WASM embutido e projeto Android gerado pelo Capacitor para conferência.
- O que só o celular do laderic prova: instalar o APK, o toque nas telas, o desempenho e a folha de compartilhar na hora de exportar um mundo. Não há Android SDK neste ambiente, então a compilação do APK em si acontece no workflow do GitHub (`build-mobile.yml`, disparo manual, APK debug como artifact) — o desktop e o Release v0.6.15 não são tocados por ele.
- Bastidor: a dependência do núcleo nos `package.json` trocou de `workspace:*` (protocolo do pnpm, que o npm recusa) para `*`, para o npm conseguir instalar o workspace do mobile; o link para `packages/core` é o mesmo.

## 0.6.15 — Novidades só com as novidades (2026-12-11)

### Alterado

- **A seção Novidades das Configurações agora mostra só as novidades.** Reporte do laderic testando a 0.6.14: junto com o que cada versão colocou, a tela mostrava também as partes de **Limitações** e **Testes** de cada versão — bastidor que não interessa a quem usa o Atlas. Agora, de cada versão aparecem só as subseções de novidade (**Novo, Adicionado, Corrigido, Alterado e Confirmado**, incluindo variantes como "Corrigido (empacotamento)") e o resumo de abertura das versões antigas. Limitações, Testes, Pendências e "Não mudou" somem da tela — mas continuam registrados aqui no `CHANGELOG.md` do GitHub, que segue completo como histórico do projeto. O filtro é só na exibição dentro do app.

### Limitações

- **O histórico continua em português** mesmo com o app em inglês, como na 0.6.14 — só as partes de bastidor é que saíram da tela.

### Testes

- 6 testes novos em `v0615.test.ts` (títulos de novidade aparecem, inclusive as variantes com parêntese que existem no histórico; Testes, Limitações, Pendências/Pendente, "Não mudou" e título desconhecido somem; o filtro mantém o resumo de abertura das versões antigas; versão só com subseções escondidas fica na lista só com o título; as entradas originais não são mexidas; e no `CHANGELOG.md` de verdade nenhuma versão mostra subtítulo de bastidor, com o "Novo" da 0.6.14 intacto) — 477 testes no total. `npm run typecheck` passa. O README foi atualizado para a 0.6.15 (português e inglês), com o que entrou desde a 0.6.10 e a explicação de que as próximas atualizações chegam dentro do app.
- Verificação com o app empacotado no Linux: 11/11 checks passaram (`~/workspace/atlas-probe-0615/probe0615.mjs`, cliques reais via CDP, banco estilo v1). Configurações → Novidades mostra a 0.6.15 no topo, aberta e destacada, só com o subtítulo "Alterado"; a 0.6.14 abre no clique mostrando o "Novo" (sino pausa a música + Novidades) sem Limitações nem Testes; a 0.2.0 antiga mantém o resumo de abertura e as novidades, sem Pendências; e varrendo as 37 versões, os 55 subtítulos da tela são todos de novidade. Sem erro de console/SQL.

## 0.6.14 — O sino do Pomodoro pausa a música, e as Novidades moram nas Configurações (2026-12-11)

### Novo

- **Novidades nas Configurações: o histórico de versões dentro do app.** Pedido do laderic: ver o que cada versão foi colocando sem precisar ir ao GitHub. Agora, logo abaixo da seção Atualização, a seção **"Novidades"** lista as versões da mais nova para a mais antiga, cada uma recolhível (clicar no título abre e fecha), com a **versão instalada aberta e destacada** — "Você está nesta versão". A fonte é este mesmo histórico (`CHANGELOG.md`), embutido no app: cada versão nova escrita aqui aparece sozinha na tela, sem lista duplicada para manter. A interface da seção segue o idioma escolhido (em inglês, "What's new"); o conteúdo do histórico continua em português, com um aviso curto disso quando o app está em inglês.
- **O sino do Pomodoro pausa a música que está tocando.** Reporte do laderic testando a 0.6.13: o Pomodoro pausou certo e o sino tocou, mas ele estava ouvindo música no Rádio e o sino ficou por baixo. Agora, quando o aviso dispara — fim do foco e fim da pausa —, se o Rádio estiver tocando (YouTube ou música do PC), **a música pausa antes do sino e retoma sozinha depois dele**, uns 2–3 segundos. Só retoma se ela estava tocando: música já pausada não volta sozinha, e se você trocar de música, parar o Rádio ou der play na mão durante o sino, o app não mexe em nada. Com o interruptor **"Som de aviso ao trocar de fase"** desligado, a música não pausa (não há sino para ouvir) e o aviso visual continua como estava. O sino também ficou um pouco mais presente — volume maior, corpo e cauda mais longa — sem virar alarme.

### Limitações

- **A pausa da música no sino foi provada com música do PC e com YouTube** na verificação empacotada; o teste final continua sendo no Windows do laderic, ouvindo o sino de verdade por cima do silêncio da pausa.
- **O histórico de versões está em português** mesmo com o app em inglês — traduzir o histórico inteiro não vale o custo; a seção avisa isso em inglês.

### Testes

- 11 testes novos em `v0614.test.ts` (pausar o Rádio: som ligado e música tocando pausa e retoma depois do sino; som desligado não pausa; música já pausada não retoma sozinha; retoma só a mesma faixa ainda pausada; trocar de música, parar o Rádio ou dar play na mão durante o sino impede a retomada; Novidades: o histórico quebra por versão da mais nova para a mais antiga ignorando o preâmbulo, data sai do título, parêntese que não é data fica no título, itens com continuação juntada, entrada fora do padrão vira título sem versão sem quebrar, textos da seção em pt e en) — 471 testes no total. `npm run typecheck` passa.
- Verificação com o app empacotado no Linux: 30/30 checks passaram (`~/workspace/atlas-probe-0614/probe0614.mjs`, cliques reais via CDP, banco estilo v1). **Sino × música local:** faixa tocando, fim do foco mostra o aviso, a música pausa para o sino e retoma sozinha depois (o tempo da faixa continua de onde parou); com o som desligado, o aviso aparece e a música nunca pausa; com a música já pausada na mão, o sino toca e ela continua pausada. **Sino × YouTube:** playlist tocando de verdade na VM, o aviso pausa o vídeo (relógio da faixa congelado durante o sino) e ele retoma sozinho depois, com o relógio voltando a andar. **Novidades:** Configurações → Novidades mostra o histórico com a 0.6.14 no topo, aberta e destacada como "Você está nesta versão", as mudanças dela visíveis, 36 versões listadas, a 0.6.10 antiga abre no clique mostrando as mudanças dela, e trocando o idioma a seção vira "What's new" com o aviso do histórico em português. Sem erro de console/SQL.

## 0.6.13 — Atualização dentro do app, nomes da playlist grande e aviso do Pomodoro (2026-12-11)

### Novo

- **Seção "Atualização" nas Configurações.** O Atlas se atualiza pelos Releases públicos do GitHub, aqui mesmo — sem precisar ir ao GitHub baixar o instalador na mão. A seção mostra a versão atual e o botão **"Verificar atualizações"**; havendo versão nova, aparecem **"Baixar atualização"** (com o progresso em %) e depois **"Reiniciar e atualizar"**. Ao abrir, o app verifica sozinho e avisa discretamente se houver versão nova, com um atalho para a seção — **nada baixa nem instala sem clique**. Sem internet ou com o GitHub fora do ar, a tela mostra uma mensagem simples no idioma escolhido (o detalhe técnico fica pequeno embaixo), sem travar o app; e a verificação da abertura, se falhar, nem avisa. Só **Release** conta como atualização: as versões de teste continuam fora, então quem usa o Atlas só recebe versão aprovada. A primeira instalação desta versão ainda é manual, como sempre — da próxima em diante, tudo dentro do app.
- **Nome do instalador do Windows sem espaços: `Atlas-Setup-0.6.13.exe`.** Era "Atlas Setup 0.6.13.exe", mas o GitHub troca os espaços por pontos ao anexar o arquivo ao Release e o arquivo que o atualizador lê (`latest.yml`) apontaria para um nome que não existe lá — a atualização quebraria. Com hífens, o nome é o mesmo dos dois lados. O workflow também passou a levar ao Release os arquivos do atualizador (`latest.yml`, `latest-linux.yml` e o `.blockmap` do Windows, que permite baixar só o pedaço que mudou).

- **Aviso sonoro e visual quando o Pomodoro troca de fase.** Pedido do laderic: quando o tempo de foco acabar e for para a pausa, o Atlas toca um sino curto (gerado no próprio app, sem arquivo externo) e mostra o aviso **"Tempo de foco acabou — hora da pausa."** na tela; se a janela estiver minimizada ou sem foco, aparece também a notificação do sistema (clicar nela traz o app para a frente). Na volta da pausa para o foco acontece o mesmo, com o sino subindo em vez de descer. O som pode ser desligado no interruptor **"Som de aviso ao trocar de fase"**, nas configurações do Pomodoro (botão Configurar) — o aviso visual continua. O mini Pomodoro fixo no topo segue como estava. Reabrir o app com períodos já passados não dispara aviso atrasado.

### Corrigido

- **Playlist grande do YouTube mostrava só os ids das músicas.** Reporte do laderic testando a 0.6.12: numa playlist de 200 músicas, só a faixa tocando mostrava o nome. A tela buscava os títulos em lotes de 200 e só atualizava quando o lote inteiro terminava — com 200 faixas, os nomes demoravam muito ou nem apareciam. Agora a busca é **progressiva**: lotes pequenos de 20, do começo da playlist, e a lista atualiza a cada lote que volta, com o indicador **"carregando nomes… 37/200"** ao lado de "Lista de músicas". Os pedidos ao oEmbed ficaram mais espaçados e com menos concorrência, para o YouTube não limitar os pedidos seguidos do mesmo IP; quando ele limita (429), há uma segunda tentativa depois de uma espera, e o que mesmo assim falhar ganha passadas seguintes na mesma abertura — em vez de ficar como id até reabrir o app. O cache de títulos no banco continua como estava.

### Limitações

- **A atualização de ponta a ponta no Windows só se prova quando sair um Release mais novo que o instalado** — é o desenho da coisa: esta versão instala o atualizador, a próxima é a primeira que chega por ele. Na verificação empacotada, o caminho inteiro (aviso → baixar com progresso → reiniciar substituindo o arquivo) foi provado no Linux com um feed local de versão maior, e a consulta ao GitHub de verdade foi exercitada contra o Release público atual.
- Se o usuário baixar a atualização e fechar o app sem reiniciar, nada instala escondido: na próxima abertura o app verifica de novo e oferece baixar (o arquivo já baixado fica em cache do atualizador).

### Testes

- 19 testes novos em `v0613.test.ts` (estados da atualização: verificar/já está na mais nova/disponível/baixando com progresso/pronta; nada baixa sem clique; verificar de novo não desfaz download; erro mantém a versão para tentar de novo; comparação de versões; classificação do erro para a mensagem simples; textos nos dois idiomas; lotes pequenos dos títulos na ordem da playlist; 429 ganha segunda tentativa; 404 não repete; título entra no cache; som do Pomodoro ligado por padrão e só desliga quem desmarcou; fim do foco/pausa marca a fase que acabou para o aviso; textos do aviso nos dois idiomas) — 460 testes no total. `npm run typecheck` passa.
- Verificação com o app empacotado no Linux: 37/37 checks passaram (`~/workspace/atlas-probe-0613/probe0613.mjs`, cliques reais via CDP). **Atualizador:** Configurações → Atualização mostra 0.6.13; a verificação consultou o GitHub de verdade — o Release público v0.6.10 é anterior ao atualizador e não tem `latest-linux.yml`, então o GitHub respondeu 404 nesse arquivo: a verificação da abertura falhou em silêncio (sem erro na tela) e a manual mostrou a mensagem simples em português, sem pendurar. Com um feed local servindo uma versão 0.6.14 maior: a abertura avisou discretamente (toast) sem baixar nada sozinha, "Ver" abriu a seção mostrando a versão disponível, "Baixar atualização" baixou com progresso (0% → 72% → 100%), ficou pronta e "Reiniciar e atualizar" substituiu o arquivo do AppImage pelo baixado (a reabertura automática não se prova na VM, que não tem FUSE para executar o AppImage como arquivo). A build gera `latest-linux.yml` e o `app-update.yml` dentro do app aponta para `laderic/atlas-v2`; o `latest.yml` do Windows nasce na build do GitHub. **Rádio:** playlist real de 200 músicas no player — indicador "carregando nomes" visível, primeiros 10 nomes em 2 s, metade em 12 s, 199/200 nomeadas (1 vídeo sem título no oEmbed); e 200 ids reais pelo mesmo caminho da tela, em lotes de 20: primeiro lote em 2,3 s, 200/200 em 23,9 s. **Pomodoro:** troca de fase forçada — fim do foco mostrou o aviso "hora da pausa" com o sino WebAudio disparado; interruptor desligado pelo clique real ficou salvo; fim da pausa mostrou "de volta ao foco" sem sino; notificação do sistema não duplica com a janela na frente. Telas sem erro de console/SQL.

## 0.6.12 — Player de verdade na aba Rádio (2026-12-11)

### Novo

- **Painel "Tocando agora" na aba Rádio**, com os controles que faltavam, estilo YouTube Music — tudo mexível na aba; o mini player do topo continua simples, como sempre. Vale para as músicas do PC e para as playlists do YouTube.
- **Lista de músicas da playlist ativa.** Clicar numa faixa toca ela, e a faixa atual fica destacada. No YouTube, os ids das faixas vêm do próprio player e o título de cada vídeo é buscado no oEmbed do YouTube pelo processo principal (com a rede do Chromium, que usa o proxy do sistema), com **cache no banco** — a lista não busca tudo de novo a cada abertura, e playlist grande carrega em lotes sem travar a tela (o nome vai chegando; enquanto não chega, aparece o id). Nas músicas do PC, a lista mostra a fila na ordem que vai tocar.
- **Aleatório (🔀)** liga e desliga: no YouTube usa o aleatório do próprio player; nas músicas do PC embaralha a fila mantendo a faixa atual na frente — ligar no meio de uma música não troca a música, só o que vem depois.
- **Repetir (🔁/🔂)**: desligado → repetir tudo → repetir esta faixa. No YouTube, repetir tudo é o loop do player e repetir uma volta ao começo da mesma faixa no fim; nas músicas do PC, o fim natural da fila para sem repetir, volta ao início com repetir tudo e recomeça a mesma faixa com repetir uma. Apertar "Próxima" avança mesmo com repetir uma ligado, como nos players de verdade.
- **Próxima e anterior** também no painel da aba. "Anterior" já tendo passado do começo da faixa volta ao início dela, em vez de trocar de música.
- **Barra de progresso arrastável** (tempo atual / duração) para pular na música, e **volume** no painel — nos dois modos.
- **Aleatório, repetir e volume persistem** entre aberturas do app, guardados no banco como as playlists.
- **Textos traduzidos**: os controles novos do painel estão em português e inglês.

### Corrigido

- **Trocar de faixa com o player já tocando podia cair numa faixa pausada no começo** (a fonte do áudio trocava e ninguém chamava o play de novo). A sonda da 0.6.12 pegou — "Próxima" com aleatório caía numa faixa parada — e a correção garante o play a cada troca de faixa.

### Limitações

- **Sem letras, recomendações, baixar música nem curtidas** — o player embutido do YouTube não oferece isso, e o Atlas não inventa.
- **A lista do YouTube aparece quando a playlist começa a tocar** (os ids vêm do player embutido); antes disso o painel avisa que a lista está carregando. Título que não deu para buscar (sem internet, vídeo privado) aparece como id e é tentado de novo na próxima abertura.
- **Repetir uma no YouTube volta ao começo perto do fim da faixa** (o loop do player repete a playlist inteira, que é o repetir tudo) — pode cortar o último instante da música.

### Testes

- 18 testes novos em `v0612.test.ts` (fila local: ordem natural e aleatória com a atual na frente, próxima/anterior, repetir uma só no fim natural, fim da fila com e sem repetir, giro do botão de repetir, formato do tempo; aleatório/repetir persistindo e valor estranho caindo no padrão; títulos do oEmbed com cache — busca só o que falta, falha volta `null` sem entrar no cache, id inválido ignorado, teto do cache; leitura das mensagens do player; textos traduzidos) — 441 testes no total. `npm run typecheck` passa.
- Verificação com o app empacotado no Linux: 28/28 checks passaram (`~/workspace/atlas-probe-0612/probe0612.mjs`, contra o AppImage `Atlas-0.6.12.AppImage`, banco estilo v1, cliques e arrastos reais de mouse via CDP, 3 músicas locais geradas para a sonda). Música local: lista com as 3 faixas e atual destacada, clicar na faixa toca, próxima/anterior, aleatório ligando/desligando e persistindo, repetir tudo/uma/desligado persistindo, arrastar o progresso pula na música e repetir uma recomeça a mesma faixa no fim, volume do painel muda o áudio e persiste, pausar pelo painel. YouTube (o embed carregou na VM nesta rodada): a playlist tocou, a lista apareceu com os títulos dos vídeos buscados no oEmbed, clicar na segunda faixa tocou ela, aleatório e repetir tudo ligaram e persistiram, o progresso mostrou tempo/duração reais e arrastar pulou no vídeo. Fechar e reabrir mantém aleatório, repetir e volume; telas sem erro de console/SQL. (Numa rodada anterior o embed do YouTube demorou a carregar na VM e a lista não apareceu em 6 s — na rodada final, com espera maior, carregou e passou tudo; o teste final continua sendo no Windows do laderic, onde o YouTube já funciona desde a 0.6.3.)

## 0.6.11 — Redimensionar texto/foto e editar rótulo de ligação no quadro (2026-12-11)

### Novo

- **Texto, foto e card em branco redimensionam arrastando a borda ou o canto.** Era a limitação que sobrou da 0.6.8 (tamanho fixo). Agora cada um desses nós tem uma alça na borda direita (muda a largura) e uma bolinha no canto inferior direito (muda largura e altura). No texto, as linhas quebram na nova largura e a altura é mínima — o conteúdo pode crescer além dela sem ser cortado. Na foto, a proporção original é mantida nos dois arrastos e a imagem aparece inteira, sem distorcer nem cortar. O tamanho fica salvo no nó (banco v17) e persiste ao fechar e reabrir o quadro; apagar e desfazer com Ctrl+Z traz o nó de volta com o tamanho, e o Ctrl+Z também desfaz o próprio redimensionar. Limites: largura de 140 a 640 px e altura de 64 a 720 px. O card normal continua no tamanho padrão de mini-card (160×116), como sempre.
- **Dá para editar o rótulo de uma ligação que já existe.** Antes o rótulo só era definido na hora de ligar. Agora, clicar na linha seleciona a ligação e a faixa de seleção mostra um campo com o rótulo atual: editar e apertar Enter (ou "Salvar rótulo") salva, deixar vazio apaga o rótulo, Esc volta ao que estava, e dois cliques na linha já focam o campo. Vale para os dois tipos de ligação — card com card (relação de verdade) e as do quadro (em branco/texto/imagem). O Ctrl+Z desfaz a edição do rótulo.
- **Quadros antigos abrem iguais.** A migração v17 só acrescenta `width`/`height` aos nós, preenchendo o tamanho que cada tipo já tinha na tela (card 160×116, em branco 200×100, texto 200×80, imagem 220×160) — nenhum quadro muda de aparência ao atualizar. Bancos estilo v1 também abrem normalmente, e backup/save antigos (sem as colunas novas) restauram com o tamanho padrão.
- **Textos traduzidos.** As dicas das alças, o campo de editar rótulo e os erros novos (tamanho fora dos limites, rótulo longo demais, ligação não encontrada) estão em português e inglês; as dicas do quadro também mencionam o redimensionar e a edição de rótulo nos dois idiomas.

### Limitações

- **O card normal não redimensiona** — ele continua como mini-card padrão do quadro. Só texto, foto e card em branco têm alça.
- **O rótulo tem no máximo 200 caracteres**, na criação e na edição.

### Testes

- 12 testes novos em `v0611.test.ts` (migração v17 com quadro da 0.6.10 e normalização de valores ausentes/fora dos limites, tamanhos padrão, redimensionar persistindo e sobrevivendo a mover/apagar/restaurar, card em branco redimensionado mantendo o tamanho ao virar texto/foto, recusas — card normal, nó inexistente, tamanho fora dos limites —, editar/apagar rótulo nos dois tipos de ligação sem tocar em `card_links`, recusas de rótulo, tamanho no backup/save, traduções) — 423 testes no total. `npm run typecheck` passa.
- Verificação com o app empacotado no Linux: 20/20 checks passaram (`~/workspace/atlas-probe-0611/probe0611.mjs`, contra o AppImage `Atlas-0.6.11.AppImage`, 176 MB, banco estilo v1, cliques e arrastos reais de mouse via CDP). Quadro antigo abre com os rótulos "conhece" e "sobre"; arrastar a borda do texto leva a largura de 200 para 290 no banco e na tela sem mover o nó; arrastar o canto da foto (quadrada) leva de 220 para 290×290 mantendo a proporção; arrastar o canto do card em branco redimensiona para 250×140 e o Ctrl+Z volta a 200×100; clicar na linha card-card edita o rótulo de "conhece" para "mora em", e na linha do quadro de "sobre" para "anotação", com o Desfazer voltando para "sobre"; ligar em branco → imagem, arrastar nó e arrastar o fundo continuam funcionando; fechar e reabrir mantém os tamanhos redimensionados e os rótulos editados; telas antigas sem erro de console/SQL. (Nas primeiras rodadas a sonda tinha um seletor de retângulo montado errado e o canto da foto ficava embaixo do minimapa — corrigida a sonda, a rodada final passou 20/20.)

## 0.6.10 — Ligações do card em branco, texto e imagem no quadro (2026-12-11)

### Novo

- **O card em branco agora também tem ligações.** Faltou na 0.6.8: o card em branco (e o texto e a imagem que nascem dele) não ligava com nada — só card com card ligava. Agora, no modo **Ligar**, qualquer item do quadro liga com qualquer outro: em branco com card, texto com imagem, imagem com em branco, em qualquer combinação. O menu do nó ("Ligar a outro item") também aparece para todos os tipos de nó, e o rótulo da ligação vale igual para todos — a linha é desenhada entre os centros dos itens, com o rótulo no meio.
- **Selecionar e apagar igual às ligações de card.** Clicar na linha seleciona a ligação (a faixa mostra os dois extremos, ex.: "Nota da sonda → Imagem"), o botão "Remover ligação" apaga, e a tecla **Delete** também apaga a ligação selecionada (com confirmação). O Ctrl+Z desfaz criar e apagar ligação — e traz um nó apagado de volta com as ligações dele.
- **Apagar um nó apaga as ligações dele junto**, como já acontecia com os cards.

### Não mudou

- **Card com card continua relação de verdade.** Ligação entre dois cards continua em `card_links` (aparece nos backlinks, como sempre). As ligações que envolvem em branco, texto ou imagem vivem só no quadro (tabela nova `board_node_edges`, banco v16) — não viram relação nem aparecem fora do quadro.
- **Não dá para ligar um item nele mesmo nem duplicar a mesma ligação no mesmo sentido** (o sentido contrário é outra ligação, e pode). A duplicada agora avisa na tela em vez de falhar em silêncio, inclusive entre cards.
- **Quadros antigos abrem iguais.** A migração v16 só cria a tabela nova (vazia); nós e ligações que já existiam não mudam. Bancos estilo v1 também abrem normalmente.
- **Backup e save do mundo levam as ligações novas junto**, como levam as de card.
- **Textos traduzidos.** O modo Ligar agora fala de "item" em vez de só "card", em português e inglês ("Ligar: clique no primeiro item" / "Link: click the first item"), e os erros novos (duplicada, item consigo mesmo, item fora do quadro) também estão nos dois idiomas.

### Limitações

- **O rótulo é o do campo "Rótulo da ligação" na hora de ligar** — igual às ligações de card, não dá para editar o rótulo de uma ligação que já existe (apagar e religar com outro rótulo funciona, e o Ctrl+Z desfaz).
- **A linha sai do centro aproximado do item.** Texto e imagem têm altura aproximada no cálculo do centro (o texto cresce com o conteúdo), então a linha pode não sair do meio exato de um texto muito longo.

### Testes

- 13 testes novos em `v0610.test.ts` (migração v16 com quadro antigo e banco estilo v1, ligações em todas as combinações sem tocar em `card_links`, recusas — consigo mesmo, duplicada, nó de outro quadro, card com card na tabela nova —, apagar nó levando as ligações, restaurar com Ctrl+Z, apagar o quadro, backup/save com a tabela nova, traduções) — 411 testes no total. `npm run typecheck` passa.
- Verificação com o app empacotado no Linux: 19/19 checks passaram (`~/workspace/atlas-probe-0610/probe0610.mjs`, contra o AppImage `Atlas-0.6.10.AppImage`, banco estilo v1, cliques reais de mouse via CDP como na sonda da 0.6.9). Quadro antigo com 2 cards e a aresta "conhece" abre intacto; no modo Ligar, clique real no card em branco e depois no card cria a ligação com o rótulo "aponta" desenhado na linha; texto → imagem cria a ligação "ilustra"; repetir a mesma ligação é recusado com aviso na tela; clique real na linha seleciona, Delete apaga (com confirmação) e Ctrl+Z traz de volta com o rótulo; arrastar nó e arrastar o fundo continuam funcionando; fechar e reabrir mantém os 5 nós, a aresta antiga e as 2 ligações novas desenhadas; telas antigas sem erro de console/SQL. (Na primeira rodada a sonda clicou no item da barra lateral com o mesmo título do card em vez do nó no canvas — corrigida a sonda, a segunda rodada passou 19/19.)

## 0.6.9 — Correção do botão "Colocar foto" do card em branco (2026-12-11)

### Corrigido

- **O botão "Colocar foto" do card em branco voltou a funcionar.** Na 0.6.8, apertar "Colocar foto" (e "Escrever") no card em branco não fazia nada — só dava para colocar a foto pelos dois cliques/menu do nó. A causa: o clique no botão dentro do nó subia até o fundo do quadro, que capturava o ponteiro para arrastar a vista (pan) e roubava o clique do botão. Agora clique em botão, caixa de texto ou linha de ligação dentro do quadro tem clique próprio e não é roubado pelo pan — "Colocar foto" abre o seletor da biblioteca, "Escrever" abre a edição, selecionar texto dentro da caixa não arrasta o quadro, e clicar numa ligação seleciona ela. Arrastar nós e arrastar o fundo continuam iguais.

### Testes

- 4 testes novos em `v069.test.ts` travando a correção na fonte (os dois lados do guarda de clique e a linha clicável da aresta) — 398 testes no total. `npm run typecheck` passa.
- Verificação com o app empacotado no Linux: 19/19 checks passaram (`~/workspace/atlas-probe-069/probe069.mjs`, contra o AppImage `Atlas-0.6.9.AppImage`, banco estilo v1). Desta vez a sonda clica com a sequência real de mouse (pressionar/soltar nas coordenadas do botão, via CDP) — a sonda da 0.6.8 clicava com clique sintético e por isso não pegou o bug. Clique real em "Colocar foto" abre o seletor e escolher a foto vira nó de imagem; clique real em "Escrever" abre a edição; selecionar o texto com o mouse dentro da caixa funciona sem arrastar o quadro; dois cliques reais continuam editando; arrastar nó e arrastar o fundo continuam funcionando; clique real na linha da ligação seleciona ela; fechar e reabrir mantém todos os nós e a aresta.

## 0.6.8 — Card em branco no quadro (2026-12-11)

### Novo

- **O quadro agora aceita texto e imagem, estilo canvas do Obsidian.** Além dos cards normais, dá para criar um **card em branco** (botão "+ Card em branco" no topo do quadro). Ele é um nó vazio, e vira o que o usuário fizer com ele: **dois cliques nele e ele vira texto** — abre a edição na hora e o usuário escreve ali mesmo (Enter salva, Esc cancela, texto vazio volta a ser card em branco); **jogar uma foto em cima dele e ele vira foto** — arrastar uma imagem da seção "Mídia" da lateral do quadro para cima do card em branco transforma ele num nó de imagem. Se preferir, o card em branco tem os botões "Escrever" e "Colocar foto" (este abre a biblioteca de mídia), e o menu do nó também tem "Editar texto" e "Colocar foto"/"Trocar foto" (dois cliques num nó de imagem abre o seletor para trocar a foto).
- **Soltar uma foto no canvas vazio cria um nó de imagem direto.** Arrastar uma imagem da lateral para qualquer lugar vazio do quadro cria o nó de imagem ali, sem passar pelo card em branco.
- **Nós de texto e imagem movem e apagam como os de card.** Arrastar move, o menu do nó (ou a tecla Delete, com confirmação) apaga, e o Ctrl+Z desfaz criar, mover e apagar — inclusive trazendo o nó de texto ou imagem de volta com o mesmo conteúdo.
- **Tudo traduzido.** Os textos novos do quadro estão em português e inglês (o botão vira "Blank card", "Escrever" vira "Write", "Colocar foto" vira "Add photo"), e a caixa de texto do nó usa o corretor no idioma escolhido.

### Não mudou

- **As ligações continuam só entre cards.** Texto e imagem são anotações livres no quadro — não entram nas ligações, que continuam sendo relações de verdade no banco (`card_links`). Clicar num nó de texto ou imagem no modo "Ligar a outro card" não faz nada.
- **Quadros antigos continuam iguais.** Os nós que já existem viram `kind: 'card'` na migração (banco v15) e continuam funcionando exatamente como hoje — nada se perde nem muda de lugar. Bancos estilo v1 (sem tabela de quadros) também abrem normalmente e ganham a tabela nova.
- **A meta diária "Coloque 2 cards no quadro" só conta cards.** Nós de texto, imagem e em branco não completam a meta.

### Limitações

- **Nós de texto e imagem têm tamanho fixo.** O nó de texto tem 200 px de largura e cresce para baixo conforme o texto; o de imagem tem 220 px de largura e a foto vai até 280 px de altura. Não há alça para redimensionar — se o laderic quiser, vira trabalho de uma versão futura.
- **Só imagens da biblioteca viram nó de imagem.** Vídeos e PDFs da biblioteca não aparecem na seção de mídia do quadro e não são aceitos no seletor de foto.
- **O menu do nó abre com um pequeno atraso (250 ms).** É o que faz o duplo clique funcionar: sem o atraso, o fundo do menu cobriria o nó e o segundo clique não chegaria nele. Na prática o menu continua abrindo no clique, só um instante depois.

### Testes

- 12 testes novos em `v068.test.ts` (migração dos nós antigos, card em branco virando texto e foto, recusas — imagem de outro mundo, mídia inexistente, texto em nó de card —, mover/apagar/restaurar nós de texto e imagem, ligações intactas ao apagar anotação, paridade das traduções novas) — 394 testes no total. `npm run typecheck` passa.
- Verificação com o app empacotado no Linux: 21/21 checks passaram (`~/workspace/atlas-probe-068/probe068.mjs`, contra o AppImage `Atlas-0.6.8.AppImage`, 184 MB, extraído, banco estilo v1). O app abre com o banco antigo e a versão é 0.6.8; quadro antigo com 2 nós de card e 1 aresta abre intacto; o botão "+ Card em branco" cria o nó vazio, dois cliques abrem a edição de texto (Enter salva, o texto fica gravado como nó `kind: 'text'`), arrastar a foto da lateral para cima de outro card em branco vira nó de imagem (a foto aparece no quadro), arrastar o nó de texto com o mouse move ele no banco (de 371,164 para 491,244); fechar e reabrir o app mantém os 4 nós (2 cards + texto + imagem) e a aresta "conhece"; em inglês o botão vira "+ Blank card" e o card em branco mostra "Double-click to write", "Write" e "Add photo"; telas antigas abrem sem erro de console/SQL. (Na primeira rodada a sonda achou um bug real: o duplo clique no card em branco não abria a edição — a caixa de texto só existia no ramo de nó de texto do JSX; corrigido extraindo o editor para os dois ramos, e a segunda rodada passou 21/21.)

## 0.6.7 — Interface em inglês (2026-12-11)

### Novo

- **O Atlas agora fala inglês também.** Em Configurações → Idioma, dá para trocar entre Português e English — a interface inteira muda na hora, sem precisar fechar e abrir o app de novo, e a escolha fica salva. São mais de 1.500 textos traduzidos: todas as telas (Mundos, Cards, Mapas, Quadro, Linha do tempo, Eventos, Escrever, Wiki, Fichas, Tags, Galeria, Biblioteca de mídia, Metas diárias, Rádio, Pomodoro, Tutorial, Configurações, Sobre/Licença, Importar/Exportar), os 16 passos do tutorial, as 30 metas diárias, botões, menus, placeholders, avisos e mensagens de erro — incluindo os diálogos do sistema (salvar, exportar, escolher pasta) e os textos que o app mostra quando algo dá errado. O corretor acompanha o idioma: em português ele corrige em pt-BR, em inglês ele corrige em en-US, e as áreas de escrita passam a pedir o corretor no idioma escolhido.
- **Mundos novos já nascem no idioma escolhido.** Criar um mundo com a interface em inglês faz os 14 tipos padrão nascerem em inglês (Character, Place, Faction, Creature, Magic, Disease, Language, Flora, Artifacts, Profession, Religion, Legends, Lore, Item) — com os nomes dos campos também traduzidos. Mundos que já existem não mudam nada: os tipos que já estão gravados continuam com os nomes que já têm, em português.
- **O que continua no idioma que o usuário escreveu.** Só a interface muda de idioma — títulos de cards, textos, nomes de mundos, pastas, livros e capítulos continuam exatamente como foram escritos. Os nomes padrão de itens novos (o card novo nasce como "New card", o primeiro quadro como "Board", a seção inicial da ficha como "General") acompanham o idioma porque são textos do app, não do usuário.

### Corrigido

- **Ficha criada a partir de modelo nascia com os rótulos em português mesmo com a interface em inglês.** O modelo era copiado com os textos originais. Agora a ficha já nasce com seções, campos e opções no idioma — e o mesmo vale para a ficha vazia (a seção inicial nasce como "General" em inglês) e para os modelos que servem para cada tipo de card: um modelo de Personagem passa a aparecer para o tipo "Character" em mundos novos, e a lista mostra os tipos no idioma ("for Character", não "para Personagem").
- **Erros de backup, importação e pasta de dados apareciam em português cru com a interface em inglês.** Os motivos de arquivos ignorados na importação da v1, os problemas de um save inválido e os erros de troca de pasta de dados agora são códigos traduzidos — a tela mostra o motivo no idioma, e o aviso da pasta de dados que sumiu mostra o caminho que faltou, no idioma também. O mesmo vale para o erro da ponte com o aplicativo (tela de erro global), para o "Sem tipo" das estatísticas da home e para o nome da aba do Excel exportado ("Sheet" em inglês).
- **Erros do YouTube, fases da lua e status de quest no núcleo estavam em português fixo.** Agora saem no idioma (o Rádio já mostrava as mensagens traduzidas; o núcleo acompanha).

### Limitações

- **Tipos de mundos antigos ficam em português.** Os 14 tipos padrão de um mundo que já existe continuam com os nomes gravados — o app não renomeia nada que o usuário já criou. Se um tipo for apagado e o app recriar os tipos que faltam, ele volta com o nome em português (a migração usa os nomes originais).
- **Detalhe de erro some na tradução.** Quando um erro traz um detalhe junto (por exemplo, qual tabela faltou num save inválido), a tela em inglês mostra só a mensagem do erro — o detalhe não aparece. O erro em si está certo e traduzido; só o detalhe que não vem junto.
- **Textos de outros idiomas no conteúdo do usuário não mudam.** Se o mundo tem cards escritos em português, eles continuam em português com a interface em inglês — só a interface traduz, nunca o conteúdo.

### Testes

- 32 testes novos de idioma: 18 em `v067data.test.ts` (modelos de ficha, calendário, fórmulas, carimbos, terrenos e exportações localizados) e 14 em `v067.test.ts` (paridade total pt/en — nenhuma chave sem tradução em inglês —, troca de idioma, textos principais nos dois idiomas, varredura do código-fonte que falha se alguma chave `t('...')` usada no renderer não existir no dicionário ou se algum código de erro lançado no núcleo não existir em `errors.ts`) — 382 testes no total. `npm run typecheck` passa.
- Verificação com o app empacotado no Linux: 22/22 checks passaram (`~/workspace/atlas-probe-067/probe067.mjs`, contra o AppImage `Atlas-0.6.7.AppImage`, 184 MB, extraído, banco estilo v1). O app abre com o banco antigo e a versão é 0.6.7; trocar para English em Configurações muda a barra lateral na hora, sem reiniciar, e nenhum rótulo fica em português; mundo novo criado em inglês nasce com tipos em inglês (Character, Place…) e o mundo antigo mantém os tipos em português; Cards, Mapas e Escrever abrem em inglês (busca "Search cards…", mapa "English Map", textarea do capítulo com `lang="en"` e corretor ligado); o tutorial abre em inglês ("Welcome to Atlas"); voltar para Português devolve tudo, com o textarea de volta em `lang="pt-BR"`; o idioma sobrevive a reabrir o app; telas antigas abrem sem erro de console/SQL e não há rolagem horizontal nas telas em inglês.

## 0.6.6 — Corretor ortográfico pt-BR nas áreas de escrita (2026-12-10)

### Corrigido

- **Palavra errada não era sublinhada nem tinha correção no botão direito.** O laderic escreveu errado no app e nenhum corretor apareceu. A causa: as áreas de escrita eram `<textarea>` simples sem corretor configurado — o processo principal nunca tinha configurado dicionário nenhum no Electron. Agora o app configura o dicionário pt-BR na abertura (o Chromium baixa o dicionário na primeira vez que há internet e guarda em `<userData>/Dictionaries`; depois disso o corretor funciona offline — sem internet o download só falha em silêncio e o app abre normal, sem sublinhar até o dicionário chegar), a janela pede o corretor explicitamente (`spellcheck: true`) e todas as áreas de escrita do app pedem `spellCheck` + `lang="pt-BR"`: texto do capítulo, texto do card, descrição do mundo, descrição de evento da linha do tempo, descrição de quest, notas de sessão, campo de anotações da ficha e descrição da tag. Palavra errada passa a ser sublinhada em vermelho.
- **Botão direito nas áreas de escrita agora corrige.** O Electron não mostra menu nenhum sozinho — antes, o botão direito nas áreas de texto não fazia nada (nem corrigir, nem copiar/colar). Agora o menu mostra as sugestões do dicionário para a palavra errada (no máximo 5), "Adicionar \"palavra\" ao dicionário" (para nome próprio de fantasia, por exemplo) e as ações normais Recortar/Copiar/Colar/Selecionar tudo, ligadas ou desligadas conforme o que dá para fazer ali. Fora dos campos de texto o botão direito continua sem menu, como antes.
- **Só os campos de prosa ganham o corretor.** Os `<input>` do app são nomes (mundo, card, pasta, mês, lua), busca, caminhos e URLs — ligar o corretor ali sublinharia nome de fantasia o tempo todo. Por isso só os `<textarea>` (texto corrido) pedem o corretor.
- **Pin do mapa e Destaques sem a foto da capa.** O laderic mandou print: o card "Gali Marborda" (Lugar) tem capa, mas o pin dele no mapa mostrava só a letra "G" e, na home, os Destaques mostravam o texto "map-pin" em vez da foto — enquanto a tela do card mostrava a capa normal. Causa 1: a capa importada por link virava capa sem entrar na lista de mídias do mundo (o envio de arquivo e a biblioteca já somavam a mídia à lista; o link, não) — aí o pin, os Destaques e a lista não achavam a capa até o mundo recarregar. Agora a capa por link entra na lista antes de virar capa, igual às outras. Causa 2 (a proteção que faltava): mesmo com a capa no banco, o pin e os Destaques só procuravam na lista filtrada por mundo — se a mídia não estivesse nela por qualquer motivo, a foto sumia. Agora Mapas, Home e Lista de cards buscam por id as capas que não estão na lista (`ensureMediaItems`), então a foto aparece em todo lugar.
- **Sem capa, o cartão mostrava o texto "map-pin".** O `CardObject` (lista, Destaques, fixados) e a Wiki imprimiam a chave do ícone do tipo (`type.icon`, ex. "map-pin") como texto, em vez de desenhar o glifo. Agora os glifos vivem num módulo só (`lib/typeGlyphs.tsx`, usado também pelo seletor de tipo) e o cartão sem capa mostra o desenho do tipo — símbolo próprio (emoji de tipo importado da v1) continua como texto, e sem nada disso, a letra inicial do título. A Wiki mostra o desenho (ou o símbolo) no título do artigo, sem o texto cru.

### Testes

- 15 testes novos em `v066.test.ts` (8 do corretor: sugestões viram entradas do menu com "Adicionar ao dicionário", no máximo 5 sem repetidas e sem a própria palavra, sem palavra errada só saem as ações de edição, palavra sem sugestão ainda ganha "Adicionar ao dicionário", ações de edição seguem o campo, idioma pt-BR, trava de regressão: todo `<textarea>` tem `spellCheck` + `lang="pt-BR"` e o processo principal configura o dicionário e o menu; 7 da capa: `missingMediaIds`, capa por link entra na lista antes de virar capa, store busca por id as capas que faltam, Mapas/Home/Lista pedem as capas, CardObject desenha o glifo sem imprimir a chave crua, glifos num módulo só, Wiki sem o texto cru) — 349 testes no total. `npm run typecheck` passa.
- Verificação com o app empacotado no Linux: 20/22 checks passaram (`~/workspace/atlas-probe-066/probe066.mjs`, contra o AppImage `Atlas-0.6.6.AppImage`, 183 MB, extraído, banco estilo v1). O textarea do capítulo e o do card pedem `spellCheck` + `lang="pt-BR"`; o bundle empacotado tem o menu de contexto com sugestões (`replaceMisspelling` + `context-menu`); palavra certa não é sublinhada (controle, 0 pixels vermelhos). Capa por link aparece no pin, nos Destaques e na lista; capa por arquivo colocada depois do pin aparece no mesmo pin; capa de outro mundo (órfã) aparece no pin e nos Destaques (busca por id); card sem capa mostra o desenho do tipo (nunca o texto "map-pin"); tipo da v1 com emoji continua como símbolo; telas antigas abrem sem erro de console/SQL. Os 2 checks que não passaram são limitação do ambiente de teste, não do app: o dicionário pt-BR não baixa nesta VM — o log do Chromium prova que o app tenta baixar `pt-br-3-0.bdic` do Google ao digitar, mas o proxy da VM devolve 403 para esse host (e não há rota direta; google.com e YouTube funcionam pelo mesmo proxy). Num PC com internet normal o dicionário baixa na primeira vez e o sublinhado/sugestões aparecem; depois disso funciona offline.

## 0.6.5 — Título do Rádio acompanha a música atual, e o player foi para o topo (2026-12-10)

### Corrigido

- **O título do Rádio ficava parado no nome da playlist.** O laderic testou a 0.6.3 no Windows e o YouTube estava funcionando, mas o título na barra pegava o título de uma música e ficava parado nele. Agora o título vem do próprio player (`getVideoData`, que devolve o título do vídeo que está tocando) e é pedido de novo sempre que um vídeo começa — quando a playlist avança (sozinha, pelo botão "Próxima" ou pulando um vídeo com erro), a barra troca para o título da música nova. O nome da playlist só aparece como provisório, enquanto o título real ainda não chegou, e nunca fica título vazio ou travado no anterior. A tela do Rádio também mostra "Tocando agora: <título>" embaixo da playlist que está tocando. Música local já mostrava a faixa atual e continua igual (troca em avançar/voltar).
- **O player do Rádio saiu de baixo e foi para cima, no lado oposto ao Pomodoro.** A barra ficava fixa embaixo e ocupava espaço ali; em cima, do lado do mini Pomodoro, tinha um espaço grande vazio. Agora os dois ficam na mesma barra do topo: o Pomodoro de um lado e o mini player do Rádio do outro, compacto (título da música atual, play/pause, avançar/voltar, volume e abrir a tela do Rádio), sem sobrepor o Pomodoro nem o conteúdo das telas — e a parte de baixo do app ficou livre. Continua funcionando igual: YouTube com Referer, pulo de vídeo com erro, várias playlists e música local.

### Testes

- 6 testes novos em `v065.test.ts` (título do vídeo a partir da resposta do player, sem título aproveitável, título do vídeo ganha do nome da playlist, nome da playlist como provisório, genérico quando não há nada) — 334 testes no total. `npm run typecheck` passa.
- Verificação com o app empacotado no Linux: 9/9 checks passaram (`~/workspace/atlas-probe-065/probe065.mjs`, contra o AppImage `Atlas-0.6.5.AppImage`, 183 MB, extraído, banco estilo v1). A playlist pública toca de verdade e a barra mostra o título do vídeo atual ("Rick Astley - Never Gonna Give You Up (Official Animated Video)"); ao avançar, o título troca sozinho para o próximo ("Rick Astley - Raindrops (Official Video)"); a tela do Rádio mostra "Tocando agora: Rick Astley - Raindrops (Official Video)"; o Rádio está no topo, na mesma fileira do Pomodoro e à direita dele (topo 6 px, Pomodoro termina em 470 px, Rádio começa em 543 px), e a parte de baixo fica livre; música local troca o título ao avançar ("Tema de teste" → "Batalha de teste"); telas antigas (Cards, Mapas, Escrever, Wiki, Tags) abrem sem erro de console/SQL.

## 0.6.4 — Licença nova: o Atlas continua gratuito, e quem mudar tem que manter gratuito (2026-12-10)

### Alterado

- **Licença do código trocada de MIT para PolyForm Noncommercial 1.0.0.** O laderic viu a licença e pediu que um dos requisitos para mudar coisas no Atlas seja manter ele gratuito — a MIT permitia vender o app ou uma versão modificada dele. Agora o arquivo `LICENSE` na raiz traz o texto oficial da PolyForm Noncommercial 1.0.0 (com o aviso "Copyright (c) 2026 Laderic"): pode usar, copiar, modificar e distribuir, só de graça — ninguém pode vender o Atlas nem uma versão modificada dele. O campo `license` do `package.json` da raiz e do `packages/core` passou para `PolyForm-Noncommercial-1.0.0`, e o `README` e o `LICENSES.md` explicam a regra em português simples.
- **Tela Sobre/Licença do app mostra a licença nova.** A seção "Código" do Sobre agora diz PolyForm Noncommercial 1.0.0 e explica em português simples que o Atlas é gratuito e que quem modificar tem que manter gratuito. As dependências continuam com as licenças próprias de cada uma — nada nelas mudou.
- **Limpeza para o público: sem caminho pessoal no código.** Um teste do Rádio usava o caminho `/home/laderic/musicas/...` como exemplo; virou o caminho genérico `/home/usuario/musicas/...`. O teste continua igual, só sem o nome do usuário no caminho.

### Testes

- 328 testes no total (sem teste novo — a troca é só de licença e de texto; o teste do Rádio com o caminho genérico continua passando). `npm run typecheck` passa.
- Verificação com o app empacotado no Linux: a tela Sobre/Licença mostra "PolyForm Noncommercial 1.0.0" e o resumo em português, o app abre e mostra a versão 0.6.4, e as telas antigas abrem sem erro.

## 0.6.3 — Erro 153 do YouTube: o player toca de verdade, vídeo com erro pula sozinho e "Assistir no YouTube" (2026-12-10)

### Corrigido

- **O play do YouTube devolvia o erro 153 — causa raiz encontrada e corrigida.** O laderic testou a 0.6.2 no Windows e o play da playlist devolveu o mesmo erro 153 que aparecia na VM — ou seja, não era o proxy, como se pensou na 0.6.2. O erro 153 significa, na definição do próprio YouTube, que "o pedido não inclui o cabeçalho HTTP Referer nem identificação equivalente do cliente da API": o player embutido exige que quem o incorpora se identifique pelo `Referer`, e a página do app é `file://` — sem Referer nenhum — então o YouTube recusava o player em qualquer lugar, no Windows e no Linux. Agora o processo principal injeta o `Referer` do Atlas (`https://local.atlas.worldbuilding/`, a identidade do app) nas requisições ao YouTube, sem tocar em nenhum outro site — é o conserto que o próprio YouTube documenta para apps de desktop. Reproduzido antes do conserto no app empacotado no Linux (o player construía, mas devolvia o 153 em ~6 s e nunca tocava) e confirmado depois dele (o vídeo toca de verdade, com o tempo andando e a barra mostrando "Tocando").
- **Vídeo com erro numa playlist pula sozinho para o próximo.** Quando um vídeo não pode ser tocado dentro do Atlas — não encontrado ou privado (erro 100), incorporação desativada pelo dono (101/150) — a barra pula para o próximo vídeo da playlist sozinha e avisa qual foi o motivo ("Este vídeo não pode ser tocado dentro do Atlas — pulando para o próximo."), em vez de travar. Depois de 5 vídeos seguidos com erro, ela para e explica, para não atravessar a playlist inteira. Num vídeo único não há para onde pular: a barra para e explica o motivo.
- **A barra não fica mais em "Pausado" com o vídeo tocando.** Com o `autoplay=1` da URL, o vídeo podia começar antes de o aperto de mão `listening` chegar — aí o `onStateChange = 1` já tinha passado e a barra ficava em "Pausado" com o som saindo. Agora, ao ficar pronto, o player responde qual é o estado real dele (`getPlayerState`, via `infoDelivery`) e a barra acerta na hora.
- **O erro 153 nunca pula — e a barra explica o que fazer.** O 153 é erro do player todo, não de um vídeo: pular não adiantaria, porque todos os vídeos falhariam do mesmo jeito. Quando ele aparece (ou qualquer erro que não dá para pular), a barra mostra a mensagem em português simples e o botão "Assistir no YouTube", que abre a playlist ou o vídeo no navegador. O botão só abre links do YouTube (qualquer outro link é recusado) e, se o navegador não abrir, tenta de novo por outro caminho sem estourar erro na tela.

### Testes

- 8 testes novos em `v064.test.ts` (link de assistir da playlist e do vídeo, só link https do YouTube abre no navegador — outro site, `http:` e `javascript:` recusados —, erro 100/101/150 pula na playlist e para no vídeo único, erro 153 nunca pula, outros erros param com mensagem em português, limite de 5 pulos, embed continua `youtube-nocookie` com a API JS ligada) — 328 testes no total. `npm run typecheck` passa.
- Verificação com o app empacotado no Linux: 11/11 checks passaram (`~/workspace/atlas-probe-063/probe063.mjs`, contra o AppImage `Atlas-0.6.3.AppImage`, 183 MB, extraído, banco estilo v1). Antes do conserto, o mesmo probe na 0.6.2 reproduziu o 153 (o player construía, devolvia o 153 em ~6 s e nunca tocava — igual ao Windows do laderic). Depois do conserto: a playlist pública (Rick Astley) toca de verdade (tempo do vídeo andando dentro do iframe, sem erro 153) e a barra mostra "Tocando"; o vídeo único também toca (tempo 2,2 s → 5,2 s); erro 150 simulado na playlist pula sozinho com o aviso; erro 153 simulado mostra a mensagem clara com o botão "Assistir no YouTube" (o clique não quebra o app); vídeo inexistente de verdade mostra mensagem clara sem travar; música local toca de verdade (`currentTime` anda); telas antigas (Cards, Mapas, Escrever, Wiki, Tags) abrem sem erro de console/SQL. Duas coisas o probe achou no caminho e foram corrigidas antes do commit: (1) a barra ficava em "Pausado" com o vídeo tocando quando o `autoplay` ganhava do aperto de mão — corrigido com `getPlayerState`/`infoDelivery`; (2) o probe travou sondando o iframe em loop na troca de playlist para vídeo — o harness passou a reutilizar uma sessão só por alvo, com timeout em toda chamada CDP e watchdog. O botão "Assistir no YouTube" abre o navegador de verdade só no Windows (na VM não há navegador padrão — o clique foi conferido sem quebrar o app); o `.exe` gerado pelo workflow também fica para o teste dele.

## 0.6.2 — Correções do teste da 0.6.1: tutorial opaco, Rádio com várias playlists e YouTube que toca, Pomodoro que sobrevive, capa pela biblioteca, limite de 5 e impressão limpa (2026-12-09)

### Corrigido

- **Tutorial com fundo opaco.** O cartão do tutorial deixava o app aparecer através dele e o texto ficava difícil de ler: a classe `bg-surface` usada no cartão não existia no `tailwind.config.js` (não há cor `surface` nos tokens) e o fundo caía para transparente. Agora o token `surface` existe (apontando para o painel do tema) e o cartão é opaco nos três temas (Escuro, Claro e Pergaminho), com o fundo real do app atrás.
- **Rádio com várias playlists do YouTube.** Antes só cabia uma playlist; agora é uma lista: dá para adicionar mais de uma, cada uma mostrando o nome dela (o app busca o título na página da playlist — o oEmbed do YouTube não funciona para playlist — e, se não der, mostra o id), renomear e apagar qualquer uma. Trocar a playlist ativa toca a escolhida. A playlist única que já existia vira o primeiro item da lista na abertura (migração v14 — bancos antigos ganham a migração sozinhos), sem perder. As músicas locais não mudaram.
- **Tocar do YouTube não funcionava — causa raiz encontrada e corrigida.** O laderic colocou para tocar e não foi. A investigação no app empacotado mostrou que o problema não era o botão nem o embed: o CSP do app (`Content-Security-Policy`) era injetado em TODAS as respostas no modo empacotado, inclusive no documento do iframe do YouTube — e o `script-src 'self'` bloqueava os scripts inline do embed, que são os que constroem o player. O player carregava os arquivos `.js` e ficava parado, sem `YT`, sem vídeo e sem responder nada (nem erro aparecia), enquanto a barra fingia que estava tocando. Agora o CSP só vale para as páginas do próprio app (`file://`) e o iframe do YouTube passa limpo. Junto com isso, o player ganhou o aperto de mão que faltava (`listening`, sem o qual o player nunca emite `onReady`/`onStateChange`), o `playVideo` só vai depois do `onReady`, o estado "Tocando" agora vem do player de verdade (antes era otimista — marcava tocando antes de qualquer som) e erros do player aparecem na barra em vez de fingir. A política de autoplay também foi liberada (`autoplay-policy=no-user-gesture-required`). O nome da playlist passou a ser buscado com o `net.fetch` do Chromium, porque o `fetch` global do processo principal (Node 20 do Electron 33) não usa o proxy do sistema e falhava na hora atrás de proxy — o mesmo vale para importar mídia por link, que usa o mesmo caminho. A música local já tocava de verdade e continua igual (confirmado: `currentTime` anda).
- **Versões dos cards: no máximo 5.** O limite era 20; agora são 5 versões por card — quando chega a 6ª, a mais antiga sai da fila (FIFO) e a nova entra. Versões existentes além de 5 são aparadas na abertura/migração (migração v14). A regra de quando criar versão (mudança relevante ou 10 minutos) não mudou.
- **"Escolher da biblioteca" agora abre um modal grande.** Antes a biblioteca inteira era renderizada espremida numa faixinha de 320 px dentro do editor do card (grade de 5 colunas, barra de pastas e importar-por-link cortados, sem dar para usar). Agora abre um modal grande (1024 px) com a grade de imagens, busca por nome (nova), filtro por tipo e importar por link — escolher uma imagem ali vira a capa do card. Os outros botões da área (enviar imagem/vídeo e importar por link) foram conferidos e não ficam mais cortados.
- **Pomodoro não reinicia mais ao trocar de seção.** O tempo vivia no componente da tela, então sair da aba desmontava tudo e recomeçava. Agora o estado (tempo restante, fase foco/pausa, rodando ou pausado) vive num store fora da tela e persiste no `localStorage`: trocar de seção não mexe no tempo, e fechar e reabrir o app no meio de um ciclo continua de onde parou. Tem ainda um mini Pomodoro fixo no topo do app, visível em todas as telas, com o tempo restante e pausar/continuar ali mesmo. A seção Pomodoro continua existindo com a visão completa.
- **Revisões dos capítulos: no máximo 5.** Mesma regra das versões dos cards: até 5 revisões por capítulo; a 6ª descarta a mais antiga (FIFO). Revisões existentes além de 5 são aparadas na abertura/migração (migração v14).
- **Impressão do card em PDF limpa.** O PDF saía com páginas em branco e texto cortado, embora a prévia na tela estivesse certa. A causa era o CSS de impressão: o truque antigo (`body * { visibility: hidden }`) deixava o conteúdo escondido do app ocupando páginas (as em branco) e o `overflow` dos ancestrais cortava o texto nas quebras. Agora a ficha de impressão é um portal direto no `body`, o CSS de impressão esconde o app (`#root { display: none }`) e mostra só a ficha, estática e sem sombra/borda, com quebras limpas (nada de linha cortada no meio, `orphans`/`widows` e `break-inside: avoid` no cabeçalho, na capa e nos títulos). Quando o conteúdo cabe numa página, sai numa página só; quando não cabe, quebra sem página em branco.
- **Bônus achado na verificação: capas com 404.** A URL da mídia era `atlas-media://<caminho>` e o arquivo vive em `media/<2 primeiros do hash>/...` — quando os 2 primeiros caracteres do hash eram só dígitos (ex. `55/...`), o navegador normalizava o host para IP (`55` virava `0.0.0.55`) e o handler não achava o arquivo: a capa e as miniaturas davam 404 (isso atingia quase 4 em cada 10 arquivos). Agora a URL tem host fixo de letras (`atlas-media://media/<caminho>`) e o handler aceita os dois formatos.

### Testes

- 2 testes novos (o total foi de 318 para 320): buscar o título do YouTube e importar mídia por link aceitam um `fetch` próprio (o `net.fetch` que o main passa), com stub que devolve HTML/bytes e stub que falha — além dos testes da 0.6.2 que já estavam em `v063.test.ts` (limite FIFO de 5 para versões e revisões, migração v14, lista de playlists, lógica do Pomodoro). `npm run typecheck` passa.
- Verificação com o app empacotado no Linux: 33/35 checks passaram (`~/workspace/atlas-probe-062/probe062.mjs`, contra o AppImage `Atlas-0.6.2.AppImage`, 183 MB, extraído). Banco estilo v1 (mundo "Mundo do banco", 3 cards): abre sem erro, versão 0.6.2. Tutorial opaco nos 3 temas (fundo medido: Escuro `rgb(24, 27, 38)`, Claro branco, Pergaminho `rgb(242, 232, 205)`). Rádio: playlist legada migrou com o nome buscado ("Rick Astley: Official Music Videos"), 2ª playlist adicionada, uma apagada, música local toca de verdade (`currentTime` anda) e pausa; importar por link no modal funciona e a imagem vira a capa; enviar imagem como capa funciona e a capa carrega (`naturalWidth` 800, sem 404). Versões: 6 edições seguidas guardam só 5. Revisões: 6 seguidas guardam só 5. Pomodoro: mini no topo em Cards/Mapas/Escrever, tempo continua ao trocar de seção, pausar congela (1492 s → 1491 s, parado), continuar retoma, e ao reabrir o app continua de onde parou (24:21). Impressão: prévia abre (portal no `body`), card longo dá 5 páginas com conteúdo em todas, card curto dá 1 página. Telas antigas (Mapas, Linha do tempo, Escrever, Fichas, Wiki, Tags, Importar/Exportar) abrem sem erro de console/SQL.
- **O que NÃO passou no Linux (só no Windows, pelo usuário):** o play do YouTube de verdade (C6/C7). Depois da correção do CSP, o player constrói (tem `<video>`, responde `onReady`/`onError` — check C6b passou), mas devolve o erro 153 e o vídeo fica parado: o rastreio de rede mostrou que os POSTs do player (attestation do Google e dados do vídeo) ficam pendentes no proxy desta VM, então o player nunca recebe o stream — os GETs passam, os POSTs travam. No Windows, com internet direta, esses POSTs completam e o vídeo toca; é o principal item para o laderic testar no `.exe`. O arquivo PDF de verdade também fica para o Windows (o CDP do Electron não tem `Page.printToPDF`; aqui foi verificado o layout de impressão por emulação de mídia `print`, faixa por faixa de altura A4). O `.exe` gerado pelo workflow também fica para o teste dele.
- Dois bugs eram do script do probe, não do app, e foram corrigidos nele: o clique no card pegava o botão "+ Card" em vez do card (D1/F/H) e a comparação da pausa usava o tempo lido minutos antes do clique (G5). O `Page.printToPDF` não existe no CDP do Electron — a verificação de impressão passou a usar emulação de mídia `print` + captura da página inteira analisada por faixa A4.
- No meio da verificação, o build Linux quebrou porque o `better-sqlite3` do `node_modules` tinha sido recompilado para o Node do sistema (ABI errado) e o app empacotado nem abria a janela; restaurado com `prebuild-install` para o Electron 33.4.11 antes de empacotar. Nunca rodar `npm rebuild better-sqlite3` (lição registrada no `AGENTS.md`).

## 0.6.1 — Metas diárias, Rádio, tutorial guiado, tema nas Configurações, versões dos cards, Canon/Rascunho e preparação Linux (2026-12-09)

### Adicionado

- **Metas diárias.** Todo dia uma meta aleatória diferente para fazer no app, valendo até as 00:00 (meia-noite local), quando vira outra. São 30 metas, todas verificáveis de verdade (criar cards e cards de cada tipo, escrever palavras, pins, carimbos, eventos, quests, sessões, fixar card, mapa, tag, ficha, livro, capítulo, quadro, mídia, mundo, capa, caminho). A meta do dia é sorteada de forma determinística pela data (a mesma o dia todo, mesmo fechando e abrindo o app; nunca repete a de ontem). O progresso é real: ao começar o dia, o app grava um baseline das contagens no banco e o progresso é a diferença entre agora e o baseline (não vale o que já existia). Estado do dia (data, meta, baseline, concluída ou não) numa tabela nova (`daily_goals`, migração v11 — bancos antigos ganham a tabela sozinhos na abertura). A tela de Metas (ícone de alvo na barra, antes desabilitado) mostra a meta de hoje com barra de progresso, estado concluída/não concluída, botão "Ir para lá" e o histórico simples dos últimos 7 dias; a virada de dia aparece sozinha, sem reiniciar.
- **Rádio.** Nova seção na barra (antes desabilitada), com duas fontes, sem precisar deixar o YouTube aberto — e sem quebrar o resto do app offline (só o YouTube precisa de internet). a) Músicas próprias do PC: botão para escolher arquivos de áudio (mp3, ogg, wav, flac, m4a, aac, opus, webm) via seletor de arquivos; os caminhos ficam guardados no banco (`radio_tracks`, migração v11) e o player toca dentro do app (tocar/pausar, próxima/anterior, volume, lista) pelo protocolo `atlas-audio://` (só serve arquivos da tabela do Rádio, com suporte a seek). Se o arquivo sumir do PC, a faixa aparece como indisponível em vez de travar. b) Playlist do YouTube: campo para colar o link de uma playlist ou vídeo; o app toca a playlist embutida dentro dele (player `youtube-nocookie` com controles de tocar/pausar/próxima/anterior/volume). Sem internet, a tela avisa em vez de mostrar tela vazia. O player vive numa barra fixa no rodapé, então a música continua enquanto o usuário usa o app.
- **Tutorial guiado.** Guia passo a passo das áreas principais (Mundos, Cards, Mapas, Linha do tempo, Quadro, Escrever, Fichas, Tags, Eventos, Wiki, Metas, Rádio, Importar/Exportar e Configurações — 16 passos): cada passo abre a seção que ensina e destaca o botão dela na barra com spotlight (o botão fica claro e o resto escurece). Tem como voltar passo, pular a qualquer momento (botão "Pular" ou tecla Esc) e rever quando quiser, pelo botão "Ver tutorial" na tela Sobre e em Configurações. Na primeira abertura desta versão ele aparece sozinho; depois de visto ou pulado, não aparece sozinho de novo (escolha guardada em `tutorial.seen`).
- **Tema nas Configurações.** O seletor de tema (Escuro, Claro e Pergaminho) agora está também na tela de Configurações — além da home do mundo, onde já existia. Trocar aplica no app inteiro na hora e fica gravado no mundo, valendo ao reabrir o Atlas.
- **Histórico de versões dos cards.** Igual às revisões de capítulos: a cada edição de um card, o app guarda a versão anterior do conteúdo e das propriedades (título, texto, propriedades e tipo) numa tabela nova (`card_versions`, migração v12 — bancos antigos ganham a tabela sozinhos na abertura), guardando as 20 mais recentes por card. No editor do card, a seção "Versões" mostra a lista com data e botões para ver (texto e propriedades da versão), restaurar e apagar. Restaurar cria uma versão nova com o conteúdo restaurado e guarda o estado atual antes (nunca apaga o histórico); pasta, capa e fixado não mudam. Para o autosave não criar uma versão por tecla, a regra é a mesma das revisões: sem versão anterior, a primeira edição já cria uma; depois, só cria quando a mudança é relevante (20 palavras ou mais de diferença no texto, ou qualquer mudança em título, propriedades ou tipo) ou quando a última versão tem mais de 10 minutos. As versões viajam no backup completo e no save de um mundo, e morrem com o card quando ele é excluído.
- **Status Canon/Rascunho por card.** Cada card ganha um marcador simples para deixar claro o que já é oficial no mundo (Canon) e o que ainda é ideia (Rascunho). Dá para trocar no editor do card (seletor ao lado de Tipo e Pasta) e filtrar na lista (filtro "Canon e rascunhos / Só Canon / Só Rascunhos"); na lista, o Rascunho aparece com um selo. Cards antigos continuam como Canon (já eram o mundo, migração v13 — bancos antigos ganham a coluna sozinhos na abertura); cards novos começam como Rascunho. Mudar só o status não cria versão do card.
- **Botão "Reconstruir índice de busca" nas Configurações.** Refaz o índice de busca (FTS5) do zero — para o caso de ele dessincronizar sem conserto — sem apagar nada, só reindexando todos os cards, e mostra quantos cards foram indexados.
- **Importação mais resistente.** Ao importar do Atlas antigo, um arquivo de mídia problemático não derruba mais a importação inteira: link quebrado, pasta sem permissão (ou qualquer erro de cópia) faz só aquele arquivo ser ignorado, e o motivo aparece no resumo da importação, na tela de Importação ("Arquivos de mídia ignorados: caminho — motivo"). O resto da importação segue normalmente.
- **Preparação da versão Linux.** O instalador vai para o GitHub Releases com os dois arquivos — o .exe de Windows e o AppImage de Linux. O workflow (`.github/workflows/build-windows.yml`, agora "Build installers") ganhou um job Linux (`ubuntu-latest`: instala dependências, roda testes e typecheck, gera o AppImage e publica o artifact `atlas-0.2.0-linux`); o `package.json` ganhou o script `build:linux` (`electron-builder --linux --publish never`); e, quando o disparo for por tag (`v0.*`), um job de Release cria o GitHub Release com os dois instaladores anexados (`.exe` e `.AppImage`, via `softprops/action-gh-release`), mantendo o upload de artifact como estava. A config Linux (AppImage, ícone PNG 512, categoria Utility) já existia no `electron-builder.yml` e foi conferida. Nada foi tornado público nem publicado: o Release só acontece depois, com o aval do laderic, quando a 0.6.1 estiver testada e aprovada. O instalador Windows segue sem assinatura (decisão do laderic: não pagar por certificado; o app é gratuito e o SmartScreen continua avisando).

### Testes

- 22 testes novos em `v061.test.ts` (migração v11 em banco novo e em banco estilo v1, 30 metas, sorteio determinístico sem repetir ontem, baseline/progresso, concluir e histórico, parsing do link do YouTube, faixas do PC, configurações do app, backup com as tabelas novas e backup antigo válido) e 21 em `v062.test.ts` (migrações v12/v13 em banco novo e em banco estilo v1, versões dos cards — criar, anti-spam, título/propriedade, limite de 20, restaurar, apagar, excluir o card —, Canon/Rascunho, reconstruir o índice, importação resistente com link quebrado e cópia impossível) — 301 testes no total.
- Verificação com o app empacotado no Linux: 47/47 checks passaram (`~/workspace/atlas-probe-061/probe.mjs`, contra o AppImage `Atlas-0.6.1.AppImage`, 183 MB, extraído — montar o AppImage direto precisa de FUSE, que esta VM não tem; o binário extraído é byte a byte igual ao de `dist/linux-unpacked`, md5 conferido). Banco estilo v1 (`user_version = 10`, mundo "Mundo do banco", 3 cards): abre sem erro de coluna/tabela, versão 0.6.1, card antigo vira Canon. Metas: meta do dia (pins-3) com progresso real (3 pins em 3 cards diferentes → concluída), histórico de 7 dias. Rádio: faixa local toca de verdade (`atlas-audio://`, `currentTime` avança) e pausa; faixa sumida marcada como indisponível; playlist do YouTube colada e salva ("Playlist salva"). Tutorial: abre sozinho na primeira abertura, "Próximo" muda de seção com spotlight, "Pular" grava `tutorial.seen`, "Ver tutorial" no Sobre reabre, não reabre sozinho depois. Tema: Claro/Pergaminho nas Configurações aplicam na hora e persistem após reiniciar. Versões: editar a "Nota do banco" cria a versão com o texto antigo, "Ver" mostra, "Restaurar" volta o texto (e cria versão nova), apagar diminui a lista; tudo persiste após reiniciar. Canon/Rascunho: card novo nasce Rascunho com selo, filtros "Só Rascunhos"/"Só Canon" funcionam, trocar para Canon no editor persiste. Reconstruir índice: os cards da v1 não estavam indexados (busca dava 0), o botão refez o índice e a busca passou a achar. Telas antigas (Mapas, Linha do tempo, Escrever, Fichas, Wiki, Tags, Importar/Exportar) abrem sem erro de SQL. Meta do dia igual após reiniciar.
- Dois bugs achados e corrigidos na verificação empacotada (antes do commit): (1) o build Linux quebrava porque o `RadioBar` importava `youtubeEmbedUrl` (valor) de `@atlas/core`, cujo barril puxa código Node (`better-sqlite3`, `node:fs`) para o bundle do renderer — as funções puras de YouTube foram para `services/youtube.ts` (novo) e passaram a ser exportadas pelo submódulo seguro `@atlas/core/browser`, e o `RadioBar` importa de lá; (2) a música local não tocava no app empacotado porque o protocolo `atlas-audio://` montava o id como `host + pathname` e o navegador normaliza `atlas-audio://<id>` para `atlas-audio://<id>/` — a barra final fazia o lookup na tabela falhar (404, erro 4 no `<audio>`); agora as barras do fim são removidas antes do lookup.
- **Não validado no Linux (só no Windows, pelo usuário):** o YouTube com internet de verdade (o aviso offline existe no código, mas o ambiente do probe reporta `navigator.onLine = true`, então não foi exercido aqui), o `.ico`/atalho, e o instalador `.exe` gerado pelo workflow (a build Windows roda no GitHub, pelo navegador).

## 0.6.0 — Polimento e distribuição: sistema de design, home com mapa, tema pergaminho, Sobre/Licença, ícone e instalador pronto para assinar (2026-12-09)

### Adicionado

- **Sistema de design aplicado em todas as telas.** Tokens fixos no `globals.css` (cores por tema, cantos, sombras, espaçamento e fontes) e classes de componente compartilhadas (`.btn`, `.btn-primary`, `.btn-ghost`, `.btn-danger`, `.input`, `.card-surface`): botões, campos e painéis agora têm o mesmo tamanho, canto e sombra em todo o app, em vez de cada tela reinventar os seus.
- **Contraste revisado.** O cinza de apoio ficou mais escuro nos três temas (o antigo sumia em telas ruins), o verde ganhou uma versão própria para texto sobre o fundo (`--accent-text`), a tag `#` ganhou um tom por tema (o laranja claro não lia sobre fundo claro) e o texto sobre botão de perigo usa `--on-danger` (branco sobre o vermelho claro não lia).
- **Card como objeto.** Novo componente `CardObject` — capa, cor e ícone do tipo, tags e trecho do texto — usado na lista de cards, na home (destaques, fixados e recentes) e em todo lugar que mostra um card, sempre com a mesma cara.
- **Fixar card na home.** Cada card tem a estrela (☆/★) para fixar: os fixados aparecem na home, em destaque. O fixado fica guardado no banco (coluna `pinned`, migração v10 — bancos antigos ganham a coluna sozinhos na abertura, sem perder nada) e entra no backup e no save de mundo.
- **Home do mundo como tela principal.** Na seção Mundos, sem card selecionado, a home ocupa a largura toda: destaques (cards com capa), mapa do mundo em destaque no centro (fundo da imagem quando é mapa de imagem, pergaminho com o nome quando é desenhado, com contagens de pins, carimbos e caminhos e o botão "Abrir mapa", que abre aquele mapa), fixados e recentes, com as contagens por tipo. Sem mapa, a home explica como criar o primeiro.
- **Tema pergaminho completado.** As telas que ainda usavam cores fixas de tema escuro passaram a usar os tokens: bordas da planilha, cor das tags e os cinzas de apoio agora seguem o tema — o pergaminho vale no app inteiro, não só em parte dele.
- **Fontes definidas.** Serifada de livro (Palatino/Georgia) para a lore e a escrita, sans limpa do sistema (Segoe UI/system-ui) para a interface — só fontes do sistema, nada baixado: o app continua offline.
- **Status de salvamento sempre visível.** Além do "Salvo" dentro do editor, o App mostra uma pílula fixa no canto inferior esquerdo com o estado do autosave do card e do capítulo: "Salvando…", "Salvo às HH:MM" ou "Não salvo — tente de novo".
- **Carregamento sem tela branca e estados vazios cuidados.** Telas que carregam (abertura, home, mapas, quadro, configurações) mostram blocos com brilho em vez de "Carregando…" solto; listas vazias explicam o que falta e o que fazer (criar o primeiro card, o primeiro mapa), com botão de ação.
- **Tela Sobre/Licença no app + arquivo de licenças.** Novo item "Sobre o Atlas" na barra lateral, com o ícone, a versão do app, a licença MIT do código, a licença das imagens e o aviso do instalador. `LICENSES.md` na raiz registra tudo: código MIT (`LICENSE`), os 100 carimbos de mapa e o ícone como arte original feita para o Atlas, sem imagem de estoque nem de terceiros sem licença, fontes só do sistema e dependências com as licenças próprias de cada uma.
- **Novo ícone do app: pena e bússola.** Opção 3, escolhida pelo laderic: rosa-dos-ventos verde-sálvia com uma pena cruzada, sobre fundo pergaminho. O arquivo-fonte (`.webp`) foi convertido sem mudar o desenho para `build/icon.ico` (Windows, 256/128/64/48/32/16 px), `build/icon.png` (Linux, 512 px) e `atlas-icon.png` (dentro do app, 256 px). O ícone aparece no instalador, no atalho, na janela, no cabeçalho do app e na tela Sobre.
- **Instalador pronto para assinar.** O `electron-builder` agora assina no Windows quando houver certificado, pelas variáveis de ambiente `CSC_LINK` (caminho do `.pfx`/`.p12`) e `CSC_KEY_PASSWORD` (senha do certificado). Sem elas, a build segue sem assinatura, como antes.

### Pendente (para o usuário decidir)

- **Certificado de assinatura de código.** O instalador assinado (sem o aviso do SmartScreen) precisa de um certificado que o usuário ainda não tem — ninguém comprou, pediu ou gerou um. Quando houver, basta rodar a mesma build com `CSC_LINK` e `CSC_KEY_PASSWORD` definidos. Até lá, na primeira instalação o SmartScreen avisa e basta clicar em "Mais informações > Executar mesmo assim".

### Testes

- 11 testes novos em `v060.test.ts` (migração v10 em banco novo e em banco estilo v1 com `user_version = 10`, fixar/desafixar, leitura de linha antiga sem a coluna, desfazer a exclusão restaurando fixado e capa, estatísticas com fixados/destaques, home com resumos de mapa e contagens, mundo vazio, save de mundo levando o fixado) — 258 testes no total.
- Verificação com o app empacotado no Linux: 32/32 checks passaram, contra um banco estilo v1 (mundo "Mundo do banco", Vicente Viscond): abre contra o banco v1 (coluna `pinned` nasce sozinha, sem erro de coluna/tabela); `app.version()` devolve 0.6.0; ícone pena-e-bússola no cabeçalho (carrega do asar, 256 px) e na tela Sobre; home com Destaques, Fixados, Recentes e Visão geral, e sem mapa explica como criar o primeiro; mapa desenhado criado aparece em destaque com "1 pin" e "Abrir mapa" abre aquele mapa; estrela na lista fixa (pinned=true no banco), aparece em Fixados e desafixa pela estrela da home; capa enviada pelo editor vira Destaques; editar o card mostra a pílula "Salvo às HH:MM" e o texto persiste; tema Pergaminho aplica (`dataset.theme = parchment`) e volta para Escuro; Mapas, Linha do tempo, Escrita, Fichas, Wiki, Tags e Configurações abrem sem erro; Sobre mostra versão, MIT e arte original; fixado persiste após reiniciar, com `worlds.home` devolvendo 1 fixado e 1 mapa. Contrastes dos tokens novos medidos (WCAG): todos acima de 4.5 — o laranja antigo da tag no tema claro era 2.16.
- **Não validado no Linux (só no Windows, pelo usuário):** o `.ico` no instalador e no atalho, e a assinatura com certificado — a build Windows com `CSC_LINK`/`CSC_KEY_PASSWORD` ainda não foi rodada, porque não há certificado.

## 0.5.0 — Exportações: livro em PDF e EPUB, bíblia do mundo e pasta de dados (2026-12-09)

### Adicionado

- **Exportar livro em PDF.** Na tela Escrever livros, cada livro tem os botões "Exportar PDF" e "Exportar EPUB". O PDF sai limpo e legível (fonte serifada, A4): capa com o título do livro, o nome do mundo, a imagem de capa do mundo (se houver) e a data; cada capítulo começa numa página nova, com título e parágrafos, e o rodapé marca "Página N de M". Acentos, cedilha, aspas e travessão passam; emoji e outros alfabetos são removidos em vez de quebrar a exportação (limite das fontes padrão do PDF).
- **Exportar livro em EPUB.** O EPUB é um EPUB 3 válido, montado pelo próprio Atlas: `mimetype` primeiro e sem compressão (como o formato exige), `container.xml`, OPF com os metadados, sumário em NCX e em nav, capítulos em XHTML com o texto escapado — abre em leitores comuns. Livro sem capítulo gera um capítulo de reserva ("Sem capítulos ainda") em vez de um arquivo vazio.
- **Exportar a wiki em PDF — a "bíblia do mundo".** Na tela Wiki, o botão "Exportar wiki em PDF" gera um PDF com todos os cards do mundo organizados por tipo, cada artigo com título, propriedades (datas de fantasia legíveis, como "dia 15 do mês 3, ano 320"), texto com as @menções resolvidas para o nome (sem o @) e as #tags no fim. A primeira página é a capa ("Bíblia do mundo", nome do mundo e quantidade de artigos) e a segunda é o sumário, com o número da página de cada artigo.
- **Escolher a pasta de dados.** A seção Configurações, antes "Em breve", agora funciona: mostra a pasta atual (banco, mídia e backups) e o tamanho, com "Escolher pasta de dados…". Ao trocar, o Atlas faz um backup de segurança, fecha o banco, copia tudo para a nova pasta, grava a escolha e reinicia nela — a pasta antiga fica intacta como reserva. Dá para voltar com "Voltar para a pasta padrão". A escolha fica em `atlas-config.json`, fora do banco, para o app ler antes de abrir. Serve para sincronizar por Dropbox ou Google Drive, sem conta e sem servidor: o banco usa WAL, que aguenta a sincronização, mas se a nuvem travar o arquivo no meio de uma escrita o app pode falhar ao abrir — nesse caso, basta pausar a sincronização e reabrir.
- **Se a pasta escolhida sumir, o app não trava.** Na abertura, se a pasta de dados escolhida não for encontrada (ou não tiver banco), o Atlas volta sozinho para a pasta padrão e avisa com um toast — os dados continuam na pasta escolhida, se ela ainda existir. A nova pasta não pode ser a atual, nem ficar dentro dela, nem contê-la, nem já ter um `atlas.db` (nesse caso, escolha uma pasta vazia que o Atlas copia os dados para ela).
- **A tela Configurações lista onde fica cada exportação.** Livro (PDF/EPUB) na Escrita, wiki em PDF na Wiki, mapa em PNG nos Mapas e save de mundo (.zip) no Importar/Exportar.

### Confirmado (já existia, testado de novo)

- **Exportar um mundo sozinho em .zip** (desde a 0.2.6) e **exportar mapa em PNG** (desde a 0.3.0) continuam funcionando — o save do mundo inclui os livros e capítulos, e o PNG do mapa sai como imagem válida.

### Testes

- 17 testes novos em `v050.test.ts` (PDF do livro com capa e capítulos, EPUB com `mimetype` primeiro e sem compressão, container/OPF/NCX/nav e texto escapado, zip com CRC válido, bíblia com capa/sumário/artigos por tipo e menções resolvidas, config da pasta de dados, validação do destino, migração com verificação de integridade do banco copiado, save de mundo com livros e capítulos) — 247 testes no total.
- Verificação com o app empacotado no Linux: 27/27 checks passaram, contra um banco estilo v1 (mundo "Mundo do banco", Vicente Viscond): livro criado com 2 capítulos (acentos, emoji, `<tag>` e `&`); botões de exportar presentes na escrita e na wiki e o clique abre o diálogo "Salvar como" sem travar o app; Configurações mostra a pasta de dados; save completo (.zip) inclui o livro; mapa em PNG gera imagem válida (175 KB); app abre na pasta personalizada do config, `reset()` migra 7 arquivos de volta e o app reinicia na padrão com os dados intactos; pasta sumida volta para a padrão com aviso em toast; livro e capítulos persistem após reiniciar.
- **Não validado no app empacotado (só por teste unitário):** o arquivo final que o diálogo "Salvar como" grava — o diálogo nativo não pode ser dirigido pelo probe (não há xdotool no Linux de teste). A geração do arquivo (PDF, EPUB e bíblia) é a mesma nos testes unitários, que abrem e releem cada arquivo gerado.

## 0.4.4 — Aniversários na linha do tempo (2026-12-09)

### Adicionado

- **Segunda seção na Linha do tempo: "Aniversários".** Além dos eventos, a linha do tempo agora lista os aniversários dos cards do mundo, ordenados pelo dia do ano no calendário de fantasia. Cada linha mostra o nome do card (clicável, abre o card), a data do aniversário ("15 de Março, ano 320" ou só "5 de Janeiro" quando o ano não é conhecido) e, com a data atual do mundo definida, quantos dias faltam ("faltam 85 dias", "Hoje!") e a idade que fará ("faz 21 anos"). O próximo aniversário ganha o selo "Próximo aniversário". Sem aniversários, a seção explica onde colocar a data (campo Nascimento no card de Personagem).
- **Campo "Nascimento" no card de Personagem.** O tipo Personagem ganhou o campo Nascimento (novo tipo de campo `date`): dia, mês no calendário de fantasia do mundo (seletor com os nomes dos meses) e ano opcional — nem todo personagem sabe em que ano nasceu; sem ano, o aniversário vale todo ano, só não dá para calcular a idade. Mundos antigos ganham o campo sozinhos na abertura (o `ensure` agora completa os campos que faltam nos tipos padrão existentes, sem duplicar). A data é validada ao salvar (dia e mês têm que existir no calendário) e a impressão e a wiki mostram a data legível ("dia 15 do mês 3, ano 320") em vez de objeto.
- **Data atual do mundo.** Na configuração do calendário, dá para definir o "hoje" do mundo (dia, mês e ano) — é ela que faz a contagem de dias até cada aniversário funcionar. Sem ela, a seção mostra só a data. A data atual fica guardada no calendário, entra no backup e, se os meses mudarem e ela ficar inválida, ela some em vez de quebrar a contagem.

### Testes

- 14 testes novos em `v044.test.ts` (data atual válida/inválida e persistência, dias até o aniversário com virada de ano, campo Nascimento em mundos novos e antigos sem duplicar, guardar/descartar a data no updateCard, ordenação, idade, calendário com meses de outros tamanhos, mundo vazio) — 230 testes no total.
- Verificação com o app empacotado no Linux: 25/25 checks passaram, contra um banco estilo v1 (mundo "Mundo do banco", Vicente Viscond): Personagem antigo ganha o campo Nascimento; aniversário digitado no editor do card salva e aparece na seção ordenado; data atual com dias e idade certos; clicar no aniversário abre o card; impressão legível; eventos continuam funcionando; tudo persiste após reiniciar o app.

## 0.4.3 — Sem planilha no card e pasta "Fichas de cards" (2026-12-09)

### Corrigido

- **A aba "Planilha" continuava dentro do editor de card.** Na 0.4.2 a "Planilha em branco" saiu da seção Fichas (planilha só importada de `.xlsx`), mas o editor de card ainda mostrava a grade com "Digite um valor ou uma fórmula (=SOMA(A1:A3))" — o laderic avisou com print. A aba saiu do card por completo, junto com o modo por card do editor de grade e a seção de planilha da impressão do card. A planilha continua existindo só como ficha importada de `.xlsx` na seção Fichas (editar, fórmulas em português, exportar `.xlsx` e imprimir a ficha continuam lá). Planilhas antigas salvas em cards não foram apagadas: continuam na tabela `card_sheets` do banco, entram no backup e no save de mundo — só não têm mais tela no card.
- **As cópias de ficha ficavam misturadas com as bases na lista de Fichas.** Agora a seção Fichas tem uma pasta fixa, "Fichas de cards": toda ficha que for cópia criada a partir de um card vai automaticamente para dentro dela. A pasta nasce fechada (recolhida) e mostra a quantidade; clicar abre e mostra as fichas dos personagens. As fichas-base (modelos, PDF importado, Excel importado) continuam fora da pasta, na lista principal. O agrupamento deriva do vínculo com o card (`cardId` ligado = cópia, `null` = base), sem coluna nova no banco — ligar uma base a um card a leva para a pasta, desligar a traz de volta. Abrir uma cópia pelo card abre a pasta sozinha para a ficha aparecer.

### Testes

- 4 testes novos em `v043.test.ts` (planilha antiga do card: get/save, ensure não apaga, backup/save de mundo levam a `card_sheets`; pasta "Fichas de cards": base fora e cópia dentro, ligar/desligar move) — 216 testes no total.
- Verificação com o app empacotado no Linux: 32/32 checks passaram, contra um banco estilo v1 com uma planilha antiga do card (A1=555, fórmula) já no banco: card de Personagem e de Lugar abrem sem a aba Planilha nem a grade de fórmulas; impressão do card abre sem a seção Planilha; a planilha antiga continua no banco após abrir e após reiniciar; pasta "Fichas de cards" nasce fechada e vazia (0), a cópia criada no card cai dentro dela (contagem 1) com as bases fora, abrir a cópia pelo card abre a pasta sozinha; .xlsx importado nas Fichas abre a grade com fórmulas e exportar, e a impressão da ficha em planilha continua trazendo a grade; tudo persiste após reiniciar o app.

## 0.4.2 — PDF renderiza e preenche em cima, ficha a partir do card, Excel fiel e campo de bolinhas (2026-12-09)

### Corrigido

- **O PDF importado não aparecia (área cinza e vazia).** O Electron não tem o visualizador de PDF do Chrome, e o `<iframe>` antigo dependia dele — o arquivo nunca carregava. Agora o PDF é renderizado pelo pdf.js, página por página, dentro do app (o worker roda na thread principal, sem Worker por `file://`, para funcionar no app empacotado), com zoom.
- **Os campos do PDF apareciam com nomes crípticos (\"Text-CxYHzaCh5w\").** A lista \"Preencher a ficha\" com esses rótulos sumiu: os campos agora são editáveis EM CIMA do PDF renderizado, cada input sobreposto na posição certa do campo (geometria das anotações do pdf.js), com os valores salvos na ficha e dentro do arquivo. O rótulo do campo usa o nome alternativo (`/TU`, o tooltip) quando o PDF traz um — o arquivo do usuário não traz nenhum, então é o próprio documento que mostra onde escrever.
- **O Excel importado virava grade crua.** Causa raiz dupla: o SheetJS só devolvia o `fill` do estilo (sem fonte, borda ou alinhamento), e o tokenizador de fórmulas comia a vírgula separadora dentro do número (`10,2` virava um número só) — qualquer `IF` com literal numérico falhava a tradução e caía para o valor em cache. Agora a importação é sobre o exceljs e preserva células mescladas (413 na ficha do usuário), larguras de coluna, alturas de linha e formatação (negrito, cor do texto e de fundo, bordas, alinhamento); a exportação devolve tudo isso para o `.xlsx`.
- **Os modificadores da ficha do usuário apareciam todos como \"-5\".** Causa raiz: célula vazia era tratada como 0 no motor (`(vazio-10)/2` arredondado dá -5). Agora célula vazia é vazia, não 0: em conta, comparação ou função, um valor vazio propaga em branco (o modificador de um atributo vazio fica em branco), e SOMA/MÉDIA/etc. ignoram células vazias no intervalo. Também foram adicionadas as funções INT, ARRED.PARA.BAIXO e ARRED.PARA.CIMA (ROUNDDOWN/ROUNDUP), que a ficha dele usa, e a tradução resolve os nomes definidos do arquivo (`For`, `Prof`, `Int`… — `Int` sem `(` depois é a célula X12, não a função). Com o arquivo real dele: 1332 células importadas, modificadores em branco, Nível (Prof) = 2, e só 1 aviso (o arquivo tem 5 planilhas e só a primeira é importada).
- **O limite de 500 células cortava a ficha do usuário no meio.** A planilha dele tem 1332 células com conteúdo — a importação parava na linha 16 e o resto sumia sem aviso claro. O limite subiu para 5000 células (continua sendo o freio contra arquivo patológico).
- **A Biblioteca de mídia não mostrava o PDF recém-importado.** Ao importar um PDF na seção Fichas, a lista de mídia do mundo não era recarregada — a biblioteca ficava vazia até trocar de mundo ou reiniciar. Agora a importação de PDF recarrega a lista na hora, e a Biblioteca recarrega ao abrir, então a mídia aparece em todos os lugares logo depois de entrar.

### Adicionado

- **Ficha a partir do card (o fluxo principal).** A ficha base (modelo, PDF ou Excel) não é mais editada direto: no card aparece a seção \"Ficha\", com as fichas ligadas a ele (botão \"Abrir\") e \"+ Escolher ficha\". Ao escolher uma base, o sistema cria uma CÓPIA com o nome do card (ex.: \"Ficha de Vicente Viscond\"), vinculada a ele — e é a cópia que se edita; a base continua intacta como modelo. O mesmo botão \"Usar como base\" existe na seção Fichas, com a escolha do card. A cópia é profunda (simples, planilha com layout e PDF — no PDF, a cópia aponta para o mesmo arquivo da base e o preenchimento cria uma mídia nova, então editar a cópia nunca mexe na base). O vínculo aparece dos dois lados: no card (\"Ficha de…\") e na ficha (\"Ficha de <card> — esta é a cópia do card\").
- **Ficha certa para cada tipo de card.** Cada modelo diz quais tipos de card ele serve (guardado no núcleo): a ficha de Criatura é para card de Criatura; Personagem RPG e NPC são para card de Personagem. No \"Escolher ficha\", só aparecem as bases que servem para aquele tipo — os cards que não servem aparecem desabilitados, com o motivo. PDFs e Excels importados servem para qualquer card. A UI mostra \"Para card de Personagem/Criatura\" no modelo e na lista.
- **Tipos de campo na ficha simples.** O \"+ Campo\" agora abre uma interface para escolher o tipo: Texto (1 linha), Bloco de notas (texto longo), Bolinhas, Número, Data, Caixa de seleção (sim/não) e Lista de opções (seleção única). Cada tipo renderiza certo — bolinhas clicáveis para marcar/desmarcar, checkbox Sim/Não, select, date, number, textarea — e a configuração pode mudar depois de criar (quantidade de bolinhas, opções da lista). A impressão mostra cada tipo certo (bolinhas ●○, Sim/Não, notas como parágrafo).
- **Campo de bolinhas genérico (adendo).** A foto de referência era só a inspiração do visual — o campo não vem com lista fixa de nomes: é um campo de texto curto (1 linha) para escrever o nome do atributo/perícia (ex.: Carisma) com N círculos clicáveis ao lado, e quem usa escolhe a quantidade (1 a 10) na criação e pode mudar depois. As seções Atributos e Perícias do modelo de Personagem RPG nascem vazias para isso.
- **Modelo \"NPC simples\" refeito.** Agora começa com a seção Identidade (Nome, Local e Status — Vivo / Morto / Desconhecido, selecionável), seguida de Detalhes (Aparência, Personalidade, Objetivo, Segredo) e de uma seção Anotações com um bloco grande só para escrever. Todos os modelos (Personagem RPG, NPC, Criatura) são fichas simples editáveis, no estilo de card — seções e campos editáveis, adicionar/remover campo e seção.
- **Sem \"Planilha em branco\".** Removida a opção de criar uma planilha do zero (o modelo e qualquer botão de nova planilha): planilha só existe quando importada de um `.xlsx` de fora. Na hora de criar ficha, as opções são os modelos de ficha simples e importar PDF ou Excel. A planilha importada continua funcionando normalmente (editar, fórmulas, exportar `.xlsx`).
- **Renomear imagens na Biblioteca de mídia (adendo).** Cada item da biblioteca (imagem, GIF, vídeo ou PDF) tem o botão \"Renomear\", na grade e na prévia: abre um campo para editar o nome e salva. Só o nome exibido muda — o arquivo físico continua com o nome interno por hash — então o nome novo aparece em todos os lugares que mostram a mídia (biblioteca, seletor de capa, prévia) sem quebrar capas nem fichas. Nome vazio é recusado; limite de 200 caracteres.

### Corrigido (empacotamento)

- **O app empacotado quebrava na largada por módulos do exceljs que o electron-builder não copiava.** Depois do `call-bind-apply-helpers` (0.4.2, corrigido antes), o próximo foi o `es-abstract-get`: o coletor do empacotador copiava só a cópia aninhada dentro de `es-abstract` e deixava de fora a cópia do nível superior que o `es-to-primitive` precisa. Uma auditoria de todos os `require` do app empacotado mostrou que era o único módulo real faltando no caminho de largada (o resto eram falsos positivos: pacotes de plataforma opcionais e os bundles de navegador do exceljs). `es-abstract-get` virou dependência direta, como o `call-bind-apply-helpers`.

### Testes

- 21 testes novos em `v042.test.ts` (fórmulas INT/ARRED.PARA.BAIXO/CIMA e vazio propagando, as fórmulas reais da ficha do usuário, importar/exportar `.xlsx` com mesclas/larguras/estilos/nomes definidos/referência qualificada, cópia de ficha simples/planilha/PDF com a base intacta, modelos e `cardTypes`, normalização dos tipos de campo e do layout, rótulo `/TU` do PDF) e 3 testes de renomear mídia em `media.test.ts` (só o nome muda, validação de nome vazio/longo/inexistente, vínculo de capa intacto) — 212 testes no total.
- Verificação com o app empacotado no Linux: 42/42 checks passaram, contra um banco estilo v1 com os arquivos reais do usuário (PDF renderiza em 2 páginas com 304 inputs sobrepostos e campo editado salvo na ficha e dentro do arquivo; .xlsx com 1332 células, 413 mesclas e modificadores em branco; escolher ficha no card cria a cópia com o nome do card e a base intacta, filtrada por tipo; NPC novo com Status e campo Bolinhas genérico com quantidade mudável; renomear mídia na Biblioteca com o nome persistindo; tudo persistindo após reiniciar o app).

## 0.4.1 — Correção da linha do tempo, revisões apagáveis, escrita com acesso ao mundo, wiki nova e Fichas (2026-12-09)

### Corrigido

- **A linha do tempo quebrava em bancos do Atlas antigo ("no such column: world_id") e travava em "Carregando…".** Causa raiz: o Atlas v1 já tem uma tabela `timeline_events` com outro formato (colunas `timeline_id`, `era_id`, `version`, `sort_value`, `date_label`, `card_id` — sem `world_id`), e o `ensure` da Fase 3 não tocava nela, então a listagem nova quebrava. Agora, ao abrir o banco, a tabela antiga é preservada em `timeline_events_v1` (nada se perde) e a tabela nova é criada do zero. A tela também não trava mais: calendário e eventos carregam separados, e se o calendário falhar aparece um painel de erro com "Tentar de novo" em vez de ficar carregando para sempre.
- **O restore de backup e a importação de save quebravam num banco recém-migrado ("no such table: timeline_events_v1").** O restore apagava de tabelas que só nascem no `ensure` da abertura. Agora o restore e a importação garantem essas tabelas antes de restaurar, e tabelas ausentes no destino são puladas sem quebrar o resto.
- **A prévia de impressão da ficha mostrava dados desatualizados.** A planilha e a ficha simples salvam direto no banco, mas a prévia usava a cópia da lista — imprimia a planilha vazia logo depois de editar. Agora a prévia busca os dados frescos do banco ao abrir.
- **Importar um arquivo que não é `.xlsx` era aceito como planilha.** O leitor aceitava até texto puro como se fosse planilha. Agora o arquivo precisa ser um ZIP válido de `.xlsx` (começa com `PK`), senão é recusado com aviso.

### Adicionado

- **Revisões de capítulo apagáveis.** Na escrita, cada revisão tem o botão "Excluir" (com confirmação "Apagar revisão?") — apaga uma por uma, sem mudar o texto atual do capítulo.
- **Escrita com acesso ao mundo.** A parte da direita do editor ficou menor e virou o painel "Coisas do mundo": abas Cards / Eventos com busca. Clicar num card insere a @menção dele no texto do capítulo; clicar num evento insere a referência com a data. O editor de capítulo agora sugere @menções e #tags ao digitar, igual ao editor de card, e a prévia de leitura mostra @ em azul (abre o card) e # em laranja (vai para Tags).
- **Wiki refeita no estilo da wiki do vvd.world.** Barra lateral com busca no topo e árvore de artigos por tipo de card (colapsável, com contagem), painel de leitura limpo com título, capa e propriedades, links clicáveis para outros artigos (@menções) e seções "Menciona" e "Mencionado por". Continua sendo só leitura a partir dos cards — sem edição separada.
- **Fichas — seção nova na barra lateral (com ícone próprio).** Ao entrar, o usuário escolhe um modelo pré-feito e cria a ficha: Ficha de Personagem RPG (Identidade, Atributos, Recursos, Perícias), Ficha de NPC simples, Ficha de Criatura e Planilha em branco. A ficha simples é montada como uma parte de card — seções com campos de rótulo + valor, com adicionar/remover campos e seções, salvando sozinho. A planilha continua existindo como uma das opções (mesma grade e fórmulas em português do card). Dá para ligar a ficha a um card, renomear e imprimir a ficha (prévia limpa, como no card).
- **Importar ficha pronta de fora (PDF ou Excel).** Na seção Fichas, "Importar PDF" guarda o arquivo localmente (com dedup por hash, como a mídia) e abre para visualizar dentro do app; se o PDF for preenchível (campos de formulário), dá para preencher os campos e salvar os valores — eles ficam guardados na ficha e dentro do arquivo. Se não for preenchível, a tela deixa claro que só dá para visualizar. "Importar Excel (.xlsx)" converte a primeira planilha para a planilha do app, preservando valores e traduzindo as fórmulas para o português do motor (SOMA, MÉDIA, SE…); a fórmula que não tem tradução fica com o valor calculado e aparece num aviso. A planilha também exporta de volta para `.xlsx` (botão "Exportar .xlsx", com as fórmulas em inglês de novo).
- **PDFs na Biblioteca de mídia.** O PDF importado de uma ficha aparece na biblioteca com tile próprio (ícone de documento e selo "PDF") e filtro "PDFs" — antes ele tentaria renderizar como imagem.

### Testes

- 18 testes novos em `v041.test.ts` (linha do tempo em banco v1 real com o evento legado preservado, revisões apagáveis, fichas de todos os modelos, backup/save com fichas, importar/exportar `.xlsx` com fórmulas, ler e preencher PDF) — 187 testes no total.
- Verificação com o app empacotado no Linux: 35/35 checks passaram, contra um banco estilo v1 com a `timeline_events` antiga de verdade (linha do tempo abre sem erro, evento legado preservado em `timeline_events_v1`, revisão apagada some e não volta, @menção pelo painel e pela sugestão, wiki nova navega, ficha de modelo + campo + planilha + importar `.xlsx` e PDF preenchível com os valores salvos, tudo persistindo após reiniciar o app).

## 0.4.0 — Linha do tempo, quests/sessões, escrita, wiki, imprimir ficha e planilhas (2026-12-09)

### Adicionado

- **Linha do tempo com calendário de fantasia.** Cada mundo tem um calendário configurável (nomes e duração dos meses, dias da semana, luas com nome e ciclo em dias). Um mundo novo já nasce com 12 meses de 30 dias, semana de 7 dias e 1 lua de 28 dias. Eventos da linha do tempo com título, data de fantasia (dia/mês/ano do calendário do mundo), descrição e card ligado (opcional): a data só é aceita se respeitar o calendário configurado. Lista cronológica com a data formatada e o dia da semana, clicar no evento abre o card ligado.
- **Quests e sessões.** Quests por mundo (título, descrição, status Ativa / Concluída / Falhada, cards ligados); trocar o status é um clique. Registro de sessões de campanha (título, data real, resumo/notas, quest ligada opcional), em ordem da mais recente.
- **Escrever livros.** Livros por mundo, com capítulos de texto, autosave seguro (o mesmo padrão do editor de card: nada se perde ao fechar), contador de palavras e revisões de capítulo: quando o capítulo é salvo com mudança relevante, fica um snapshot com data e contagem de palavras, que pode ser restaurado.
- **Wiki do mundo.** A wiki é a visão de leitura dos cards: navegação por tipo de card, busca por título e texto, lista de artigos agrupada por tipo; clicar abre o card. Sem edição separada — editar é no card.
- **Imprimir ficha.** No card, o botão "Imprimir ficha" abre uma prévia limpa (nome, capa, tipo, propriedades, texto, tags, inventário, menções e relações) e imprime pelo sistema; a impressão só traz a ficha, sem a interface do app.
- **Planilhas na ficha do card.** Aba "Planilha" na ficha do card: grade com letras de coluna e números de linha, barra de fórmulas mostrando a fórmula da célula selecionada, Enter confirma. Motor de fórmulas em português: referências (A1, B2), intervalos (A1:A5), operadores `+ - * / ( )` e as funções SOMA, MÉDIA, MÁXIMO, MÍNIMO, CONT.NÚM, CONT.VALORES, SE, E, OU, NÃO, CONCATENAR, ARRED e ABS — argumentos separados por `;`, vírgula como decimal. Erro de fórmula mostra `#ERRO` na célula sem quebrar a planilha. A planilha salva no card, entra no backup e no save de mundo, e imprime limpa junto com a ficha.
- **Mover o quadro com o botão do meio do mouse.** Igual aos mapas desde a 0.3.5: segurar o botão do meio e arrastar move a vista do quadro — mesmo com o modo Ligar ativo ou sobre um card; a ferramenta só age com o botão esquerdo. Soltar o botão do meio não cria ligação, não arrasta card e não abre menu.

### Corrigido

- **O pan do fundo do quadro não funcionava na área vazia.** Os handlers de arrastar o fundo estavam na div interna do canvas, que tem tamanho 0×0 (só filhos absolutos) — o clique no fundo caía no container externo, sem handler. O pan com o botão esquerdo e o novo pan com o botão do meio agora ficam no container que recebe o clique; o minimapa continua com o clique próprio dele.

### Testes

- 19 testes novos em `v040.test.ts` (calendário, linha do tempo, quests/sessões, livros/revisões, fórmulas e planilhas, wiki por tipo, save de mundo) — 169 testes no total.

## 0.3.6 — Marcação e balde funcionam sem terreno escolhido (2026-12-09)

### Corrigido

- **As marcações não funcionavam.** Causa principal: ao abrir o mapa nenhum terreno está selecionado, e a marcação (e o balde) morriam em silêncio sem terreno escolhido — o usuário clicava em "Marcação", clicava no mapa e nada acontecia, sem nenhum aviso. Agora, ao escolher Marcação ou Balde sem terreno, a ferramenta já nasce com Terra selecionado (e a barra mostra isso), e o preenchimento sempre usa o terreno escolhido — ou Terra, quando nenhum foi escolhido. O texto de ajuda da ferramenta diz qual terreno vai preencher.
- **Cliques em cima de carimbos não marcavam.** O carimbo (e o caminho) interceptava o clique e a ferramenta nunca recebia o ponto. Agora, com uma ferramenta de desenho na mão (pincel, carimbo, caminho, balde ou marcação), pins, carimbos e caminhos não roubam o clique: o clique vai para o mapa e a ferramenta age, mesmo clicando em cima deles. Sem ferramenta na mão, pins e carimbos continuam arrastáveis como antes.
- **Fechar o polígono era difícil demais.** O raio de fechamento era de 16 px de mapa — com o mapa em zoom baixo, uns 5 px de tela. Agora são 32 px, e o primeiro ponto ficou maior e mais visível.

### Testes

- 9 testes novos em `v036.test.ts` (terreno padrão da marcação/balde e raio de fechamento do polígono) — 150 testes no total.

## 0.3.5 — Mover o mapa com o botão do meio do mouse (2026-12-09)

### Adicionado

- **Mover o mapa com o botão do meio do mouse.** Segurar o botão do meio e arrastar move o mapa (pan) — mesmo com uma ferramenta selecionada (pincel de terreno, carimbo, caminho, balde ou marcação), como se não houvesse nada na mão; a ferramenta só age com o botão esquerdo. Vale em mapas desenhados e de imagem. Soltar o botão do meio não pinta, não coloca carimbo, não abre o seletor de pin e não troca a ferramenta. O pan com o botão esquerdo (sem ferramenta) e o zoom com a roda continuam iguais.

### Testes

- 12 testes novos em `v035.test.ts` (a decisão do botão: meio vence qualquer ferramenta; esquerdo continua com a ferramenta) — 141 testes no total.

## 0.3.4 — Bordas do terreno estilo carimbo, tamanho/rotação do carimbo, caminhos, balde e marcação (2026-12-09)

### Adicionado

- **Caminhos desenhados à mão livre no mapa.** Nova ferramenta "Caminho" (em mapas desenhados e de imagem): arraste no mapa para traçar. Estilos Trilha (linha pontilhada de tinta), Estrada (linha grossa de tinta com o meio claro) e Rio (linha azul suave), com largura ajustável. Clique num caminho para selecionar; a lista de caminhos na barra lateral apaga. Os caminhos entram no Ctrl+Z do mapa, no backup, no save de mundo e no PNG exportado.
- **Balde (preenchimento).** Clicar no mapa preenche só a região contígua do mesmo terreno com o terreno selecionado (flood fill na grade). Com a borracha, o balde limpa a região de volta para o pergaminho.
- **Marcação (polígono/forma).** Ferramenta para marcar uma área: polígono livre (um vértice por clique; clique de volta perto do primeiro ponto, destacado em laranja, fecha e preenche), retângulo e círculo (1º clique fixa a origem, 2º fecha a forma). Enquanto desenha, a prévia mostra a linha do último vértice até o cursor. Esc cancela a marcação em andamento.
- **Tamanho e rotação do carimbo antes de colocar.** Ao selecionar um carimbo na paleta já aparecem os controles de tamanho e rotação, para deixar o tamanho certo antes de colocar.
- **Prévia do carimbo.** Com um carimbo selecionado, uma prévia fantasma semi-transparente segue o cursor sobre o mapa, no tamanho e na rotação configurados.

### Alterado

- **Bordas do terreno no mesmo estilo dos marcadores.** A borda nas divisões entre terrenos agora é uma única linha fina de tinta marrom escura (#4a3428), igual aos carimbos — antes cada par de terrenos tinha uma faixa colorida própria (costa de areia amarelada, borda de mata verde…), que ficava "um colorido estranho". Os preenchimentos continuam nas cores suaves de pergaminho. Vale na tela e no PNG.
- **Pincel de carimbo sem aleatório.** Arrastar com um carimbo selecionado agora coloca cópias iguais, no tamanho e na rotação configurados — antes cada cópia sorteava escala, rotação e espelho sozinhos. O espelho continua só manual, no carimbo já colocado.

### Testes

- Testes novos em `v034.test.ts` (borda de tinta única, pincel determinístico, balde, polígono/retângulo/círculo, caminhos com backup e save de mundo).

## 0.3.3 — Terreno estilo Inkarnate, Ctrl+Z no mapa e menu do pin (2026-12-09)

### Adicionado

- **Terreno refeito como grade, estilo Inkarnate, com bordas e divisões.** O terreno do mapa desenhado não é mais um traço de cor chapada: cada mapa agora tem uma grade de células (Terra, Mar, Floresta, Deserto, Neve ou pergaminho). Pintar água por cima de terra substitui as células e a divisão aparece sozinha — costa de areia entre Mar e Terra, borda de mata entre Floresta e Terra, e assim por diante, com leve irregularidade para parecer desenhado à mão e não pixelado. A tela e o PNG exportado usam o mesmo desenho. Os traços antigos da 0.3.2 são migrados para a grade sozinhos na primeira abertura, sem apagar nada. A grade entra no backup e no save de mundo.
- **Ctrl+Z no mapa desenhado.** O mapa agora tem desfazer (Ctrl+Z ou o botão Desfazer na seção Terrenos): desfaz a última pincelada de terreno. A borracha agora pinta as células de volta para o pergaminho, em vez de apagar um traço ao clicar nele.
- **Pincel de carimbo estilo Inkarnate.** Com um carimbo selecionado, arrastar no mapa vai pintando várias cópias dele ao longo do caminho, com variação automática de rotação, escala e espelho (o espaçamento segue o tamanho do pincel) — igual ao pincel de montanha do Inkarnate. O clique único continua colocando um só carimbo.
- **Barra lateral dos mapas com seções recolhíveis.** Carimbos e Terrenos viraram blocos que recolhem, a grade de carimbos tem altura máxima e rola por conta própria, e a coluna rola até o fim — nenhuma seção fica cortada sem rolagem. A mesma regra vale para as outras barras laterais (quadro e biblioteca): se ficar muita coisa, dá para rolar e ver o que está embaixo.
- **Pin mostra a capa do card dentro do círculo.** O pin agora mostra a imagem de capa do card ligado, dentro do círculo — em mapas de imagem e desenhados, e também no PNG exportado. Se o card não tiver capa, continua a letra inicial, como antes.
- **Menu do pin: 1 clique mostra as opções, 2 cliques abrem o card.** Clicar uma vez no pin abre um menuzinho com o nome do card, "Abrir card", "Apagar pin" e "Manter" — antes, um pin errado não tinha como ser apagado. Dois cliques abrem o card direto, sem passar pelo menu, e arrastar o pin só move, sem abrir o menu por engano.

### Corrigido

- **Ctrl+Z não funcionava no mapa.** Causa: o Ctrl+Z do quadro funcionava desde a 0.3.1, mas o terreno do mapa desenhado não tinha desfazer nenhum — apertar Ctrl+Z depois de pintar não fazia nada. Agora o mapa tem a própria pilha de desfazer (e o botão Desfazer).
- **Abrir um mapa de imagem sumia com os pins e carimbos.** O carregamento do mapa buscava a grade de terreno até em mapa de imagem (onde ela não existe); o erro derrubava o carregamento inteiro e os pins e carimbos sumiam da tela, mesmo existindo no banco. Agora a grade só é carregada em mapa desenhado. Encontrado pelo teste do app empacotado.

### Testes

- 11 testes novos em `v033.test.ts` (grade: pintar, água por cima de terra, fronteiras, serialização, migração dos traços antigos, backup e save de mundo, coluna de espelho do carimbo) — 116 testes no total.

## 0.3.2 — Busca no quadro, pincel de terreno e filtro de pin (2026-12-09)

### Adicionado

- **Buscar cards no quadro por tipo ou tag.** Na barra lateral do quadro, a lista de cards do mundo agora tem busca por nome, filtro por tipo e filtro por tag — os três combinam. Abaixo dos filtros aparece a contagem ("X de Y cards"), para achar rápido o card que vai para o quadro.
- **Pincel de terreno no mapa desenhado.** O mapa desenhado agora tem ferramentas de terreno, como no Inkarnate, no estilo de pergaminho do Atlas: Terra, Mar, Floresta, Deserto e Neve. Escolhe o terreno e o tamanho do pincel (20 a 200 px) e arrasta no mapa para pintar; a borracha apaga um traço ao clicar nele. Os traços ficam abaixo dos carimbos e dos pins, em cores suaves com leve desfoque, parecendo pintados à mão — e também saem no PNG exportado. Os terrenos são salvos no mundo, entram no backup e no save de mundo.
- **Filtrar por tipo de card ao colocar pin.** Ao colocar um pin (em mapa de imagem ou desenhado), o seletor de card agora tem busca por nome e filtro por tipo — dá para ver só os cards de Lugar, por exemplo, em vez de rolar a lista inteira.

### Corrigido

- **Prévia da biblioteca ocupa todo o espaço.** Na Biblioteca de mídia, a prévia da imagem selecionada (canto inferior esquerdo) ficava pequena, com um espaço vazio em cima, e a imagem da grade ao lado parecia maior que ela. Agora as pastas têm só a altura do conteúdo e a prévia cresce para ocupar todo o resto da coluna: a imagem preenche a área sem cortar e sem distorcer, maior que as miniaturas da grade, com nome, tamanho e botões (mover/excluir) embaixo.
- **Exportar só este mundo não funcionava.** O botão "Exportar só este mundo" sempre falhava com "world-not-found": o id do mundo escolhido não chegava ao processo principal. Agora o mundo escolhido é exportado normalmente para o .zip.

## 0.3.1 — Correções da 0.3.0 (2026-12-09)

### Corrigido

- **Criar mapa desenhado no banco antigo.** Quem abriu o Atlas novo com o banco do Atlas antigo (v1) via o erro "table maps has no column named kind" ao criar um mapa desenhado: a tabela `maps` da v1 não tinha as colunas novas (`kind`, `background_media_id`, `created_at`, `updated_at`). A abertura do banco agora completa as colunas que faltam, sem apagar nada, e os mapas antigos da v1 passam a abrir como mapas de imagem, com o fundo que já tinham.
- **Fundo do mapa de imagem por miniaturas.** A escolha da imagem de fundo não é mais um dropdown com nomes de arquivo (só hashes): agora é uma grade de miniaturas da biblioteca — clica na imagem para selecionar e cria o mapa. Também dá para fazer upload de uma imagem do PC ou importar por link, que já cria o mapa com a imagem importada.
- **Vários quadros por mundo.** O Quadro não é mais um só: dá para criar outros quadros (um para as relações, outro para um plano, outro para o que quiser), trocar entre eles na barra ao lado e excluir os que não quiser. Mundos antigos continuam com o quadro "Quadro" de antes.
- **Ctrl+Z no quadro.** O quadro agora tem desfazer (Ctrl+Z ou o botão Desfazer): desfaz adicionar card, apagar card (volta com as ligações e os rótulos), mover card, criar ligação e remover ligação.
- **Menu ao clicar no card do quadro.** Clicar num card do quadro agora abre um menu junto dele: Abrir card, Ligar a outro card e Apagar do quadro. Antes, um card errado não tinha como ser apagado. O duplo clique continua abrindo o card, e o modo Ligar continua igual.
- **Tamanho do mapa desenhado.** Ao criar um mapa desenhado, dá para escolher o tamanho: Pequeno (800×600), Médio (1600×1200), Grande (2400×1800), Enorme (3200×2400) ou Personalizado (largura e altura de 400 a 4000). O tamanho fica salvo no mapa e vale para o canvas e para o PNG exportado.

## 0.3.0 — Mapas e canvas livre (Fase 2)

### Adicionado

- **Mapas.** O item Mapas da barra agora funciona: dá para ter mais de um
  mapa por mundo. Mapa de imagem: importa qualquer imagem de fundo (da
  biblioteca ou por upload) e coloca pins sobre ela — cada pin é ligado a
  um card do mundo, e clicar no pin abre o card. Mapa desenhado: fundo em
  pergaminho, sem imagem. Nos dois, dá para dar zoom, arrastar para
  navegar e arrastar os pins para mover. Os pins são salvos no mundo.
- **Editor de mapas simples em pergaminho.** Em vez de um Inkarnate
  completo, um editor simples com a estética de pergaminho que o laderic
  aprovou (referências Asthalia, Asmaria, Eragae e Avia): 100 carimbos
  desenhados no mesmo traço, em 10 categorias (montanhas, floresta,
  cidades, costa, água, construções, terreno, marcadores, estradas,
  ornamentos), com fundo transparente. Escolhe o carimbo na paleta, clica
  no mapa para colocar, arrasta para mover, gira e muda o tamanho, apaga.
  Os carimbos ficam salvos no mundo, e o mapa desenhado pode ser exportado
  como PNG. Os 100 PNGs (20 MB) vão dentro do app — o instalador cresce
  de ~81 MB para ~100 MB.
- **Quadro (canvas livre).** O item Quadro da barra agora funciona: canvas
  livre em tema pergaminho, com zoom e minimapa. Puxa um card já feito da
  lista e solta no canvas (arrastar ou clicar), arrasta livremente, e liga
  um card ao outro — a ligação vira uma relação de verdade no banco
  (tabela `card_links`, relation 'board'), não só um desenho. Duplo clique
  abre o card para editar, sem sair do quadro. Posições salvas por mundo.

### Testes

- 8 testes novos em `phase2.test.ts` (mapas de imagem e desenhados, pins,
  carimbos, quadro, arestas como relações reais, save do mundo com mapas
  e quadro). 96/96 testes passando.

### Corrigido (na verificação do app empacotado)

- **Exportar PNG saía só com o pergaminho, sem os carimbos.** A
  exportação carrega as imagens por `blob:` — e a CSP do app empacotado
  não permitia `blob:` em `img-src`, então o desenho falhava em silêncio
  (em dev, sem CSP, funcionava). A CSP agora permite `blob:` em `img-src`
  e `media-src`. Confirmado no app empacotado: o PNG exportado traz o
  carimbo desenhado no pergaminho.
- **Carimbos não carregavam no app empacotado.** O manifesto gerava URLs
  com barra inicial (`/map-stamps/...`), que no renderer carregado por
  `loadFile` viram `file:///map-stamps/...`, fora do app. Agora o caminho
  é relativo (`map-stamps/...`), que resolve junto ao `index.html` em dev
  e no empacotado.

## 0.2.6 — Nome do card, prévia da biblioteca e Importar/Exportar

O laderic testou a 0.2.5 no Windows e pediu 3 coisas — todas aqui.

### Corrigido

- **Nome do card passava por cima da área da capa.** No editor, o campo do
  nome ia até o fim da tela, por cima de onde fica a capa. Agora o título
  fica dentro da coluna da esquerda e termina antes da capa — e a capa pega
  esse espaço: fica mais larga e mais alta (288px de altura). A largura da
  capa é proporcional ao painel (38%, entre 224 e 384px): com largura fixa
  de 384px, em janelas de 1280px a coluna da esquerda ficava espremida e o
  título mostrava só "Pati" — medido no app empacotado e corrigido.
- **Prévia da biblioteca cortada.** Ao clicar numa mídia, a prévia no canto
  inferior esquerdo ficava cortada no fim da tela. Causa medida no app
  empacotado: a prévia tem ~261px de altura e, com o banner do mundo
  ocupando ~180px acima da grade, a linha da biblioteca ficava curta
  demais em janelas baixas — a coluna da esquerda não rolava e a prévia
  transbordava. Agora o banner do mundo não aparece na Biblioteca (a grade
  ganha ~180px), a coluna da esquerda rola por conta própria e a prévia
  rola para dentro da vista ao clicar. Medido no app empacotado em janelas
  de 800 e de 650px de altura: prévia inteira visível nas duas.
- **Restore de backup com capa quebrava por FK.** Restaurar um backup
  completo (ou JSON v1) de um mundo com capa falhava com "FOREIGN KEY
  constraint failed": o mundo entrava antes da mídia que a capa aponta.
  Agora mundos e cards entram com a capa zerada e as capas são religadas
  depois que a mídia existe (só quando a mídia referenciada existe).
  Achado pelos testes novos da 0.2.6.

### Adicionado

- **Importar virou "Importar ou Exportar" — os saves dos mundos.** Na tela
  de Importar agora dá para guardar os mundos como arquivos .zip (o
  "save"): "Exportar todos os mundos (save completo)" e "Exportar só este
  mundo", com diálogo "Salvar como" para escolher onde guardar. E dá para
  trazer o save de volta em "Importar save da v2 (.zip)": o save completo
  substitui todos os mundos atuais (com backup de segurança antes, para
  poder voltar atrás); o save de um mundo só mescla — entra sem apagar
  nada, e se o mundo já existe ele é pulado. A importação do Atlas antigo
  (JSON e atlas.db da v1) continua na mesma tela, sem mudar.

### Testes

- 6 testes novos em `v026.test.ts` (save de um mundo, mescla sem apagar,
  segunda importação pula sem duplicar, save completo substitui com
  checkpoint, mundo inexistente, escopo inválido). 88/88 testes passando.

## 0.2.5 — Correções do quinto teste no Windows

O laderic testou a 0.2.4 no Windows e pediu 5 coisas — todas aqui. O banco
não muda de estrutura; na abertura, os cards com menções grudadas são
normalizados (ver abaixo).

### Corrigido

- **"Novo tipo..." não devia existir no editor de card.** Ao lado do
  seletor de Tipo tinha um campo para criar tipo novo — tirado. Os tipos
  continuam sendo os 14 padrão + "Sem tipo", fixos, para não ficar
  bagunçado; não há mais criação de tipo customizado na interface.
- **Menções grudadas e duplicadas no texto do card.** No card "Vicente
  Viscond" o texto mostrava "@Mago@Elkasia@Mago@Magia Runica@Magia
  Runica@Castelo de Sr Viscond@Mago@Blanka glavo" — tudo grudado numa
  linha só no fim, e repetido. Causa dupla: o botão "+ Mencionar card"
  anexava a menção no fim do último parágrafo e só punha um espaço antes
  dela quando o nó anterior era texto — quando o anterior já era uma
  menção, nada separava as duas; e a leitura do texto casava menções com
  maiúsculas/minúsculas exatas, então "@mago" digitado não reconhecia o
  nó "Mago", o nó caía na próxima edição e a menção só voltava pelo
  botão — parar no fim, grudada. Agora menções e tags em linha são
  separadas por espaço (pontuação gruda de propósito: "@Bram!" continua
  "@Bram!"), repetidas ficam só a primeira vez, e "@mago" digitado
  reconhece o nó "Mago". Cards já salvos com o bug são normalizados na
  abertura do app, sem apagar texto digitado, e os links são
  resincronizados.
- **Capa do card era pequena e sobrava espaço vazio.** A capa agora é
  maior (320×240) e os campos do tipo subiram para a coluna da esquerda,
  ao lado dela — antes os campos ficavam embaixo da linha Tipo/Pasta e a
  coluna da esquerda ficava com um vazio embaixo da capa.

### Adicionado

- **Tags em lista: a linha toda seleciona.** Na tela de Tags em modo
  lista, antes só o botão com o nome selecionava a tag; agora clicar em
  qualquer lugar da linha seleciona.
- **Biblioteca de mídia: prévia no canto inferior esquerdo.** A coluna
  da esquerda ficou mais larga e tem, embaixo das pastas, a prévia da
  mídia clicada: imagem maior, nome, tipo, tamanho, pasta e botões para
  mover de pasta ou excluir. Clicar numa mídia seleciona; clicar de novo
  desmarca. Ao escolher capa, o clique continua usando a mídia direto.

### Testes

- 6 testes novos (menções grudadas separadas e sem duplicar, menção em
  minúsculo reconhecida em linha, normalização no banco com resincronia
  de links).

## 0.2.4 — Correções do quarto teste no Windows

O laderic testou a 0.2.3 no Windows e pediu 5 coisas — todas aqui. Nenhuma
mudança no banco: as correções são de tela e de garantia de tipos.

### Corrigido

- **Biblioteca de mídia: as miniaturas apareciam como tiras finas.**
  A grade tinha 5 colunas e cada miniatura devia ter proporção 4:3, mas com
  85 itens as linhas da grade colapsavam para ~12px de altura — as imagens
  se sobrepunham e só uma tira de ~25px de cada uma aparecia (reproduzido
  aqui com 85 mídias no app empacotado). Agora a miniatura tem altura fixa
  (176px), a imagem preenche o quadro em posição absoluta e as linhas da
  grade têm altura do conteúdo — a miniatura aparece inteira, com o selo
  do tipo por cima, em qualquer quantidade de itens. A Galeria ganhou o
  mesmo reforço, porque usava o mesmo padrão.
- **Capa do card era uma faixa larga em cima do editor.** Agora a capa
  fica à direita, ao lado das informações do card (tipo, pasta e campos),
  como uma imagem de verdade (160px de altura) — dá para ver a imagem
  direito. Os botões (enviar, escolher da biblioteca, remover, importar
  por link) ficam embaixo dela.
- **Os 7 tipos novos não apareciam em mundos antigos.** Os tipos padrão
  só eram criados em mundos novos, então mundos que já existiam (da v1 ou
  de versões anteriores) ficaram com os tipos antigos. Agora, ao abrir o
  app — e sempre que a lista de tipos é carregada — os tipos que faltam
  são adicionados (Magia, Doença, Idioma, Flora, Artefatos, Profissão,
  Religião, Lendas e Conhecimentos separados, com ícone, cor e campos),
  sem duplicar os que já existem e sem apagar tipos customizados nem cards.

### Adicionado

- **Tela de Tags com grade e lista.** Clicar numa tag em qualquer lugar
  (na leitura do card ou nos chips de tag) agora vai para a tela de Tags,
  com a tag selecionada em destaque — o botão "Ver cards" é quem filtra os
  cards pela tag. A tela tem dois modos: lista (como antes) e grade, com
  as tags como pequenos cards quadrados; o botão alterna entre os dois e
  o app lembra a escolha.
- **Importar mídia por link.** Na Biblioteca de mídia — e na capa do card
  — tem um campo "Importar por link": cola a URL da imagem, GIF ou vídeo,
  o app baixa e salva localmente na biblioteca, com o mesmo dedup por hash
  e o tipo certo (Imagem/GIF/Vídeo) para o filtro funcionar. Se o link
  quebrar depois, a mídia continua lá. Erros com mensagem clara: link
  inválido, falha ao baixar, arquivo que não é imagem/vídeo, acima de
  20 MB.

### Testes

- 5 testes novos (tipos padrão em mundos antigos, importar por link com
  servidor local: imagem/GIF/vídeo, dedup e erros).

## 0.2.3 — Correções do terceiro teste no Windows

O laderic testou a 0.2.2 no Windows e pediu 8 coisas — todas aqui. O banco
ganha uma tabela nova (`tags`, com a descrição de cada tag) e uma coluna
nova na mídia (`folder_id`, a pasta da biblioteca); as duas são criadas
sozinhas na abertura, até em bancos do Atlas antigo, sem apagar nada.

### Adicionado

- **Importar do Atlas antigo (v1).** O item "Importar" da barra lateral
  agora abre a tela "Importar do Atlas antigo": dá para trazer mundos da v1
  pelo arquivo de backup JSON do exportar antigo **e** pelo banco
  `atlas.db` da v1. Importa mundos, cards, pastas, tipos, tags (com a
  descrição!) e menções entre cards; a capa do card (`image_id` da v1)
  vira a capa na v2. Não apaga nada do que já existe na v2 — mundos com o
  mesmo id são pulados com tudo que depende deles — e antes de importar o
  app faz um backup automático de segurança. Partes da v1 que a v2 ainda
  não tem (mapas, linhas do tempo, livros, wiki) são ignoradas e o resumo
  da importação avisa quais foram.
- **Pastas na biblioteca de mídia.** Dá para criar pastas na Biblioteca
  (botão "+ Nova pasta"), mover uma mídia para dentro de uma pasta e
  filtrar a grade por pasta ("Todas as pastas", "Sem pasta" ou uma pasta).
  A pasta da mídia fica guardada no banco.
- **Filtro por tipo na biblioteca.** Além de "Todos", dá para mostrar só
  Imagens, só GIF ou só Vídeo.
- **Pomodoro configurável.** Além dos presets (Foco 25 / Pausa 5 / Longa
  15), dá para escolher o tempo de foco, o tempo da pausa curta, o tempo
  da pausa longa e a cada quantos ciclos de foco vem a pausa longa (ex.:
  foco de 40 min, pausa de 10, pausa longa a cada 3 ciclos). Os valores
  ficam salvos no app e sobrevivem ao fechar e reabrir.
- **Leitura do card com menções e tags coloridas e clicáveis.** Abaixo do
  editor aparece a prévia "Leitura": a menção @ fica **azul** e clicando
  abre o card mencionado; a tag # fica **laranja** e clicando filtra os
  cards por aquela tag. (O campo de edição continua sendo texto simples —
  a cor e o clique vivem na leitura.)
- **Descrição da tag.** Cada tag pode ter uma descrição — o que ela
  significa no seu mundo. A tela de Tags (item "Tags" da barra lateral)
  lista as tags com a quantidade de cards e o campo de descrição; a
  descrição também aparece ao passar o mouse sobre a tag na leitura do
  card.
- **Tela de Tags.** O item "Tags" da barra lateral agora funciona: lista
  as tags do mundo com contagem de cards, descrição editável e clique para
  ver os cards da tag.
- **7 tipos novos de card.** Mundos novos já nascem com 14 tipos padrão,
  cada um com ícone e campos próprios (todos de texto simples):
  - **Magia** — Tipo, Elemento, Efeito, Custo, Dificuldade
  - **Doença** — Sintomas, Transmissão, Cura, Letalidade
  - **Idioma** — Alfabeto, Falado por, Origem
  - **Flora** — Habitat, Uso, Efeito, Raridade
  - **Artefatos** — Poder, Origem, Dono atual, Estado
  - **Profissão** — Função, Ferramentas, Requisitos
  - **Religião** — Divindade, Crença, Rituais, Símbolo
  - A lista final de tipos padrão é: Personagem, Lugar, Facção, Item,
    Criatura, Lendas, Conhecimentos, Magia, Doença, Idioma, Flora,
    Artefatos, Profissão e Religião — mais o "Sem tipo" para cards sem
    tipo. Os tipos sugeridos Raça, Divindade, Evento, Animal, Reino e
    Planta **não** entraram (o laderic não aprovou).

### Corrigido

- **Biblioteca com 5 colunas em vez de 10.** A grade estava muito
  esticada; agora são 5 imagens por linha.
- **Pastas podem ser reordenadas.** Na árvore de pastas, cada pasta tem
  botões ↑/↓ para subir ou descer dentro do mesmo nível. A ordem fica
  guardada no banco.
- **Sugestão de tags ao digitar.** No campo de tags do card, ao digitar
  aparecem as tags que já existem começando com o que foi escrito (ex.:
  escreve "hum" e aparece "humano" para escolher, com as setas do
  teclado); se a tag não existir, ela é criada ao confirmar.
- **"Desconhecido" saiu — só "Sem tipo".** O tipo Desconhecido era o
  mesmo que "Sem tipo". Mundos novos não nascem mais com ele, e os cards
  antigos que tinham esse tipo passam a mostrar "Sem tipo" (nada apagado).
- **"Lendas/Conhecimentos" virou dois tipos.** Agora são "Lendas" e
  "Conhecimentos", separados, cada um com seu ícone. Os cards do tipo
  antigo foram para um dos dois pelo que já diziam: tag/título com
  "lenda" vai para Lendas, com "conhecimento" vai para Conhecimentos; sem
  nenhum sinal, vai para Lendas — dá para trocar o tipo dentro do editor
  do card depois.
- **Ícone para todos os tipos padrão.** Cada tipo padrão tem seu símbolo
  no seletor de tipo e na lista — Personagem, Lugar, Facção, Item,
  Criatura, Lendas, Conhecimentos, Magia, Doença, Idioma, Flora,
  Artefatos, Profissão, Religião e "Sem tipo".

### Pendências (não coube nesta versão)

- Nada pendente da importação da v1: o backup JSON **e** o `atlas.db`
  funcionam. O que continua para depois é o que a v2 ainda não tem para
  receber: mapas, linhas do tempo, livros (Quill) e wiki da v1 são
  ignorados na importação e avisados no resumo.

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
