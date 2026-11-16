/** Export CSV des tableaux extraits : fonctions pures, sans DOM ni réseau. */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { csvDownload, csvEscape, csvFileName, tableToCsv, tablesToCsv } from '../src/lib/tableCsv';

describe('export CSV des tableaux', () => {
  it('échappe guillemets, virgules et retours à la ligne (RFC 4180)', () => {
    assert.equal(csvEscape('simple'), 'simple');
    assert.equal(csvEscape('a,b'), '"a,b"');
    assert.equal(csvEscape('il a dit "oui"'), '"il a dit ""oui"""');
    assert.equal(csvEscape('deux\nlignes'), '"deux\nlignes"');
    assert.equal(csvEscape('  espaces  '), '"  espaces  "');
    assert.equal(csvEscape(null), '');
    assert.equal(csvEscape(42), '42');
  });

  it('sérialise un tableau avec ses en-têtes en CRLF', () => {
    const csv = tableToCsv({ headers: ['Offre', 'Prix'], rows: [['Simple', '9 €'], ['Duo', '19 €']] });
    assert.equal(csv, 'Offre,Prix\r\nSimple,9 €\r\nDuo,19 €');
    assert.equal(tableToCsv({ headers: [], rows: [['a', 'b']] }), 'a,b');
    assert.equal(tableToCsv({ headers: [], rows: [] }), '');
  });

  it('concatène plusieurs tableaux et prépare le téléchargement avec BOM', () => {
    const csv = tablesToCsv([
      { headers: ['A'], rows: [['1']] },
      { headers: ['B'], rows: [['2']] },
    ]);
    assert.equal(csv, 'A\r\n1\r\n\r\nB\r\n2');
    assert.equal(csvDownload([{ headers: ['A'], rows: [['é']] }]).startsWith('\ufeff'), true);
  });

  it('nomme les fichiers de façon sûre et stable', () => {
    assert.equal(csvFileName({ headers: [], rows: [] }, 0), 'tableau-1.csv');
    assert.equal(csvFileName({ caption: 'Tarifs publics 2026', headers: [], rows: [] }, 2), 'tableau-3-tarifs-publics-2026.csv');
    assert.equal(csvFileName({ caption: '../../etc/passwd', headers: [], rows: [] }, 0), 'tableau-1-etc-passwd.csv');
  });
});
