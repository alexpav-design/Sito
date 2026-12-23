import { NextRequest, NextResponse } from 'next/server'
import { google } from 'googleapis'
import { translations, type Language } from '@/lib/translations'
import { getCountryNamesForSheet } from '@/lib/countries'
import { PARENTESCO_CODES } from '@/lib/parentesco'
import {
  BOOKING_CODE_RE, normalizeBookingCode, normalizeDoc, isValidDni, isValidNie,
  ageAt, checkEsAddress, municipalityName, municipalitiesForPostalCode,
} from '@/lib/validation'

// Helper per parsare una data YYYY-MM-DD come data locale (senza problemi di fuso orario)
function parseLocalDate(dateStr: string): Date {
  const [year, month, day] = dateStr.split('-').map(Number)
  return new Date(year, month - 1, day)
}

// Helper per validare la richiesta
function validateFormData(data: unknown, t: typeof translations.it): { valid: boolean; errors: string[] } {
  const errors: string[] = []
  
  if (!data || typeof data !== 'object') {
    return { valid: false, errors: ['Invalid data'] }
  }
  
  const form = data as Record<string, unknown>
  
  // Campi obbligatori
  if (!form.nome || typeof form.nome !== 'string' || form.nome.length < 2) {
    errors.push(t.errors.nameMin)
  }
  if (!form.cognome || typeof form.cognome !== 'string' || form.cognome.length < 2) {
    errors.push(t.errors.surnameMin)
  }
  
  // Secondo cognome obbligatorio per spagnoli
  if (form.nazionalita === 'ES') {
    if (!form.secondoCognome || typeof form.secondoCognome !== 'string' || form.secondoCognome.length < 1) {
      errors.push(t.errors.secondSurnameRequired)
    }
  }
  
  if (!form.nazionalita || typeof form.nazionalita !== 'string') {
    errors.push(t.errors.selectNationality)
  }
  if (!form.dataNascita) {
    errors.push(t.errors.birthDateRequired)
  }
  if (!form.email || typeof form.email !== 'string' || !form.email.includes('@')) {
    errors.push(t.errors.email)
  }
  if (!form.telefono || typeof form.telefono !== 'string') {
    errors.push(t.errors.phoneMin)
  } else {
    const digits = form.telefono.replace(/\D/g, '')
    if (digits.length < 8) {
      errors.push(t.errors.phoneDigits)
    }
  }
  if (!form.tipoDocumento || typeof form.tipoDocumento !== 'string') {
    errors.push(t.errors.selectDocumentType)
  }
  
  // Numero documento obbligatorio
  if (!form.numeroDocumento || typeof form.numeroDocumento !== 'string' || form.numeroDocumento.length < 1) {
    errors.push(t.errors.documentNumberRequired)
  }
  
  // Validazione numero supporto per carta spagnola (3 lettere + 6 numeri)
  if (form.tipoDocumento === 'carta_identita_spagnola') {
    if (!form.numeroSupporto || typeof form.numeroSupporto !== 'string' || !/^[A-Z]{3}[0-9]{6}$/.test(form.numeroSupporto)) {
      errors.push(t.errors.supportNumberInvalid)
    }
  }
  
  // Validazione numero supporto per NIE (solo numeri)
  if (form.tipoDocumento === 'nie') {
    if (!form.numeroSupporto || typeof form.numeroSupporto !== 'string' || !/^[0-9]+$/.test(form.numeroSupporto)) {
      errors.push(t.errors.supportNumberInvalidNie)
    }
  }
  
  if (!form.sesso || typeof form.sesso !== 'string') {
    errors.push(t.errors.selectGender)
  }
  if (!form.via || typeof form.via !== 'string') {
    errors.push(t.errors.streetMin)
  }
  if (!form.citta || typeof form.citta !== 'string') {
    errors.push(t.errors.cityMin)
  }
  if (!form.cap || typeof form.cap !== 'string') {
    errors.push(t.errors.postalCodeMin)
  }
  if (!form.dataCheckin) {
    errors.push(t.errors.checkinRequired)
  }
  
  // Validazione data nascita non nel futuro
  if (form.dataNascita) {
    try {
      const birthDate = new Date(form.dataNascita as string)
      if (isNaN(birthDate.getTime())) {
        errors.push('Data di nascita non valida')
      } else if (birthDate > new Date()) {
        errors.push(t.errors.birthDateFuture)
      }
    } catch {
      errors.push('Data di nascita non valida')
    }
  }
  
  // Validazione data check-in non nel passato
  if (form.dataCheckin) {
    try {
      const checkinDate = parseLocalDate(form.dataCheckin as string)
      if (isNaN(checkinDate.getTime())) {
        errors.push('Data di check-in non valida')
      } else {
        const today = new Date()
        // Normalizza entrambe le date a mezzanotte per confrontare solo giorno/mese/anno
        const checkinNormalized = new Date(checkinDate.getFullYear(), checkinDate.getMonth(), checkinDate.getDate())
        const todayNormalized = new Date(today.getFullYear(), today.getMonth(), today.getDate())
        if (checkinNormalized < todayNormalized) {
          errors.push(t.errors.checkinPast)
        }
      }
    } catch {
      errors.push('Data di check-in non valida')
    }
  }
  
  // Alloggio: serve a scegliere il codice stabilimento giusto
  if (typeof form.alloggio !== 'string' || !STABILIMENTI[form.alloggio]) {
    errors.push(t.errors.accommodationRequired)
  }

  // Codice di conferma Airbnb (serve ad abbinare l'ospite alla prenotazione)
  if (typeof form.codicePrenotazione !== 'string' || !BOOKING_CODE_RE.test(normalizeBookingCode(form.codicePrenotazione))) {
    errors.push(t.errors.bookingCodeInvalid)
  }

  // Un cittadino spagnolo usa DNI o passaporto; il DNI e il NIE hanno una lettera di controllo
  if (form.nazionalita === 'ES' && (form.tipoDocumento === 'carta_identita' || form.tipoDocumento === 'nie')) {
    errors.push(t.errors.selectDocumentType)
  }
  if (typeof form.numeroDocumento === 'string') {
    if (form.tipoDocumento === 'carta_identita_spagnola' && !isValidDni(form.numeroDocumento)) {
      errors.push(t.errors.documentNumberInvalid)
    }
    if (form.tipoDocumento === 'nie' && !isValidNie(form.numeroDocumento)) {
      errors.push(t.errors.documentNumberInvalid)
    }
  }

  // Residenza: il paese è obbligatorio. Per i residenti in Spagna NON si blocca se il CAP/comune
  // non tornano con i dati INE: l'ospite è stato avvisato dal modulo e il caso finisce nella colonna "Verifica".
  if (!form.paeseResidenza || typeof form.paeseResidenza !== 'string') {
    errors.push(t.errors.residenceRequired)
  }

  // Parentela: obbligatoria se ci sono minori nel gruppo o se chi compila è minorenne
  const compilatoreMinore = typeof form.dataNascita === 'string' && !isNaN(new Date(form.dataNascita).getTime())
    ? ageAt(form.dataNascita) < 18 : false
  if (form.presenzaMinorenni === true || compilatoreMinore) {
    if (!(PARENTESCO_CODES as readonly string[]).includes(String(form.parentesco))) {
      errors.push(t.errors.kinshipRequired)
    }
  }
  
  return { valid: errors.length === 0, errors }
}

