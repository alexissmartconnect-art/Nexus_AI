import PptxGenJS from 'pptxgenjs';
import { SparkPresentation, SparkSlide, SlideTheme } from '../types/genspark';

interface ThemeConfig {
  darkBg: string;
  cardBg: string;
  accent: string;
  highlight: string;
  text: string;
  textMuted: string;
  cardBorder: string;
}

const THEME_PALETTES: Record<SlideTheme, ThemeConfig> = {
  obsidian: {
    darkBg: '0A0B14',
    cardBg: '141624',
    accent: '8B5CF6',
    highlight: '38BDF8',
    text: 'FFFFFF',
    textMuted: '9CA3AF',
    cardBorder: '272A3E',
  },
  emerald: {
    darkBg: '06130E',
    cardBg: '0D241C',
    accent: '10B981',
    highlight: '34D399',
    text: 'FFFFFF',
    textMuted: 'A7F3D0',
    cardBorder: '184E3B',
  },
  cyber: {
    darkBg: '070B1E',
    cardBg: '101A38',
    accent: '3B82F6',
    highlight: '60A5FA',
    text: 'FFFFFF',
    textMuted: '93C5FD',
    cardBorder: '1E3A8A',
  },
  sunset: {
    darkBg: '120909',
    cardBg: '241515',
    accent: 'F43F5E',
    highlight: 'FB923C',
    text: 'FFFFFF',
    textMuted: 'FECDD3',
    cardBorder: '4C1D24',
  },
  quartz: {
    darkBg: 'F1F5F9',
    cardBg: 'FFFFFF',
    accent: '4F46E5',
    highlight: '0284C7',
    text: '0F172A',
    textMuted: '64748B',
    cardBorder: 'E2E8F0',
  },
  royal: {
    darkBg: '0A1128',
    cardBg: '141F3D',
    accent: 'D4AF37',
    highlight: 'F3E5AB',
    text: 'FFFFFF',
    textMuted: 'CBD5E1',
    cardBorder: '2E3F6D',
  },
};

/**
 * Generates an editable native PowerPoint presentation (.pptx) with full support for all 18 GenSpark layouts.
 */
