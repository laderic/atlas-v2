import { PDFDocument, PDFCheckBox, PDFDropdown, PDFName, PDFRadioGroup, PDFString, PDFTextField } from 'pdf-lib'
import type { PdfFormField } from '../types'

/**
 * Ficha em PDF importado (0.4.1) — leitura e preenchimento de PDF
 * preenchível (AcroForm) com o pdf-lib, tudo offline.
 *
 * O arquivo em si fica guardado na mídia (dedup por hash, como o resto);
 * os valores preenchidos ficam na ficha (`data.fields`) E dentro do PDF
 * (o arquivo é regravado com os valores, então o visualizador mostra a
 * ficha preenchida). PDF sem campos de formulário não é preenchível —
 * só visualiza e guarda.
 */

/** Tamanho máximo de um PDF importado (o mesmo da mídia, 20 MB). */
export const PDF_MAX_BYTES = 20 * 1024 * 1024

function shortLabel(name: string): string {
  // Nomes de campo são hierárquicos ("form1[0].nome[0]") — mostra o
  // último pedaço, sem os índices.
  const parts = name.split('.')
  const last = parts[parts.length - 1] ?? name
  return last.replace(/\[\d+\]/g, '') || name
}

/**
 * Rótulo legível do campo (0.4.2): o nome alternativo (`/TU`, o tooltip
 * que aparece ao passar o mouse no leitor de PDF) quando existir; senão
 * o nome limpo. Nunca devolve o id críptico (`Text-CxYHzaCh5w`) como
 * rótulo — quando não há nada legível, o campo é editado em cima do
 * PDF renderizado, na posição dele, e o rótulo não aparece.
 */
function fieldLabel(field: { acroField: { dict: { get(key: unknown): unknown } } }, name: string): string {
  try {
    const tu = field.acroField.dict.get(PDFName.of('TU'))
    if (tu instanceof PDFString) {
      const text = tu.asString().trim()
      if (text !== '') return text.slice(0, 200)
    }
  } catch {
    // Sem /TU — cai para o nome limpo.
  }
  return shortLabel(name)
}

export interface PdfInspection {
  /** O PDF tem campos de formulário que dá para preencher? */
  fillable: boolean
  fields: PdfFormField[]
  /** Por que não deu para ler (PDF inválido, protegido…) — null quando leu. */
  error: string | null
}

/** Lê os campos de formulário de um PDF (buffer, assíncrono). */
export async function inspectPdfBytes(buffer: Buffer): Promise<PdfInspection> {
  let doc: PDFDocument
  try {
    doc = await PDFDocument.load(buffer, { ignoreEncryption: true })
  } catch {
    return { fillable: false, fields: [], error: 'pdf-invalido: não consegui ler este PDF — ele pode estar corrompido ou protegido' }
  }
  let fields: PdfFormField[] = []
  try {
    const form = doc.getForm()
    fields = form.getFields().flatMap((field): PdfFormField[] => {
      const name = field.getName()
      if (field instanceof PDFTextField) {
        return [{ name, label: fieldLabel(field, name), type: 'text', value: field.getText() ?? '' }]
      }
      if (field instanceof PDFCheckBox) {
        return [{ name, label: fieldLabel(field, name), type: 'checkbox', value: field.isChecked() }]
      }
      if (field instanceof PDFDropdown) {
        return [{ name, label: fieldLabel(field, name), type: 'dropdown', value: field.getSelected()[0] ?? '', options: field.getOptions() }]
      }
      if (field instanceof PDFRadioGroup) {
        return [{ name, label: fieldLabel(field, name), type: 'radio', value: field.getSelected() ?? '', options: field.getOptions() }]
      }
      // Botões e outros campos não guardam dado de ficha — ignora.
      return []
    })
  } catch {
    return { fillable: false, fields: [], error: 'pdf-sem-formulario: o PDF não tem campos legíveis' }
  }
  return { fillable: fields.length > 0, fields, error: null }
}

/**
 * Grava os valores nos campos do PDF e devolve os bytes novos. Campos
 * que não existem no PDF são ignorados; valores inválidos (ex.: opção
 * fora da lista do dropdown) são ignorados, sem quebrar o resto.
 */
export async function fillPdfBytes(buffer: Buffer, values: Record<string, string | boolean>): Promise<Buffer> {
  const doc = await PDFDocument.load(buffer, { ignoreEncryption: true })
  const form = doc.getForm()
  for (const [name, value] of Object.entries(values)) {
    let field
    try {
      field = form.getField(name)
    } catch {
      continue
    }
    try {
      if (field instanceof PDFTextField && typeof value === 'string') {
        field.setText(value)
      } else if (field instanceof PDFCheckBox && typeof value === 'boolean') {
        if (value) field.check()
        else field.uncheck()
      } else if (field instanceof PDFDropdown && typeof value === 'string') {
        if (field.getOptions().includes(value)) field.select(value)
      } else if (field instanceof PDFRadioGroup && typeof value === 'string') {
        if (field.getOptions().includes(value)) field.select(value)
      }
    } catch {
      // Um campo problemático não pode derrubar o resto.
      continue
    }
  }
  form.updateFieldAppearances()
  const bytes = await doc.save()
  return Buffer.from(bytes)
}
