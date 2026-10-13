import { jsPDF } from 'jspdf';
import { VideoViralAnalysis } from '../types/videoAnalysis';

export function generateVideoViralReportPDF(analysis: VideoViralAnalysis): void {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const W = 210;
  const H = 297;
  const ML = 16;
  const MR = 16;
  const CW = W - ML - MR;
  let y = 20;

  const violet = [124, 58, 237] as const;
  const dark = [18, 19, 28] as const;
  const grey = [113, 113, 122] as const;
  const cyan = [6, 182, 212] as const;
  const emerald = [16, 185, 129] as const;
  const amber = [245, 158, 11] as const;

  const checkPageBreak = (neededSpace: number) => {
    if (y + neededSpace > H - 20) {
      doc.addPage();
      y = 20;
      // Header for next pages
      doc.setFillColor(248, 250, 252);
      doc.rect(0, 0, W, 10, 'F');
      doc.setTextColor(100, 116, 139);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.text(`Cockpit Multi-IA — Rapport de Viralité & Contenu : ${analysis.title}`, ML, 7);
      doc.text(`Page ${doc.getNumberOfPages()}`, W - MR, 7, { align: 'right' });
      y = 18;
    }
  };

  // Header banner on first page
  doc.setFillColor(...dark);
  doc.rect(0, 0, W, 22, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('COCKPIT MULTI-IA — RAPPORT D’ANALYSE VIDÉO & VIRALITÉ', ML, 12);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(203, 213, 225);
  doc.text(`${analysis.platformCategory.toUpperCase()} • ${new Date().toLocaleDateString('fr-FR')}`, W - MR, 12, { align: 'right' });
  doc.text('Diagnostic de Rétention, Psychologie & Script de Remake', ML, 17);

  y = 30;

  // Title & Viral Score Badge
  doc.setFontSize(16);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(...dark);
  const titleLines = doc.splitTextToSize(analysis.title, CW - 45);
  doc.text(titleLines, ML, y);

  // Big Score Badge
  const badgeX = W - MR - 38;
  const badgeY = y - 4;
  doc.setFillColor(245, 243, 255);
  doc.setDrawColor(...violet);
  doc.setLineWidth(0.8);
  doc.roundedRect(badgeX, badgeY, 38, 18, 3, 3, 'FD');
  doc.setTextColor(...violet);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.text(`${analysis.viralScore}/100`, badgeX + 19, badgeY + 10, { align: 'center' });
  doc.setFontSize(7);
  doc.setTextColor(...grey);
  doc.text('SCORE VIRALITÉ', badgeX + 19, badgeY + 15, { align: 'center' });

  y += titleLines.length * 6 + 6;

  // Sub-scores Row
  const colW = CW / 5;
  const scoreKeys: Array<{ label: string; val: number }> = [
    { label: 'Hook (0-3s)', val: analysis.scores.hookStrength },
    { label: 'Rétention', val: analysis.scores.retentionPacing },
    { label: 'Émotion', val: analysis.scores.emotionalImpact },
    { label: 'Partage', val: analysis.scores.shareability },
    { label: 'Algorithme', val: analysis.scores.algorithmFit },
  ];

  doc.setFillColor(248, 250, 252);
  doc.roundedRect(ML, y, CW, 14, 2, 2, 'F');
  scoreKeys.forEach((sk, idx) => {
    const cx = ML + idx * colW + colW / 2;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(sk.val >= 80 ? emerald[0] : sk.val >= 60 ? violet[0] : amber[0], sk.val >= 80 ? emerald[1] : sk.val >= 60 ? violet[1] : amber[1], sk.val >= 80 ? emerald[2] : sk.val >= 60 ? violet[2] : amber[2]);
    doc.text(`${sk.val}%`, cx, y + 6, { align: 'center' });
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(...grey);
    doc.text(sk.label, cx, y + 11, { align: 'center' });
  });

  y += 20;

  // 1. Executive Summary Box
  checkPageBreak(30);
  doc.setFillColor(241, 245, 249);
  doc.roundedRect(ML, y, CW, 20, 2, 2, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(...dark);
  doc.text('Synthèse Diagnostique & Clé du Succès :', ML + 4, y + 6);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(51, 65, 85);
  const summaryLines = doc.splitTextToSize(analysis.executiveSummary, CW - 8);
  doc.text(summaryLines, ML + 4, y + 11);

  y += 26;

  // 2. Hook Anatomy (L'Accroche)
  checkPageBreak(40);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(...violet);
  doc.text('1. Anatomie de l’Accroche (Hook 0-3s)', ML, y);
  y += 5;

  doc.setFillColor(254, 243, 199);
  doc.roundedRect(ML, y, CW, 24, 2, 2, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(180, 83, 9);
  doc.text(`Hook utilisé [${analysis.hookAnalysis.hookType}] — Note : ${analysis.hookAnalysis.hookRating}`, ML + 4, y + 6);
  doc.setFont('helvetica', 'italic');
  doc.setFontSize(8);
  doc.setTextColor(69, 26, 3);
  const hookLines = doc.splitTextToSize(`« ${analysis.hookAnalysis.hookText} »`, CW - 8);
  doc.text(hookLines, ML + 4, y + 12);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(120, 53, 15);
  doc.text(`Pourquoi ça marche : ${analysis.hookAnalysis.whyItWorks}`, ML + 4, y + 19);

  y += 29;

  // 3. Alternative Hooks
  checkPageBreak(30);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(...dark);
  doc.text('Hooks Alternatifs Recommandés par l’IA :', ML, y);
  y += 5;

  analysis.hookAnalysis.alternativeHooks.forEach((alt, i) => {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(...dark);
    doc.text(`• Option ${i + 1} : `, ML + 2, y);
    const altLines = doc.splitTextToSize(alt, CW - 25);
    doc.setFont('helvetica', 'italic');
    doc.text(altLines, ML + 20, y);
    y += altLines.length * 4 + 2;
  });

  y += 4;

  // 4. Psychological Triggers & Persona
  checkPageBreak(40);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(...violet);
  doc.text('2. Déclencheurs Psychologiques & Cible', ML, y);
  y += 5;

  analysis.psychologicalTriggers.forEach((trig) => {
    checkPageBreak(12);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(...dark);
    doc.text(`⚡ ${trig.trigger} : `, ML + 2, y);
    const trigLines = doc.splitTextToSize(trig.explanation, CW - 45);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(...grey);
    doc.text(trigLines, ML + 40, y);
    y += trigLines.length * 4 + 2;
  });

  y += 4;

  // 5. Remake Blueprint (Script Prêt à Tourner)
  checkPageBreak(50);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(...violet);
  doc.text('3. Matrice de Reproduction (Script Prêt à Tourner)', ML, y);
  y += 5;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(...dark);
  doc.text(`Idée de Titre : ${analysis.remakeBlueprint.titleIdea}`, ML, y);
  y += 4.5;
  doc.text(`Call to Action (CTA) : ${analysis.remakeBlueprint.bestCallToAction}`, ML, y);
  y += 6;

  // Script Table Header
  checkPageBreak(25);
  doc.setFillColor(...dark);
  doc.rect(ML, y, CW, 7, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.text('PLAN', ML + 2, y + 4.5);
  doc.text('VISUEL / B-ROLL', ML + 25, y + 4.5);
  doc.text('VOIX OFF (SCRIPT)', ML + 80, y + 4.5);
  doc.text('TEXTE ÉCRAN / SFX', ML + 140, y + 4.5);
  y += 7;

  analysis.remakeBlueprint.stepByStepScript.forEach((step, idx) => {
    checkPageBreak(16);
    doc.setFillColor(idx % 2 === 0 ? 255 : 248, idx % 2 === 0 ? 255 : 250, idx % 2 === 0 ? 255 : 252);
    doc.rect(ML, y, CW, 14, 'F');
    doc.setDrawColor(226, 232, 240);
    doc.rect(ML, y, CW, 14, 'S');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(...violet);
    doc.text(step.shot, ML + 2, y + 5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(51, 65, 85);
    const visLines = doc.splitTextToSize(step.visualDirection, 50);
    doc.text(visLines, ML + 25, y + 4.5);

    const voLines = doc.splitTextToSize(step.audioVoiceover, 55);
    doc.text(voLines, ML + 80, y + 4.5);

    const sfxLines = doc.splitTextToSize(`${step.onScreenText} [${step.soundEffectOrMusic}]`, 35);
    doc.text(sfxLines, ML + 140, y + 4.5);

    y += 14;
  });

  // Footer on final page
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(...grey);
  doc.text('Document généré par Cockpit Multi-IA Pro — Moteur d’analyse vidéo et de viralité.', ML, H - 10);

  doc.save(`${analysis.title.replace(/[^a-z0-9]/gi, '_').toLowerCase()}_rapport_viralite.pdf`);
}
