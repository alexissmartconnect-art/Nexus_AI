import type { ThemeId } from './types';

export interface DeckTheme {
  id: ThemeId;
  name: string;
  hint: string;
  dark: boolean;
  bg: string;
  surface: string;
  surface2: string;
  text: string;
  muted: string;
  accent: string;
  accent2: string;
  onAccent: string;
  border: string;
  headingFont: string;
  bodyFont: string;
  /** Palette des graphiques (hex sans #), accent en premier. */
  chart: string[];
}

export const THEMES: Record<ThemeId, DeckTheme> = {
  obsidian: {
    id: 'obsidian', name: 'Obsidienne', hint: 'Sombre, violet et cyan', dark: true,
    bg: '0B0C16', surface: '151728', surface2: '1F2238', text: 'F8FAFC', muted: '9AA3B8',
    accent: '8B5CF6', accent2: '22D3EE', onAccent: 'FFFFFF', border: '2A2E48',
    headingFont: 'Calibri', bodyFont: 'Calibri',
    chart: ['8B5CF6', '22D3EE', 'F472B6', 'FBBF24', '34D399', '60A5FA'],
  },
  emerald: {
    id: 'emerald', name: 'Émeraude', hint: 'Sombre, vert et or (finance)', dark: true,
    bg: '06140F', surface: '0D251C', surface2: '143528', text: 'F0FDF4', muted: '9FC9B6',
    accent: '10B981', accent2: 'FBBF24', onAccent: '04130D', border: '1B4B38',
    headingFont: 'Calibri', bodyFont: 'Calibri',
    chart: ['10B981', 'FBBF24', '38BDF8', 'F472B6', 'A78BFA', 'FB923C'],
  },
  cyber: {
    id: 'cyber', name: 'Indigo tech', hint: 'Sombre, bleu électrique', dark: true,
    bg: '070B1E', surface: '101A38', surface2: '18264D', text: 'F1F5FF', muted: '93A7D6',
    accent: '3B82F6', accent2: 'F472B6', onAccent: 'FFFFFF', border: '22356B',
    headingFont: 'Calibri', bodyFont: 'Calibri',
    chart: ['3B82F6', 'F472B6', '22D3EE', 'FBBF24', 'A78BFA', '34D399'],
  },
  sunset: {
    id: 'sunset', name: 'Crépuscule', hint: 'Sombre, corail et ambre', dark: true,
    bg: '140A0B', surface: '25151A', surface2: '361E25', text: 'FFF5F2', muted: 'D3A8A8',
    accent: 'F43F5E', accent2: 'FB923C', onAccent: 'FFFFFF', border: '4C2830',
    headingFont: 'Calibri', bodyFont: 'Calibri',
    chart: ['F43F5E', 'FB923C', 'FBBF24', 'A78BFA', '38BDF8', '34D399'],
  },
  royal: {
    id: 'royal', name: 'Royal', hint: 'Bleu nuit et or, sérieux', dark: true,
    bg: '0A1128', surface: '141F3D', surface2: '1D2B52', text: 'F8F5EA', muted: 'B6BFD6',
    accent: 'D4AF37', accent2: '7DD3FC', onAccent: '1A1405', border: '2E3F6D',
    headingFont: 'Georgia', bodyFont: 'Calibri',
    chart: ['D4AF37', '7DD3FC', 'F0ABFC', '86EFAC', 'FDA4AF', 'A5B4FC'],
  },
  quartz: {
    id: 'quartz', name: 'Quartz', hint: 'Clair, net, bleu roi', dark: false,
    bg: 'F8FAFC', surface: 'FFFFFF', surface2: 'EEF2F9', text: '0F172A', muted: '5B6B84',
    accent: '2F54EB', accent2: '0EA5E9', onAccent: 'FFFFFF', border: 'DCE3EF',
    headingFont: 'Calibri', bodyFont: 'Calibri',
    chart: ['2F54EB', '0EA5E9', 'F59E0B', '10B981', 'E11D48', '8B5CF6'],
  },
  paper: {
    id: 'paper', name: 'Papier', hint: 'Clair éditorial, terracotta', dark: false,
    bg: 'FAF6EF', surface: 'FFFFFF', surface2: 'F1EADF', text: '2A2118', muted: '7A6B5B',
    accent: 'C2410C', accent2: '0F766E', onAccent: 'FFFFFF', border: 'E3D8C6',
    headingFont: 'Georgia', bodyFont: 'Calibri',
    chart: ['C2410C', '0F766E', 'B45309', '1D4ED8', '9D174D', '4D7C0F'],
  },
  mint: {
    id: 'mint', name: 'Menthe', hint: 'Clair, frais, vert doux', dark: false,
    bg: 'F3FBF7', surface: 'FFFFFF', surface2: 'E2F4EA', text: '0B2A20', muted: '4F6F62',
    accent: '059669', accent2: '2563EB', onAccent: 'FFFFFF', border: 'CFE8DA',
    headingFont: 'Calibri', bodyFont: 'Calibri',
    chart: ['059669', '2563EB', 'F59E0B', 'DB2777', '7C3AED', '0891B2'],
  },
};

export const THEME_LIST: DeckTheme[] = Object.values(THEMES);

export function getTheme(id: string | undefined): DeckTheme {
  return THEMES[(id as ThemeId) || 'obsidian'] || THEMES.obsidian;
}

/** Choix automatique selon le sujet (heuristique simple, jamais bloquante). */
export function suggestTheme(topic: string): ThemeId {
  const t = topic.toLowerCase();
  if (/(financ|banque|invest|bourse|patrimoine|assurance)/.test(t)) return 'emerald';
  if (/(conseil|direction|codir|comex|board|gouvernance|juridique)/.test(t)) return 'royal';
  if (/(cloud|saas|cyber|logiciel|\bia\b|ai\b|data|donn[ée]es|tech|d[ée]veloppeur|api)/.test(t)) return 'cyber';
  if (/(marketing|cr[ée]atif|marque|lancement|[ée]v[ée]nement|culture)/.test(t)) return 'sunset';
  if (/(formation|cours|[ée]cole|[ée]ducation|histoire|livre|recherche)/.test(t)) return 'paper';
  if (/(sant[ée]|bien-?[êe]tre|environnement|durable|nature|rse|climat)/.test(t)) return 'mint';
  return 'quartz';
}
