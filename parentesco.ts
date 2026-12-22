// Codici di parentela del Ministero (Instrucciones alta masiva v1.2.0, tabella 8.3).
// Il valore indicato è la relazione di CHI COMPILA rispetto all'altra persona
// (un minore indica il legame con l'adulto; un adulto il legame con i minori).
import type { Language } from '@/lib/translations'

export const PARENTESCO_CODES = ['PM', 'HJ', 'CY', 'HR', 'AB', 'NI', 'TI', 'SB', 'TU', 'CD', 'SG', 'YN', 'BA', 'BN', 'OT'] as const
export type ParentescoCode = (typeof PARENTESCO_CODES)[number]

export const parentescoLabels: Record<Language, Record<ParentescoCode, string>> = {
  it: { PM: 'Padre / madre', HJ: 'Figlio / figlia', CY: 'Coniuge / partner', HR: 'Fratello / sorella', AB: 'Nonno / nonna', NI: 'Nipote (di nonni)', TI: 'Zio / zia', SB: 'Nipote (di zii)', TU: 'Tutore / tutrice', CD: 'Cognato / cognata', SG: 'Suocero / suocera', YN: 'Genero / nuora', BA: 'Bisnonno / bisnonna', BN: 'Pronipote', OT: 'Altro' },
  en: { PM: 'Father / mother', HJ: 'Son / daughter', CY: 'Spouse / partner', HR: 'Brother / sister', AB: 'Grandfather / grandmother', NI: 'Grandchild', TI: 'Uncle / aunt', SB: 'Nephew / niece', TU: 'Legal guardian', CD: 'Brother-in-law / sister-in-law', SG: 'Father-in-law / mother-in-law', YN: 'Son-in-law / daughter-in-law', BA: 'Great-grandparent', BN: 'Great-grandchild', OT: 'Other' },
  es: { PM: 'Padre / madre', HJ: 'Hijo / hija', CY: 'Cónyuge / pareja', HR: 'Hermano / hermana', AB: 'Abuelo / abuela', NI: 'Nieto / nieta', TI: 'Tío / tía', SB: 'Sobrino / sobrina', TU: 'Tutor / tutora', CD: 'Cuñado / cuñada', SG: 'Suegro / suegra', YN: 'Yerno / nuera', BA: 'Bisabuelo / bisabuela', BN: 'Bisnieto / bisnieta', OT: 'Otro' },
  fr: { PM: 'Père / mère', HJ: 'Fils / fille', CY: 'Conjoint / partenaire', HR: 'Frère / sœur', AB: 'Grand-père / grand-mère', NI: 'Petit-enfant', TI: 'Oncle / tante', SB: 'Neveu / nièce', TU: 'Tuteur / tutrice', CD: 'Beau-frère / belle-sœur', SG: 'Beau-père / belle-mère', YN: 'Gendre / belle-fille', BA: 'Arrière-grand-parent', BN: 'Arrière-petit-enfant', OT: 'Autre' },
  de: { PM: 'Vater / Mutter', HJ: 'Sohn / Tochter', CY: 'Ehepartner / Partner', HR: 'Bruder / Schwester', AB: 'Großvater / Großmutter', NI: 'Enkelkind', TI: 'Onkel / Tante', SB: 'Neffe / Nichte', TU: 'Vormund', CD: 'Schwager / Schwägerin', SG: 'Schwiegervater / Schwiegermutter', YN: 'Schwiegersohn / Schwiegertochter', BA: 'Urgroßelternteil', BN: 'Urenkel', OT: 'Sonstiges' },
  ru: { PM: 'Отец / мать', HJ: 'Сын / дочь', CY: 'Супруг(а) / партнёр', HR: 'Брат / сестра', AB: 'Дедушка / бабушка', NI: 'Внук / внучка', TI: 'Дядя / тётя', SB: 'Племянник / племянница', TU: 'Опекун', CD: 'Шурин, деверь, зять / невестка, свояченица', SG: 'Тесть / свекровь, свёкор, тёща', YN: 'Зять / невестка', BA: 'Прадедушка / прабабушка', BN: 'Правнук / правнучка', OT: 'Другое' },
}
