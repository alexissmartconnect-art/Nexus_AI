import { buildVoiceoverScript, formatAnalysisDateFr, groupControversies } from './analytics';
import { IA_EVAL_LABEL, NOT_FOUND, type WildCardProfile } from './types';

export const INFOGRAPHIC_SIZE = { width: 1200, height: 1600 } as const;
export const KEYFRAME_SIZE = {
  '9:16': { width: 720, height: 1280 },
  '16:9': { width: 1280, height: 720 },
} as const;

export const INFOGRAPHIC_TITLE = 'FICHE BIOMÉTRIQUE ET ANALYTIQUE';

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function truncate(str: string, maxLen: number): string {
  const s = (str || '').trim();
  if (!s) return NOT_FOUND;
  return s.length > maxLen ? `${s.slice(0, maxLen - 1)}…` : s;
}

function wrapText(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, maxWidth: number, lineHeight: number, maxY?: number): void {
  const words = (text || '').split(/\s+/);
  let line = '';
  let cy = y;
  for (let n = 0; n < words.length; n++) {
    const test = line ? `${line} ${words[n]}` : words[n];
    if (ctx.measureText(test).width > maxWidth && line) {
      ctx.fillText(line, x, cy);
      line = words[n];
      cy += lineHeight;
      if (maxY && cy > maxY) {
        ctx.fillText('…', x, cy);
        return;
      }
    } else line = test;
  }
  if (line) ctx.fillText(line, x, cy);
}

function grid(ctx: CanvasRenderingContext2D, w: number, h: number, step = 40): void {
  ctx.strokeStyle = 'rgba(6, 182, 212, 0.08)';
  ctx.lineWidth = 1;
  for (let x = 0; x < w; x += step) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, h);
    ctx.stroke();
  }
  for (let y = 0; y < h; y += step) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
  }
}

function drawGauge(ctx: CanvasRenderingContext2D, name: string, score: number | null, x: number, y: number, width: number): void {
  ctx.fillStyle = '#f1f5f9';
  ctx.font = '13px sans-serif';
  ctx.fillText(truncate(name, 42), x, y);
  ctx.fillStyle = '#22d3ee';
  ctx.font = 'bold 13px monospace';
  ctx.fillText(score == null ? 'n/d' : `${score}/100`, x + width - 58, y);
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(x, y + 8, width, 10);
  const fill = score == null ? 0 : Math.max(0, (score / 100) * width);
  if (fill > 0) {
    const grad = ctx.createLinearGradient(x, 0, x + fill, 0);
    grad.addColorStop(0, '#0284c7');
    grad.addColorStop(1, '#22d3ee');
    ctx.fillStyle = grad;
    ctx.fillRect(x, y + 8, fill, 10);
  }
}

