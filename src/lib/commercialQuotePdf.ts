import { jsPDF } from 'jspdf';

export interface CommercialQuoteItem {
  id: string;
  description: string;
  category: 'web_react' | 'ai_agent' | 'audio_suno' | 'video_ltx' | 'audit_security' | 'custom';
  unitPrice: number;
  quantity: number;
}

export interface CommercialQuoteData {
  quoteNumber: string;
  clientName: string;
  clientCompany: string;
  clientEmail: string;
  providerName: string;
  providerSiretOrTax: string;
  providerContact: string;
  date: string;
  validityDays: number;
  currency: string;
  items: CommercialQuoteItem[];
  taxRate: number; // ex: 20 for 20%
  notes: string;
  terms: string;
  isInvoice?: boolean; // true if Invoice, false if Quote/Devis
}

export function generateCommercialQuotePDF(data: CommercialQuoteData): void {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const W = 210;
  const H = 297;
  const ML = 16;
  const MR = 16;
  const CW = W - ML - MR;
  let y = 18;

  const primaryDark = [15, 17, 28] as const;
  const accentGold = [217, 119, 6] as const;
  const slateGrey = [100, 116, 139] as const;
  const darkText = [30, 41, 59] as const;

  // Header Banner
  doc.setFillColor(...primaryDark);
  doc.rect(0, 0, W, 26, 'F');

  // Brand Name
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text('LAPTEK STUDIO AI — EXCELLENCE DIGITALE', ML, 12);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(217, 119, 6);
  doc.text('PLATEFORME DE CRÉATION MULTI-IA & INGÉNIERIE WEB HAUTE DISPONIBILITÉ', ML, 18);

  // Document Type & Number
  const docTypeLabel = data.isInvoice ? 'FACTURE OFFICIELLE' : 'DEVIS DE PRESTATION DIGITALE';
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(255, 255, 255);
  doc.text(`${docTypeLabel} N° ${data.quoteNumber}`, W - MR, 12, { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(203, 213, 225);
  doc.text(`Émis le : ${data.date}`, W - MR, 18, { align: 'right' });

  y = 36;

  // Two Column Box: Prestataire & Client
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(ML, y, CW / 2 - 2, 38, 2, 2, 'FD');
  doc.roundedRect(ML + CW / 2 + 2, y, CW / 2 - 2, 38, 2, 2, 'FD');

  // Column Left: Prestataire
  doc.setTextColor(...darkText);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.text('PRESTATAIRE / ÉDITEUR :', ML + 4, y + 6);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  doc.text(data.providerName || 'Laptek Studio Pro Services', ML + 4, y + 13);
  doc.text(`Identifiant / SIRET : ${data.providerSiretOrTax || 'Non renseigné'}`, ML + 4, y + 19);
  doc.text(`Contact : ${data.providerContact || 'support@laptek-studio.internal'}`, ML + 4, y + 25);
  doc.text('Certification : Normes ISO/OWASP & RGPD', ML + 4, y + 31);

  // Column Right: Client
  doc.setTextColor(...darkText);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.text('CLIENT / DONNEUR D’ORDRE :', ML + CW / 2 + 6, y + 6);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  doc.text(data.clientCompany || 'Société Mandataire', ML + CW / 2 + 6, y + 13);
  doc.text(`Attn : ${data.clientName || 'Direction de Projet'}`, ML + CW / 2 + 6, y + 19);
  doc.text(`Email : ${data.clientEmail || 'client@societe.com'}`, ML + CW / 2 + 6, y + 25);
  doc.text(`Validité : ${data.validityDays} jours après émission`, ML + CW / 2 + 6, y + 31);

  y += 46;

  // Section Table Header
  doc.setFillColor(241, 245, 249);
  doc.rect(ML, y, CW, 7.5, 'F');
  doc.setDrawColor(203, 213, 225);
  doc.line(ML, y + 7.5, ML + CW, y + 7.5);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(...darkText);
  doc.text('DÉSIGNATION DE LA PRESTATION / LIVRABLE', ML + 3, y + 5);
  doc.text('QTÉ', ML + CW - 45, y + 5, { align: 'center' });
  doc.text('P.U. HT', ML + CW - 24, y + 5, { align: 'right' });
  doc.text('TOTAL HT', ML + CW - 3, y + 5, { align: 'right' });

  y += 9;

  let subtotalHT = 0;

  // Table Rows
  data.items.forEach((item) => {
    const itemTotal = item.unitPrice * item.quantity;
    subtotalHT += itemTotal;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(30, 41, 59);

    // Split long description
    const descLines = doc.splitTextToSize(item.description, CW - 55);
    doc.text(descLines, ML + 3, y + 4);

    doc.text(String(item.quantity), ML + CW - 45, y + 4, { align: 'center' });
    doc.text(`${item.unitPrice.toFixed(2)} ${data.currency}`, ML + CW - 24, y + 4, { align: 'right' });
    doc.text(`${itemTotal.toFixed(2)} ${data.currency}`, ML + CW - 3, y + 4, { align: 'right' });

    const rowHeight = Math.max(8, descLines.length * 4.5 + 2);
    y += rowHeight;

    doc.setDrawColor(241, 245, 249);
    doc.line(ML, y, ML + CW, y);
  });

  const taxAmount = (subtotalHT * (data.taxRate || 0)) / 100;
  const totalTTC = subtotalHT + taxAmount;

  y += 4;

  // Totals Box
  const totalsWidth = 75;
  const totalsX = ML + CW - totalsWidth;
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(totalsX, y, totalsWidth, 24, 1.5, 1.5, 'FD');

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  doc.text('Sous-total HT :', totalsX + 4, y + 6);
  doc.text(`${subtotalHT.toFixed(2)} ${data.currency}`, totalsX + totalsWidth - 4, y + 6, { align: 'right' });

  doc.text(`TVA (${data.taxRate || 0}%) :`, totalsX + 4, y + 12);
  doc.text(`${taxAmount.toFixed(2)} ${data.currency}`, totalsX + totalsWidth - 4, y + 12, { align: 'right' });

  doc.setDrawColor(203, 213, 225);
  doc.line(totalsX + 4, y + 15, totalsX + totalsWidth - 4, y + 15);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(15, 23, 42);
  doc.text('TOTAL TTC :', totalsX + 4, y + 20.5);
  doc.setTextColor(217, 119, 6);
  doc.text(`${totalTTC.toFixed(2)} ${data.currency}`, totalsX + totalsWidth - 4, y + 20.5, { align: 'right' });

  y += 32;

  // Legal & Technical Guarantee Notes
  doc.setFillColor(254, 252, 232);
  doc.setDrawColor(254, 240, 138);
  doc.roundedRect(ML, y, CW, 26, 2, 2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(133, 77, 14);
  doc.text('ENGAGEMENTS DE PERFORMANCE & GARANTIE DE FIABILITÉ :', ML + 4, y + 5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(113, 63, 18);
  const guaranteeLines = [
    '• Code source 100% audité sans fuite de clés API, conforme OWASP Top 10 et architecture React 19 / TypeScript certifiée.',
    '• Propriété intellectuelle : Cession totale des droits de code et des livrables générés au profit exclusif du client.',
    '• Zéro composant simulé : Toutes les interfaces sont fonctionnelles, testées et prêtes à l’emploi pour production immédiate.',
  ];
  let gy = y + 10;
  guaranteeLines.forEach((l) => {
    doc.text(l, ML + 4, gy);
    gy += 4.5;
  });

  y += 34;

  // Signatures Area
  doc.setDrawColor(226, 232, 240);
  doc.rect(ML, y, CW / 2 - 2, 28);
  doc.rect(ML + CW / 2 + 2, y, CW / 2 - 2, 28);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(71, 85, 105);
  doc.text('Pour le Prestataire (Signature & Date) :', ML + 4, y + 5);
  doc.text('Pour le Client (Bon pour accord & Signature) :', ML + CW / 2 + 6, y + 5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(148, 163, 184);
  doc.text('Signature électronique certifiée Laptek Studio', ML + 4, y + 23);
  doc.text('Mention manuscrite "Lu et approuvé"', ML + CW / 2 + 6, y + 23);

  // Bottom Footer
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(...slateGrey);
  doc.text(
    `Document généré automatiquement par Laptek Studio AI • ${data.terms || 'Paiement à 30 jours net • Pénalités de retard légales applicables'}`,
    W / 2,
    H - 8,
    { align: 'center' }
  );

  const cleanTitle = (data.clientCompany || 'Client').replace(/[^a-zA-Z0-9_-]/g, '_');
  const filename = `${data.isInvoice ? 'Facture' : 'Devis'}_${data.quoteNumber}_${cleanTitle}.pdf`;
  doc.save(filename);
}