export function generatePresentationPPTX(presentation: SparkPresentation): void {
  const pptx = new PptxGenJS();

  pptx.layout = 'LAYOUT_16x9';
  pptx.title = presentation.title;
  pptx.author = presentation.author || 'GenSpark Multi-IA Studio';
  pptx.company = 'Cockpit Multi-IA Pro';

  const palette = THEME_PALETTES[presentation.theme] || THEME_PALETTES.obsidian;

  presentation.slides.forEach((slide: SparkSlide, idx: number) => {
    const s = pptx.addSlide();
    s.background = { color: palette.darkBg };

    // Top Header Accent Line
    s.addShape(pptx.ShapeType.rect, {
      x: 0,
      y: 0,
      w: 10,
      h: 0.1,
      fill: { color: palette.accent },
    });

    // Top Brand Eyebrow & Slide Counter
    s.addText('GENSPARK AI DECK', {
      x: 0.5,
      y: 0.18,
      w: 3.0,
      h: 0.3,
      fontSize: 9,
      bold: true,
      color: palette.highlight,
    });

    s.addText(`Slide ${idx + 1} / ${presentation.slides.length}`, {
      x: 7.0,
      y: 0.18,
      w: 2.5,
      h: 0.3,
      fontSize: 9,
      color: palette.textMuted,
      align: 'right',
    });

    // Main Card Container Shape
    s.addShape(pptx.ShapeType.roundRect, {
      x: 0.4,
      y: 0.55,
      w: 9.2,
      h: 4.85,
      rectRadius: 0.12,
      fill: { color: palette.cardBg },
      line: { color: palette.cardBorder, width: 1 },
    });

    let currentY = 0.75;

    // Optional Badge Pill
    if (slide.badge) {
      s.addShape(pptx.ShapeType.roundRect, {
        x: 0.7,
        y: currentY,
        w: 2.2,
        h: 0.3,
        rectRadius: 0.08,
        fill: { color: palette.accent },
      });

      s.addText(slide.badge.toUpperCase(), {
        x: 0.7,
        y: currentY,
        w: 2.2,
        h: 0.3,
        fontSize: 9,
        bold: true,
        color: palette.text,
        align: 'center',
      });
      currentY += 0.42;
    }

    // Slide Title
    const isCover = slide.layout === 'cover' || idx === 0;
    const titleSize = isCover ? 28 : (slide.title.length > 50 ? 20 : 24);
    s.addText(slide.title, {
      x: 0.7,
      y: currentY,
      w: 8.6,
      h: isCover ? 0.9 : 0.65,
      fontSize: titleSize,
      bold: true,
      color: palette.text,
    });
    currentY += isCover ? 0.95 : 0.7;

    // Subtitle
    if (slide.subtitle) {
      s.addText(slide.subtitle, {
        x: 0.7,
        y: currentY,
        w: 8.6,
        h: 0.4,
        fontSize: 13,
        color: palette.textMuted,
      });
      currentY += 0.48;
    }

    // --- LAYOUT SPECIFIC CONTENT ---

    // 1. Big Number Layout
    if (slide.layout === 'big_number' && slide.bigNumber) {
      s.addText(slide.bigNumber.value, {
        x: 0.8,
        y: currentY + 0.1,
        w: 8.4,
        h: 1.2,
        fontSize: 54,
        bold: true,
        color: palette.highlight,
        align: 'center',
      });
      s.addText(slide.bigNumber.label, {
        x: 0.8,
        y: currentY + 1.35,
        w: 8.4,
        h: 0.4,
        fontSize: 16,
        bold: true,
        color: palette.text,
        align: 'center',
      });
      s.addText(slide.bigNumber.description, {
        x: 1.5,
        y: currentY + 1.8,
        w: 7.0,
        h: 0.6,
        fontSize: 12,
        color: palette.textMuted,
        align: 'center',
      });
    }

    // 2. Metrics / KPI Dashboard Layout
    else if ((slide.layout === 'kpi_dashboard' || slide.layout === 'metrics') && slide.metrics && slide.metrics.length > 0) {
      const numMetrics = Math.min(slide.metrics.length, 4);
      const gap = 0.25;
      const cardW = (8.4 - (numMetrics - 1) * gap) / numMetrics;

      slide.metrics.slice(0, numMetrics).forEach((m, mIdx) => {
        const xPos = 0.8 + mIdx * (cardW + gap);
        const yPos = currentY + 0.1;

        s.addShape(pptx.ShapeType.roundRect, {
          x: xPos,
          y: yPos,
          w: cardW,
          h: 1.9,
          rectRadius: 0.08,
          fill: { color: palette.darkBg },
          line: { color: palette.highlight, width: 1 },
        });

        s.addText(m.value, {
          x: xPos,
          y: yPos + 0.2,
          w: cardW,
          h: 0.6,
          fontSize: 26,
          bold: true,
          color: palette.highlight,
          align: 'center',
        });

        s.addText(m.label, {
          x: xPos + 0.1,
          y: yPos + 0.85,
          w: cardW - 0.2,
          h: 0.4,
          fontSize: 11,
          bold: true,
          color: palette.text,
          align: 'center',
        });

        if (m.subtext) {
          s.addText(m.subtext, {
            x: xPos + 0.1,
            y: yPos + 1.3,
            w: cardW - 0.2,
            h: 0.45,
            fontSize: 9.5,
            color: palette.textMuted,
            align: 'center',
          });
        }
      });
    }

    // 3. Three Columns / Features 3 Layout
    else if ((slide.layout === 'three_columns' || slide.layout === 'features_3') && slide.items && slide.items.length > 0) {
      const numCols = Math.min(slide.items.length, 3);
      const gap = 0.3;
      const colW = (8.4 - (numCols - 1) * gap) / numCols;

      slide.items.slice(0, numCols).forEach((item, cIdx) => {
        const xPos = 0.8 + cIdx * (colW + gap);
        const yPos = currentY + 0.1;

        s.addShape(pptx.ShapeType.roundRect, {
          x: xPos,
          y: yPos,
          w: colW,
          h: 2.1,
          rectRadius: 0.08,
          fill: { color: palette.darkBg },
          line: { color: palette.cardBorder, width: 1 },
        });

        if (item.badge) {
          s.addText(item.badge.toUpperCase(), {
            x: xPos + 0.15,
            y: yPos + 0.15,
            w: colW - 0.3,
            h: 0.25,
            fontSize: 8.5,
            bold: true,
            color: palette.accent,
          });
        }

        s.addText(item.title, {
          x: xPos + 0.15,
          y: yPos + 0.42,
          w: colW - 0.3,
          h: 0.4,
          fontSize: 12,
          bold: true,
          color: palette.text,
        });

        s.addText(item.description, {
          x: xPos + 0.15,
          y: yPos + 0.85,
          w: colW - 0.3,
          h: 1.1,
          fontSize: 10,
          color: palette.textMuted,
        });
      });
    }

    // 4. Two Columns Layout
    else if (slide.layout === 'two_columns' && slide.twoColumns) {
      const colW = 4.0;

      // Left column
      s.addShape(pptx.ShapeType.roundRect, {
        x: 0.8,
        y: currentY + 0.05,
        w: colW,
        h: 2.2,
        rectRadius: 0.08,
        fill: { color: palette.darkBg },
        line: { color: palette.cardBorder, width: 1 },
      });
      s.addText(slide.twoColumns.leftTitle, {
        x: 1.0,
        y: currentY + 0.15,
        w: colW - 0.4,
        h: 0.4,
        fontSize: 13,
        bold: true,
        color: palette.highlight,
      });
      s.addText(
        slide.twoColumns.leftPoints.map((p) => ({ text: p, options: { bullet: true, fontSize: 11, color: palette.text } })),
        { x: 1.0, y: currentY + 0.6, w: colW - 0.4, h: 1.5 }
      );

      // Right column
      s.addShape(pptx.ShapeType.roundRect, {
        x: 5.2,
        y: currentY + 0.05,
        w: colW,
        h: 2.2,
        rectRadius: 0.08,
        fill: { color: palette.darkBg },
        line: { color: palette.cardBorder, width: 1 },
      });
      s.addText(slide.twoColumns.rightTitle, {
        x: 5.4,
        y: currentY + 0.15,
        w: colW - 0.4,
        h: 0.4,
        fontSize: 13,
        bold: true,
        color: palette.accent,
      });
      s.addText(
        slide.twoColumns.rightPoints.map((p) => ({ text: p, options: { bullet: true, fontSize: 11, color: palette.text } })),
        { x: 5.4, y: currentY + 0.6, w: colW - 0.4, h: 1.5 }
      );
    }

    // 5. Comparison / Problem Solution Layout
    else if ((slide.layout === 'comparison' || slide.layout === 'problem_solution') && slide.comparison) {
      const colW = 4.0;

      // Before box
      s.addShape(pptx.ShapeType.roundRect, {
        x: 0.8,
        y: currentY + 0.05,
        w: colW,
        h: 2.2,
        rectRadius: 0.08,
        fill: { color: '24151B' },
        line: { color: 'F87171', width: 1 },
      });
      s.addText(`⚠️ ${slide.comparison.beforeTitle}`, {
        x: 1.0,
        y: currentY + 0.15,
        w: colW - 0.4,
        h: 0.4,
        fontSize: 13,
        bold: true,
        color: 'F87171',
      });
      s.addText(
        slide.comparison.beforePoints.map((p) => ({ text: p, options: { bullet: true, fontSize: 11, color: palette.text } })),
        { x: 1.0, y: currentY + 0.6, w: colW - 0.4, h: 1.5 }
      );

      // After box
      s.addShape(pptx.ShapeType.roundRect, {
        x: 5.2,
        y: currentY + 0.05,
        w: colW,
        h: 2.2,
        rectRadius: 0.08,
        fill: { color: '132620' },
        line: { color: '34D399', width: 1 },
      });
      s.addText(`✓ ${slide.comparison.afterTitle}`, {
        x: 5.4,
        y: currentY + 0.15,
        w: colW - 0.4,
        h: 0.4,
        fontSize: 13,
        bold: true,
        color: '34D399',
      });
      s.addText(
        slide.comparison.afterPoints.map((p) => ({ text: p, options: { bullet: true, fontSize: 11, color: palette.text } })),
        { x: 5.4, y: currentY + 0.6, w: colW - 0.4, h: 1.5 }
      );
    }

    // 6. Process Layout (4 steps)
    else if (slide.layout === 'process' && slide.processSteps && slide.processSteps.length > 0) {
      const numSteps = Math.min(slide.processSteps.length, 4);
      const gap = 0.2;
      const stepW = (8.4 - (numSteps - 1) * gap) / numSteps;

      slide.processSteps.slice(0, numSteps).forEach((step, sIdx) => {
        const xPos = 0.8 + sIdx * (stepW + gap);
        const yPos = currentY + 0.1;

        s.addShape(pptx.ShapeType.roundRect, {
          x: xPos,
          y: yPos,
          w: stepW,
          h: 2.1,
          rectRadius: 0.08,
          fill: { color: palette.darkBg },
          line: { color: palette.cardBorder, width: 1 },
        });

        // Step number circle
        s.addShape(pptx.ShapeType.ellipse, {
          x: xPos + stepW / 2 - 0.25,
          y: yPos + 0.15,
          w: 0.5,
          h: 0.5,
          fill: { color: palette.accent },
        });
        s.addText(`${step.step}`, {
          x: xPos + stepW / 2 - 0.25,
          y: yPos + 0.15,
          w: 0.5,
          h: 0.5,
          fontSize: 12,
          bold: true,
          color: palette.text,
          align: 'center',
        });

        s.addText(step.title, {
          x: xPos + 0.1,
          y: yPos + 0.75,
          w: stepW - 0.2,
          h: 0.35,
          fontSize: 11,
          bold: true,
          color: palette.text,
          align: 'center',
        });

        s.addText(step.description, {
          x: xPos + 0.1,
          y: yPos + 1.15,
          w: stepW - 0.2,
          h: 0.8,
          fontSize: 9.5,
          color: palette.textMuted,
          align: 'center',
        });
      });
    }

    // 7. Quote Layout
    else if (slide.layout === 'quote' && slide.quote) {
      s.addText(`“ ${slide.quote.text} ”`, {
        x: 1.2,
        y: currentY + 0.2,
        w: 7.6,
        h: 1.4,
        fontSize: 18,
        italic: true,
        color: palette.highlight,
        align: 'center',
      });
      s.addText(`— ${slide.quote.author}`, {
        x: 1.2,
        y: currentY + 1.7,
        w: 7.6,
        h: 0.35,
        fontSize: 13,
        bold: true,
        color: palette.text,
        align: 'center',
      });
      s.addText(slide.quote.role, {
        x: 1.2,
        y: currentY + 2.05,
        w: 7.6,
        h: 0.3,
        fontSize: 11,
        color: palette.textMuted,
        align: 'center',
      });
    }

    // 8. Data Visualization Layout
    else if (slide.layout === 'data_viz' && slide.chartData) {
      const items = slide.chartData.data.slice(0, 4);
      items.forEach((item, dIdx) => {
        const rowY = currentY + 0.15 + dIdx * 0.55;
        // Label & value
        s.addText(item.label, {
          x: 0.8,
          y: rowY,
          w: 4.5,
          h: 0.25,
          fontSize: 11,
          bold: true,
          color: palette.text,
        });
        s.addText(`${item.value} ${item.unit || '%'}`, {
          x: 7.2,
          y: rowY,
          w: 2.0,
          h: 0.25,
          fontSize: 11,
          bold: true,
          color: palette.highlight,
          align: 'right',
        });
        // Background track
        s.addShape(pptx.ShapeType.roundRect, {
          x: 0.8,
          y: rowY + 0.25,
          w: 8.4,
          h: 0.15,
          rectRadius: 0.05,
          fill: { color: palette.darkBg },
        });
        // Filled bar
        const fillW = Math.max(0.2, (Math.min(item.value, 100) / 100) * 8.4);
        s.addShape(pptx.ShapeType.roundRect, {
          x: 0.8,
          y: rowY + 0.25,
          w: fillW,
          h: 0.15,
          rectRadius: 0.05,
          fill: { color: palette.highlight },
        });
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
      const gap = 0.2;
      const stepW = (8.4 - (steps.length - 1) * gap) / steps.length;
      steps.forEach((st, sIdx) => {
        const xPos = 0.8 + sIdx * (stepW + gap);
        const yPos = currentY + 0.1;
        s.addShape(pptx.ShapeType.roundRect, {
          x: xPos,
          y: yPos,
          w: stepW,
          h: 2.1,
          rectRadius: 0.08,
          fill: { color: palette.darkBg },
          line: { color: palette.cardBorder, width: 1 },
        });
        s.addText(st.phase.toUpperCase(), {
          x: xPos + 0.1,
          y: yPos + 0.15,
          w: stepW - 0.2,
          h: 0.25,
          fontSize: 9,
          bold: true,
          color: palette.accent,
        });
        s.addText(st.title, {
          x: xPos + 0.1,
          y: yPos + 0.45,
          w: stepW - 0.2,
          h: 0.35,
          fontSize: 11,
          bold: true,
          color: palette.text,
        });
        s.addText(
          st.points.map(p => ({ text: p, options: { bullet: true, fontSize: 9.5, color: palette.textMuted } })),
          { x: xPos + 0.1, y: yPos + 0.85, w: stepW - 0.2, h: 1.1 }
        );
      });
    }

    // 10. Table Layout
    else if (slide.layout === 'table' && slide.tableData) {
      const headerRow = slide.tableData.headers.map(h => ({
        text: h,
        options: { bold: true, color: palette.highlight, fill: { color: palette.darkBg }, fontSize: 10 }
      }));
      const bodyRows = slide.tableData.rows.map(r =>
        r.map(cell => ({
          text: cell,
          options: { color: palette.text, fill: { color: palette.cardBg }, fontSize: 9.5 }
        }))
      );
      s.addTable([headerRow, ...bodyRows], {
        x: 0.8,
        y: currentY + 0.1,
        w: 8.4,
        h: 2.1,
        border: { color: palette.cardBorder, pt: 1 },
      });
    }

    // 11. Default Bullet List Layout (Title Content, Cover, Conclusion)
    else if (slide.bullets && slide.bullets.length > 0) {
      const bulletItems = slide.bullets.map((bullet) => ({
        text: bullet,
        options: { fontSize: 13, color: palette.text, bullet: true, spaceAfter: 10 },
      }));

      s.addText(bulletItems, {
        x: 0.8,
        y: currentY + 0.1,
        w: 8.4,
        h: 2.2,
      });

      if (slide.cta) {
        s.addShape(pptx.ShapeType.roundRect, {
          x: 2.5,
          y: currentY + 2.0,
          w: 5.0,
          h: 0.5,
          rectRadius: 0.08,
          fill: { color: palette.accent },
        });
        s.addText(slide.cta.buttonText.toUpperCase(), {
          x: 2.5,
          y: currentY + 2.0,
          w: 5.0,
          h: 0.5,
          fontSize: 11,
          bold: true,
          color: palette.text,
          align: 'center',
        });
      }
    }

    // Speaker Notes
    if (slide.speakerNotes) {
      s.addNotes(slide.speakerNotes);
    }
  });

  const filename = `${presentation.title.replace(/[^a-zA-Z0-9_-]/g, '_')}_genspark.pptx`;
  pptx.writeFile({ fileName: filename });
}