async function drawPortrait(ctx: CanvasRenderingContext2D, profile: WildCardProfile, x: number, y: number, size: number): Promise<void> {
  const url = profile.physical.portraitUrl;
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(x, y, size, size);
  ctx.strokeStyle = '#22d3ee';
  ctx.lineWidth = 2;
  ctx.strokeRect(x, y, size, size);
  if (url && url !== 'local' && (url.startsWith('data:image/') || /^https?:\/\//i.test(url))) {
    const img = await loadImage(url);
    if (img) {
      ctx.drawImage(img, x, y, size, size);
      ctx.strokeStyle = '#22d3ee';
      ctx.strokeRect(x, y, size, size);
      return;
    }
  }
  ctx.fillStyle = '#38bdf8';
  ctx.font = 'bold 13px monospace';
  ctx.fillText('PORTRAIT', x + 16, y + size / 2);
}

export function infographicSummary(profile: WildCardProfile): {
  title: string;
  name: string;
  analysisDate: string;
  clearance: string;
  code: string;
  skills: Array<{ name: string; score: number | null }>;
} {
  return {
    title: INFOGRAPHIC_TITLE,
    name: profile.identity.fullName.value,
    analysisDate: profile.analysisDate,
    clearance: profile.securityClearance,
    code: profile.classificationCode,
    skills: [
      profile.competencies.skill1,
      profile.competencies.skill2,
      profile.competencies.influenceNetwork,
      profile.competencies.crisisResilience,
    ].map((s) => ({ name: s.name, score: s.score })),
  };
}

export async function generateDossierInfographic(profile: WildCardProfile): Promise<string> {
  const canvas = document.createElement('canvas');
  canvas.width = INFOGRAPHIC_SIZE.width;
  canvas.height = INFOGRAPHIC_SIZE.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Export infographie impossible.');

  const bg = ctx.createLinearGradient(0, 0, 0, 1600);
  bg.addColorStop(0, '#0a0d14');
  bg.addColorStop(1, '#05070a');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 1200, 1600);
  grid(ctx, 1200, 1600, 40);

  ctx.strokeStyle = '#0891b2';
  ctx.lineWidth = 3;
  ctx.strokeRect(30, 30, 1140, 1540);
  ctx.strokeStyle = 'rgba(6, 182, 212, 0.3)';
  ctx.lineWidth = 1;
  ctx.strokeRect(38, 38, 1124, 1524);

  ctx.fillStyle = '#0f172a';
  ctx.fillRect(38, 38, 1124, 90);
  ctx.fillStyle = '#22d3ee';
  ctx.font = 'bold 16px monospace';
  ctx.fillText(`${INFOGRAPHIC_TITLE}  //  WILD CARD 3D`, 60, 72);
  ctx.fillStyle = '#94a3b8';
  ctx.font = '12px monospace';
  ctx.fillText(`CLASSIFICATION (décorative) : ${truncate(profile.securityClearance, 64)}  [${profile.classificationCode}]`, 60, 100);
  ctx.fillStyle = '#f59e0b';
  ctx.fillText(`DATE D’ANALYSE : ${formatAnalysisDateFr(profile.analysisDate) || profile.analysisDate}`, 800, 100);

  ctx.fillStyle = '#1e293b';
  ctx.fillRect(60, 155, 1080, 240);
  ctx.strokeStyle = '#334155';
  ctx.strokeRect(60, 155, 1080, 240);
  await drawPortrait(ctx, profile, 80, 175, 200);

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 26px sans-serif';
  ctx.fillText(truncate(profile.identity.fullName.value, 42), 310, 200);
  ctx.fillStyle = '#38bdf8';
  ctx.font = '16px sans-serif';
  ctx.fillText(truncate(profile.identity.occupation.value, 62), 310, 230);
  ctx.fillStyle = '#cbd5e1';
  ctx.font = '14px sans-serif';
  ctx.fillText(`• Naissance / Âge : ${profile.identity.dateOfBirth.value}  ·  ${profile.identity.age.value}`, 310, 265);
  ctx.fillText(`• Nationalité : ${profile.identity.nationality.value}`, 310, 290);
  ctx.fillText(`• Mensurations : Taille ${profile.physical.height.value}  |  Poids ${profile.physical.weight.value}`, 310, 315);
  ctx.fillText(`• Posture : ${profile.physical.posture.value}`, 310, 340);

  ctx.fillStyle = '#0f172a';
  ctx.fillRect(60, 420, 1080, 110);
  ctx.strokeStyle = '#334155';
  ctx.strokeRect(60, 420, 1080, 110);
  ctx.fillStyle = '#f59e0b';
  ctx.font = 'bold 15px monospace';
  ctx.fillText(`2. PROFIL PSYCHOLOGIQUE  ·  ${IA_EVAL_LABEL}`, 80, 450);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 15px sans-serif';
  ctx.fillText(`Archétype : ${truncate(profile.psychology.archetype.value || NOT_FOUND, 48)}`, 80, 480);
  ctx.fillStyle = '#fbbf24';
  ctx.fillText(`Philosophie : ${truncate(profile.psychology.philosophy.value || NOT_FOUND, 40)}`, 580, 480);
  ctx.fillStyle = '#94a3b8';
  ctx.font = 'italic 13px sans-serif';
  const trans = profile.psychology.philosophyTranslation.value || profile.psychology.archetype.justification || NOT_FOUND;
  ctx.fillText(`Traduction simple : « ${truncate(trans, 110)} »`, 80, 508);

  const colY = 555;
  ctx.fillStyle = '#0e1726';
  ctx.fillRect(60, colY, 525, 310);
  ctx.strokeStyle = '#1e293b';
  ctx.strokeRect(60, colY, 525, 310);
  ctx.fillStyle = '#22d3ee';
  ctx.font = 'bold 15px monospace';
  ctx.fillText(`3. RADAR DE COMPÉTENCES  ·  ${IA_EVAL_LABEL}`, 80, colY + 30);
  drawGauge(ctx, profile.competencies.skill1.name, profile.competencies.skill1.score, 80, colY + 60, 480);
  drawGauge(ctx, profile.competencies.skill2.name, profile.competencies.skill2.score, 80, colY + 120, 480);
  drawGauge(ctx, profile.competencies.influenceNetwork.name, profile.competencies.influenceNetwork.score, 80, colY + 180, 480);
  drawGauge(ctx, profile.competencies.crisisResilience.name, profile.competencies.crisisResilience.score, 80, colY + 240, 480);

  ctx.fillStyle = '#0e1726';
  ctx.fillRect(615, colY, 525, 310);
  ctx.strokeStyle = '#1e293b';
  ctx.strokeRect(615, colY, 525, 310);
  ctx.fillStyle = '#10b981';
  ctx.font = 'bold 15px monospace';
  ctx.fillText('4. FORCES & FAIBLESSES', 635, colY + 30);
  ctx.fillStyle = '#34d399';
  ctx.font = 'bold 13px sans-serif';
  ctx.fillText('Points forts :', 635, colY + 60);
  ctx.fillStyle = '#e2e8f0';
  ctx.font = '12px sans-serif';
  (profile.personality.strengths.slice(0, 3).length ? profile.personality.strengths : [NOT_FOUND]).slice(0, 3).forEach((s, i) => {
    ctx.fillText(`✓ ${truncate(s, 58)}`, 635, colY + 80 + i * 22);
  });
  ctx.fillStyle = '#f87171';
  ctx.font = 'bold 13px sans-serif';
  ctx.fillText('Faiblesses :', 635, colY + 160);
  ctx.fillStyle = '#e2e8f0';
  ctx.font = '12px sans-serif';
  (profile.personality.weaknesses.slice(0, 3).length ? profile.personality.weaknesses : [NOT_FOUND]).slice(0, 3).forEach((w, i) => {
    ctx.fillText(`✕ ${truncate(w, 58)}`, 635, colY + 180 + i * 22);
  });
  ctx.fillStyle = '#38bdf8';
  ctx.font = 'bold 13px sans-serif';
  ctx.fillText('Accomplissement :', 635, colY + 258);
  ctx.fillStyle = '#cbd5e1';
  ctx.font = '12px sans-serif';
  ctx.fillText(`• ${truncate(profile.background.achievements.value, 60)}`, 635, colY + 280);

  const controY = 890;
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(60, controY, 1080, 360);
  ctx.strokeStyle = '#334155';
  ctx.strokeRect(60, controY, 1080, 360);
  ctx.fillStyle = '#ef4444';
  ctx.font = 'bold 15px monospace';
  ctx.fillText('5. CONTROVERSES  ·  UNIQUEMENT DES FAITS SOURCÉS', 80, controY + 35);
  const groups = groupControversies(profile.legal);
  const boxes: Array<{ title: string; color: string; fill: string; lines: string }> = [
    { title: '[PROUVÉ / CONDAMNÉ]', color: '#dc2626', fill: 'rgba(239, 68, 68, 0.08)', lines: groups.proven.map((l) => l.summary).join('\n\n') || (groups.noneFound ? 'Aucun fait avéré dans les sources.' : 'Aucun élément dans cette colonne.') },
    { title: '[AFFAIRES EN COURS]', color: '#d97706', fill: 'rgba(245, 158, 11, 0.08)', lines: groups.ongoing.map((l) => l.summary).join('\n\n') || (groups.noneFound ? 'Aucune procédure connue dans les sources.' : 'Aucun élément dans cette colonne.') },
    { title: '[SOUPÇONS NON PROUVÉS]', color: '#64748b', fill: 'rgba(148, 163, 184, 0.08)', lines: groups.unproven.map((l) => l.summary).join('\n\n') || (groups.noneFound ? 'Aucun soupçon sourcé.' : 'Aucun élément dans cette colonne.') },
  ];
  boxes.forEach((b, i) => {
    const x = 80 + i * 355;
    const y = controY + 55;
    ctx.fillStyle = b.fill;
    ctx.fillRect(x, y, 330, 280);
    ctx.strokeStyle = b.color;
    ctx.strokeRect(x, y, 330, 280);
    ctx.fillStyle = b.color;
    ctx.font = 'bold 13px monospace';
    ctx.fillText(b.title, x + 15, y + 28);
    ctx.fillStyle = '#cbd5e1';
    ctx.font = '11px sans-serif';
    wrapText(ctx, b.lines, x + 15, y + 55, 300, 16, y + 260);
  });

  const script = profile.voiceover?.text ? profile.voiceover : buildVoiceoverScript(profile);
  const scriptY = 1275;
  ctx.fillStyle = '#061320';
  ctx.fillRect(60, scriptY, 1080, 245);
  ctx.strokeStyle = '#0284c7';
  ctx.strokeRect(60, scriptY, 1080, 245);
  ctx.fillStyle = '#38bdf8';
  ctx.font = 'bold 15px monospace';
  ctx.fillText(`6. SCRIPT VOIX OFF  (${script.totalWords} mots  ·  ${script.estimatedSeconds} s)`, 80, scriptY + 35);
  ctx.fillStyle = '#e0f2fe';
  ctx.font = 'italic 13px serif';
  wrapText(ctx, `« ${script.text} »`, 80, scriptY + 68, 1040, 20, scriptY + 220);

  ctx.fillStyle = '#0891b2';
  ctx.font = '11px monospace';
  ctx.fillText('DOCUMENT ÉTABLI AVEC OBJECTIVITÉ  //  WILD CARD 3D · NEXUS', 80, 1545);
  ctx.fillText('Une accusation n’est pas une condamnation.', 820, 1545);

  return canvas.toDataURL('image/png');
}

