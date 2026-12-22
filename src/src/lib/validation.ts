// Controlli condivisi tra modulo (browser) e server (/api/submit-guest).
import { MUNICIPIOS, PROVINCIAS } from '@/lib/es-postal-data'

const NIF_LETTERS = 'TRWAGMYFPDXBNJZSQVHLCKE'

/** Toglie spazi, trattini e punti e mette in maiuscolo */
export function normalizeDoc(s: string): string {
  return (s || '').replace(/[\s.\-]/g, '').toUpperCase()
}

/** DNI/NIF spagnolo: 8 cifre + lettera di controllo */
export function isValidDni(value: string): boolean {
  const n = normalizeDoc(value)
  if (!/^\d{8}[A-Z]$/.test(n)) return false
  return NIF_LETTERS[parseInt(n.slice(0, 8), 10) % 23] === n[8]
}

/** NIE: X/Y/Z + 7 cifre + lettera di controllo */
export function isValidNie(value: string): boolean {
  const n = normalizeDoc(value)
  if (!/^[XYZ]\d{7}[A-Z]$/.test(n)) return false
  const num = 'XYZ'.indexOf(n[0]) + n.slice(1, 8)
  return NIF_LETTERS[parseInt(num, 10) % 23] === n[8]
}

/** Codice prenotazione Airbnb: HM + 8 caratteri */
export const BOOKING_CODE_RE = /^HM[A-Z0-9]{8}$/
export function normalizeBookingCode(s: string): string {
  return (s || '').replace(/\s/g, '').toUpperCase()
}

/** Età in anni compiuti alla data `ref` (data nascita 'YYYY-MM-DD' o Date) */
export function ageAt(birth: string | Date, ref: Date = new Date()): number {
  const b = typeof birth === 'string'
    ? new Date(...(birth.split('-').map(Number) as [number, number, number]).map((v, i) => (i === 1 ? v - 1 : v)) as [number, number, number])
    : birth
  let age = ref.getFullYear() - b.getFullYear()
  const m = ref.getMonth() - b.getMonth()
  if (m < 0 || (m === 0 && ref.getDate() < b.getDate())) age--
  return age
}

export interface EsMunicipality { id: string; nombre: string; provincia: string }

// Indici costruiti una sola volta, alla prima richiesta
let porId: Map<string, EsMunicipality> | null = null
let porCap: Map<string, string[]> | null = null
function indici() {
  if (!porId || !porCap) {
    porId = new Map(); porCap = new Map()
    for (const [id, nombre, cps] of MUNICIPIOS) {
      porId.set(id, { id, nombre, provincia: PROVINCIAS[id.slice(0, 2)] || '' })
      for (const cp of cps.split(' ')) {
        const lista = porCap.get(cp)
        if (lista) lista.push(id); else porCap.set(cp, [id])
      }
    }
  }
  return { porId, porCap }
}

/** CAP spagnolo (5 cifre) -> comuni serviti da quel CAP. Vuoto se il CAP non esiste. */
export function municipalitiesForPostalCode(cap: string): EsMunicipality[] {
  const c = (cap || '').trim()
  if (!/^\d{5}$/.test(c)) return []
  const { porId, porCap } = indici()
  return (porCap.get(c) || []).map(id => porId.get(id)!).filter(Boolean)
}

/** Verifica che il comune (codice INE) esista e che il CAP gli appartenga */
export function checkEsAddress(cap: string, ineCode: string): 'ok' | 'cap' | 'comune' {
  if (!ineCode || !indici().porId.has(ineCode)) return 'comune'
  return municipalitiesForPostalCode(cap).some(m => m.id === ineCode) ? 'ok' : 'cap'
}

export function municipalityName(ineCode: string): string {
  return indici().porId.get(ineCode)?.nombre ?? ''
}
