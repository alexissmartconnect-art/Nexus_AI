import React, { useState } from 'react';
import {
  Sparkles,
  X,
  BookOpen,
  History,
  GitBranch,
  Star,
  CheckCircle2,
  ExternalLink,
  Tag,
  Calendar,
  Layers,
  Terminal,
  Cpu,
  Boxes,
  ShieldCheck,
  Zap,
} from 'lucide-react';

interface ChangelogBlogModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialTab?: 'changelog' | 'blog';
}

interface ChangelogEntry {
  version: string;
  date: string;
  badge?: string;
  title: string;
  description: string;
  highlights: string[];
  category: 'major' | 'feature' | 'patch';
}

interface BlogPost {
  id: string;
  title: string;
  excerpt: string;
  author: string;
  authorRole: string;
  date: string;
  readTime: string;
  tags: string[];
  content: string;
}

const CHANGELOG_DATA: ChangelogEntry[] = [
  {
    version: 'v0.8.2',
    date: '30 Août 2026',
    badge: 'Dernière version',
    category: 'major',
    title: 'Suite LibreChat Complète : MCP, Interpréteur de Code & Artefacts Interactifs',
    description:
      'Intégration unifiée des 8 piliers de la plateforme IA open-source : protocole MCP (Model Context Protocol), bac à sable d’interprétation de code, visualiseur d’artefacts en direct et mémoire contextuelle persistante.',
    highlights: [
      '⚡ Moteur Artefacts : Aperçu en direct du code React, HTML5/CSS, SVG et diagrammes.',
      '🐍 Interpréteur de Code : Exécution immédiate de JavaScript, Python et algorithmes.',
      '🔌 Hub MCP (Model Context Protocol) : Gestionnaire de serveurs (Filesystem, GitHub, SQL, Brave).',
      '🧠 Mémoire Long Terme : Rétention continue des préférences et faits utilisateur entre sessions.',
      '🔄 Cascade Anti-Saturation Gemini & Multi-Fournisseurs avec basculement automatique.',
    ],
  },
  {
    version: 'v0.8.0',
    date: '18 Août 2026',
    category: 'feature',
    title: 'Arène Multi-Modèles & Catalogue en Direct OpenRouter',
    description:
      'Comparateur côte-à-côte haute performance permettant d’évaluer la latence, la qualité et le coût exact au millième de centime entre Gemini, DeepSeek, Claude et GPT-4o.',
    highlights: [
      'Synchronisation dynamique de plus de 390 modèles via API Live Catalog.',
      'Calculateur de tokens et conversion automatique en Euros (€).',
      'Élection du modèle gagnant avec métriques de latence temps réel.',
    ],
  },
  {
    version: 'v0.7.5',
    date: '02 Août 2026',
    category: 'feature',
    title: 'Pipelines d’Agents Multi-Étapes & Studio de Documents PDF',
    description:
      'Orchestration séquentielle pour les analyses d’ingénierie, audits de sécurité SecOps et exports PDF vectoriels stylisés.',
    highlights: [
      'Grounding Web Google Search temps réel dans les étapes d’agents.',
      'Générateur de rapports professionnels avec métadonnées et sommaire automatique.',
      'Coffre-fort à chiffrement AES-GCM côté client.',
    ],
  },
  {
    version: 'v0.6.0',
    date: '15 Juillet 2026',
    category: 'patch',
    title: 'Studio Génération d’Images Flux & SDXL',
    description:
      'Atelier créatif avec préréglages cinématiques, gestion des ratios et prompt-enhancer automatique.',
    highlights: [
      'Moteur d’amélioration de prompt par IA pour photoréalisme.',
      'Gestionnaire de galerie locale avec téléchargement haute définition.',
    ],
  },
];

