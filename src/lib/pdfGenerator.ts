import { jsPDF } from 'jspdf';
import { BrandKit, hexToRgb } from './brandKit';

export interface CVData {
  name: string;
  title: string;
  email?: string;
  phone?: string;
  location?: string;
  summary: string;
  experience: {
    role: string;
    company: string;
    period: string;
    bullets: string[];
  }[];
  education: {
    degree: string;
    school: string;
    period: string;
  }[];
  skills: string[];
  languages: string[];
}

export function generateStyledDocumentPDF(
  title: string,
  markdownContent: string,
  theme: 'light' | 'dark' | 'executive' = 'light',
  customBrandKit?: BrandKit
): void {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const W = 210;
  const H = 297;
  const ML = 18;
  const MR = 18;
  const MT = 24;
  const CW = W - ML - MR;
  let y = MT;

  const isDark = theme === 'dark';
  const isExec = theme === 'executive';

  let primaryColor: [number, number, number] = isDark
    ? [167, 139, 250]
    : isExec
    ? [5, 150, 105]
    : [124, 58, 237];

  let secondaryColor: [number, number, number] = isDark
    ? [56, 189, 248]
    : isExec
    ? [217, 119, 6]
    : [6, 182, 212];

  if (customBrandKit) {
    if (customBrandKit.primaryColor) primaryColor = hexToRgb(customBrandKit.primaryColor);
    if (customBrandKit.secondaryColor) secondaryColor = hexToRgb(customBrandKit.secondaryColor);
  }

  const textColor: [number, number, number] = isDark
    ? [228, 228, 231]
    : [24, 24, 37];

  const bgColor: [number, number, number] = isDark
    ? [13, 14, 23]
    : [255, 255, 255];

  const headerBg: [number, number, number] = isDark
    ? [24, 24, 37]
    : isExec
    ? [15, 23, 42]
    : [124, 58, 237];

  const applyPageBg = () => {
    if (isDark) {
      doc.setFillColor(...bgColor);
      doc.rect(0, 0, W, H, 'F');
    }
  };

  applyPageBg();

  // Header band
  doc.setFillColor(...headerBg);
  doc.rect(0, 0, W, 14, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.text('Cockpit Multi-IA Pro — Document Export', ML, 9);
  doc.text(new Date().toLocaleDateString('fr-FR'), W - MR, 9, { align: 'right' });

  // Document Title
  doc.setFontSize(18);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(...primaryColor);
  const titleLines = doc.splitTextToSize(title, CW);
  doc.text(titleLines, ML, y);
  y += titleLines.length * 7 + 4;

  doc.setDrawColor(isDark ? 50 : 228, isDark ? 50 : 228, isDark ? 70 : 231);
  doc.setLineWidth(0.5);
  doc.line(ML, y, W - MR, y);
  y += 6;

  const lines = markdownContent.split('\n');
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      y += 3;
      continue;
    }

    if (y > 270) {
      doc.addPage();
      applyPageBg();
      y = MT;
      doc.setFillColor(...headerBg);
      doc.rect(0, 0, W, 12, 'F');
    }

    if (line.startsWith('# ')) {
      y += 4;
      doc.setFontSize(16);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(...primaryColor);
      const wrapped = doc.splitTextToSize(line.slice(2), CW);
      doc.text(wrapped, ML, y);
      y += wrapped.length * 7 + 2;
    } else if (line.startsWith('## ')) {
      y += 3;
      doc.setFontSize(13);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(...secondaryColor);
      const wrapped = doc.splitTextToSize(line.slice(3), CW);
      doc.text(wrapped, ML, y);
      y += wrapped.length * 6 + 2;
    } else if (line.startsWith('### ')) {
      y += 2;
      doc.setFontSize(11);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(...textColor);
      doc.text(line.slice(4), ML, y);
      y += 5;
    } else if (line.startsWith('- ') || line.startsWith('• ') || line.startsWith('* ')) {
      doc.setFontSize(10);
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(...textColor);
      const clean = line.replace(/^[-*•]\s+/, '').replace(/\*\*/g, '');
      doc.setFillColor(...primaryColor);
      doc.circle(ML + 1, y - 1, 0.8, 'F');
      const wrapped = doc.splitTextToSize(clean, CW - 6);
      doc.text(wrapped, ML + 5, y);
      y += wrapped.length * 5 + 1;
    } else {
      doc.setFontSize(10);
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(...textColor);
      const clean = line.replace(/\*\*/g, '').replace(/\*/g, '').replace(/`/g, '');
      const wrapped = doc.splitTextToSize(clean, CW);
      doc.text(wrapped, ML, y);
      y += wrapped.length * 5 + 1;
    }
  }

  // Footer on each page
  const pageCount = doc.getNumberOfPages();
  for (let i = 1; i <= pageCount; i++) {
    doc.setPage(i);
    doc.setFillColor(isDark ? 20 : 244, isDark ? 20 : 244, isDark ? 30 : 245);
    doc.rect(0, 287, W, 10, 'F');
    doc.setFontSize(8);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(isDark ? 160 : 113, isDark ? 160 : 113, isDark ? 170 : 122);
    doc.text('Généré avec Cockpit Multi-IA Pro', ML, 293);
    doc.text(`Page ${i} / ${pageCount}`, W - MR, 293, { align: 'right' });
  }

  const safeFilename = `${title.replace(/[^a-z0-9]/gi, '_').toLowerCase() || 'document'}_${theme}.pdf`;
  doc.save(safeFilename);
}

export function generateConversationPDF(title: string, messages: any[], modelName?: string): void {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const W = 210;
  const ML = 16;
  const MR = 16;
  const MT = 22;
  const CW = W - ML - MR;
  let y = MT;

  const violet = [124, 58, 237] as const;
  const userColor = [37, 99, 235] as const;
  const assistantColor = [13, 148, 136] as const;
  const dark = [24, 24, 37] as const;
  const grey = [113, 113, 122] as const;

  // Top header banner
  doc.setFillColor(...violet);
  doc.rect(0, 0, W, 14, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.text('Cockpit Multi-IA v13 — Export Chat PDF', ML, 9);
  doc.text(new Date().toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric' }), W - MR, 9, { align: 'right' });

  // Conversation Title
  doc.setFontSize(16);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(...violet);
  const titleLines = doc.splitTextToSize(title || 'Export de Conversation', CW);
  doc.text(titleLines, ML, y);
  y += titleLines.length * 6.5 + 2;

  if (modelName) {
    doc.setFontSize(9);
    doc.setFont('helvetica', 'italic');
    doc.setTextColor(...grey);
    doc.text(`Modèle principal utilisé : ${modelName}`, ML, y);
    y += 5;
  }

  doc.setDrawColor(228, 228, 231);
  doc.setLineWidth(0.4);
  doc.line(ML, y, W - MR, y);
  y += 6;

  for (const msg of messages) {
    if (y > 260) {
      doc.addPage();
      y = MT;
      doc.setFillColor(...violet);
      doc.rect(0, 0, W, 12, 'F');
    }

    const isUser = msg.role === 'user';
    const sender = isUser ? '👤 Utilisateur' : `🤖 ${msg.model || modelName || 'Assistant IA'}`;
    const badgeColor = isUser ? userColor : assistantColor;

    // Sender pill / badge
    doc.setFillColor(badgeColor[0], badgeColor[1], badgeColor[2]);
    doc.roundedRect(ML, y, 50, 6, 1.5, 1.5, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.text(sender, ML + 3, y + 4.2);

    if (msg.time) {
      doc.setTextColor(...grey);
      doc.setFont('helvetica', 'normal');
      doc.text(msg.time, ML + 54, y + 4.2);
    }

    y += 9;

    // Message Content
    const content = msg.content || '';
    const lines = content.split('\n');

    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line) {
        y += 2.5;
        continue;
      }

      if (y > 265) {
        doc.addPage();
        y = MT;
        doc.setFillColor(...violet);
        doc.rect(0, 0, W, 12, 'F');
      }

      doc.setFontSize(9.5);
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(...dark);
      const clean = line.replace(/\*\*/g, '').replace(/\*/g, '').replace(/`/g, '');
      const wrapped = doc.splitTextToSize(clean, CW - 4);
      doc.text(wrapped, ML + 2, y);
      y += wrapped.length * 4.5 + 1;
    }

    y += 5;
    doc.setDrawColor(244, 244, 245);
    doc.setLineWidth(0.2);
    doc.line(ML, y, W - MR, y);
    y += 4;
  }

  // Footer page numbers
  const pageCount = doc.getNumberOfPages();
  for (let i = 1; i <= pageCount; i++) {
    doc.setPage(i);
    doc.setFillColor(244, 244, 245);
    doc.rect(0, 287, W, 10, 'F');
    doc.setFontSize(8);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(...grey);
    doc.text('Cockpit Multi-IA v13 • Document officiel', ML, 293);
    doc.text(`Page ${i} / ${pageCount}`, W - MR, 293, { align: 'right' });
  }

  const safeFilename = `Chat_${(title || 'conversation').replace(/[^a-z0-9]/gi, '_').toLowerCase()}_${Date.now()}.pdf`;
  doc.save(safeFilename);
}

