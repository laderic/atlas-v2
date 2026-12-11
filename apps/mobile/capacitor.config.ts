import type { CapacitorConfig } from '@capacitor/cli'

// Atlas no celular (0.7.0). O appId é o mesmo do APK antigo do laderic
// (local.atlas.worldbuilding): é a identidade do app no Android. Se o
// Atlas antigo ainda estiver instalado, o Android pode pedir para
// desinstalar ele antes (assinatura diferente) — os mundos vêm do PC
// pelo arquivo .zip, então nada se perde.
//
// A pasta android/ NÃO fica no repositório nesta fase: o workflow do
// GitHub gera ela com `cap add android` a partir daqui e compila o APK.
// Quando o mobile ganhar ícone próprio e ajustes nativos, a pasta passa
// a ser versionada.
const config: CapacitorConfig = {
  appId: 'local.atlas.worldbuilding',
  appName: 'Atlas',
  webDir: 'dist',
  backgroundColor: '#e9dcbd',
}

export default config