const BLOG_POSTS: BlogPost[] = [
  {
    id: 'mcp-architecture-deepdive',
    title: 'Comprendre le Model Context Protocol (MCP) dans les plateformes IA modernes',
    excerpt:
      'Pourquoi le protocole standardisé MCP d’Anthropic transforme la manière dont les LLM interagissent avec vos bases de données, systèmes de fichiers et API tierces.',
    author: 'Alexis & AI Engineering Team',
    authorRole: 'Architecte Systèmes IA',
    date: '28 Août 2026',
    readTime: '6 min de lecture',
    tags: ['MCP', 'Architecture', 'Agents', 'Open Source'],
    content: `Le protocole **Model Context Protocol (MCP)** s'impose aujourd'hui comme le standard ouvert pour connecter les modèles de langage aux sources de données d'entreprise et aux outils de production.

### Pourquoi MCP change la donne ?
Auparavant, chaque modèle ou fournisseur nécessitait des wrappers spécifiques pour le *Function Calling*. Avec MCP :
1. **Interopérabilité totale** : Un même serveur MCP (par exemple votre base PostgreSQL locale ou un repo GitHub) fonctionne indifféremment avec Gemini, Claude Sonnet 5.5, GPT-4o ou DeepSeek.
2. **Contrôle et sécurité** : Les autorisations de lecture/écriture restent sous contrôle strict de l'utilisateur, avec confirmation avant exécution critique.
3. **Écosystème modulaire** : Ajoutez un outil en un clic sans recompiler votre application.`,
  },
  {
    id: 'artefacts-future-of-ui',
    title: 'Artefacts Interactifs : Du texte brut aux applications vivantes',
    excerpt:
      'Comment le rendu d’artefacts en direct dans le chat révolutionne le prototypage rapide d’interfaces React, SVG et diagrammes interactifs.',
    author: 'Cockpit Core Dev',
    authorRole: 'UI/UX & Frontend Lead',
    date: '22 Août 2026',
    readTime: '4 min de lecture',
    tags: ['Artefacts', 'React', 'Design', 'Productivité'],
    content: `L'époque où l'IA ne générait que des blocs de code statiques à copier-coller est révolue. Avec les **Artefacts en direct**, l'interface devient immédiatement exécutable.

- **Bac à sable isolé (Sandbox)** : Rendu sécurisé dans un conteneur dédié.
- **Cycle d'itération instantané** : Modifiez le code d'un composant React ou d'un diagramme Mermaid et visualisez le rendu en temps réel.
- **Export en un clic** : Téléchargez le composant ou l'application HTML prête au déploiement.`,
  },
  {
    id: 'memory-context-optimization',
    title: 'Mémoire Persistante : Personnaliser l’IA sans gonfler la facture de tokens',
    excerpt:
      'Stratégies de compression de contexte et de mémorisation déclarative pour une IA qui se souvient de vous au fil de vos projets.',
    author: 'Alexis',
    authorRole: 'Product Owner',
    date: '10 Août 2026',
    readTime: '5 min de lecture',
    tags: ['Mémoire', 'Prompt Engineering', 'Tokens', 'Performance'],
    content: `Pour qu'une IA soit réellement productive au quotidien, elle doit connaître vos conventions de code, vos préférences de ton et les détails de vos projets clés sans devoir tout réexpliquer à chaque nouveau prompt.

Notre moteur de mémoire contextuelle injecte uniquement les faits pertinents au moment de l'inférence, garantissant une personnalisation maximale pour une consommation de tokens minimale.`,
  },
];

