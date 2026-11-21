import { isPhotoDataUrl } from './photo';
import { FICTION_BANNER, NOT_FOUND, REAL_PERSON_BANNER, STAT_LABELS, type WildCardProfile } from './types';

export function exportablePortraitUrl(profile: WildCardProfile): string | null {
  const url = profile.physical.portraitUrl;
  if (isPhotoDataUrl(url)) return url;
  if (url && /^https?:\/\//i.test(url)) return url;
  return null;
}

function slug(name: string): string {
  return (name || 'dossier')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .toLowerCase()
    .slice(0, 60) || 'dossier';
}

function downloadBlob(filename: string, blob: Blob): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export function profileToMarkdown(p: WildCardProfile): string {
  const lines: string[] = [
    `# ${p.identity.fullName.value}`,
    p.isFiction ? FICTION_BANNER : REAL_PERSON_BANNER,
    '',
    `Mode : ${p.mode}`,
    `Occupation : ${p.identity.occupation.value}`,
    `Nationalité : ${p.identity.nationality.value}`,
    `Naissance : ${p.identity.dateOfBirth.value}`,
    '',
    '## Synthèse',
    p.synthesis || NOT_FOUND,
    '',
    '## Biographie',
    p.background.biography.value,
    '',
    '## Personnalité',
    `- Traits : ${p.personality.dominantTraits.join(', ') || NOT_FOUND}`,
    `- Forces : ${p.personality.strengths.join(', ') || NOT_FOUND}`,
    `- Faiblesses : ${p.personality.weaknesses.join(', ') || NOT_FOUND}`,
    '',
    '## Historique judiciaire',
    p.legalDisclaimer,
    ...p.legal.map((l) => `- [${l.kind}] ${l.summary} (${l.jurisdiction}, ${l.decisionDate})`),
    '',
    '## Sources',
    ...p.sources.map((s) => `- ${s.title} — ${s.publisher} — ${s.url}`),
  ];
  if (p.missingFields.length) {
    lines.push('', '## Champs non trouvés', ...p.missingFields.map((f) => `- ${f}`));
  }
  return lines.join('\n');
}

export async function exportProfilePng(node: HTMLElement, name: string): Promise<void> {
  const { default: html2canvas } = await import('html2canvas');
  const canvas = await html2canvas(node, {
    backgroundColor: '#070b16',
    scale: 2,
    useCORS: true,
    logging: false,
  });
  await new Promise<void>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) {
        reject(new Error('Export PNG impossible.'));
        return;
      }
      downloadBlob(`wildcard-${slug(name)}.png`, blob);
      resolve();
    }, 'image/png');
  });
}

export async function exportCardPng(dataUrl: string, name: string): Promise<void> {
  const res = await fetch(dataUrl);
  const blob = await res.blob();
  downloadBlob(`wildcard-carte-${slug(name)}.png`, blob);
}

export async function exportProfilePdf(profile: WildCardProfile, cardDataUrl?: string | null): Promise<void> {
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth();
  const margin = 14;
  let y = 16;

  const write = (text: string, opts?: { size?: number; color?: [number, number, number]; bold?: boolean }) => {
    doc.setFont('helvetica', opts?.bold ? 'bold' : 'normal');
    doc.setFontSize(opts?.size ?? 10);
    if (opts?.color) doc.setTextColor(...opts.color);
    else doc.setTextColor(20, 24, 40);
    const lines = doc.splitTextToSize(text, pageW - margin * 2) as string[];
    for (const line of lines) {
      if (y > 280) {
        doc.addPage();
        y = 16;
      }
      doc.text(line, margin, y);
      y += (opts?.size ?? 10) * 0.45 + 2;
    }
  };

  doc.setFillColor(7, 11, 22);
  doc.rect(0, 0, pageW, 28, 'F');
  doc.setTextColor(120, 220, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text('WILD CARD 3D — DOSSIER', margin, 12);
  doc.setFontSize(10);
  doc.setTextColor(200, 210, 230);
  doc.text(profile.identity.fullName.value, margin, 20);
  y = 36;

  const portrait = exportablePortraitUrl(profile);
  if (portrait) {
    try {
      const fmt = portrait.startsWith('data:image/jpeg') ? 'JPEG' : portrait.startsWith('data:image/webp') ? 'WEBP' : 'PNG';
      doc.addImage(portrait, fmt, pageW - margin - 32, 32, 28, 36);
    } catch {
      /* portrait non intégrable : le dossier texte reste complet */
    }
  }

  write(profile.isFiction ? FICTION_BANNER : REAL_PERSON_BANNER, { size: 9, color: [90, 70, 140] });
  y += 2;
  write(`Mode : ${profile.mode}    Occupation : ${profile.identity.occupation.value}`, { size: 10, bold: true });
  write(`Naissance : ${profile.identity.dateOfBirth.value}    Nationalité : ${profile.identity.nationality.value}`);
  y += 2;
  write('Synthèse', { size: 12, bold: true, color: [20, 80, 140] });
  write(profile.synthesis || NOT_FOUND);
  y += 2;
  write('Biographie', { size: 12, bold: true, color: [20, 80, 140] });
  write(profile.background.biography.value);
  y += 2;
  write('Personnalité', { size: 12, bold: true, color: [20, 80, 140] });
  write(`Traits : ${profile.personality.dominantTraits.join(', ') || NOT_FOUND}`);
  write(`Forces : ${profile.personality.strengths.join(', ') || NOT_FOUND}`);
  write(`Faiblesses : ${profile.personality.weaknesses.join(', ') || NOT_FOUND}`);
  y += 2;
  write('Indicateurs (avec preuve uniquement)', { size: 12, bold: true, color: [20, 80, 140] });
  for (const s of profile.statistics) {
    write(`${STAT_LABELS[s.key]} : ${s.score === null ? NOT_FOUND : `${s.score}/100`} — ${s.evidence}`);
  }
  y += 2;
  write('Historique judiciaire', { size: 12, bold: true, color: [20, 80, 140] });
  write(profile.legalDisclaimer, { size: 9 });
  for (const l of profile.legal) {
    write(`[${l.kind}] ${l.summary} — ${l.jurisdiction} — ${l.decisionDate}`);
  }
  y += 2;
  write('Sources', { size: 12, bold: true, color: [20, 80, 140] });
  if (!profile.sources.length) write(NOT_FOUND);
  for (const s of profile.sources) {
    write(`${s.title} (${s.publisher}) ${s.url}`, { size: 8 });
  }
  if (profile.missingFields.length) {
    y += 2;
    write('Champs non trouvés dans les sources', { size: 12, bold: true, color: [20, 80, 140] });
    write(profile.missingFields.join(', '));
  }

  if (cardDataUrl) {
    doc.addPage();
    y = 16;
    write('Carte 3D', { size: 12, bold: true, color: [20, 80, 140] });
    try {
      doc.addImage(cardDataUrl, 'PNG', margin, y, pageW - margin * 2, ((pageW - margin * 2) * 9) / 16);
    } catch {
      write('La carte n’a pas pu être intégrée au PDF.');
    }
  }

  doc.save(`wildcard-${slug(profile.identity.fullName.value)}.pdf`);
}
