export type SlideLayout =
  | 'title'
  | 'cover'
  | 'title_content'
  | 'two_columns'
  | 'three_columns'
  | 'timeline'
  | 'roadmap'
  | 'kpi_dashboard'
  | 'big_number'
  | 'comparison'
  | 'process'
  | 'architecture'
  | 'diagram'
  | 'quote'
  | 'image_text'
  | 'full_image'
  | 'data_viz'
  | 'table'
  | 'conclusion'
  | 'problem_solution'
  | 'metrics'
  | 'features_3'
  | 'market_size'
  | 'quote_cta'
  | 'content_split';

export type SlideTheme =
  | 'obsidian'   // GenSpark dark signature (slate #0a0b14 + violet/cyan)
  | 'emerald'    // Forest/jade dark (#06130e + mint/gold)
  | 'cyber'      // Deep midnight indigo (#070b1e + electric blue)
  | 'sunset'     // Deep warm bronze (#120909 + amber/coral)
  | 'quartz'     // Clean executive light (#f8fafc + royal blue/slate)
  | 'royal';     // Boardroom Navy & Champagne Gold (#0a1128 + warm gold)

export interface SparkMetric {
  value: string;
  label: string;
  subtext?: string;
  trend?: string; // e.g. "+35%"
}

export interface SparkFeatureItem {
  title: string;
  description: string;
  icon?: string;
  badge?: string;
}

export interface SparkChartData {
  type: 'bar' | 'donut' | 'progress';
  title?: string;
  data: { label: string; value: number; unit?: string; color?: string }[];
}

export interface SparkTableData {
  headers: string[];
  rows: string[][];
}

export interface SparkProcessStep {
  step: number;
  title: string;
  description: string;
  status?: string;
  metric?: string;
}

export interface SparkBigNumber {
  value: string;
  label: string;
  description: string;
  contextBadge?: string;
}

export interface SparkVisual {
  imageUrl?: string;
  alt?: string;
  caption?: string;
  position?: 'left' | 'right' | 'background';
}

export interface SparkSlide {
  id: string;
  layout: SlideLayout;
  title: string;
  subtitle?: string;
  badge?: string;
  bullets?: string[];
  metrics?: SparkMetric[];
  items?: SparkFeatureItem[];
  speakerNotes?: string;
  comparison?: {
    beforeTitle: string;
    beforePoints: string[];
    afterTitle: string;
    afterPoints: string[];
  };
  marketSize?: {
    tam: { value: string; label: string; desc: string };
    sam: { value: string; label: string; desc: string };
    som: { value: string; label: string; desc: string };
  };
  timeline?: {
    phase: string;
    title: string;
    date: string;
    points: string[];
  }[];
  architecture?: {
    layers: { name: string; items: string[]; color: string }[];
  };
  quote?: {
    text: string;
    author: string;
    role: string;
  };
  cta?: {
    title: string;
    buttonText: string;
    subtext: string;
  };
  // Extended layout data fields
  bigNumber?: SparkBigNumber;
  chartData?: SparkChartData;
  tableData?: SparkTableData;
  processSteps?: SparkProcessStep[];
  visual?: SparkVisual;
  twoColumns?: {
    leftTitle: string;
    leftPoints: string[];
    rightTitle: string;
    rightPoints: string[];
  };
}

export interface PromptAnalysis {
  topic: string;
  audience: string;
  objective: string;
  tone: string;
  slideCount: number;
  deckType: string;
  detailLevel: 'Synthétique' | 'Équilibré' | 'Approfondi';
  language: string;
  visualStyle: SlideTheme;
  constraints: string[];
}

export interface StoryboardItem {
  slideNumber: number;
  function: string;
  suggestedLayout: SlideLayout;
  goal: string;
  keyMessage: string;
}

export interface QualityControlCheck {
  category: 'readability' | 'density' | 'contrast' | 'coherence' | 'storyboard_alignment' | 'visual_balance';
  passed: boolean;
  score: number;
  label: string;
  details: string;
}

export interface QualityControlReport {
  score: number;
  status: 'excellent' | 'good' | 'needs_review';
  summary: string;
  checks: QualityControlCheck[];
  autoCorrectionsCount: number;
  suggestions: string[];
}

export interface SparkPresentation {
  id: string;
  title: string;
  description: string;
  author: string;
  date: string;
  theme: SlideTheme;
  aspectRatio: '16:9' | '4:3';
  slides: SparkSlide[];
  category?: string;
  tags?: string[];
  promptAnalysis?: PromptAnalysis;
  storyboard?: StoryboardItem[];
  qcReport?: QualityControlReport;
}

export interface SparkPageSection {
  id: string;
  title: string;
  summary?: string;
  contentMarkdown: string;
  metrics?: SparkMetric[];
  prosCons?: {
    pros: string[];
    cons: string[];
  };
  actionItems?: string[];
}

export interface SparkPage {
  id: string;
  title: string;
  subtitle: string;
  category: string;
  readTime: string;
  author: string;
  date: string;
  keyTakeaways: string[];
  executiveSummary: string;
  sections: SparkPageSection[];
  sources?: { title: string; url?: string; trustScore?: string }[];
}