export const ChangelogBlogModal: React.FC<ChangelogBlogModalProps> = ({
  isOpen,
  onClose,
  initialTab = 'changelog',
}) => {
  const [activeTab, setActiveTab] = useState<'changelog' | 'blog'>(initialTab);
  const [selectedPost, setSelectedPost] = useState<BlogPost | null>(null);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-md animate-in fade-in duration-200"
      onClick={onClose}
    >
      <div
        className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-white/15 bg-[#0d0f17] shadow-2xl shadow-black/90"
        onClick={(e) => e.stopPropagation()}
        id="changelogBlogModal"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 px-6 py-4 bg-[#111420]/70">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-violet-600/20 border border-violet-500/30 text-violet-300">
              <Sparkles className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-lg font-bold text-white">
                  Centre d'Actualités & Documentation
                </h2>
                <span className="rounded-full bg-emerald-500/10 border border-emerald-500/20 px-2 py-0.5 text-[10px] font-semibold text-emerald-400">
                  Écosystème LibreChat
                </span>
              </div>
              <p className="text-xs text-zinc-400">
                Journal des versions, notes de mise à jour et articles d'ingénierie IA
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            {/* Tab switchers */}
            <div className="flex rounded-xl bg-white/5 p-1 border border-white/10">
              <button
                onClick={() => {
                  setActiveTab('changelog');
                  setSelectedPost(null);
                }}
                className={`flex items-center gap-2 rounded-lg px-3 py-1.5 text-xs font-medium transition-all ${
                  activeTab === 'changelog'
                    ? 'bg-violet-600 text-white shadow-md'
                    : 'text-zinc-400 hover:text-white'
                }`}
                id="tabChangelogBtn"
              >
                <History className="h-3.5 w-3.5" />
                <span>Journal des modifications</span>
              </button>
              <button
                onClick={() => setActiveTab('blog')}
                className={`flex items-center gap-2 rounded-lg px-3 py-1.5 text-xs font-medium transition-all ${
                  activeTab === 'blog'
                    ? 'bg-violet-600 text-white shadow-md'
                    : 'text-zinc-400 hover:text-white'
                }`}
                id="tabBlogBtn"
              >
                <BookOpen className="h-3.5 w-3.5" />
                <span>Blog & Articles</span>
              </button>
            </div>

            <button
              onClick={onClose}
              className="rounded-xl border border-white/10 p-2 text-zinc-400 hover:bg-white/10 hover:text-white transition-colors"
              id="closeChangelogBtn"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Content Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {activeTab === 'changelog' && (
            <div className="space-y-6">
              {/* Star Banner */}
              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 rounded-xl border border-violet-500/20 bg-gradient-to-r from-violet-950/40 via-indigo-950/30 to-purple-950/20 p-4">
                <div className="flex items-center gap-3">
                  <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-amber-500/20 text-amber-400 border border-amber-500/30">
                    <Star className="h-5 w-5 fill-amber-400" />
                  </div>
                  <div>
                    <h4 className="text-sm font-semibold text-white">
                      Plateforme IA Open Source Unifiée
                    </h4>
                    <p className="text-xs text-zinc-400">
                      Rejoignez la communauté mondiale (+42.6k étoiles sur GitHub) et bénéficiez des dernières innovations.
                    </p>
                  </div>
                </div>
                <a
                  href="https://github.com/danny-avila/LibreChat"
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-center gap-2 rounded-xl bg-white/10 hover:bg-white/15 px-3.5 py-2 text-xs font-semibold text-white border border-white/20 transition-all shadow-sm shrink-0"
                >
                  <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
                  <span>Star on GitHub</span>
                  <span className="rounded bg-black/40 px-1.5 py-0.5 font-mono text-[10px] text-amber-300">
                    42.6k
                  </span>
                  <ExternalLink className="h-3 w-3 text-zinc-400 ml-1" />
                </a>
              </div>

              {/* Version Timeline */}
              <div className="relative border-l-2 border-white/10 pl-6 ml-3 space-y-8">
                {CHANGELOG_DATA.map((entry, idx) => (
                  <div key={entry.version} className="relative group">
                    {/* Bullet marker */}
                    <div
                      className={`absolute -left-[31px] top-1.5 flex h-4 w-4 items-center justify-center rounded-full border-2 bg-[#0d0f17] ${
                        idx === 0
                          ? 'border-violet-400 ring-4 ring-violet-500/20'
                          : 'border-zinc-600'
                      }`}
                    >
                      <div
                        className={`h-1.5 w-1.5 rounded-full ${
                          idx === 0 ? 'bg-violet-400' : 'bg-zinc-500'
                        }`}
                      />
                    </div>

                    {/* Entry Card */}
                    <div className="rounded-xl border border-white/10 bg-white/[0.02] p-5 hover:border-white/20 hover:bg-white/[0.04] transition-all">
                      <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-base font-bold text-white">
                            {entry.version}
                          </span>
                          {entry.badge && (
                            <span className="rounded-md bg-violet-500/20 border border-violet-500/30 px-2 py-0.5 text-[10px] font-semibold text-violet-300">
                              {entry.badge}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-1.5 text-xs text-zinc-400">
                          <Calendar className="h-3.5 w-3.5" />
                          <span>{entry.date}</span>
                        </div>
                      </div>

                      <h3 className="text-base font-semibold text-zinc-100 mb-2">
                        {entry.title}
                      </h3>
                      <p className="text-sm text-zinc-400 mb-4 leading-relaxed">
                        {entry.description}
                      </p>

                      {/* Highlights */}
                      <div className="space-y-1.5 rounded-lg bg-black/30 p-3 border border-white/5">
                        <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500 mb-1">
                          Nouveautés & Améliorations :
                        </div>
                        {entry.highlights.map((h, i) => (
                          <div key={i} className="flex items-start gap-2 text-xs text-zinc-300">
                            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400 shrink-0 mt-0.5" />
                            <span>{h}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {activeTab === 'blog' && (
            <div>
              {selectedPost ? (
                /* Single Post View */
                <div className="space-y-6">
                  <button
                    onClick={() => setSelectedPost(null)}
                    className="flex items-center gap-2 text-xs font-medium text-violet-400 hover:text-violet-300 transition-colors"
                  >
                    ← Retour à la liste des articles
                  </button>

                  <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-6 space-y-4">
                    <div className="flex flex-wrap items-center gap-2">
                      {selectedPost.tags.map((t) => (
                        <span
                          key={t}
                          className="rounded-md bg-violet-500/15 border border-violet-500/30 px-2 py-0.5 text-[10px] font-medium text-violet-300"
                        >
                          #{t}
                        </span>
                      ))}
                    </div>

                    <h2 className="text-2xl font-bold text-white tracking-tight">
                      {selectedPost.title}
                    </h2>

                    <div className="flex items-center gap-4 text-xs text-zinc-400 border-b border-white/10 pb-4">
                      <div>
                        Par <span className="text-zinc-200 font-medium">{selectedPost.author}</span> ({selectedPost.authorRole})
                      </div>
                      <div>•</div>
                      <div>{selectedPost.date}</div>
                      <div>•</div>
                      <div>{selectedPost.readTime}</div>
                    </div>

                    <div className="prose prose-invert prose-sm max-w-none space-y-4 text-zinc-300 leading-relaxed whitespace-pre-line font-sans">
                      {selectedPost.content}
                    </div>
                  </div>
                </div>
              ) : (
                /* Posts List */
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {BLOG_POSTS.map((post) => (
                    <div
                      key={post.id}
                      onClick={() => setSelectedPost(post)}
                      className="group flex flex-col justify-between rounded-xl border border-white/10 bg-white/[0.02] p-5 hover:border-violet-500/40 hover:bg-white/[0.05] transition-all cursor-pointer"
                    >
                      <div>
                        <div className="flex flex-wrap items-center gap-1.5 mb-2.5">
                          {post.tags.map((tag) => (
                            <span
                              key={tag}
                              className="rounded bg-white/5 px-2 py-0.5 text-[10px] font-medium text-zinc-400 group-hover:text-violet-300 group-hover:bg-violet-500/10 transition-colors"
                            >
                              {tag}
                            </span>
                          ))}
                        </div>

                        <h3 className="text-base font-semibold text-white group-hover:text-violet-200 transition-colors mb-2">
                          {post.title}
                        </h3>

                        <p className="text-xs text-zinc-400 line-clamp-3 leading-relaxed mb-4">
                          {post.excerpt}
                        </p>
                      </div>

                      <div className="flex items-center justify-between border-t border-white/5 pt-3 text-[11px] text-zinc-500">
                        <span>{post.date}</span>
                        <span className="text-violet-400 font-medium flex items-center gap-1 group-hover:translate-x-0.5 transition-transform">
                          Lire l'article →
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-white/10 px-6 py-3.5 bg-[#090b11] text-xs text-zinc-500">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-emerald-400" />
            <span>Cockpit Multi-IA Pro • Compatible standards LibreChat, MCP & OpenAI Specs</span>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg bg-white/10 hover:bg-white/15 px-3 py-1.5 text-zinc-200 transition-colors font-medium"
          >
            Fermer
          </button>
        </div>
      </div>
    </div>
  );
};