export function generateMessagePDF(messageContent: string, senderName: string = 'Assistant IA', modelName?: string): void {
  generateStyledDocumentPDF(`Réponse ${senderName}${modelName ? ` (${modelName})` : ''}`, messageContent);
}

export function generateCurriculumVitaePDF(cv: CVData): void {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const W = 210;
  const H = 297;
  const SIDEBAR_W = 68;

  const violet = [124, 58, 237] as const;
  const dark = [19, 19, 31] as const;
  const grey = [113, 113, 122] as const;
  const white = [255, 255, 255] as const;
  const lightViolet = [221, 214, 254] as const;

  // Sidebar background
  doc.setFillColor(...dark);
  doc.rect(0, 0, SIDEBAR_W, H, 'F');

  let sy = 22;
  const sx = 10;
  const SW = SIDEBAR_W - 20;

  // Name & Title in sidebar
  doc.setTextColor(...white);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  const nameLines = doc.splitTextToSize(cv.name, SW);
  doc.text(nameLines, sx, sy);
  sy += nameLines.length * 6 + 2;

  if (cv.title) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.setTextColor(...lightViolet);
    const titleLines = doc.splitTextToSize(cv.title, SW);
    doc.text(titleLines, sx, sy);
    sy += titleLines.length * 5 + 6;
  }

  const drawSidebarSection = (label: string) => {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(...lightViolet);
    doc.text(label.toUpperCase(), sx, sy);
    sy += 1.5;
    doc.setDrawColor(...lightViolet);
    doc.setLineWidth(0.3);
    doc.line(sx, sy, SIDEBAR_W - 10, sy);
    sy += 4.5;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(...white);
  };

  // Contacts
  const contacts = [cv.email, cv.phone, cv.location].filter(Boolean) as string[];
  if (contacts.length > 0) {
    drawSidebarSection('Contact');
    contacts.forEach((c) => {
      const wrapped = doc.splitTextToSize(c, SW);
      doc.text(wrapped, sx, sy);
      sy += wrapped.length * 4 + 1.5;
    });
    sy += 4;
  }

  // Skills
  if (cv.skills && cv.skills.length > 0) {
    drawSidebarSection('Compétences');
    cv.skills.forEach((s) => {
      const wrapped = doc.splitTextToSize(`• ${s}`, SW);
      doc.text(wrapped, sx, sy);
      sy += wrapped.length * 4 + 1;
    });
    sy += 4;
  }

  // Languages
  if (cv.languages && cv.languages.length > 0) {
    drawSidebarSection('Langues');
    cv.languages.forEach((l) => {
      doc.text(`• ${l}`, sx, sy);
      sy += 4.5;
    });
  }

  // Main Column
  const MX = SIDEBAR_W + 12;
  const CW = W - MX - 14;
  let y = 22;

  const drawMainSection = (label: string) => {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.setTextColor(...violet);
    doc.text(label.toUpperCase(), MX, y);
    y += 1.5;
    doc.setDrawColor(...violet);
    doc.setLineWidth(0.4);
    doc.line(MX, y, W - 14, y);
    y += 6;
  };

  // Summary / Profile
  if (cv.summary) {
    drawMainSection('Profil Professionnel');
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(39, 39, 42);
    const wrapped = doc.splitTextToSize(cv.summary, CW);
    doc.text(wrapped, MX, y);
    y += wrapped.length * 4.8 + 6;
  }

  // Experience
  if (cv.experience && cv.experience.length > 0) {
    drawMainSection('Expérience Professionnelle');
    cv.experience.forEach((exp) => {
      if (y > 260) {
        doc.addPage();
        doc.setFillColor(...dark);
        doc.rect(0, 0, SIDEBAR_W, H, 'F');
        y = 22;
      }

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10.5);
      doc.setTextColor(24, 24, 27);
      doc.text(exp.role, MX, y);

      if (exp.period) {
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8.5);
        doc.setTextColor(...grey);
        doc.text(exp.period, W - 14, y, { align: 'right' });
      }
      y += 4.5;

      if (exp.company) {
        doc.setFont('helvetica', 'italic');
        doc.setFontSize(9);
        doc.setTextColor(...violet);
        doc.text(exp.company, MX, y);
        y += 4.5;
      }

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9);
      doc.setTextColor(39, 39, 42);
      exp.bullets.forEach((b) => {
        const wrapped = doc.splitTextToSize(`– ${b}`, CW - 2);
        doc.text(wrapped, MX + 2, y);
        y += wrapped.length * 4.4 + 0.8;
      });
      y += 4;
    });
  }

  // Education
  if (cv.education && cv.education.length > 0) {
    if (y > 250) {
      doc.addPage();
      doc.setFillColor(...dark);
      doc.rect(0, 0, SIDEBAR_W, H, 'F');
      y = 22;
    }
    drawMainSection('Formation & Diplômes');
    cv.education.forEach((edu) => {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10);
      doc.setTextColor(24, 24, 27);
      doc.text(edu.degree, MX, y);

      if (edu.period) {
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8.5);
        doc.setTextColor(...grey);
        doc.text(edu.period, W - 14, y, { align: 'right' });
      }
      y += 4.5;

      if (edu.school) {
        doc.setFont('helvetica', 'italic');
        doc.setFontSize(9);
        doc.setTextColor(...violet);
        doc.text(edu.school, MX, y);
        y += 5;
      }
    });
  }

  const filename = `CV_${cv.name.replace(/[^a-z0-9]/gi, '_')}.pdf`;
  doc.save(filename);
}