// Funzione per scrivere su Google Sheets
// Codici stabilimento assegnati dal Ministero (SES.Hospedajes)
const STABILIMENTI: Record<string, { codice: string; nome: string }> = {
  chayofa: { codice: '0000090858', nome: 'B&B Chayofa' },
  adeje: { codice: '0000090859', nome: 'Casa Costa Adeje' },
}

// Testo per la colonna "Verifica": cosa chiedere all'ospite al check-in (vuoto se è tutto a posto)
function verificheDaFare(data: Record<string, unknown>): string {
  if (data.paeseResidenza !== 'ES') return ''
  const cap = String(data.cap || '').trim()
  const esito = checkEsAddress(cap, String(data.comuneIne || ''))
  if (esito === 'ok') return ''
  if (municipalitiesForPostalCode(cap).length === 0) {
    return `VERIFICARE indirizzo: CAP ${cap} non trovato nei dati INE (città scritta dall'ospite: ${data.citta || '-'})`
  }
  return `VERIFICARE indirizzo: CAP ${cap} non corrisponde al comune`
}

async function appendToGoogleSheet(data: Record<string, unknown>): Promise<{ success: boolean; error?: string }> {
  try {
    // Check if environment variables are set
    if (!process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL) {
      return { success: false, error: 'GOOGLE_SERVICE_ACCOUNT_EMAIL not configured' }
    }
    if (!process.env.GOOGLE_PRIVATE_KEY) {
      return { success: false, error: 'GOOGLE_PRIVATE_KEY not configured' }
    }
    if (!process.env.GOOGLE_SHEET_ID) {
      return { success: false, error: 'GOOGLE_SHEET_ID not configured' }
    }

    // Gestione robusta della chiave privata
    let privateKey = process.env.GOOGLE_PRIVATE_KEY
    
    // Se la chiave è base64 encoded, decodificala
    if (privateKey.startsWith('LS0tLS')) {
      privateKey = Buffer.from(privateKey, 'base64').toString('utf-8')
    }
    
    // Gestisce diversi formati di newline escape
    privateKey = privateKey
      .replace(/\\n/g, '\n')
      .replace(/\\r\\n/g, '\n')
      .replace(/\r\n/g, '\n')
    
    // Verifica che la chiave abbia il formato corretto
    if (!privateKey.includes('-----BEGIN PRIVATE KEY-----')) {
      return { success: false, error: 'Private key format invalid: missing header' }
    }

    const auth = new google.auth.GoogleAuth({
      credentials: {
        client_email: process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL,
        private_key: privateKey,
      },
      scopes: ['https://www.googleapis.com/auth/spreadsheets'],
    })

    const sheets = google.sheets({ version: 'v4', auth })
    
    // Ottieni i nomi delle nazioni in italiano e spagnolo
    const countryNames = getCountryNamesForSheet(data.nazionalita as string)
    
    // Prepara la riga di dati
    const documentTypeLabels: Record<string, string> = {
      'carta_identita': 'Carta d\'identità',
      'passaporto': 'Passaporto',
      'carta_identita_spagnola': 'Carta d\'identità spagnola',
      'nie': 'NIE (Numero Identità Straniero)',
    }
    
    const genderLabels: Record<string, string> = {
      'M': 'Maschio',
      'F': 'Femmina',
    }
    
    const dateLocale = 'it-IT'

    // Testo forzato: l'apice iniziale impedisce a Google Sheets di interpretare il valore
    // (un telefono "+34..." diventava #ERROR!, e CAP/documenti perdevano gli zeri iniziali)
    const txt = (v: unknown) => (v === undefined || v === null || v === '' ? '' : `'${String(v).trim()}`)

    // Residenza: i residenti in Spagna hanno già comune (codice INE) verificato contro il CAP
    const residenza = getCountryNamesForSheet(String(data.paeseResidenza))
    const esResidente = data.paeseResidenza === 'ES'
    const esVerificato = esResidente && checkEsAddress(String(data.cap || '').trim(), String(data.comuneIne || '')) === 'ok'
    const comuneIne = esVerificato ? String(data.comuneIne) : ''
    const citta = esVerificato ? municipalityName(comuneIne) : data.citta

    // Costruisci la riga con TUTTI i campi, lasciando vuoti quelli opzionali mancanti
    // Questo garantisce l'allineamento corretto delle colonne
    const row = [
      new Date().toLocaleString(dateLocale),                              // Colonna A: Data registrazione
      data.nome || '',                                                     // Colonna B: Nome
      data.cognome || '',                                                  // Colonna C: Cognome
      data.secondoCognome || '',                                           // Colonna D: Secondo Cognome (opzionale)
      countryNames.nameIt,                                                 // Colonna E: Nazionalità Italiano
      countryNames.nameEs,                                                 // Colonna F: Nazionalità Spagnolo
      data.dataNascita ? new Date(data.dataNascita as string).toLocaleDateString(dateLocale) : '', // Colonna G: Data Nascita
      data.email || '',                                                    // Colonna H: Email
      txt(data.telefono),                                                  // Colonna I: Telefono (testo)
      data.tipoDocumento ? documentTypeLabels[data.tipoDocumento as string] || data.tipoDocumento : '', // Colonna J: Tipo Documento
      txt(data.numeroDocumento),                                           // Colonna K: Numero Documento (testo)
      txt(data.numeroSupporto),                                            // Colonna L: Numero Supporto (opzionale, per carta spagnola/NIE)
      data.sesso ? genderLabels[data.sesso as string] || data.sesso : '',  // Colonna M: Sesso
      data.via || '',                                                      // Colonna N: Indirizzo
      citta || '',                                                         // Colonna O: Città
      txt(data.cap),                                                       // Colonna P: CAP (testo)
      data.dataCheckin ? new Date(data.dataCheckin as string).toLocaleDateString(dateLocale) : '', // Colonna Q: Data Check-in
      data.presenzaMinorenni ? 'Sì' : 'No',                                // Colonna R: Minori presenti
      data.relazioniFamigliari || '',                                      // Colonna S: Relazioni famigliari (opzionale, ora solo note)
      '', '', '', '',                                                      // Colonne T-W: NON toccare (usate dallo script di stampa)
      txt(normalizeBookingCode(String(data.codicePrenotazione))),          // Colonna X: Codice prenotazione
      residenza.nameIt,                                                    // Colonna Y: Paese di residenza
      txt(comuneIne),                                                      // Colonna Z: Codice comune INE (solo residenti in Spagna)
      data.parentesco || '',                                               // Colonna AA: Parentela (codice Ministero)
      '', '',                                                              // Colonne AB-AC: le scrive l'agente (data prenotazione, check-out)
      txt(STABILIMENTI[String(data.alloggio)]?.codice),                    // Colonna AD: Codice stabilimento (dalla scelta dell'ospite)
      verificheDaFare(data),                                               // Colonna AE: Verifica (cosa chiedere all'ospite al check-in)
      STABILIMENTI[String(data.alloggio)]?.nome || '',                     // Colonna AF: Alloggio (nome leggibile)
    ]

    // 1) Le colonne A-S si scrivono esattamente come prima (stessa chiamata che funzionava già):
    //    così la riga finisce dove è sempre finita.
    const risposta = await sheets.spreadsheets.values.append({
      spreadsheetId: process.env.GOOGLE_SHEET_ID,
      range: 'A:S',
      valueInputOption: 'USER_ENTERED',
      insertDataOption: 'INSERT_ROWS', // Assicura che i dati siano inseriti come nuove righe
      requestBody: {
        values: [row.slice(0, 19)],
      },
    })

    // Si dà "ok" all'ospite solo se Google conferma di aver scritto una riga, e si ricava quale
    const aggiornamenti = risposta.data.updates
    const posizione = /^(.*)!A(\d+):/.exec(aggiornamenti?.updatedRange || '')
    if (!posizione || aggiornamenti?.updatedRows !== 1) {
      return { success: false, error: `Scrittura non confermata da Google (${aggiornamenti?.updatedRange ?? 'nessun intervallo'})` }
    }
    const nomeFoglio = posizione[1]
    const numeroRiga = posizione[2]

    // 2) Le colonne nuove (X-AE) si scrivono sulla STESSA riga, in modo esplicito.
    const extra = row.slice(23) // X..AF (9 valori)
    const scriviExtra = () => sheets.spreadsheets.values.update({
      spreadsheetId: process.env.GOOGLE_SHEET_ID,
      range: `${nomeFoglio}!X${numeroRiga}:AF${numeroRiga}`,
      valueInputOption: 'USER_ENTERED',
      requestBody: { values: [extra] },
    })
    try {
      try {
        await scriviExtra()
      } catch (e) {
        // Se il foglio ha meno di 31 colonne lo si allarga e si riprova
        if (!(e instanceof Error) || !/grid limits/i.test(e.message)) throw e
        const titolo = nomeFoglio.replace(/^'|'$/g, '').replace(/''/g, "'")
        const meta = await sheets.spreadsheets.get({ spreadsheetId: process.env.GOOGLE_SHEET_ID, fields: 'sheets.properties' })
        const foglio = meta.data.sheets?.find(f => f.properties?.title === titolo)
        const colonne = foglio?.properties?.gridProperties?.columnCount ?? 0
        if (foglio?.properties?.sheetId === undefined || foglio.properties.sheetId === null) throw e
        await sheets.spreadsheets.batchUpdate({
          spreadsheetId: process.env.GOOGLE_SHEET_ID,
          requestBody: { requests: [{ appendDimension: { sheetId: foglio.properties.sheetId, dimension: 'COLUMNS', length: Math.max(32 - colonne, 1) } }] },
        })
        await scriviExtra()
      }
    } catch (e) {
      // I dati principali sono già salvati: l'ospite non deve ripetere il modulo
      console.error(`Registrazione salvata alla riga ${numeroRiga}, ma colonne X-AF non scritte:`, e instanceof Error ? e.message : e)
    }

    console.log(`Registrazione ospite scritta alla riga ${numeroRiga}`)
    return { success: true }
  } catch (error: unknown) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error'
    console.error('Error writing to Google Sheets:', errorMessage)
    return { success: false, error: errorMessage }
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json()
    const language: Language = body.language || 'it'
    const t = translations[language]
    
    // Validazione server-side
    const validation = validateFormData(body, t)
    if (!validation.valid) {
      return NextResponse.json(
        { error: t.errorTitle, details: validation.errors },
        { status: 400 }
      )
    }
    
    // Scrivi su Google Sheets
    const sheetResult = await appendToGoogleSheet(body)

    // Log minimo: nessun dato personale dell'ospite
    console.log(`Registrazione ospite: Google Sheets ${sheetResult.success ? 'OK' : 'FALLITO'}${sheetResult.success ? '' : ` (${sheetResult.error})`}`)

    // Return error if Google Sheets failed
    if (!sheetResult.success) {
      return NextResponse.json(
        { error: 'Errore nel salvataggio su Google Sheets', details: sheetResult.error },
        { status: 500 }
      )
    }
    
    return NextResponse.json({
      success: true,
      message: t.successTitle,
    })
    
  } catch (error) {
    console.error('Error saving registration:', error)
    const errorMessage = error instanceof Error ? error.message : 'Unknown error'
    return NextResponse.json(
      { error: 'Errore durante il salvataggio', details: errorMessage },
      { status: 500 }
    )
  }
}
