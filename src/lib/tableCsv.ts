/**
 * Export CSV des tableaux extraits par le navigateur interne.
 *
 * Fonctions pures : aucun DOM, aucun réseau. Le CSV suit la RFC 4180 (guillemets doublés,
 * champs multi-lignes encadrés) et commence par un BOM UTF-8 pour qu'Excel affiche
 * correctement les accents.
 */

export interface CsvTable {
  caption?: string;
  headers: string[];
  rows: string[][];
}

/** Échappe une cellule : guillemets si nécessaire, guillemets internes doublés. */
export function csvEscape(value: unknown): string {
  const text = value === null || value === undefined ? '' : String(value);
  const needsQuotes = /[",\n\r;]/.test(text) || text !== text.trim();
  return needsQuotes ? `"${text.replace(/"/g, '""')}"` : text;
}

/** Un tableau → CSV (en-têtes, puis lignes). */
export function tableToCsv(table: CsvTable): string {
  const lines: string[] = [];
  if (table.headers.length > 0) lines.push(table.headers.map(csvEscape).join(','));
  for (const row of table.rows) lines.push(row.map(csvEscape).join(','));
  return lines.join('\r\n');
}

/** Plusieurs tableaux → un seul CSV (séparés par une ligne vide). */
export function tablesToCsv(tables: CsvTable[]): string {
  return tables.map((table) => tableToCsv(table)).filter(Boolean).join('\r\n\r\n');
}

/** Contenu prêt pour un téléchargement (BOM UTF-8 inclus). */
export function csvDownload(tables: CsvTable[]): string {
  return `\ufeff${tablesToCsv(tables)}`;
}

/** Nom de fichier sûr, dérivé de la légende du tableau. */
export function csvFileName(table: CsvTable, index: number): string {
  const slug = String(table.caption || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return `tableau-${index + 1}${slug ? `-${slug}` : ''}.csv`;
}
