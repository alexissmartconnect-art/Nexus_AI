import { jsPDF } from 'jspdf';
import { SparkPresentation, SparkSlide, SlideTheme } from '../types/genspark';

interface PdfPalette {
  darkBg: [number, number, number];
  cardBg: [number, number, number];
  accent: [number, number, number];
  highlight: [number, number, number];
  text: [number, number, number];
  textMuted: [number, number, number];
  border: [number, number, number];
}

const PDF_PALETTES: Record<SlideTheme, PdfPalette> = {
  obsidian: {
    darkBg: [10, 11, 20],
    cardBg: [20, 22, 36],
    accent: [139, 92, 246],
    highlight: [56, 189, 248],
    text: [255, 255, 255],
    textMuted: [161, 161, 170],
    border: [39, 42, 62],
  },
  emerald: {
    darkBg: [6, 19, 14],
    cardBg: [13, 36, 28],
    accent: [16, 185, 129],
    highlight: [52, 211, 153],
    text: [255, 255, 255],
    textMuted: [167, 243, 208],
    border: [24, 78, 59],
  },
  cyber: {
    darkBg: [7, 11, 30],
    cardBg: [16, 26, 56],
    accent: [59, 130, 246],
    highlight: [96, 165, 250],
    text: [255, 255, 255],
    textMuted: [147, 197, 253],
    border: [30, 58, 138],
  },
  sunset: {
    darkBg: [18, 9, 9],
    cardBg: [36, 21, 21],
    accent: [244, 63, 94],
    highlight: [251, 146, 60],
    text: [255, 255, 255],
    textMuted: [254, 205, 211],
    border: [76, 29, 36],
  },
  quartz: {
    darkBg: [241, 245, 249],
    cardBg: [255, 255, 255],
    accent: [79, 70, 229],
    highlight: [2, 132, 199],
    text: [15, 23, 42],
    textMuted: [100, 116, 139],
    border: [226, 232, 240],
  },
  royal: {
    darkBg: [10, 17, 40],
    cardBg: [20, 31, 61],
    accent: [212, 175, 55],
    highlight: [243, 229, 171],
    text: [255, 255, 255],
    textMuted: [203, 213, 225],
    border: [46, 63, 109],
  },
};

