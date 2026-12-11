/**
 * Ícone do APK (0.7.3): copia o ícone pena-e-bússola versionado em
 * `apps/mobile/resources/android/res/` para o projeto Android gerado
 * pelo Capacitor no CI, substituindo o ícone padrão.
 *
 * Por quê: a pasta `android/` nasce no CI a cada build (não fica no
 * repositório), então o ícone não pode morar só lá — ele fica
 * versionado em `resources/` e este script aplica na build, igual ao
 * `set-android-version.mjs` faz com o versionCode. Falha alto se
 * faltar arquivo, para o APK nunca sair com o ícone padrão sem aviso.
 *
 * Uso no workflow: `node scripts/apply-android-icon.mjs`
 * (a partir de apps/mobile, depois do `cap add android`/`cap sync`).
 */
import { copyFileSync, existsSync, mkdirSync, readdirSync, statSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

/** Arquivos de ícone esperados, relativos à pasta `res/`. */
export const ICON_FILES = [
  ...['mdpi', 'hdpi', 'xhdpi', 'xxhdpi', 'xxxhdpi'].flatMap((density) => [
    `mipmap-${density}/ic_launcher.png`,
    `mipmap-${density}/ic_launcher_round.png`,
    `mipmap-${density}/ic_launcher_foreground.png`,
  ]),
  'values/ic_launcher_background.xml',
]

/** Copia os ícones de `sourceRes` para `targetRes`. Devolve quantos. */
export function applyAndroidIcon(sourceRes, targetRes) {
  let copied = 0
  for (const relative of ICON_FILES) {
    const from = join(sourceRes, relative)
    if (!existsSync(from) || !statSync(from).isFile()) {
      throw new Error(`Ícone do Atlas faltando: ${relative}`)
    }
    const to = join(targetRes, relative)
    mkdirSync(dirname(to), { recursive: true })
    copyFileSync(from, to)
    copied++
  }
  // Conferência: nenhuma densidade ficou sem os três arquivos.
  for (const density of ['mdpi', 'hdpi', 'xhdpi', 'xxhdpi', 'xxxhdpi']) {
    const files = readdirSync(join(targetRes, `mipmap-${density}`))
    for (const name of ['ic_launcher.png', 'ic_launcher_round.png', 'ic_launcher_foreground.png']) {
      if (!files.includes(name)) throw new Error(`Ícone não aplicado: mipmap-${density}/${name}`)
    }
  }
  return copied
}

const isMain = process.argv[1] === fileURLToPath(import.meta.url)
if (isMain) {
  const mobileDir = join(dirname(fileURLToPath(import.meta.url)), '..')
  const source = join(mobileDir, 'resources', 'android', 'res')
  const target = join(mobileDir, 'android', 'app', 'src', 'main', 'res')
  const copied = applyAndroidIcon(source, target)
  console.log(`Ícone pena-e-bússola aplicado (${copied} arquivos)`)
}
