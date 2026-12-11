import type { CapacitorConfig } from '@capacitor/cli'

// Atlas no celular (0.7.0). O appId é o mesmo do APK antigo do laderic
// (local.atlas.worldbuilding): é a identidade do app no Android. Se o
// Atlas antigo ainda estiver instalado, o Android pode pedir para
// desinstalar ele antes (assinatura diferente) — os mundos vêm do PC
// pelo arquivo .zip, então nada se perde.
//
// A pasta android/ NÃO fica no repositório nesta fase: o workflow do
// GitHub gera ela com `cap add android` a partir daqui, aplica o
// versionCode e o ícone pena-e-bússola (resources/) e compila o APK.
const config: CapacitorConfig = {
  appId: 'local.atlas.worldbuilding',
  appName: 'Atlas',
  webDir: 'dist',
  backgroundColor: '#e9dcbd',
}

export default config
