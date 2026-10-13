import React, { useState } from 'react';
import {
  ShieldCheck,
  FileText,
  Lock,
  Database,
  Scale,
  Cookie,
  UserCheck,
  CheckCircle2,
  X,
  ExternalLink,
  Trash2,
  AlertTriangle,
  Mail,
} from 'lucide-react';

export type LegalTabId = 'cgu' | 'privacy' | 'deletion' | 'security' | 'mentions' | 'cookies';

interface LegalTermsModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialTab?: LegalTabId;
  onOpenAccountDeletion?: () => void;
}

export const LegalTermsModal: React.FC<LegalTermsModalProps> = ({
  isOpen,
  onClose,
  initialTab = 'cgu',
  onOpenAccountDeletion,
}) => {
  const [activeTab, setActiveTab] = useState<LegalTabId>(initialTab);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-3 sm:p-6 backdrop-blur-md animate-in fade-in"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl max-h-[90vh] flex flex-col rounded-2xl border border-white/15 bg-[#0f111d] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 px-6 py-4 bg-[#141727]">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-violet-600/20 border border-violet-500/30 text-violet-400">
              <Scale className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-bold text-white font-['Plus_Jakarta_Sans']">
                Centre Juridique & Droits Légaux
              </h2>
              <p className="text-xs text-zinc-400">
                Conformité RGPD, Droit à l'Effacement (Art. 17), CGU et Sécurité des Données
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-zinc-400 hover:bg-white/10 hover:text-white transition-colors"
            id="closeLegalModalBtn"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Tab Navigation */}
        <div className="flex border-b border-white/10 bg-[#0c0e18] px-4 overflow-x-auto scrollbar-thin">
          <button
            onClick={() => setActiveTab('cgu')}
            className={`flex items-center gap-2 border-b-2 px-4 py-3 text-xs font-semibold whitespace-nowrap transition-all ${
              activeTab === 'cgu'
                ? 'border-violet-500 text-violet-300 bg-violet-500/10'
                : 'border-transparent text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <FileText className="h-4 w-4" />
            <span>Conditions Générales (CGU)</span>
          </button>

          <button
            onClick={() => setActiveTab('privacy')}
            className={`flex items-center gap-2 border-b-2 px-4 py-3 text-xs font-semibold whitespace-nowrap transition-all ${
              activeTab === 'privacy'
                ? 'border-emerald-500 text-emerald-300 bg-emerald-500/10'
                : 'border-transparent text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <ShieldCheck className="h-4 w-4" />
            <span>Protection des Données (RGPD)</span>
          </button>

          <button
            onClick={() => setActiveTab('deletion')}
            className={`flex items-center gap-2 border-b-2 px-4 py-3 text-xs font-semibold whitespace-nowrap transition-all ${
              activeTab === 'deletion'
                ? 'border-red-500 text-red-300 bg-red-500/10'
                : 'border-transparent text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Trash2 className="h-4 w-4 text-red-400" />
            <span className="text-red-300 font-bold">Suppression & Effacement (Art. 17)</span>
          </button>

          <button
            onClick={() => setActiveTab('security')}
            className={`flex items-center gap-2 border-b-2 px-4 py-3 text-xs font-semibold whitespace-nowrap transition-all ${
              activeTab === 'security'
                ? 'border-cyan-500 text-cyan-300 bg-cyan-500/10'
                : 'border-transparent text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Lock className="h-4 w-4" />
            <span>Sécurité & Clés API (BYOK)</span>
          </button>

          <button
            onClick={() => setActiveTab('mentions')}
            className={`flex items-center gap-2 border-b-2 px-4 py-3 text-xs font-semibold whitespace-nowrap transition-all ${
              activeTab === 'mentions'
                ? 'border-amber-500 text-amber-300 bg-amber-500/10'
                : 'border-transparent text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <UserCheck className="h-4 w-4" />
            <span>Mentions Légales & Droits</span>
          </button>

          <button
            onClick={() => setActiveTab('cookies')}
            className={`flex items-center gap-2 border-b-2 px-4 py-3 text-xs font-semibold whitespace-nowrap transition-all ${
              activeTab === 'cookies'
                ? 'border-rose-500 text-rose-300 bg-rose-500/10'
                : 'border-transparent text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Cookie className="h-4 w-4" />
            <span>Stockage & Cookies</span>
          </button>
        </div>

        {/* Content Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6 text-xs text-zinc-300 leading-relaxed scrollbar-thin">
          {activeTab === 'cgu' && (
            <div className="space-y-4">
              <div className="rounded-xl border border-violet-500/20 bg-violet-950/20 p-4">
                <h3 className="text-sm font-bold text-violet-300 mb-1">
                  Conditions Générales d'Utilisation (CGU) — Cockpit Multi-IA Pro
                </h3>
                <p className="text-zinc-400 text-[11px]">
                  Dernière mise à jour : 31 Août 2026 | Version contractuelle 2.4
                </p>
              </div>

              <div className="space-y-2">
                <h4 className="font-bold text-white text-sm">1. Objet de la plateforme</h4>
                <p>
                  <strong>Cockpit Multi-IA Pro</strong> est une solution logicielle unifiée
                  d'orchestration, de comparaison, d'interprétation de code, de traitement audio/vidéo
                  et d'exécution de workflows d'agents artificiels. L'accès aux fonctionnalités de
                  l'espace de travail nécessite la création préalable d'un compte utilisateur
                  authentifié (soit via authentification Google SSO, soit via identifiant email
                  sécurisé).
                </p>
              </div>

              <div className="space-y-2">
                <h4 className="font-bold text-white text-sm">2. Obligation d'inscription & Sécurité du compte</h4>
                <p>
                  L'utilisateur s'engage à fournir des informations exactes lors de la création de son
                  compte. Chaque utilisateur est personnellement responsable de la confidentialité de
                  ses accès, de la garde de ses clés API privées et de toute action initiée depuis son
                  compte ou son profil actif.
                </p>
              </div>

              <div className="space-y-2">
                <h4 className="font-bold text-white text-sm">3. Responsabilité quant aux contenus et requêtes IA</h4>
                <p>
                  L'utilisateur demeure seul responsable des requêtes (prompts), données textuelles,
                  fichiers audio, documents ou images soumis aux modèles d'intelligence artificielle
                  (Google Gemini, Anthropic Claude, OpenAI, DeepSeek, Lightricks LTX Video, MiniMax
                  Hailuo). Il est strictement interdit d'utiliser la plateforme pour :
                </p>
                <ul className="list-disc pl-5 space-y-1 text-zinc-400">
                  <li>Générer ou propager des contenus illégaux, diffamatoires, haineux ou attentatoires à la dignité humaine.</li>
                  <li>Tenter de contourner les politiques de sécurité (jailbreak malveillant) ou violer des droits de propriété intellectuelle.</li>
                  <li>Engager des attaques par saturation (DDoS), injections de code non autorisées ou rétro-ingénierie frauduleuse.</li>
                </ul>
              </div>

              <div className="space-y-2">
                <h4 className="font-bold text-white text-sm">4. Disponibilité du service & Modèles tiers</h4>
                <p>
                  La plateforme déploie des efforts raisonnables pour assurer un fonctionnement 24/7.
                  Toutefois, la disponibilité des modèles tiers dépend directement des infrastructures
                  respectives des fournisseurs de modèles (Google Cloud, OpenAI, Anthropic, DeepSeek).
                  Cockpit Multi-IA Pro ne saurait être tenu responsable des latences, indisponibilités
                  temporaires ou modifications tarifaires imposées par ces fournisseurs tiers.
                </p>
              </div>
            </div>
          )}

          {activeTab === 'privacy' && (
            <div className="space-y-4">
              <div className="rounded-xl border border-emerald-500/20 bg-emerald-950/20 p-4">
                <h3 className="text-sm font-bold text-emerald-300 mb-1">
                  Politique de Confidentialité & Protection des Données (RGPD)
                </h3>
                <p className="text-zinc-400 text-[11px]">
                  Conformité stricte au Règlement Général sur la Protection des Données (UE 2016/679)
                </p>
              </div>

              <div className="space-y-2">
                <h4 className="font-bold text-white text-sm">1. Responsable du Traitement & Finalités</h4>
                <p>
                  Le traitement de vos données personnelles est effectué dans le but exclusif de vous
                  fournir l'accès au service, de synchroniser vos sessions de travail sur vos
                  appareils, de conserver vos notes et prompts personnalisés, et de mesurer votre
                  consommation budgétaire de jetons.
                </p>
              </div>

              <div className="space-y-2">
                <h4 className="font-bold text-white text-sm">2. Données collectées</h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
                  <div className="rounded-lg border border-white/10 bg-white/[0.02] p-2.5">
                    <strong className="text-white">Identité du compte :</strong> Email, nom ou pseudo public, photo de profil (si connexion Google).
                  </div>
                  <div className="rounded-lg border border-white/10 bg-white/[0.02] p-2.5">
                    <strong className="text-white">Espace de travail :</strong> Historique de vos conversations, notes de travail, bibliothèque de prompts et profils.
                  </div>
                  <div className="rounded-lg border border-white/10 bg-white/[0.02] p-2.5">
                    <strong className="text-white">Métriques d'usage :</strong> Volume de tokens utilisés et estimations de coûts pour vos graphiques de budget.
                  </div>
                  <div className="rounded-lg border border-white/10 bg-white/[0.02] p-2.5">
                    <strong className="text-white">Clés API privées :</strong> Chiffrées localement et/ou non transmises à des tiers non sollicités.
                  </div>
                </div>
              </div>

              <div className="space-y-2">
                <h4 className="font-bold text-white text-sm">3. Hébergement & Sécurité du Stockage Cloud</h4>
                <p>
                  Vos données de compte et de workspace sont stockées dans une base de données cloud
                  sécurisée <strong>Firebase Firestore</strong> hébergée au sein de l'Union Européenne
                  (région Cloud certifiée ISO 27001, SOC 2, HIPAA). L'accès aux documents est protégé
                  par des règles de sécurité serveur strictes (<em>Firestore Security Rules</em>)
                  garantissant que seul le détenteur du compte authentifié peut lire ou modifier ses
                  propres enregistrements.
                </p>
              </div>

              <div className="space-y-2">
                <h4 className="font-bold text-white text-sm">4. Vos Droits Fondamentaux (Articles 15 à 22 du RGPD)</h4>
                <p>Conformément à la réglementation européenne, vous disposez des droits suivants :</p>
                <ul className="list-disc pl-5 space-y-1 text-zinc-400">
                  <li><strong>Droit d'accès (Art. 15) :</strong> Vous pouvez consulter l'ensemble de vos données dans l'application ou en demander une copie intégrale.</li>
                  <li><strong>Droit de rectification (Art. 16) :</strong> Vous pouvez modifier vos profils, notes et identifiants à tout moment.</li>
                  <li><strong>Droit à l'effacement (« Droit à l'oubli », Art. 17) :</strong> Vous pouvez supprimer vos conversations, vos notes ou votre compte complet avec toutes ses données sur simple demande ou action directe.</li>
                  <li><strong>Droit à la portabilité (Art. 20) :</strong> Fonctionnalités d'export Markdown (.md), JSON et SRT disponibles en un clic dans chaque module.</li>
                </ul>
              </div>
            </div>
          )}

          {activeTab === 'deletion' && (
            <div className="space-y-4">
              <div className="rounded-xl border border-red-500/30 bg-red-950/20 p-4">
                <h3 className="text-sm font-bold text-red-300 mb-1 flex items-center gap-2">
                  <Trash2 className="h-4 w-4 text-red-400" />
                  Droit à l'Effacement & Procédure de Suppression de Compte (Art. 17 RGPD)
                </h3>
                <p className="text-zinc-400 text-[11px]">
                  Modalités légales et techniques de purge intégrale et irréversible de vos données personnelles
                </p>
              </div>

              <div className="space-y-2">
                <h4 className="font-bold text-white text-sm">1. Principe du Droit à l'Oubli</h4>
                <p>
                  En vertu de l'article 17 du Règlement Général sur la Protection des Données (RGPD), tout utilisateur de Cockpit Multi-IA Pro dispose du droit absolu d'obtenir l'effacement complet, définitif et sans délai de l'ensemble des données à caractère personnel le concernant.
                </p>
              </div>

              <div className="space-y-2">
                <h4 className="font-bold text-white text-sm">2. Données intégralement supprimées lors de l'opération</h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
                  <div className="rounded-lg border border-red-500/20 bg-red-950/10 p-2.5">
                    <strong className="text-white block mb-0.5">Identité & Auth Firebase</strong>
                    <span className="text-zinc-400">Compte Firebase Authentication (email, identifiant unique UID, tokens SSO Google).</span>
                  </div>
                  <div className="rounded-lg border border-red-500/20 bg-red-950/10 p-2.5">
                    <strong className="text-white block mb-0.5">Enregistrements Firestore</strong>
                    <span className="text-zinc-400">Document profil (`/users/{'{uid}'}`) et workspace complet (`/users/{'{uid}'}/data/workspace`).</span>
                  </div>
                  <div className="rounded-lg border border-red-500/20 bg-red-950/10 p-2.5">
                    <strong className="text-white block mb-0.5">Historiques & Contenus IA</strong>
                    <span className="text-zinc-400">Toutes les conversations, prompts personnalisés, transcriptions vidéo et notes de travail.</span>
                  </div>
                  <div className="rounded-lg border border-red-500/20 bg-red-950/10 p-2.5">
                    <strong className="text-white block mb-0.5">Caches locaux & Clés API</strong>
                    <span className="text-zinc-400">Nettoyage complet du stockage local navigateur (LocalStorage & SessionStorage).</span>
                  </div>
                </div>
              </div>

              <div className="space-y-2">
                <h4 className="font-bold text-white text-sm">3. Comment exercer votre demande de suppression ?</h4>
                <p>
                  Vous avez à votre disposition deux moyens simples et garantis :
                </p>
                <div className="space-y-2 pt-1">
                  <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                    <div>
                      <strong className="text-white text-xs block">Option A : Suppression immédiate et autonome en 1 clic</strong>
                      <span className="text-[11px] text-zinc-400">
                        Exécute la purge instantanée de votre profil et de votre base Firestore en temps réel.
                      </span>
                    </div>
                    {onOpenAccountDeletion && (
                      <button
                        onClick={() => {
                          onClose();
                          onOpenAccountDeletion();
                        }}
                        className="flex items-center gap-1.5 rounded-xl bg-red-600 hover:bg-red-500 px-3.5 py-2 text-xs font-bold text-white shadow-md transition-all shrink-0"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>Supprimer mon compte maintenant</span>
                      </button>
                    )}
                  </div>

                  <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                    <div>
                      <strong className="text-white text-xs block">Option B : Demande formelle par Email auprès du DPO</strong>
                      <span className="text-[11px] text-zinc-400">
                        Contactez directement le DPO responsable à <strong className="text-zinc-200">laptek2607@gmail.com</strong> (traitement garanti sous 48h).
                      </span>
                    </div>
                    <a
                      href="mailto:laptek2607@gmail.com?subject=%5BRGPD%20Art.%2017%5D%20Demande%20de%20suppression%20de%20compte%20et%20donn%C3%A9es"
                      className="flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 hover:bg-white/10 px-3.5 py-2 text-xs font-semibold text-zinc-200 transition-all shrink-0"
                    >
                      <Mail className="h-3.5 w-3.5 text-violet-400" />
                      <span>Écrire au DPO</span>
                    </a>
                  </div>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'security' && (
            <div className="space-y-4">
              <div className="rounded-xl border border-cyan-500/20 bg-cyan-950/20 p-4">
                <h3 className="text-sm font-bold text-cyan-300 mb-1">
                  Architecture de Sécurité & Modèle BYOK (Bring Your Own Key)
                </h3>
                <p className="text-zinc-400 text-[11px]">
                  Principe de non-custodialité et chiffrement de vos identifiants d'API
                </p>
              </div>

              <div className="space-y-2">
                <h4 className="font-bold text-white text-sm">1. Philosophie Zero-Knowledge des Clés API</h4>
                <p>
                  Cockpit Multi-IA Pro adopte une architecture <em>Client-Centric / Proxy Sécurisé</em>.
                  Vos clés API privées (OpenAI, Anthropic, DeepSeek, Groq, Mistral, Perplexity, OpenRouter, ElevenLabs)
                  sont saisies dans votre « Coffre Clés API » :
                </p>
                <ul className="list-disc pl-5 space-y-1 text-zinc-400">
                  <li>Elles ne sont jamais revendues, partagées, ni utilisées pour entraîner des modèles publics d'IA.</li>
                  <li>Vous pouvez verrouiller votre coffre avec un code PIN maître personnel chiffré.</li>
                  <li>Les clés sont transmises directement aux endpoints officiels des fournisseurs lors des inférences autorisées.</li>
                </ul>
              </div>

              <div className="space-y-2">
                <h4 className="font-bold text-white text-sm">2. Isolation des Requêtes & Sandboxing</h4>
                <p>
                  L'interpréteur de code (Sandbox JavaScript & Python) s'exécute dans un environnement
                  isolé côté client avec capture d'erreurs, empêchant tout accès non autorisé à votre
                  système d'exploitation local.
                </p>
              </div>

              <div className="space-y-2">
                <h4 className="font-bold text-white text-sm">3. Chiffrement en Transit & au Repos</h4>
                <p>
                  Toutes les communications réseau transitent par des canaux chiffrés en
                  <strong> TLS 1.3 / HTTPS</strong> avec certificats SSL haute sécurité. Les données
                  Firestore sont chiffrées au repos par Google Cloud via AES-256.
                </p>
              </div>
            </div>
          )}

          {activeTab === 'mentions' && (
            <div className="space-y-4">
              <div className="rounded-xl border border-amber-500/20 bg-amber-950/20 p-4">
                <h3 className="text-sm font-bold text-amber-300 mb-1">
                  Mentions Légales & Informations Juridiques
                </h3>
                <p className="text-zinc-400 text-[11px]">
                  Conformité légale selon la loi n° 2004-575 du 21 juin 2004 (LCEN)
                </p>
              </div>

              <div className="space-y-3">
                <h4 className="font-bold text-white text-sm">1. Éditeur du Service & Exploitant</h4>
                <div className="rounded-xl border border-white/10 bg-white/[0.02] p-3.5 space-y-2 text-xs">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
                    <div>
                      <span className="text-zinc-400">Enseigne commerciale :</span>{' '}
                      <strong className="text-white">LAPTEK MULTIMÉDIA</strong>
                    </div>
                    <div>
                      <span className="text-zinc-400">Exploitant / Responsable :</span>{' '}
                      <strong className="text-white">ANASTASE ALEXIS</strong>
                    </div>
                    <div>
                      <span className="text-zinc-400">Forme juridique :</span>{' '}
                      <span className="text-zinc-200">Entrepreneur individuel (EI)</span>
                    </div>
                    <div>
                      <span className="text-zinc-400">Numéro SIREN :</span>{' '}
                      <strong className="text-amber-300 font-mono">523 983 658</strong>
                    </div>
                    <div>
                      <span className="text-zinc-400">Numéro SIRET (siège) :</span>{' '}
                      <span className="text-zinc-200 font-mono">523 983 658 00031</span>
                    </div>
                    <div>
                      <span className="text-zinc-400">Numéro TVA Intracommunautaire :</span>{' '}
                      <span className="text-zinc-200 font-mono">FR26523983658</span>
                    </div>
                    <div>
                      <span className="text-zinc-400">Immatriculation RCS :</span>{' '}
                      <span className="text-zinc-200">Inscrit au R.C.S. de Romans (523 983 658 R.C.S. Romans)</span>
                    </div>
                    <div>
                      <span className="text-zinc-400">Immatriculation RNE :</span>{' '}
                      <span className="text-zinc-200">Inscrit au Registre National des Entreprises (RNE)</span>
                    </div>
                    <div>
                      <span className="text-zinc-400">Code NAF / APE :</span>{' '}
                      <span className="text-zinc-200">62.09Z (Autres activités informatiques)</span>
                    </div>
                  </div>

                  <div className="pt-2 border-t border-white/10 text-[11px]">
                    <span className="text-zinc-400">Activité déclarée :</span>{' '}
                    <span className="text-zinc-300">
                      Dépannage informatique, support informatique, vente d'objets multimédias, programmation, conseil, création de solutions logicielles et autres activités informatiques.
                    </span>
                  </div>

                  <div className="pt-1 text-[11px] text-zinc-300">
                    <span className="text-zinc-400">Contact DPO & Exercice des droits RGPD :</span>{' '}
                    <a
                      href="mailto:laptek2607@gmail.com"
                      className="text-violet-400 hover:underline font-mono font-semibold"
                    >
                      laptek2607@gmail.com
                    </a>
                  </div>
                </div>
              </div>

              <div className="space-y-2">
                <h4 className="font-bold text-white text-sm">2. Hébergeur de l'Infrastructure</h4>
                <p>
                  <strong>Fournisseur Cloud :</strong> Google Cloud Platform / Firebase Europe<br />
                  <strong>Siège européen :</strong> Google Ireland Limited, Gordon House, Barrow Street, Dublin 4, Irlande.<br />
                  <strong>Certification :</strong> Conforme aux normes de sécurité ISO/IEC 27001, SOC 1/2/3.
                </p>
              </div>

              <div className="space-y-2">
                <h4 className="font-bold text-white text-sm">3. Propriété Intellectuelle</h4>
                <p>
                  L'interface graphique, la charte visuelle, les composants logiciels et les prompts
                  systèmes originaux constituent des créations protégées par le droit d'auteur. Tous
                  les résultats (textes, synthèses, codes, fichiers audio, vidéos) générés par
                  l'utilisateur via les modèles d'IA demeurent la propriété pleine et entière de
                  l'utilisateur, sous réserve des conditions générales propres aux fournisseurs desdits
                  modèles.
                </p>
              </div>
            </div>
          )}

          {activeTab === 'cookies' && (
            <div className="space-y-4">
              <div className="rounded-xl border border-rose-500/20 bg-rose-950/20 p-4">
                <h3 className="text-sm font-bold text-rose-300 mb-1">
                  Politique de Gestion du Stockage Local & Cookies
                </h3>
                <p className="text-zinc-400 text-[11px]">
                  Transparence totale sur les technologies de stockage utilisées
                </p>
              </div>

              <div className="space-y-2">
                <h4 className="font-bold text-white text-sm">1. Absence de traceurs publicitaires tiers</h4>
                <p>
                  Cockpit Multi-IA Pro <strong>n'utilise aucun cookie publicitaire, ni traceur commercial tiers</strong>.
                  Seuls les mécanismes techniques essentiels et fonctionnels sont employés :
                </p>
                <ul className="list-disc pl-5 space-y-1 text-zinc-400">
                  <li><strong>Tokens de session Firebase Auth :</strong> Nécessaires au maintien de votre connexion sécurisée.</li>
                  <li><strong>LocalStorage du navigateur :</strong> Mémorisation instantanée de vos préférences d'interface (mode sombre, profil actif, cache de travail déconnecté).</li>
                  <li><strong>Cache IndexedDB :</strong> Stockage temporaire haute performance pour les fichiers audio, transcriptions et documents volumineux.</li>
                </ul>
              </div>

              <div className="space-y-2">
                <h4 className="font-bold text-white text-sm">2. Contrôle et Purge</h4>
                <p>
                  Vous pouvez purger vos données locales à tout moment directement depuis le menu
                  « Profil & Espaces » ou en effaçant les données de navigation de votre navigateur.
                </p>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/10 px-6 py-3.5 bg-[#141727] text-xs">
          <div className="flex items-center gap-2 text-emerald-400 font-medium">
            <CheckCircle2 className="h-4 w-4" />
            <span>Conformité RGPD & Hébergement Cloud UE</span>
          </div>
          <button
            onClick={onClose}
            className="rounded-xl bg-violet-600 hover:bg-violet-500 px-4 py-2 font-bold text-white transition-all shadow-md"
            id="acceptCloseLegalBtn"
          >
            J'ai compris et j'accepte
          </button>
        </div>
      </div>
    </div>
  );
};
