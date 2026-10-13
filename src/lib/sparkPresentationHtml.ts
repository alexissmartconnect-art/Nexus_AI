import { SparkPresentation, SparkSlide } from '../types/genspark';

export function generateStandaloneSlideDeckHtml(presentation: SparkPresentation): string {
  const presentationJson = JSON.stringify(presentation);

  return `<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${escapeHtml(presentation.title)} — GenSpark AI Presentation</title>
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@300;400;500;600;700;800&family=JetBrains+Mono:wght@400;600&display=swap" rel="stylesheet">
  <style>
    :root {
      --bg: #07080f;
      --card-bg: rgba(255, 255, 255, 0.03);
      --card-border: rgba(255, 255, 255, 0.08);
      --text: #f4f4f5;
      --text-muted: #a1a1aa;
      --accent: #8b5cf6;
      --accent-gradient: linear-gradient(135deg, #8b5cf6, #38bdf8);
      --highlight: #38bdf8;
    }

    body[data-theme="emerald"] {
      --bg: #05130e;
      --card-bg: rgba(16, 185, 129, 0.04);
      --card-border: rgba(16, 185, 129, 0.15);
      --accent: #10b981;
      --accent-gradient: linear-gradient(135deg, #10b981, #f59e0b);
      --highlight: #34d399;
    }

    body[data-theme="cyber"] {
      --bg: #070b1e;
      --card-bg: rgba(59, 130, 246, 0.05);
      --card-border: rgba(59, 130, 246, 0.2);
      --accent: #3b82f6;
      --accent-gradient: linear-gradient(135deg, #3b82f6, #ec4899);
      --highlight: #60a5fa;
    }

    body[data-theme="sunset"] {
      --bg: #120909;
      --card-bg: rgba(244, 63, 94, 0.04);
      --card-border: rgba(244, 63, 94, 0.15);
      --accent: #f43f5e;
      --accent-gradient: linear-gradient(135deg, #f43f5e, #f59e0b);
      --highlight: #fb923c;
    }

    body[data-theme="quartz"] {
      --bg: #f8fafc;
      --card-bg: #ffffff;
      --card-border: rgba(0, 0, 0, 0.08);
      --text: #0f172a;
      --text-muted: #64748b;
      --accent: #6366f1;
      --accent-gradient: linear-gradient(135deg, #6366f1, #0284c7);
      --highlight: #0284c7;
    }

    * {
      box-sizing: border-box;
      margin: 0;
      padding: 0;
      user-select: none;
    }

    body {
      background: var(--bg);
      color: var(--text);
      font-family: 'Plus Jakarta Sans', sans-serif;
      overflow: hidden;
      width: 100vw;
      height: 100vh;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      transition: background 0.3s ease, color 0.3s ease;
    }

    /* Top Navigation bar */
    .top-bar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 12px 24px;
      background: rgba(0, 0, 0, 0.3);
      backdrop-filter: blur(12px);
      border-bottom: 1px solid var(--card-border);
      z-index: 50;
      height: 54px;
    }

    .brand {
      display: flex;
      align-items: center;
      gap: 8px;
      font-size: 13px;
      font-weight: 700;
      letter-spacing: -0.01em;
    }

    .brand-pill {
      background: var(--accent-gradient);
      color: #fff;
      font-size: 10px;
      font-weight: 800;
      padding: 2px 7px;
      border-radius: 9999px;
      text-transform: uppercase;
    }

    .deck-title {
      font-size: 13px;
      font-weight: 600;
      color: var(--text-muted);
      max-width: 40vw;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .actions {
      display: flex;
      align-items: center;
      gap: 8px;
    }

    .btn {
      background: var(--card-bg);
      border: 1px solid var(--card-border);
      color: var(--text);
      padding: 6px 12px;
      border-radius: 8px;
      font-size: 12px;
      font-weight: 600;
      cursor: pointer;
      display: flex;
      align-items: center;
      gap: 6px;
      transition: all 0.2s;
    }

    .btn:hover {
      border-color: var(--accent);
      transform: translateY(-1px);
    }

    /* Main Presentation Canvas (16:9 Aspect Ratio) */
    .stage-container {
      flex: 1;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 20px;
      position: relative;
    }

    .slide-viewport {
      width: 100%;
      max-width: 1200px;
      aspect-ratio: 16 / 9;
      background: var(--card-bg);
      border: 1px solid var(--card-border);
      border-radius: 24px;
      box-shadow: 0 25px 50px -12px rgba(0, 0, 0, 0.5);
      position: relative;
      overflow: hidden;
      display: flex;
      flex-direction: column;
      padding: 48px;
      backdrop-filter: blur(16px);
      transition: all 0.3s cubic-bezier(0.16, 1, 0.3, 1);
    }

    /* Slide Content Styles */
    .slide-badge {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      background: rgba(139, 92, 246, 0.12);
      border: 1px solid var(--card-border);
      color: var(--highlight);
      font-size: 11px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      padding: 4px 12px;
      border-radius: 9999px;
      margin-bottom: 16px;
      width: fit-content;
    }

    .slide-title {
      font-size: 38px;
      font-weight: 800;
      line-height: 1.15;
      letter-spacing: -0.02em;
      margin-bottom: 12px;
    }

    .slide-title span {
      background: var(--accent-gradient);
      -webkit-background-clip: text;
      -webkit-text-fill-color: transparent;
    }

    .slide-subtitle {
      font-size: 16px;
      color: var(--text-muted);
      line-height: 1.5;
      max-width: 700px;
      margin-bottom: 32px;
    }

    /* Layout specific */
    .grid-3 {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 20px;
      margin-top: auto;
      margin-bottom: auto;
    }

    .grid-card {
      background: rgba(255, 255, 255, 0.02);
      border: 1px solid var(--card-border);
      border-radius: 16px;
      padding: 24px;
      display: flex;
      flex-direction: column;
      gap: 10px;
      transition: border 0.2s;
    }

    .grid-card:hover {
      border-color: var(--accent);
    }

    .metric-hero {
      font-size: 44px;
      font-weight: 900;
      font-family: 'JetBrains Mono', monospace;
      color: var(--highlight);
      line-height: 1;
    }

    .metric-label {
      font-size: 13px;
      font-weight: 700;
      color: var(--text);
    }

    .metric-subtext {
      font-size: 11px;
      color: var(--text-muted);
      line-height: 1.4;
    }

    /* Comparison layout */
    .compare-container {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 24px;
      flex: 1;
      align-items: stretch;
    }

    .compare-card {
      background: rgba(255, 255, 255, 0.02);
      border: 1px solid var(--card-border);
      border-radius: 16px;
      padding: 24px;
      display: flex;
      flex-direction: column;
      gap: 12px;
    }

    .compare-card.positive {
      border-color: rgba(16, 185, 129, 0.3);
      background: rgba(16, 185, 129, 0.03);
    }

    .grid-2 {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 20px;
      margin-top: auto;
      margin-bottom: auto;
    }

    .grid-4 {
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      gap: 16px;
      margin-top: auto;
      margin-bottom: auto;
    }

    .big-number-container {
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      text-align: center;
      padding: 32px;
      background: rgba(255, 255, 255, 0.02);
      border: 1px solid var(--card-border);
      border-radius: 20px;
      margin-top: auto;
      margin-bottom: auto;
    }

    .big-number-val {
      font-size: 80px;
      font-weight: 900;
      font-family: 'JetBrains Mono', monospace;
      color: var(--highlight);
      line-height: 1;
      margin-bottom: 12px;
    }

    .chart-container {
      display: flex;
      flex-direction: column;
      gap: 12px;
      background: rgba(255, 255, 255, 0.02);
      border: 1px solid var(--card-border);
      border-radius: 16px;
      padding: 24px;
      margin-top: auto;
      margin-bottom: auto;
    }

    .chart-row {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }

    .chart-header {
      display: flex;
      justify-content: space-between;
      font-size: 13px;
      font-weight: 600;
    }

    .chart-track {
      width: 100%;
      height: 8px;
      background: rgba(255, 255, 255, 0.08);
      border-radius: 4px;
      overflow: hidden;
    }

    .chart-fill {
      height: 100%;
      background: var(--highlight);
      border-radius: 4px;
      transition: width 0.6s cubic-bezier(0.16, 1, 0.3, 1);
    }

    .deck-table {
      width: 100%;
      border-collapse: collapse;
      font-size: 13px;
      margin-top: auto;
      margin-bottom: auto;
      background: rgba(255, 255, 255, 0.02);
      border-radius: 12px;
      overflow: hidden;
      border: 1px solid var(--card-border);
    }

    .deck-table th {
      padding: 12px 16px;
      font-weight: 700;
      color: var(--highlight);
      background: rgba(255, 255, 255, 0.04);
      border-bottom: 1px solid var(--card-border);
      text-align: left;
    }

    .deck-table td {
      padding: 10px 16px;
      border-bottom: 1px solid rgba(255, 255, 255, 0.04);
      color: var(--text);
    }

    .deck-table tr:hover td {
      background: rgba(255, 255, 255, 0.02);
    }

    .bullet-list {
      display: flex;
      flex-direction: column;
      gap: 10px;
      list-style: none;
    }

    .bullet-item {
      display: flex;
      align-items: flex-start;
      gap: 10px;
      font-size: 14px;
      line-height: 1.4;
      color: var(--text);
    }

    .bullet-dot {
      width: 6px;
      height: 6px;
      border-radius: 50%;
      background: var(--highlight);
      margin-top: 7px;
      flex-shrink: 0;
    }

    /* Bottom Control Bar */
    .bottom-bar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 14px 24px;
      background: rgba(0, 0, 0, 0.3);
      backdrop-filter: blur(12px);
      border-top: 1px solid var(--card-border);
      z-index: 50;
      height: 60px;
    }

    .progress-bar-container {
      flex: 1;
      max-width: 300px;
      height: 4px;
      background: rgba(255, 255, 255, 0.1);
      border-radius: 9999px;
      overflow: hidden;
      margin: 0 20px;
    }

    .progress-bar-fill {
      height: 100%;
      background: var(--accent-gradient);
      width: 0%;
      transition: width 0.3s ease;
    }

    .slide-counter {
      font-size: 12px;
      font-weight: 700;
      font-family: 'JetBrains Mono', monospace;
      color: var(--text-muted);
    }

    /* Speaker Notes Drawer */
    .speaker-drawer {
      position: fixed;
      bottom: 60px;
      left: 0;
      right: 0;
      background: rgba(10, 11, 20, 0.95);
      backdrop-filter: blur(20px);
      border-top: 1px solid var(--card-border);
      padding: 20px 32px;
      max-height: 180px;
      overflow-y: auto;
      transform: translateY(100%);
      transition: transform 0.3s cubic-bezier(0.16, 1, 0.3, 1);
      z-index: 40;
    }

    .speaker-drawer.open {
      transform: translateY(0);
    }

    .speaker-title {
      font-size: 11px;
      font-weight: 700;
      color: var(--highlight);
      text-transform: uppercase;
      letter-spacing: 0.05em;
      margin-bottom: 6px;
    }

    .speaker-content {
      font-size: 13px;
      color: var(--text);
      line-height: 1.5;
    }

    /* Keyboard navigation badge */
    .kbd {
      background: rgba(255, 255, 255, 0.1);
      border: 1px solid rgba(255, 255, 255, 0.2);
      border-radius: 4px;
      padding: 2px 6px;
      font-size: 10px;
      font-family: 'JetBrains Mono', monospace;
    }
  </style>
</head>
<body data-theme="${presentation.theme || 'obsidian'}">

  <!-- Top bar -->
  <div class="top-bar">
    <div class="brand">
      <span>⚡ GenSpark Presentation</span>
      <span class="brand-pill">Pro Deck</span>
    </div>
    <div class="deck-title">${escapeHtml(presentation.title)}</div>
    <div class="actions">
      <button class="btn" id="notesBtn" title="Afficher les notes orateur (Raccourci: N)">
        🎙️ Notes <span class="kbd">N</span>
      </button>
      <button class="btn" id="fullscreenBtn" title="Plein écran (Raccourci: F)">
        ⛶ Plein écran <span class="kbd">F</span>
      </button>
    </div>
  </div>

  <!-- Stage -->
  <div class="stage-container">
    <div class="slide-viewport" id="slideCanvas">
      <!-- Dynamic slide content injected here -->
    </div>
  </div>

  <!-- Speaker Notes Drawer -->
  <div class="speaker-drawer" id="speakerDrawer">
    <div class="speaker-title">🎙️ Notes de l'orateur (Speaker Notes)</div>
    <div class="speaker-content" id="speakerContent">Aucune note pour cette slide.</div>
  </div>

  <!-- Bottom Navigation bar -->
  <div class="bottom-bar">
    <button class="btn" id="prevBtn" title="Précédent (Flèche Gauche)">
      ← Précédent <span class="kbd">←</span>
    </button>

    <div class="progress-bar-container">
      <div class="progress-bar-fill" id="progressFill"></div>
    </div>

    <div class="slide-counter">
      <span id="currentIndex">1</span> / <span id="totalSlides">1</span>
    </div>

    <button class="btn" id="nextBtn" title="Suivant (Flèche Droite ou Espace)">
      Suivant → <span class="kbd">→</span>
    </button>
  </div>

  <script>
    const presentation = ${presentationJson};
    let currentIndex = 0;
    let notesOpen = false;

    const canvas = document.getElementById('slideCanvas');
    const prevBtn = document.getElementById('prevBtn');
    const nextBtn = document.getElementById('nextBtn');
    const currentIndexEl = document.getElementById('currentIndex');
    const totalSlidesEl = document.getElementById('totalSlides');
    const progressFill = document.getElementById('progressFill');
    const notesBtn = document.getElementById('notesBtn');
    const speakerDrawer = document.getElementById('speakerDrawer');
    const speakerContent = document.getElementById('speakerContent');
    const fullscreenBtn = document.getElementById('fullscreenBtn');

    totalSlidesEl.textContent = presentation.slides.length;

    function renderSlide(index) {
      if (!presentation.slides || presentation.slides.length === 0) return;
      const slide = presentation.slides[index];

      currentIndexEl.textContent = index + 1;
      const progress = ((index + 1) / presentation.slides.length) * 100;
      progressFill.style.width = progress + '%';

      prevBtn.disabled = index === 0;
      nextBtn.disabled = index === presentation.slides.length - 1;

      // Update speaker notes
      speakerContent.textContent = slide.speakerNotes || "Aucune note orateur sur cette diapositive.";

      let innerHtml = '';

      if (slide.badge) {
        innerHtml += '<div class="slide-badge">' + escapeHtml(slide.badge) + '</div>';
      }

      innerHtml += '<h2 class="slide-title">' + highlightKeywords(slide.title) + '</h2>';

      if (slide.subtitle) {
        innerHtml += '<p class="slide-subtitle">' + escapeHtml(slide.subtitle) + '</p>';
      }

      // Layouts
      if (slide.layout === 'cover') {
        innerHtml += '<div style="margin-top:auto; margin-bottom:auto; display:flex; flex-direction:column; gap:16px;">' +
          (slide.bullets && slide.bullets.length > 0
            ? '<div style="display:flex; flex-wrap:wrap; gap:8px;">' +
              slide.bullets.map(b => '<span style="font-size:11px; padding:4px 12px; border-radius:999px; background:rgba(255,255,255,0.05); border:1px solid var(--card-border); color:var(--text-muted);">' + escapeHtml(b) + '</span>').join('') +
              '</div>'
            : '') +
          '</div>';
      } else if (slide.layout === 'big_number' && slide.bigNumber) {
        innerHtml += '<div class="big-number-container">' +
          (slide.bigNumber.contextBadge ? '<div style="font-size:11px; font-weight:700; color:var(--highlight); text-transform:uppercase; margin-bottom:8px;">' + escapeHtml(slide.bigNumber.contextBadge) + '</div>' : '') +
          '<div class="big-number-val">' + escapeHtml(slide.bigNumber.value) + '</div>' +
          '<div style="font-size:18px; font-weight:700; color:var(--text); margin-bottom:6px;">' + escapeHtml(slide.bigNumber.label) + '</div>' +
          '<div style="font-size:13px; color:var(--text-muted); max-width:550px;">' + escapeHtml(slide.bigNumber.description) + '</div>' +
          '</div>';
      } else if ((slide.layout === 'metrics' || slide.layout === 'kpi_dashboard') && slide.metrics) {
        innerHtml += '<div class="grid-3">';
        slide.metrics.forEach(m => {
          innerHtml += '<div class="grid-card">' +
            '<div class="metric-hero">' + escapeHtml(m.value) + '</div>' +
            '<div class="metric-label">' + escapeHtml(m.label) + '</div>' +
            (m.subtext ? '<div class="metric-subtext">' + escapeHtml(m.subtext) + '</div>' : '') +
            '</div>';
        });
        innerHtml += '</div>';
      } else if ((slide.layout === 'features_3' || slide.layout === 'three_columns') && slide.items) {
        innerHtml += '<div class="grid-3">';
        slide.items.forEach(item => {
          innerHtml += '<div class="grid-card">' +
            (item.badge ? '<div style="font-size:10px; color:var(--highlight); font-weight:700;">' + escapeHtml(item.badge) + '</div>' : '') +
            '<div style="font-size:16px; font-weight:700; color:var(--text);">' + escapeHtml(item.title) + '</div>' +
            '<div style="font-size:13px; color:var(--text-muted); line-height:1.4;">' + escapeHtml(item.description) + '</div>' +
            '</div>';
        });
        innerHtml += '</div>';
      } else if (slide.layout === 'two_columns' && slide.twoColumns) {
        innerHtml += '<div class="grid-2">' +
          '<div class="grid-card">' +
            '<div style="font-size:15px; font-weight:700; color:var(--text); margin-bottom:8px;">' + escapeHtml(slide.twoColumns.leftTitle) + '</div>' +
            '<ul class="bullet-list">' +
              slide.twoColumns.leftPoints.map(p => '<li class="bullet-item"><div class="bullet-dot"></div><span>' + escapeHtml(p) + '</span></li>').join('') +
            '</ul>' +
          '</div>' +
          '<div class="grid-card">' +
            '<div style="font-size:15px; font-weight:700; color:var(--text); margin-bottom:8px;">' + escapeHtml(slide.twoColumns.rightTitle) + '</div>' +
            '<ul class="bullet-list">' +
              slide.twoColumns.rightPoints.map(p => '<li class="bullet-item"><div class="bullet-dot"></div><span>' + escapeHtml(p) + '</span></li>').join('') +
            '</ul>' +
          '</div>' +
        '</div>';
      } else if ((slide.layout === 'problem_solution' || slide.layout === 'comparison') && slide.comparison) {
        innerHtml += '<div class="compare-container">' +
          '<div class="compare-card">' +
            '<div style="font-size:14px; font-weight:800; color:#f87171;">⚠️ ' + escapeHtml(slide.comparison.beforeTitle || 'Problème Actuel') + '</div>' +
            '<ul class="bullet-list">' +
              slide.comparison.beforePoints.map(p => '<li class="bullet-item"><div class="bullet-dot" style="background:#f87171;"></div><span>' + escapeHtml(p) + '</span></li>').join('') +
            '</ul>' +
          '</div>' +
          '<div class="compare-card positive">' +
            '<div style="font-size:14px; font-weight:800; color:#34d399;">✨ ' + escapeHtml(slide.comparison.afterTitle || 'Solution & Impact') + '</div>' +
            '<ul class="bullet-list">' +
              slide.comparison.afterPoints.map(p => '<li class="bullet-item"><div class="bullet-dot" style="background:#34d399;"></div><span>' + escapeHtml(p) + '</span></li>').join('') +
            '</ul>' +
          '</div>' +
        '</div>';
      } else if (slide.layout === 'process' && slide.processSteps) {
        innerHtml += '<div class="grid-4">';
        slide.processSteps.forEach(s => {
          innerHtml += '<div class="grid-card" style="position:relative;">' +
            '<div style="display:flex; justify-content:space-between; align-items:center;">' +
              '<span style="width:22px; height:22px; border-radius:50%; background:var(--highlight); color:#000; font-size:11px; font-weight:800; display:flex; align-items:center; justify-content:center;">' + s.step + '</span>' +
              (s.metric ? '<span style="font-size:10px; color:var(--highlight); font-family:monospace; font-weight:700;">' + escapeHtml(s.metric) + '</span>' : '') +
            '</div>' +
            '<div style="font-size:14px; font-weight:700; color:var(--text);">' + escapeHtml(s.title) + '</div>' +
            '<div style="font-size:12px; color:var(--text-muted); line-height:1.4;">' + escapeHtml(s.description) + '</div>' +
            '</div>';
        });
        innerHtml += '</div>';
      } else if (slide.layout === 'data_viz' && slide.chartData) {
        innerHtml += '<div class="chart-container">' +
          '<div style="font-size:13px; font-weight:700; color:var(--text); margin-bottom:6px;">📊 ' + escapeHtml(slide.chartData.title || 'Indicateurs Clés') + '</div>';
        slide.chartData.data.forEach(item => {
          const clamped = Math.min(item.value, 100);
          innerHtml += '<div class="chart-row">' +
            '<div class="chart-header"><span>' + escapeHtml(item.label) + '</span><span style="color:var(--highlight); font-family:monospace;">' + item.value + (item.unit || '%') + '</span></div>' +
            '<div class="chart-track"><div class="chart-fill" style="width:' + clamped + '%; background:' + (item.color || 'var(--highlight)') + ';"></div></div>' +
            '</div>';
        });
        innerHtml += '</div>';
      } else if (slide.layout === 'quote' && slide.quote) {
        innerHtml += '<div class="big-number-container">' +
          '<div style="font-size:40px; color:var(--highlight); line-height:1;">“</div>' +
          '<div style="font-size:17px; font-style:italic; font-family:Georgia, serif; color:var(--text); max-width:650px; margin:8px 0 16px;">' + escapeHtml(slide.quote.text) + '</div>' +
          '<div style="font-size:13px; font-weight:700; color:var(--text);">— ' + escapeHtml(slide.quote.author) + '</div>' +
          '<div style="font-size:11px; color:var(--text-muted);">' + escapeHtml(slide.quote.role) + '</div>' +
          '</div>';
      } else if ((slide.layout === 'roadmap' || slide.layout === 'timeline')) {
        const steps = (slide.timeline && slide.timeline.length > 0) ? slide.timeline : [
          { phase: 'Phase 1', title: 'Cadrage & Audit', period: 'M1', points: ['Bilan initial'] },
          { phase: 'Phase 2', title: 'Pilote', period: 'M2-M3', points: ['Validation'] },
          { phase: 'Phase 3', title: 'Déploiement', period: 'M4-M6', points: ['Scale'] },
          { phase: 'Phase 4', title: 'Maturité', period: 'M7+', points: ['Optimisation'] }
        ];
        innerHtml += '<div class="grid-4">';
        steps.forEach(st => {
          innerHtml += '<div class="grid-card">' +
            '<div style="display:flex; justify-content:space-between; align-items:center;">' +
              '<span style="font-size:10px; font-weight:800; color:var(--highlight); background:rgba(255,255,255,0.06); padding:2px 6px; border-radius:4px;">' + escapeHtml(st.phase) + '</span>' +
              (st.period ? '<span style="font-size:10px; color:var(--text-muted); font-family:monospace;">' + escapeHtml(st.period) + '</span>' : '') +
            '</div>' +
            '<div style="font-size:13px; font-weight:700; color:var(--text);">' + escapeHtml(st.title) + '</div>' +
            '<ul class="bullet-list" style="gap:4px;">' +
              st.points.map(p => '<li class="bullet-item" style="font-size:11px;"><div class="bullet-dot" style="margin-top:4px;"></div><span>' + escapeHtml(p) + '</span></li>').join('') +
            '</ul>' +
            '</div>';
        });
        innerHtml += '</div>';
      } else if (slide.layout === 'table' && slide.tableData) {
        innerHtml += '<table class="deck-table"><thead><tr>' +
          slide.tableData.headers.map(h => '<th>' + escapeHtml(h) + '</th>').join('') +
          '</tr></thead><tbody>' +
          slide.tableData.rows.map(r => '<tr>' + r.map(c => '<td>' + escapeHtml(c) + '</td>').join('') + '</tr>').join('') +
          '</tbody></table>';
      } else if (slide.layout === 'conclusion') {
        innerHtml += '<div style="display:flex; flex-direction:column; gap:16px; margin-top:auto; margin-bottom:auto;">';
        if (slide.bullets && slide.bullets.length > 0) {
          innerHtml += '<div class="grid-2">' +
            slide.bullets.map(b => '<div class="grid-card" style="padding:16px; font-size:13px;"><div style="display:flex; align-items:flex-start; gap:8px;"><span style="color:var(--highlight); font-weight:bold;">✓</span><span>' + escapeHtml(b) + '</span></div></div>').join('') +
            '</div>';
        }
        if (slide.cta) {
          innerHtml += '<div class="grid-card" style="border-color:rgba(16,185,129,0.4); background:rgba(16,185,129,0.06); display:flex; justify-content:space-between; align-items:center; padding:16px 24px;">' +
            '<div><div style="font-size:15px; font-weight:800; color:var(--text);">' + escapeHtml(slide.cta.title) + '</div><div style="font-size:12px; color:var(--text-muted);">' + escapeHtml(slide.cta.subtext || '') + '</div></div>' +
            '<div style="background:var(--highlight); color:#000; font-weight:800; font-size:12px; padding:8px 18px; border-radius:8px;">' + escapeHtml(slide.cta.buttonText) + '</div>' +
            '</div>';
        }
        innerHtml += '</div>';
      } else if (slide.bullets && slide.bullets.length > 0) {
        innerHtml += '<ul class="bullet-list" style="margin-top:auto; margin-bottom:auto;">' +
          slide.bullets.map(b => '<li class="bullet-item"><div class="bullet-dot"></div><span>' + escapeHtml(b) + '</span></li>').join('') +
        '</ul>';
      }

      canvas.innerHTML = innerHtml;
    }

    function escapeHtml(text) {
      if (!text) return '';
      return text
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
    }

    function highlightKeywords(title) {
      if (!title) return '';
      const words = title.split(' ');
      if (words.length <= 2) return escapeHtml(title);
      // Highlight the last 2 words with accent gradient
      const normalPart = words.slice(0, -2).join(' ');
      const highlightPart = words.slice(-2).join(' ');
      return escapeHtml(normalPart) + ' <span>' + escapeHtml(highlightPart) + '</span>';
    }

    function goNext() {
      if (currentIndex < presentation.slides.length - 1) {
        currentIndex++;
        renderSlide(currentIndex);
      }
    }

    function goPrev() {
      if (currentIndex > 0) {
        currentIndex--;
        renderSlide(currentIndex);
      }
    }

    function toggleNotes() {
      notesOpen = !notesOpen;
      speakerDrawer.classList.toggle('open', notesOpen);
    }

    function toggleFullscreen() {
      if (!document.fullscreenElement) {
        document.documentElement.requestFullscreen().catch(() => {});
      } else {
        document.exitFullscreen().catch(() => {});
      }
    }

    prevBtn.addEventListener('click', goPrev);
    nextBtn.addEventListener('click', goNext);
    notesBtn.addEventListener('click', toggleNotes);
    fullscreenBtn.addEventListener('click', toggleFullscreen);

    // Keyboard bindings
    window.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowRight' || e.key === ' ' || e.key === 'PageDown') {
        e.preventDefault();
        goNext();
      } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
        e.preventDefault();
        goPrev();
      } else if (e.key === 'f' || e.key === 'F') {
        toggleFullscreen();
      } else if (e.key === 'n' || e.key === 'N') {
        toggleNotes();
      }
    });

    renderSlide(0);
  </script>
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
