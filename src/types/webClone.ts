export interface DetectedTech {
  name: string;
  category: 'framework' | 'styling' | 'animation' | 'cms' | 'cdn' | 'analytics' | 'fonts' | 'tools' | 'backend';
  confidence: number; // 0 - 100%
  version?: string;
  icon?: string;
  description: string;
  evidence: string;
}

export interface ColorSwatch {
  hex: string;
  rgb?: string;
  role: 'background' | 'primary' | 'secondary' | 'accent' | 'text' | 'border' | 'neutral';
  count: number;
  contrastRatio?: number;
}

export interface TypographyDna {
  primaryFont: string;
  secondaryFont?: string;
  headingFont?: string;
  source: 'google' | 'adobe' | 'system' | 'custom';
  detectedSizes: string[];
}

export interface DesignSystemDna {
  palette: ColorSwatch[];
  typography: TypographyDna;
  layoutType: 'bento_grid' | 'fluid_flex' | 'classic_columns' | 'fullscreen_landing' | 'dashboard';
  hasDarkMode: boolean;
  hasGlassmorphism: boolean;
  has3DOrWebGL: boolean;
  hasMicroInteractions: boolean;
  borderRadiusStyle: 'sharp' | 'subtle' | 'rounded' | 'pill';
  spacingDensity: 'compact' | 'comfortable' | 'spacious';
}

export type TargetStack = 'html_tailwind' | 'react_vite' | 'nodejs_fullstack' | 'python_flask';
export type TargetTheme = 'auto' | 'dark_oled' | 'light_clean' | 'cyber_glow' | 'glassmorphism';

export interface ExtractedFeature {
  title: string;
  desc: string;
  badge?: string;
}

export interface ExtractedPricingPlan {
  name: string;
  monthlyPrice: string;
  annualPrice: string;
  description: string;
  features: string[];
  popular?: boolean;
  ctaText: string;
}

export interface ExtractedFaqItem {
  question: string;
  answer: string;
}

export interface ExtractedWebContent {
  archetype?: 'saas' | 'ecommerce' | 'restaurant' | 'portfolio' | 'agency';
  heroHeadline: string;
  heroSubheadline: string;
  heroBadge: string;
  navLinks: string[];
  ctaText: string;
  features: ExtractedFeature[];
  pricingPlans: ExtractedPricingPlan[];
  faqs: ExtractedFaqItem[];
  stats: Array<{ value: string; label: string }>;
  testimonials: Array<{ author: string; role: string; quote: string; avatar?: string }>;
}

export interface WebCloneInspectionResult {
  url: string;
  title: string;
  description: string;
  favicon?: string;
  screenshotPreview?: string;
  openGraph?: {
    title?: string;
    description?: string;
    image?: string;
    siteName?: string;
  };
  headers: Record<string, string>;
  serverTime: string;
  technologies: DetectedTech[];
  designSystem: DesignSystemDna;
  detectedFonts: string[];
  externalStylesheetsScanned?: number;
  cleanHtmlPreview: string;
  extractedContent?: ExtractedWebContent;
  recommendedStack: {
    title: string;
    description: string;
    frontend: string;
    styling: string;
    animations: string;
    icons: string;
    stateManagement: string;
  };
  aiSpecificationPrompt: string;
  technicalVocabulary: Array<{
    term: string;
    definition: string;
    usageContext: string;
  }>;
}
