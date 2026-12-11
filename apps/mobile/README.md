# Atlas no celular (mobile)

App Android do Atlas, feito com Capacitor sobre o mesmo núcleo do
desktop (`packages/core`). Offline, sem conta: os mundos ficam guardados
no próprio celular.

## Como funciona por dentro

- **Banco**: os serviços do núcleo são síncronos e falam com o SQLite
  pela interface `SqliteDatabase` (`packages/core/src/db/database.ts`).
  No PC quem implementa é o better-sqlite3; aqui é o SQLite oficial em
  WebAssembly (`@sqlite.org/sqlite-wasm`, com FTS5 para a busca), atrás
  do adaptador em `src/db/adapter.ts`. Mesmo esquema, mesmas migrações,
  mesmas regras — sem duplicar lógica.
- **Persistência**: o banco roda em memória e é gravado serializado em
  `atlas.db` na pasta privada do app a cada mudança e ao pausar
  (`src/db/atlasDb.ts`). A mídia mora em `media/<hh>/<hash>`, igual ao PC.
- **Mundos entre PC e celular**: exportar/importar o `.zip` do mundo, o
  mesmo formato do desktop (manifesto + mídia). A mescla é a do núcleo
  (`packages/core/src/services/worldTransfer.ts`); aqui o ZIP é montado
  em memória (`src/lib/transfer.ts`) e sai pela folha de compartilhar
  do Android.
- **Interface**: menu embaixo, tema pergaminho com verde-sálvia, banners,
  chips de tipo, botão "+" flutuante e menus subindo de baixo — a cara
  aprovada pelo laderic. Textos em pt-BR e en no dicionário do núcleo
  (`locales/mobile.ts`).
- **Quadros e mapas (0.7.3)**: canvas com pan/pinça (`src/lib/usePanZoom.ts`
  + conta pura em `src/lib/viewport.ts`). Quadros veem, movem e adicionam
  nós pelos serviços de boards do núcleo; mapas são só para ver (decisão
  do laderic: desenhar mapa e Rádio não vão para o celular) — o mapa
  desenhado é renderizado em `src/lib/drawnMap.ts` com os carimbos em
  WebP gerados na build (`scripts/build-map-stamps.py`, pasta gerada fora
  do repositório).

## Desenvolvimento

```sh
npm run dev --workspace=@atlas/mobile       # interface no navegador
npm run test --workspace=@atlas/mobile      # adaptador + transferência
npm run typecheck --workspace=@atlas/mobile
npm run build --workspace=@atlas/mobile     # build web (dist/)
```

No navegador, o banco cai para localStorage (só para testar a tela);
no celular, vai para a pasta do app via Capacitor Filesystem.

## APK

A pasta `android/` não fica no repositório nesta fase: o workflow
`.github/workflows/build-mobile.yml` gera ela com `cap add android`,
grava o versionCode crescente (`scripts/set-android-version.mjs`),
aplica o ícone pena-e-bússola versionado em `resources/android/res/`
(`scripts/apply-android-icon.mjs`), compila o APK debug e publica
como artifact `atlas-mobile-apk`.
Para gerar localmente é preciso JDK 21 e o Android SDK:

```sh
npm run build --workspace=@atlas/mobile
cd apps/mobile && npx cap add android && npx cap sync android
cd android && ./gradlew assembleDebug
```

O `appId` é `local.atlas.worldbuilding`, o mesmo do APK antigo. Se o
Atlas antigo ainda estiver instalado, o Android pode pedir para
desinstalar ele antes de instalar este (assinatura diferente).