function drawGlassCard(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, title: string, lines: string[], color: string): void {
  ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.5;
  ctx.strokeRect(x, y, w, h);
  ctx.fillStyle = color;
  ctx.font = 'bold 11px monospace';
  ctx.fillText(title, x + 10, y + 20);
  ctx.fillStyle = '#cbd5e1';
  ctx.font = '10px sans-serif';
  lines.forEach((line, i) => ctx.fillText(truncate(line, 46), x + 10, y + 42 + i * 20));
}

export async function generatePresentationKeyframe(profile: WildCardProfile, format: '9:16' | '16:9'): Promise<string> {
  const { width, height } = KEYFRAME_SIZE[format];
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Export keyframe impossible.');

  const grad = ctx.createLinearGradient(0, 0, 0, height);
  grad.addColorStop(0, '#070a12');
  grad.addColorStop(1, '#020408');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);
  grid(ctx, width, height, 32);

  ctx.fillStyle = '#0f172a';
  ctx.fillRect(20, 20, width - 40, 50);
  ctx.strokeStyle = '#0284c7';
  ctx.lineWidth = 2;
  ctx.strokeRect(20, 20, width - 40, 50);
  ctx.fillStyle = '#38bdf8';
  ctx.font = 'bold 14px monospace';
  ctx.fillText('FICHE D’IDENTITÉ VIRTUELLE  //  WILD CARD 3D', 35, 42);
  ctx.fillStyle = '#f59e0b';
  ctx.font = '11px monospace';
  ctx.fillText(`CIBLE : ${profile.identity.fullName.value.toUpperCase()}`, 35, 60);

  const avatarSize = format === '9:16' ? 160 : 180;
  const avatarX = (width - avatarSize) / 2;
  const avatarY = format === '9:16' ? 90 : 85;
  await drawPortrait(ctx, profile, avatarX, avatarY, avatarSize);

  const c = profile.competencies;
  const groups = groupControversies(profile.legal);
  const status = groups.proven[0]?.summary || groups.ongoing[0]?.summary || groups.unproven[0]?.summary || 'Aucun élément judiciaire sourcé.';
  const cards = [
    { title: '1. IDENTITÉ & BIOMÉTRIE', color: '#38bdf8', lines: [profile.identity.fullName.value, `Rôle : ${profile.identity.occupation.value}`, `Taille : ${profile.physical.height.value} | Poids : ${profile.physical.weight.value}`] },
    { title: `2. PROFIL PSYCHOLOGIQUE · ${IA_EVAL_LABEL}`, color: '#a855f7', lines: [`Archétype : ${profile.psychology.archetype.value || NOT_FOUND}`, `Philosophie : ${profile.psychology.philosophy.value || NOT_FOUND}`] },
    { title: `3. RADAR COMPÉTENCES · ${IA_EVAL_LABEL}`, color: '#10b981', lines: [`${c.skill1.name}: ${c.skill1.score == null ? 'n/d' : `${c.skill1.score}/100`}`, `${c.skill2.name}: ${c.skill2.score == null ? 'n/d' : `${c.skill2.score}/100`}`, `Influence : ${c.influenceNetwork.score == null ? 'n/d' : c.influenceNetwork.score} | Résilience : ${c.crisisResilience.score == null ? 'n/d' : c.crisisResilience.score}`] },
    { title: '4. FORCES & ATOUTS', color: '#06b6d4', lines: (profile.personality.strengths.slice(0, 2).length ? profile.personality.strengths : [NOT_FOUND]).slice(0, 2).map((s) => `• ${s}`) },
    { title: '5. ACCOMPLISSEMENTS', color: '#f59e0b', lines: [`• ${profile.background.achievements.value}`] },
    { title: '6. STATUT & DOSSIER', color: '#ef4444', lines: [`• ${status}`] },
  ];

  if (format === '9:16') {
    const startY = avatarY + avatarSize + 25;
    const cardW = (width - 50) / 2;
    const cardH = 140;
    cards.forEach((card, idx) => {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      drawGlassCard(ctx, 20 + col * (cardW + 10), startY + row * (cardH + 12), cardW, cardH, card.title, card.lines, card.color);
    });
  } else {
    const cardW = 340;
    const cardH = 170;
    [cards[0], cards[1], cards[2]].forEach((card, idx) => drawGlassCard(ctx, 30, 90 + idx * (cardH + 15), cardW, cardH, card.title, card.lines, card.color));
    [cards[3], cards[4], cards[5]].forEach((card, idx) => drawGlassCard(ctx, width - cardW - 30, 90 + idx * (cardH + 15), cardW, cardH, card.title, card.lines, card.color));
  }

  const script = profile.voiceover?.text ? profile.voiceover : buildVoiceoverScript(profile);
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(20, height - 55, width - 40, 40);
  ctx.strokeStyle = '#0284c7';
  ctx.strokeRect(20, height - 55, width - 40, 40);
  ctx.fillStyle = '#e2e8f0';
  ctx.font = 'italic 11px sans-serif';
  ctx.fillText(`Voix off (${script.estimatedSeconds}s) : « ${truncate(script.text, format === '9:16' ? 70 : 110)} »`, 35, height - 30);

  return canvas.toDataURL('image/png');
}

export function downloadDataUrl(dataUrl: string, filename: string): void {
  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
}
