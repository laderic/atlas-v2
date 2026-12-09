// GERADO por scripts/copy-map-stamps.mjs — não edite à mão.
// Carimbos do editor de mapas em pergaminho (Fase 2, 0.3.0): 100 assets
// desenhados no traço de pergaminho aprovado pelo laderic, com fundo
// transparente. Os PNGs vivem em public/map-stamps/<categoria>/ e são
// servidos como arquivos do próprio app (img-src 'self').
export interface MapStampCategory {
  id: string
  label: string
  /** Nomes dos arquivos (sem extensão) em public/map-stamps/<id>/. */
  files: string[]
}

export const MAP_STAMP_CATEGORIES: MapStampCategory[] = [
  {
    "id": "agua",
    "label": "Água",
    "files": [
      "cachoeira",
      "delta",
      "lago-ilha",
      "lago",
      "nascente",
      "pantano",
      "rio-afluente",
      "rio-sinuoso"
    ]
  },
  {
    "id": "cidades",
    "label": "Cidades",
    "files": [
      "casa-isolada",
      "castelo",
      "cidade-murada",
      "cidade-muralha",
      "fortaleza",
      "mercado",
      "taverna",
      "templo",
      "vila-igreja",
      "vila"
    ]
  },
  {
    "id": "construcoes",
    "label": "Construções",
    "files": [
      "farol",
      "fazenda",
      "moinho",
      "ponte-madeira",
      "ponte-pedra",
      "porto",
      "torre-vigia",
      "torre"
    ]
  },
  {
    "id": "costa",
    "label": "Costa",
    "files": [
      "barco-pesca",
      "barco-vela",
      "bussola",
      "canoa",
      "galeao",
      "ilha-pequena",
      "navio-guerra",
      "ondas",
      "penhasco-costa",
      "penhasco-costeiro",
      "praia",
      "redemoinho"
    ]
  },
  {
    "id": "estradas",
    "label": "Estradas",
    "files": [
      "caminho-pedras",
      "encruzilhada",
      "escadaria-pedra",
      "estrada-terra",
      "passagem-montanha",
      "ponte-suspensa",
      "trilha-floresta",
      "tunel"
    ]
  },
  {
    "id": "floresta",
    "label": "Floresta",
    "files": [
      "arbusto",
      "arvore-morta",
      "arvore-redonda",
      "arvore-seca",
      "bosque-carvalhos",
      "bosque-pinheiros",
      "carvalho-folhas",
      "carvalho-grande",
      "carvalho-redondo",
      "cogumelo-gigante",
      "moita-espinhos",
      "palmeira",
      "pinheiro-alto",
      "pinheiro-forte",
      "pinheiro-jovem",
      "pinheiro",
      "salgueiro"
    ]
  },
  {
    "id": "marcadores",
    "label": "Marcadores",
    "files": [
      "bandeira",
      "caveira",
      "escudo",
      "espadas-cruzadas",
      "marca-x",
      "pergaminho-enrolado",
      "pin-losango",
      "pin-redondo",
      "rosa-dos-ventos-pequena"
    ]
  },
  {
    "id": "montanhas",
    "label": "Montanhas",
    "files": [
      "cordilheira-tres-picos",
      "montanha-arredondada",
      "montanha-baixa",
      "montanha-grande",
      "montanha-media",
      "montanha-nevada",
      "montanha-rochosa",
      "montanha-tres-picos",
      "montanhas-gemeas",
      "monte-caverna",
      "pico-nevado",
      "pico-rochoso"
    ]
  },
  {
    "id": "ornamentos",
    "label": "Ornamentos",
    "files": [
      "cartela-titulo",
      "coroa",
      "divisor-ornamental",
      "dragao",
      "escala-milhas",
      "moldura-canto",
      "monstro-marinho",
      "rosa-dos-ventos"
    ]
  },
  {
    "id": "terreno",
    "label": "Terreno",
    "files": [
      "caverna",
      "colinas",
      "cratera",
      "dunas",
      "geleira",
      "monolito",
      "ruinas",
      "vulcao"
    ]
  }
]

export const MAP_STAMP_TOTAL = 100

/** URL do PNG de um carimbo, a partir de "categoria/arquivo". */
export function stampUrl(asset: string): string {
  const [category, file] = asset.split('/')
  // Caminho RELATIVO (sem barra inicial): no app empacotado o renderer é
  // carregado por loadFile (file://) e "/map-stamps/..." viraria
  // file:///map-stamps/... — fora do app. Relativo resolve junto ao
  // index.html, em dev e no empacotado.
  return `map-stamps/${category}/${file}.png`
}

/** "categoria/arquivo" — o identificador que vai para o banco. */
export function stampAsset(category: string, file: string): string {
  return `${category}/${file}`
}
