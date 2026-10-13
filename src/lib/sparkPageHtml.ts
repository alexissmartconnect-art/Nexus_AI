import { SparkPage } from '../types/genspark';

export function generateStandaloneSparkPageHtml(page: SparkPage): string {
  return `<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${escapeHtml(page.title)} — GenSpark AI SparkPage</title>
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@300;400;500;600;700;800&family=JetBrains+Mono:wght@400;600&display=swap" rel="stylesheet">
  <style>
    :root {
      --bg: #090a10;
      --surface: #10121d;
      --card-border: rgba(255, 255, 255, 0.08);
      --text: #f4f4f5;
      --text-muted: #a1a1aa;
      --accent: #8b5cf6;
      --accent-gradient: linear-gradient(135deg, #8b5cf6, #38bdf8);
      --highlight: #38bdf8;
      --success: #34d399;
      --warning: #fbbf24;
    }

    * {
      box-sizing: border-box;
      margin: 0;
      padding: 0;
    }

    body {
      background: var(--bg);
      color: var(--text);
      font-family: 'Plus Jakarta Sans', sans-serif;
      line-height: 1.6;
      padding: 0;
      margin: 0;
    }

    /* Top Banner */
    .top-header {
      position: sticky;
      top: 0;
      z-index: 50;
      background: rgba(9, 10, 16, 0.85);
      backdrop-filter: blur(16px);
      border-bottom: 1px solid var(--card-border);
      padding: 14px 28px;
      display: flex;
      align-items: center;
      justify-content: space-between;
    }

    .brand-group {
      display: flex;
      align-items: center;
      gap: 10px;
    }

    .brand-icon {
      width: 28px;
      height: 28px;
      border-radius: 8px;
      background: var(--accent-gradient);
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 14px;
      color: #fff;
    }

    .brand-name {
      font-size: 14px;
      font-weight: 800;
      letter-spacing: -0.02em;
    }

    .brand-tag {
      background: rgba(139, 92, 246, 0.15);
      border: 1px solid rgba(139, 92, 246, 0.3);
      color: #c4b5fd;
      font-size: 10px;
      font-weight: 700;
      text-transform: uppercase;
      padding: 2px 8px;
      border-radius: 9999px;
    }

    .btn-print {
      background: var(--surface);
      border: 1px solid var(--card-border);
      color: var(--text);
      padding: 6px 14px;
      border-radius: 8px;
      font-size: 12px;
      font-weight: 600;
      cursor: pointer;
      display: flex;
      align-items: center;
      gap: 6px;
    }

    .btn-print:hover {
      border-color: var(--accent);
    }

    /* Layout Wrapper */
    .layout-container {
      max-width: 1200px;
      margin: 0 auto;
      padding: 40px 24px 80px;
      display: grid;
      grid-template-columns: 260px 1fr;
      gap: 40px;
      position: relative;
    }

    @media (max-width: 900px) {
      .layout-container {
        grid-template-columns: 1fr;
      }
      .toc-sidebar {
        display: none;
      }
    }

    /* Sticky Table of Contents */
    .toc-sidebar {
      position: sticky;
      top: 90px;
      height: fit-content;
      background: var(--surface);
      border: 1px solid var(--card-border);
      border-radius: 16px;
      padding: 20px;
    }

    .toc-title {
      font-size: 11px;
      font-weight: 800;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      color: var(--highlight);
      margin-bottom: 12px;
    }

    .toc-list {
      list-style: none;
      display: flex;
      flex-direction: column;
      gap: 8px;
    }

    .toc-link {
      font-size: 12px;
      color: var(--text-muted);
      text-decoration: none;
      transition: color 0.2s;
      display: block;
      padding: 4px 8px;
      border-radius: 6px;
    }

    .toc-link:hover {
      color: #fff;
      background: rgba(255, 255, 255, 0.05);
    }

    /* Main Article */
    .main-content {
      min-width: 0;
      display: flex;
      flex-direction: column;
      gap: 32px;
    }

    /* Header Hero */
    .page-hero {
      background: linear-gradient(180deg, rgba(139, 92, 246, 0.08) 0%, rgba(9, 10, 16, 0) 100%);
      border: 1px solid var(--card-border);
      border-radius: 24px;
      padding: 36px;
    }

    .meta-badges {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px;
      margin-bottom: 16px;
    }

    .meta-badge {
      font-size: 11px;
      font-weight: 700;
      padding: 3px 10px;
      border-radius: 6px;
      background: rgba(255, 255, 255, 0.05);
      border: 1px solid var(--card-border);
      color: var(--text-muted);
    }

    .meta-badge.category {
      background: rgba(56, 189, 248, 0.1);
      border-color: rgba(56, 189, 248, 0.3);
      color: var(--highlight);
    }

    .hero-title {
      font-size: 34px;
      font-weight: 800;
      line-height: 1.2;
      letter-spacing: -0.02em;
      margin-bottom: 12px;
    }

    .hero-subtitle {
      font-size: 16px;
      color: var(--text-muted);
      line-height: 1.5;
    }

    /* Executive Key Takeaways */
    .takeaways-box {
      background: rgba(139, 92, 246, 0.06);
      border: 1px solid rgba(139, 92, 246, 0.25);
      border-radius: 20px;
      padding: 24px;
    }

    .takeaways-header {
      font-size: 13px;
      font-weight: 800;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      color: #c4b5fd;
      display: flex;
      align-items: center;
      gap: 8px;
      margin-bottom: 14px;
    }

    .takeaway-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
      gap: 12px;
    }

    .takeaway-item {
      background: rgba(0, 0, 0, 0.2);
      border: 1px solid rgba(255, 255, 255, 0.05);
      border-radius: 12px;
      padding: 14px;
      font-size: 13px;
      color: #e4e4e7;
      display: flex;
      align-items: flex-start;
      gap: 10px;
    }

    .takeaway-check {
      color: var(--success);
      font-weight: bold;
      flex-shrink: 0;
    }

    /* Section Card */
    .section-card {
      background: var(--surface);
      border: 1px solid var(--card-border);
      border-radius: 20px;
      padding: 32px;
      scroll-margin-top: 80px;
    }

    .section-title {
      font-size: 22px;
      font-weight: 800;
      letter-spacing: -0.01em;
      margin-bottom: 16px;
      color: #fff;
      display: flex;
      align-items: center;
      gap: 10px;
    }

    .section-body {
      font-size: 14px;
      color: #d4d4d8;
      line-height: 1.7;
    }

    .section-body p {
      margin-bottom: 14px;
    }

    .section-body ul {
      margin-left: 20px;
      margin-bottom: 14px;
    }

    .section-body li {
      margin-bottom: 6px;
    }

    /* Pros Cons block */
    .pros-cons-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 16px;
      margin-top: 20px;
    }

    @media (max-width: 600px) {
      .pros-cons-grid {
        grid-template-columns: 1fr;
      }
    }

    .pc-card {
      padding: 16px;
      border-radius: 12px;
      font-size: 13px;
    }

    .pc-card.pros {
      background: rgba(16, 185, 129, 0.05);
      border: 1px solid rgba(16, 185, 129, 0.2);
    }

    .pc-card.cons {
      background: rgba(244, 63, 94, 0.05);
      border: 1px solid rgba(244, 63, 94, 0.2);
    }

    .pc-title {
      font-weight: 700;
      margin-bottom: 8px;
    }

    .pc-card.pros .pc-title { color: #34d399; }
    .pc-card.cons .pc-title { color: #f87171; }

    /* Footer */
    .doc-footer {
      border-top: 1px solid var(--card-border);
      padding: 30px 0 0;
      font-size: 12px;
      color: var(--text-muted);
      display: flex;
      justify-content: space-between;
      align-items: center;
    }

    @media print {
      .top-header, .toc-sidebar, .btn-print {
        display: none !important;
      }
      body {
        background: #fff;
        color: #000;
      }
      .section-card, .takeaways-box, .page-hero {
        border-color: #ddd;
        background: #fff;
        color: #000;
      }
      .hero-title, .section-title {
        color: #000;
      }
    }
  </style>
</head>
<body>

  <!-- Top Header -->
  <header class="top-header">
    <div class="brand-group">
      <div class="brand-icon">⚡</div>
      <div class="brand-name">GenSpark SparkPage</div>
      <span class="brand-tag">Executive AI Dossier</span>
    </div>
    <button class="btn-print" onclick="window.print()">
      🖨️ Imprimer / Sauvegarder PDF
    </button>
  </header>

  <!-- Content Container -->
  <div class="layout-container">
    
    <!-- Table of Contents -->
    <aside class="toc-sidebar">
      <div class="toc-title">📑 Sommaire Interactif</div>
      <ul class="toc-list">
        <li><a href="#executive" class="toc-link">⚡ Résumé Exécutif</a></li>
        ${page.sections.map((s, idx) => `<li><a href="#section-${s.id || idx}" class="toc-link">${idx + 1}. ${escapeHtml(s.title)}</a></li>`).join('')}
      </ul>
    </aside>

    <!-- Main article -->
    <main class="main-content">
      
      <!-- Page Hero -->
      <section class="page-hero">
        <div class="meta-badges">
          <span class="meta-badge category">⚡ ${escapeHtml(page.category || 'Recherche & Stratégie')}</span>
          <span class="meta-badge">⏱️ ${escapeHtml(page.readTime || '5 min de lecture')}</span>
          <span class="meta-badge">👤 ${escapeHtml(page.author || 'GenSpark Multi-IA')}</span>
          <span class="meta-badge">📅 ${escapeHtml(page.date || new Date().toLocaleDateString('fr-FR'))}</span>
        </div>
        <h1 class="hero-title">${escapeHtml(page.title)}</h1>
        <p class="hero-subtitle">${escapeHtml(page.subtitle)}</p>
      </section>

      <!-- Key Takeaways -->
      <section id="executive" class="takeaways-box">
        <div class="takeaways-header">
          <span>✨ Points Clés & Conclusions Exécutives</span>
        </div>
        <div class="takeaway-grid">
          ${(page.keyTakeaways || []).map(t => `
            <div class="takeaway-item">
              <span class="takeaway-check">✓</span>
              <span>${escapeHtml(t)}</span>
            </div>
          `).join('')}
        </div>
      </section>

      <!-- Sections -->
      ${page.sections.map((section, idx) => `
        <article id="section-${section.id || idx}" class="section-card">
          <h2 class="section-title">
            <span>${idx + 1}.</span>
            <span>${escapeHtml(section.title)}</span>
          </h2>
          <div class="section-body">
            ${formatMarkdownSimple(section.contentMarkdown)}
          </div>

          ${section.prosCons ? `
            <div class="pros-cons-grid">
              <div class="pc-card pros">
                <div class="pc-title">✓ Avantages & Opportunités</div>
                <ul>
                  ${section.prosCons.pros.map(p => `<li>${escapeHtml(p)}</li>`).join('')}
                </ul>
              </div>
              <div class="pc-card cons">
                <div class="pc-title">⚠️ Risques & Défis</div>
                <ul>
                  ${section.prosCons.cons.map(c => `<li>${escapeHtml(c)}</li>`).join('')}
                </ul>
              </div>
            </div>
          ` : ''}
        </article>
      `).join('')}

      <!-- Footer -->
      <footer class="doc-footer">
        <div>Généré par Cockpit Multi-IA Pro — Moteur GenSpark SparkPages</div>
        <div>Édition Officielle ${new Date().getFullYear()}</div>
      </footer>

    </main>
  </div>

</body>
</html>`;
}

function escapeHtml(text: string): string {
  if (!text) return '';
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function formatMarkdownSimple(content: string): string {
  if (!content) return '';
  return content
    .split('\n\n')
    .map((block) => {
      const trimmed = block.trim();
      if (!trimmed) return '';
      if (trimmed.startsWith('- ') || trimmed.startsWith('* ')) {
        const items = trimmed.split('\n').map((li) => `<li>${escapeHtml(li.replace(/^[-*]\s+/, ''))}</li>`).join('');
        return `<ul>${items}</ul>`;
      }
      return `<p>${escapeHtml(trimmed)}</p>`;
    })
    .join('');
}