export function generatePresentationPDF(presentation: SparkPresentation): void {
  // A4 Landscape is 297mm x 210mm
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const W = 297;
  const H = 210;

  const palette = PDF_PALETTES[presentation.theme] || PDF_PALETTES.obsidian;

  presentation.slides.forEach((slide: SparkSlide, index: number) => {
    if (index > 0) {
      doc.addPage('a4', 'landscape');
    }

    // Canvas background
    doc.setFillColor(...palette.darkBg);
    doc.rect(0, 0, W, H, 'F');

    // Header gradient line
    doc.setFillColor(...palette.accent);
    doc.rect(0, 0, W, 4, 'F');

    // Top Header Eyebrow
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(...palette.highlight);
    doc.text('GENSPARK AI DECK', 20, 14);

    doc.setFont('helvetica', 'normal');
    doc.setTextColor(...palette.textMuted);
    doc.text(presentation.title.slice(0, 70), 65, 14);

    doc.text(`Slide ${index + 1} / ${presentation.slides.length}`, W - 20, 14, { align: 'right' });

    // Inner Card Container
    doc.setFillColor(...palette.cardBg);
    doc.roundedRect(15, 20, W - 30, H - 35, 5, 5, 'F');

    let y = 36;
    const contentWidth = W - 60;

    // Badge
    if (slide.badge) {
      doc.setFillColor(...palette.accent);
      doc.roundedRect(25, y - 6, 45, 6.5, 1.5, 1.5, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5);
      doc.setTextColor(255, 255, 255);
      doc.text(slide.badge.toUpperCase(), 47.5, y - 1.5, { align: 'center' });
      y += 9;
    }

    // Title
    doc.setFont('helvetica', 'bold');
    const isCover = slide.layout === 'cover' || index === 0;
    doc.setFontSize(isCover ? 22 : 18);
    doc.setTextColor(...palette.text);
    const titleLines = doc.splitTextToSize(slide.title, contentWidth);
    doc.text(titleLines, 25, y);
    y += titleLines.length * 8 + 3;

    // Subtitle
    if (slide.subtitle) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(10.5);
      doc.setTextColor(...palette.textMuted);
      const subLines = doc.splitTextToSize(slide.subtitle, contentWidth);
      doc.text(subLines, 25, y);
      y += subLines.length * 5.5 + 5;
    }

    // --- LAYOUT SPECIFIC BODIES ---

    // 1. Big Number Layout
    if (slide.layout === 'big_number' && slide.bigNumber) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(42);
      doc.setTextColor(...palette.highlight);
      doc.text(slide.bigNumber.value, W / 2, y + 20, { align: 'center' });

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(13);
      doc.setTextColor(...palette.text);
      doc.text(slide.bigNumber.label, W / 2, y + 32, { align: 'center' });

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9.5);
      doc.setTextColor(...palette.textMuted);
      const descLines = doc.splitTextToSize(slide.bigNumber.description, 180);
      doc.text(descLines, W / 2, y + 40, { align: 'center' });
    }

    // 2. Metrics / KPI Dashboard
    else if ((slide.layout === 'kpi_dashboard' || slide.layout === 'metrics') && slide.metrics && slide.metrics.length > 0) {
      const count = Math.min(slide.metrics.length, 4);
      const gap = 8;
      const colW = (contentWidth - (count - 1) * gap) / count;

      slide.metrics.slice(0, count).forEach((m, mIdx) => {
        const colX = 25 + mIdx * (colW + gap);
        doc.setFillColor(...palette.darkBg);
        doc.roundedRect(colX, y, colW, 58, 3, 3, 'F');

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(22);
        doc.setTextColor(...palette.highlight);
        doc.text(m.value, colX + colW / 2, y + 18, { align: 'center' });

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(10);
        doc.setTextColor(...palette.text);
        const labelLines = doc.splitTextToSize(m.label, colW - 8);
        doc.text(labelLines, colX + colW / 2, y + 28, { align: 'center' });

        if (m.subtext) {
          doc.setFont('helvetica', 'normal');
          doc.setFontSize(8);
          doc.setTextColor(...palette.textMuted);
          const descLines = doc.splitTextToSize(m.subtext, colW - 8);
          doc.text(descLines, colX + colW / 2, y + 40, { align: 'center' });
        }
      });
    }

    // 3. Three Columns / Features 3
    else if ((slide.layout === 'three_columns' || slide.layout === 'features_3') && slide.items && slide.items.length > 0) {
      const count = Math.min(slide.items.length, 3);
      const gap = 8;
      const colW = (contentWidth - (count - 1) * gap) / count;

      slide.items.slice(0, count).forEach((item, iIdx) => {
        const colX = 25 + iIdx * (colW + gap);
        doc.setFillColor(...palette.darkBg);
        doc.roundedRect(colX, y, colW, 60, 3, 3, 'F');

        if (item.badge) {
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(7.5);
          doc.setTextColor(...palette.accent);
          doc.text(item.badge.toUpperCase(), colX + 8, y + 10);
        }

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(11);
        doc.setTextColor(...palette.text);
        const itemTitle = doc.splitTextToSize(item.title, colW - 16);
        doc.text(itemTitle, colX + 8, y + 18);

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8.5);
        doc.setTextColor(...palette.textMuted);
        const descLines = doc.splitTextToSize(item.description, colW - 16);
        doc.text(descLines, colX + 8, y + 28);
      });
    }

    // 4. Two Columns
    else if (slide.layout === 'two_columns' && slide.twoColumns) {
      const colW = (contentWidth - 10) / 2;

      // Left
      doc.setFillColor(...palette.darkBg);
      doc.roundedRect(25, y, colW, 62, 3, 3, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(11.5);
      doc.setTextColor(...palette.highlight);
      doc.text(slide.twoColumns.leftTitle, 32, y + 12);

      let leftY = y + 20;
      slide.twoColumns.leftPoints.forEach((pt) => {
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(9);
        doc.setTextColor(...palette.text);
        const wrapped = doc.splitTextToSize(`• ${pt}`, colW - 14);
        doc.text(wrapped, 32, leftY);
        leftY += wrapped.length * 5 + 3;
      });

      // Right
      const rightX = 25 + colW + 10;
      doc.setFillColor(...palette.darkBg);
      doc.roundedRect(rightX, y, colW, 62, 3, 3, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(11.5);
      doc.setTextColor(...palette.accent);
      doc.text(slide.twoColumns.rightTitle, rightX + 7, y + 12);

      let rightY = y + 20;
      slide.twoColumns.rightPoints.forEach((pt) => {
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(9);
        doc.setTextColor(...palette.text);
        const wrapped = doc.splitTextToSize(`• ${pt}`, colW - 14);
        doc.text(wrapped, rightX + 7, rightY);
        rightY += wrapped.length * 5 + 3;
      });
    }

    // 5. Comparison
    else if ((slide.layout === 'comparison' || slide.layout === 'problem_solution') && slide.comparison) {
      const colW = (contentWidth - 10) / 2;

      // Before
      doc.setFillColor(36, 21, 27);
      doc.roundedRect(25, y, colW, 62, 3, 3, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(11);
      doc.setTextColor(248, 113, 113);
      doc.text(`[x] ${slide.comparison.beforeTitle}`, 32, y + 12);

      let bY = y + 20;
      slide.comparison.beforePoints.forEach((pt) => {
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8.5);
        doc.setTextColor(...palette.text);
        const wrapped = doc.splitTextToSize(`- ${pt}`, colW - 14);
        doc.text(wrapped, 32, bY);
        bY += wrapped.length * 5 + 2;
      });

      // After
      const rightX = 25 + colW + 10;
      doc.setFillColor(19, 38, 32);
      doc.roundedRect(rightX, y, colW, 62, 3, 3, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(11);
      doc.setTextColor(52, 211, 153);
      doc.text(`[✓] ${slide.comparison.afterTitle}`, rightX + 7, y + 12);

      let aY = y + 20;
      slide.comparison.afterPoints.forEach((pt) => {
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8.5);
        doc.setTextColor(...palette.text);
        const wrapped = doc.splitTextToSize(`+ ${pt}`, colW - 14);
        doc.text(wrapped, rightX + 7, aY);
        aY += wrapped.length * 5 + 2;
      });
    }

    // 6. Process Steps
    else if (slide.layout === 'process' && slide.processSteps && slide.processSteps.length > 0) {
      const count = Math.min(slide.processSteps.length, 4);
      const gap = 6;
      const stepW = (contentWidth - (count - 1) * gap) / count;

      slide.processSteps.slice(0, count).forEach((step, sIdx) => {
        const stepX = 25 + sIdx * (stepW + gap);
        doc.setFillColor(...palette.darkBg);
        doc.roundedRect(stepX, y, stepW, 60, 3, 3, 'F');

        doc.setFillColor(...palette.accent);
        doc.circle(stepX + stepW / 2, y + 12, 6, 'F');
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(9);
        doc.setTextColor(255, 255, 255);
        doc.text(`${step.step}`, stepX + stepW / 2, y + 14.5, { align: 'center' });

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(9.5);
        doc.setTextColor(...palette.text);
        const tLines = doc.splitTextToSize(step.title, stepW - 8);
        doc.text(tLines, stepX + stepW / 2, y + 25, { align: 'center' });

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8);
        doc.setTextColor(...palette.textMuted);
        const dLines = doc.splitTextToSize(step.description, stepW - 8);
        doc.text(dLines, stepX + stepW / 2, y + 36, { align: 'center' });
      });
    }

    // 7. Quote Layout
    else if (slide.layout === 'quote' && slide.quote) {
      doc.setFont('helvetica', 'italic');
      doc.setFontSize(14);
      doc.setTextColor(...palette.highlight);
      const qLines = doc.splitTextToSize(`“ ${slide.quote.text} ”`, contentWidth - 40);
      doc.text(qLines, W / 2, y + 15, { align: 'center' });

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(11);
      doc.setTextColor(...palette.text);
      doc.text(`— ${slide.quote.author}`, W / 2, y + 35, { align: 'center' });

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9);
      doc.setTextColor(...palette.textMuted);
      doc.text(slide.quote.role, W / 2, y + 42, { align: 'center' });
    }

    // 8. Data Visualization Layout
    else if (slide.layout === 'data_viz' && slide.chartData) {
      const items = slide.chartData.data.slice(0, 4);
      let chartY = y + 5;
      items.forEach((item) => {
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(9.5);
        doc.setTextColor(...palette.text);
        doc.text(item.label, 25, chartY);

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(9.5);
        doc.setTextColor(...palette.highlight);
        doc.text(`${item.value} ${item.unit || '%'}`, 25 + contentWidth, chartY, { align: 'right' });

        // Track
        doc.setFillColor(...palette.darkBg);
        doc.roundedRect(25, chartY + 2, contentWidth, 4, 1.5, 1.5, 'F');

        // Fill
        const fillW = Math.max(5, (Math.min(item.value, 100) / 100) * contentWidth);
        doc.setFillColor(...palette.highlight);
        doc.roundedRect(25, chartY + 2, fillW, 4, 1.5, 1.5, 'F');

        chartY += 14;
      });
    }

    // 9. Roadmap / Timeline Layout
    else if ((slide.layout === 'roadmap' || slide.layout === 'timeline')) {
      const steps = (slide.timeline && slide.timeline.length > 0) ? slide.timeline.slice(0, 4) : [
        { phase: 'Phase 1', title: 'Cadrage & Audit', period: 'M1', points: ['Bilan initial'] },
        { phase: 'Phase 2', title: 'Pilote MVP', period: 'M2-M3', points: ['Validation'] },
        { phase: 'Phase 3', title: 'Déploiement', period: 'M4-M6', points: ['Mise à l\'échelle'] },
        { phase: 'Phase 4', title: 'Excellence', period: 'M7+', points: ['Supervision'] }
      ];
      const count = steps.length;
      const gap = 6;
      const colW = (contentWidth - (count - 1) * gap) / count;

      steps.forEach((st, sIdx) => {
        const colX = 25 + sIdx * (colW + gap);
        doc.setFillColor(...palette.darkBg);
        doc.roundedRect(colX, y, colW, 62, 3, 3, 'F');

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8);
        doc.setTextColor(...palette.accent);
        doc.text(st.phase.toUpperCase(), colX + 6, y + 10);

        if (st.period) {
          doc.setFont('helvetica', 'normal');
          doc.setFontSize(7.5);
          doc.setTextColor(...palette.textMuted);
          doc.text(st.period, colX + colW - 6, y + 10, { align: 'right' });
        }

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(9.5);
        doc.setTextColor(...palette.text);
        const tLines = doc.splitTextToSize(st.title, colW - 12);
        doc.text(tLines, colX + 6, y + 18);

        let ptY = y + 26;
        st.points.slice(0, 3).forEach((pt) => {
          doc.setFont('helvetica', 'normal');
          doc.setFontSize(7.5);
          doc.setTextColor(...palette.textMuted);
          const pLines = doc.splitTextToSize(`• ${pt}`, colW - 12);
          doc.text(pLines, colX + 6, ptY);
          ptY += pLines.length * 4.5 + 2;
        });
      });
    }

    // 10. Table Layout
    else if (slide.layout === 'table' && slide.tableData) {
      const headers = slide.tableData.headers;
      const rows = slide.tableData.rows.slice(0, 5);
      const numCols = headers.length;
      const colW = contentWidth / numCols;
      let tblY = y + 5;

      // Header row
      doc.setFillColor(...palette.darkBg);
      doc.rect(25, tblY, contentWidth, 8, 'F');
      headers.forEach((h, hIdx) => {
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8.5);
        doc.setTextColor(...palette.highlight);
        doc.text(h, 25 + hIdx * colW + 4, tblY + 5.5);
      });
      tblY += 8;

      // Body rows
      rows.forEach((row) => {
        row.forEach((cell, cIdx) => {
          doc.setFont('helvetica', 'normal');
          doc.setFontSize(8);
          doc.setTextColor(...palette.text);
          const cLines = doc.splitTextToSize(cell, colW - 6);
          doc.text(cLines, 25 + cIdx * colW + 4, tblY + 5);
        });
        tblY += 8;
      });
    }

    // 11. Default Bullets (Cover, Title Content, Conclusion)
    else if (slide.bullets && slide.bullets.length > 0) {
      slide.bullets.forEach((b: string) => {
        if (y > 175) return;
        doc.setFillColor(...palette.accent);
        doc.circle(28, y - 1, 1.2, 'F');
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(10);
        doc.setTextColor(...palette.text);
        const wrapped = doc.splitTextToSize(b, contentWidth - 12);
        doc.text(wrapped, 34, y);
        y += wrapped.length * 5.5 + 3;
      });
    }

    // Bottom brand & footer
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(...palette.textMuted);
    doc.text('Généré avec Cockpit Multi-IA Pro — Moteur GenSpark 16:9 Deck Engine', 25, H - 20);
  });

  const safeFilename = `${presentation.title.replace(/[^a-z0-9]/gi, '_').toLowerCase() || 'presentation'}_genspark.pdf`;
  doc.save(safeFilename);
}
