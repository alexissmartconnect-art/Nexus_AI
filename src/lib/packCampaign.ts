import JSZip from 'jszip';
import pptxgen from 'pptxgenjs';
import { jsPDF } from 'jspdf';
import { BrandKit, hexToRgb } from './brandKit';

export interface CampaignPackData {
  title: string;
  markdownContent: string;
  pdfTheme?: 'light' | 'dark' | 'executive';
  brandKit?: BrandKit;
  linkedinPost?: {
    hook: string;
    body: string;
    callToAction: string;
    hashtags: string[];
    fullPost?: string;
  } | null;
  instagramCarousel?: Array<{
    slideNumber: number;
    title: string;
    content: string;
  }> | null;
  slides?: Array<{
    title: string;
    subtitle?: string;
    badge?: string;
    bullets?: string[];
    speakerNotes?: string;
    metrics?: Array<{ value: string; label: string; subtext?: string }>;
  }>;
}

export async function generateCampaignPackZip(data: CampaignPackData): Promise<Blob> {
  const zip = new JSZip();
  const folderName = (data.title || 'Campagne_GenSpark')
    .replace(/[^a-z0-9_]/gi, '_')
    .slice(0, 30);

  // 1. Generate PDF Document
  const pdfDoc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const W = 210;
  const H = 297;
  const ML = 18;
  const MR = 18;
  const CW = W - ML - MR;
  let y = 24;

  const isDark = data.pdfTheme === 'dark';
  const isExec = data.pdfTheme === 'executive';

  let primaryColor: [number, number, number] = isDark
    ? [167, 139, 250]
    : isExec
    ? [5, 150, 105]
    : [124, 58, 237];

  if (data.brandKit?.primaryColor) {
    primaryColor = hexToRgb(data.brandKit.primaryColor);
  }

  if (isDark) {
    pdfDoc.setFillColor(13, 14, 23);
    pdfDoc.rect(0, 0, W, H, 'F');
  }

  // Top header band
  pdfDoc.setFillColor(isDark ? 24 : isExec ? 15 : 124, isDark ? 24 : isExec ? 23 : 58, isDark ? 37 : isExec ? 42 : 237);
  pdfDoc.rect(0, 0, W, 14, 'F');
  pdfDoc.setTextColor(255, 255, 255);
  pdfDoc.setFont('helvetica', 'bold');
  pdfDoc.setFontSize(9);
  pdfDoc.text(data.brandKit?.brandName || 'GenSpark Multi-IA Campaign Pack', ML, 9);
  pdfDoc.text(new Date().toLocaleDateString('fr-FR'), W - MR, 9, { align: 'right' });

  // Title
  pdfDoc.setFontSize(18);
  pdfDoc.setFont('helvetica', 'bold');
  pdfDoc.setTextColor(...primaryColor);
  const titleLines = pdfDoc.splitTextToSize(data.title || 'Dossier de Campagne', CW);
  pdfDoc.text(titleLines, ML, y);
  y += titleLines.length * 7 + 4;

  pdfDoc.setDrawColor(200, 200, 210);
  pdfDoc.setLineWidth(0.5);
  pdfDoc.line(ML, y, W - MR, y);
  y += 6;

  pdfDoc.setFontSize(10);
  pdfDoc.setFont('helvetica', 'normal');
  pdfDoc.setTextColor(isDark ? 220 : 30, isDark ? 220 : 30, isDark ? 230 : 30);

  const lines = (data.markdownContent || '').split('\n');
  for (const line of lines) {
    if (y > H - 20) {
      pdfDoc.addPage();
      if (isDark) {
        pdfDoc.setFillColor(13, 14, 23);
        pdfDoc.rect(0, 0, W, H, 'F');
      }
      y = 20;
    }

    const clean = line.replace(/[*#_`]/g, '').trim();
    if (!clean) {
      y += 3;
      continue;
    }

    if (line.startsWith('# ')) {
      pdfDoc.setFont('helvetica', 'bold');
      pdfDoc.setFontSize(14);
      pdfDoc.setTextColor(...primaryColor);
      pdfDoc.text(clean, ML, y);
      y += 7;
      pdfDoc.setFont('helvetica', 'normal');
      pdfDoc.setFontSize(10);
      pdfDoc.setTextColor(isDark ? 220 : 30, isDark ? 220 : 30, isDark ? 230 : 30);
    } else if (line.startsWith('## ')) {
      pdfDoc.setFont('helvetica', 'bold');
      pdfDoc.setFontSize(12);
      pdfDoc.setTextColor(isDark ? 147 : 16, isDark ? 197 : 185, isDark ? 253 : 129);
      pdfDoc.text(clean, ML, y);
      y += 6;
      pdfDoc.setFont('helvetica', 'normal');
      pdfDoc.setFontSize(10);
      pdfDoc.setTextColor(isDark ? 220 : 30, isDark ? 220 : 30, isDark ? 230 : 30);
    } else {
      const splitText = pdfDoc.splitTextToSize(clean, CW);
      pdfDoc.text(splitText, ML, y);
      y += splitText.length * 5;
    }
  }

  const pdfArrayBuffer = pdfDoc.output('arraybuffer');
  zip.file(`${folderName}_Dossier.pdf`, pdfArrayBuffer);

  // 2. Generate PowerPoint PPTX
  const pptx = new pptxgen();
  pptx.layout = 'LAYOUT_16x9';
  pptx.title = data.title;
  pptx.author = data.brandKit?.brandName || 'GenSpark Multi-IA';

  const slidesToRender = data.slides || [
    {
      title: data.title,
      subtitle: 'Dossier & Présentation de Campagne',
      badge: 'STRATÉGIE',
      bullets: ['Document généré par GenSpark Multi-IA Studio', 'Exportation haute qualité'],
    },
  ];

  slidesToRender.forEach((s, idx) => {
    const slide = pptx.addSlide();
    slide.background = { color: '0D0E17' };

    // Header Badge
    if (s.badge) {
      slide.addText(s.badge.toUpperCase(), {
        x: 0.8,
        y: 0.5,
        w: 3.0,
        h: 0.3,
        fontSize: 10,
        color: '06B6D4',
        bold: true,
      });
    }

    // Slide Title
    slide.addText(s.title || `Slide #${idx + 1}`, {
      x: 0.8,
      y: s.badge ? 0.8 : 0.6,
      w: 8.5,
      h: 0.8,
      fontSize: 22,
      color: 'FFFFFF',
      bold: true,
    });

    if (s.subtitle) {
      slide.addText(s.subtitle, {
        x: 0.8,
        y: 1.6,
        w: 8.5,
        h: 0.5,
        fontSize: 14,
        color: 'A1A1AA',
      });
    }

    if (s.bullets && s.bullets.length > 0) {
      const bulletItems = s.bullets.map((b) => ({
        text: b,
        options: { fontSize: 13, color: 'E4E4E7', bullet: true, breakLine: true },
      }));
      slide.addText(bulletItems, {
        x: 0.8,
        y: 2.2,
        w: 8.5,
        h: 3.5,
      });
    }

    if (s.speakerNotes) {
      slide.addNotes(s.speakerNotes);
    }
  });

  const pptxBase64 = await pptx.write({ outputType: 'base64' });
  zip.file(`${folderName}_Presentation.pptx`, pptxBase64, { base64: true });

  // 3. Raw Markdown Content File
  zip.file(`${folderName}_Source.md`, data.markdownContent || `# ${data.title}\n\nContenu indisponible.`);

  // 4. Social Media Posts File
  let socialContent = `# 📲 PACK RESEAUX SOCIAUX — ${data.title.toUpperCase()}\n\n`;
  if (data.linkedinPost) {
    socialContent += `## 🚀 POST LINKEDIN VIRAL\n\n`;
    socialContent += data.linkedinPost.fullPost ||
      `${data.linkedinPost.hook}\n\n${data.linkedinPost.body}\n\n🎯 ${data.linkedinPost.callToAction}\n\n${data.linkedinPost.hashtags.join(' ')}`;
    socialContent += `\n\n---\n\n`;
  }

  if (data.instagramCarousel && data.instagramCarousel.length > 0) {
    socialContent += `## 📸 CARROUSEL INSTAGRAM / LINKEDIN (${data.instagramCarousel.length} SLIDES)\n\n`;
    data.instagramCarousel.forEach((slide) => {
      socialContent += `### SLIDE #${slide.slideNumber} : ${slide.title}\n${slide.content}\n\n`;
    });
  }

  zip.file(`Posts_Reseaux_Sociaux.md`, socialContent);

  // 5. README / Campaign Brief
  const readmeContent = `========================================================================
🚀 GENSPARK MULTI-IA — KIT DE CAMPAGNE COMPLET
========================================================================
Titre de la Campagne : ${data.title}
Date de Génération   : ${new Date().toLocaleString('fr-FR')}
Entreprise / Marque  : ${data.brandKit?.brandName || 'GenSpark Enterprise'}

CONTENU DE CE PACK (.ZIP) :
1. ${folderName}_Dossier.pdf      -> Document PDF structuré prêt à diffuser.
2. ${folderName}_Presentation.pptx -> Deck PowerPoint 16:9 entièrement modifiable.
3. ${folderName}_Source.md        -> Fichier Markdown brut réutilisable.
4. Posts_Reseaux_Sociaux.md       -> Posts LinkedIn & Carrousels Instagram.
5. README_CAMPAGNE.txt            -> Fichier de synthèse explicatif (ce fichier).

CONSEILS D'EXPLOITATION :
• Ouvrez le fichier .pptx dans Microsoft PowerPoint ou Google Slides pour personnaliser les graphiques.
• Copiez-collez les textes de Posts_Reseaux_Sociaux.md directement dans vos outils de programmation (Buffer, Hootsuite, LinkedIn).
========================================================================
Généré par GenSpark Multi-IA Studio Engine.
`;

  zip.file(`README_CAMPAGNE.txt`, readmeContent);

  return await zip.generateAsync({ type: 'blob' });
}
