export type SkillCategory =
  | 'code'
  | 'redaction'
  | 'business'
  | 'analyse'
  | 'support'
  | 'design'
  | 'securite'
  | 'general';

export type SkillLevel = 'junior' | 'intermédiaire' | 'senior' | 'expert';

export interface SkillExample {
  input: string;
  output: string;
}

export interface SkillItem {
  id: string;
  title: string;
  slug: string;
  category: SkillCategory;
  level: SkillLevel;
  icon: string;
  description: string;
  learnedNaturally: boolean;
  sourceContext?: string;
  rules: string[];
  workflow: string[];
  examples?: SkillExample[];
  pitfallsToAvoid: string[];
  /** Modèle conseillé pour tester cette méthode (identifiant réel du catalogue). */
  suggestedInternModel: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
  tags: string[];
}

export interface SkillExtractionPayload {
  sourceText: string;
  contextHint?: string;
}

export const SKILL_CATEGORIES: Record<
  SkillCategory,
  { label: string; icon: string; color: string; badgeClass: string }
> = {
  code: {
    label: 'Code',
    icon: '⚡',
    color: 'text-cyan-400',
    badgeClass: 'bg-cyan-500/10 border-cyan-500/30 text-cyan-300',
  },
  redaction: {
    label: 'Rédaction',
    icon: '✍️',
    color: 'text-pink-400',
    badgeClass: 'bg-pink-500/10 border-pink-500/30 text-pink-300',
  },
  business: {
    label: 'Vente',
    icon: '📈',
    color: 'text-amber-400',
    badgeClass: 'bg-amber-500/10 border-amber-500/30 text-amber-300',
  },
  analyse: {
    label: 'Analyse',
    icon: '🔍',
    color: 'text-indigo-400',
    badgeClass: 'bg-indigo-500/10 border-indigo-500/30 text-indigo-300',
  },
  support: {
    label: 'Support client',
    icon: '💬',
    color: 'text-emerald-400',
    badgeClass: 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300',
  },
  design: {
    label: 'Design',
    icon: '🎨',
    color: 'text-purple-400',
    badgeClass: 'bg-purple-500/10 border-purple-500/30 text-purple-300',
  },
  securite: {
    label: 'Sécurité & qualité',
    icon: '🛡️',
    color: 'text-rose-400',
    badgeClass: 'bg-rose-500/10 border-rose-500/30 text-rose-300',
  },
  general: {
    label: 'Général',
    icon: '🌐',
    color: 'text-zinc-400',
    badgeClass: 'bg-zinc-500/10 border-zinc-500/30 text-zinc-300',
  },
};
