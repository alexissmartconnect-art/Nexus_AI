import React, { useState } from 'react';
import {
  Presentation,
  FileText,
  User,
  Sparkles,
  Download,
  Plus,
  Trash2,
  CheckCircle,
  Bot,
  RefreshCw,
} from 'lucide-react';
import { DeckStudio } from './deck/DeckStudio';
import { SparkPageStudio } from './genspark/SparkPageStudio';
import { generateCurriculumVitaePDF, CVData } from '../lib/pdfGenerator';
import { AiActivityProgress } from './AiActivityProgress';
import { ApiKeyRecord } from '../types';
import { executeOrchestratedChat } from '../lib/orchestratorEngine';

interface DocumentStudioViewProps {
  apiKeys?: ApiKeyRecord[];
  onSendToNotes?: (title: string, content: string) => void;
}

export const DocumentStudioView: React.FC<DocumentStudioViewProps> = ({ apiKeys = [], onSendToNotes }) => {
  const [activeTab, setActiveTab] = useState<'slides' | 'sparkpages' | 'cv' | 'analyzer'>('slides');
  const [isOptimizingCv, setIsOptimizingCv] = useState(false);
  const [selectedModel, setSelectedModel] = useState<string>('agnes/agnes-2.5-flash');

  // Document Analyzer state
  const [docInputText, setDocInputText] = useState('');
  const [analysisType, setAnalysisType] = useState<'summary' | 'table' | 'risks' | 'action_items'>('summary');
  const [isAnalyzingDoc, setIsAnalyzingDoc] = useState(false);
  const [analysisResult, setAnalysisResult] = useState<string | null>(null);
  const [analysisError, setAnalysisError] = useState<string | null>(null);

  const handleAnalyzeDocument = async () => {
    if (!docInputText.trim() || isAnalyzingDoc) return;
    setIsAnalyzingDoc(true);
    setAnalysisError(null);

    const instructionsMap = {
      summary: 'Génère une synthèse exécutive hautement structurée avec les points cardinaux, chiffres clés, et conclusions stratégiques.',
      table: 'Extrais et organise toutes les données, métriques et entités sous forme de tableaux Markdown clairs et rigoureux.',
      risks: 'Identifie l ensemble des risques opérationnels, juridiques, financiers ou techniques, avec niveau de criticité et mesures d atténuation.',
      action_items: 'Extrais un plan d action chronologique avec priorités, responsables recommandés et jalons de livraison.',
    };

    try {
      const result = await executeOrchestratedChat({
        messages: [
          {
            id: 'doc-analyze-1',
            role: 'user',
            content: `Document à traiter :\n\n${docInputText.trim()}\n\nMission : ${instructionsMap[analysisType]}`,
            timestamp: new Date().toISOString(),
          },
        ],
        selectedModel: selectedModel || 'agnes/agnes-2.5-flash',
        apiKeys,
        systemInstruction: 'Tu es un analyste exécutif de haut niveau propulsé par Agnes AI (contexte 512k). Rédige en français impeccable, de manière dense, actionnable et professionnelle.',
      });

      if (result.text) {
        setAnalysisResult(result.text);
      } else {
        throw new Error('Réponse vide du modèle');
      }
    } catch (err: any) {
      setAnalysisError(err?.message || 'Erreur lors de l analyse du document');
    } finally {
      setIsAnalyzingDoc(false);
    }
  };

  // CV State
  const [cvData, setCvData] = useState<CVData>({
    name: 'Jean Martin',
    title: 'Lead Architecte IA & Solutions',
    email: 'jean.martin@exemple.fr',
    phone: '+33 6 12 34 56 78',
    location: 'Paris, France',
    summary:
      'Architecte logiciel expérimenté avec 8 ans d’expertise dans le déploiement d’applications full-stack scalables et l’intégration de modèles d’IA générative haute performance.',
    experience: [
      {
        role: 'Lead Architecte Solutions IA',
        company: 'SmartConnect Labs',
        period: '2023 — Présent',
        bullets: [
          'Conception et déploiement d’un orchestrateur multi-modèles réduisant les coûts API de 60%.',
          'Direction technique d’une équipe de 6 développeurs seniors en méthodologie Agile.',
        ],
      },
      {
        role: 'Ingénieur Full-Stack Senior',
        company: 'Innovatech Corp',
        period: '2019 — 2023',
        bullets: [
          'Développement de micro-services haute disponibilité traitant plus de 5M de requêtes/jour.',
          'Mise en place de pipelines CI/CD automatisés et d’architectures Cloud Run.',
        ],
      },
    ],
    education: [
      {
        degree: 'Master en Ingénierie Logicielle & IA',
        school: 'École Polytechnique / Université Paris-Saclay',
        period: '2014 — 2019',
      },
    ],
    skills: [
      'TypeScript & React 19',
      'Python & Node.js',
      'Orchestration LLM & RAG',
      'Docker & Cloud Run',
      'PostgreSQL & Vector DBs',
    ],
    languages: ['Français (Natif)', 'Anglais (Bilingue C2)', 'Espagnol (Intermédiaire)'],
  });

  const handleDownloadCvPDF = () => {
    generateCurriculumVitaePDF(cvData);
  };

  const handleOptimizeCvWithAi = async () => {
    if (isOptimizingCv) return;
    setIsOptimizingCv(true);

    try {
      const result = await executeOrchestratedChat({
        messages: [
          {
            id: 'msg-cv',
            role: 'user',
            content: `Voici les données actuelles de mon CV :
${JSON.stringify(cvData, null, 2)}

Reformule le résumé professionnel et les puces d'expérience pour les rendre plus clairs et percutants (verbes d'action, orientés résultats).
RÈGLE ABSOLUE : n'invente RIEN. Aucune expérience, aucun employeur, aucune date, aucune durée (« plusieurs années »…), aucun chiffre, pourcentage ni résultat, aucun diplôme qui ne figure pas déjà dans les données ci-dessus. Si une information manque, garde la formulation d'origine plutôt que de la compléter.
Tu peux suggérer au plus 2 compétences seulement si elles découlent directement des expériences listées.
Renvoie UNIQUEMENT le JSON strict au même format exact :
{
  "name": "...",
  "title": "...",
  "email": "...",
  "phone": "...",
  "location": "...",
  "summary": "...",
  "experience": [...],
  "education": [...],
  "skills": [...],
  "languages": [...]
}`,
            timestamp: new Date().toISOString(),
          },
        ],
        selectedModel,
        apiKeys,
        systemInstruction:
          'Tu es un expert mondial en recrutement tech, executive coaching et optimisation de CV. Renvoie un JSON valide sans markdown ni texte additionnel.',
      });

      const rawText = result.text || '';
      const jsonMatch = rawText.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        const parsed = JSON.parse(jsonMatch[0]);
        if (parsed.summary && parsed.experience) {
          setCvData((prev) => ({
            ...prev,
            summary: parsed.summary || prev.summary,
            experience: parsed.experience || prev.experience,
            skills: parsed.skills || prev.skills,
          }));
        }
      }
    } catch (err) {
      console.error('Erreur optimisation CV:', err);
    } finally {
      setIsOptimizingCv(false);
    }
  };


  return (
    <div className="space-y-6 animate-in fade-in">
      
      {/* 4-Way Mode Switcher & Model Selector Bar */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-4 border-b border-white/10 pb-4">
        <div className="flex flex-wrap rounded-xl border border-white/10 bg-[#121422] p-1 shadow-inner gap-1">
          <button
            onClick={() => setActiveTab('slides')}
            className={`flex items-center gap-2 px-3 sm:px-4 py-2 rounded-lg text-xs sm:text-sm font-medium transition-all cursor-pointer ${
              activeTab === 'slides'
                ? 'bg-violet-600/30 text-violet-300 shadow-md border border-violet-500/20'
                : 'text-zinc-400 hover:text-zinc-200 hover:bg-white/5'
            }`}
          >
            <Presentation className="w-4 h-4" />
            Pitch Decks (16:9)
          </button>
          <button
            onClick={() => setActiveTab('sparkpages')}
            className={`flex items-center gap-2 px-3 sm:px-4 py-2 rounded-lg text-xs sm:text-sm font-medium transition-all cursor-pointer ${
              activeTab === 'sparkpages'
                ? 'bg-cyan-600/30 text-cyan-300 shadow-md border border-cyan-500/20'
                : 'text-zinc-400 hover:text-zinc-200 hover:bg-white/5'
            }`}
          >
            <FileText className="w-4 h-4" />
            SparkPages (Rapports)
          </button>
          <button
            onClick={() => setActiveTab('analyzer')}
            className={`flex items-center gap-2 px-3 sm:px-4 py-2 rounded-lg text-xs sm:text-sm font-medium transition-all cursor-pointer ${
              activeTab === 'analyzer'
                ? 'bg-fuchsia-600/30 text-fuchsia-300 shadow-md border border-fuchsia-500/20'
                : 'text-zinc-400 hover:text-zinc-200 hover:bg-white/5'
            }`}
          >
            <Sparkles className="w-4 h-4 text-fuchsia-400" />
            Synthèse 512k (Agnes)
          </button>
          <button
            onClick={() => setActiveTab('cv')}
            className={`flex items-center gap-2 px-3 sm:px-4 py-2 rounded-lg text-xs sm:text-sm font-medium transition-all cursor-pointer ${
              activeTab === 'cv'
                ? 'bg-emerald-600/30 text-emerald-300 shadow-md border border-emerald-500/20'
                : 'text-zinc-400 hover:text-zinc-200 hover:bg-white/5'
            }`}
          >
            <User className="w-4 h-4" />
            CV Pro (A4)
          </button>
        </div>

        {/* Global Multi-API Model Selector for Document Studio */}
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1.5 rounded-xl border border-white/10 bg-[#0e101a] px-3 py-1.5 text-xs text-zinc-300">
            <Bot className="h-3.5 w-3.5 text-violet-400" />
            <span className="text-zinc-400 hidden sm:inline">Moteur IA :</span>
            <select
              value={selectedModel}
              onChange={(e) => setSelectedModel(e.target.value)}
              className="bg-transparent font-semibold text-white focus:outline-none cursor-pointer text-xs"
            >
              <option value="agnes/agnes-2.5-flash" className="bg-[#121422] text-fuchsia-300 font-bold">🌸 Agnes 2.5 Flash (512k Contexte - 100% Inclus $0)</option>
              <option value="agnes/agnes-3.0-flash" className="bg-[#121422] text-fuchsia-300 font-bold">🌸 Agnes 3.0 Flash (Multimodal &amp; Raisonnement)</option>
              <option value="auto" className="bg-[#121422] text-white">✨ Auto-Routeur Intelligent</option>
              <option value="gemini-3.5-flash" className="bg-[#121422] text-white">Gemini 3.5 Flash</option>
              <option value="gemini-3.1-pro-preview" className="bg-[#121422] text-white">Gemini 3.1 Pro (Raisonnement)</option>
              <option value="openrouter/anthropic/claude-sonnet-4.5" className="bg-[#121422] text-white">Claude Sonnet 4.5</option>
              <option value="openrouter/deepseek/deepseek-chat" className="bg-[#121422] text-white">DeepSeek Chat</option>
            </select>
          </div>
        </div>
      </div>

      {activeTab === 'slides' && <DeckStudio apiKeys={apiKeys} defaultModel={selectedModel} />}
      {activeTab === 'sparkpages' && <SparkPageStudio apiKeys={apiKeys} defaultModel={selectedModel} />}
      {activeTab === 'analyzer' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 animate-in fade-in">
          {/* Input Document Workshop (Col 6) */}
          <div className="lg:col-span-6 space-y-4">
            <div className="bg-[#12131e] border border-white/10 p-5 rounded-2xl shadow-xl space-y-4">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold uppercase tracking-wider text-zinc-300 flex items-center gap-2">
                  <FileText className="h-4 w-4 text-fuchsia-400" />
                  Document Source (Capacité Contexte 512,000 Tokens)
                </label>
                <span className="text-[10px] text-fuchsia-300 bg-fuchsia-500/10 px-2 py-0.5 rounded-full border border-fuchsia-500/20">
                  Agnes 2.5 Flash
                </span>
              </div>

              <textarea
                value={docInputText}
                onChange={(e) => setDocInputText(e.target.value)}
                placeholder="Collez ici votre document, rapport d'audit, contrat, spécifications techniques ou notes de réunion (jusqu'à 512k tokens)..."
                rows={12}
                className="w-full resize-none rounded-xl border border-white/15 bg-black/50 p-4 text-xs text-white placeholder-zinc-500 focus:border-fuchsia-500 focus:outline-none font-mono"
              />

              <div className="space-y-2">
                <label className="text-[11px] font-semibold text-zinc-400">Objectif de l'analyse :</label>
                <div className="grid grid-cols-2 gap-2">
                  {[
                    { id: 'summary', label: 'Synthèse Exécutive', desc: 'Points clés & stratégie' },
                    { id: 'table', label: 'Extraction Tabulaire', desc: 'Tableaux Markdown chiffrés' },
                    { id: 'risks', label: 'Audit & Risques', desc: 'Vulnérabilités & parades' },
                    { id: 'action_items', label: 'Plan d Action', desc: 'Jalons & priorités' },
                  ].map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setAnalysisType(opt.id as any)}
                      className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                        analysisType === opt.id
                          ? 'border-fuchsia-400 bg-fuchsia-500/20 text-fuchsia-300 shadow-md ring-1 ring-fuchsia-400'
                          : 'border-white/10 bg-white/[0.02] text-zinc-400 hover:text-white'
                      }`}
                    >
                      <div className="text-xs font-bold text-white">{opt.label}</div>
                      <div className="text-[10px] text-zinc-400">{opt.desc}</div>
                    </button>
                  ))}
                </div>
              </div>

              {analysisError && (
                <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs">
                  {analysisError}
                </div>
              )}

              <button
                type="button"
                onClick={handleAnalyzeDocument}
                disabled={!docInputText.trim() || isAnalyzingDoc}
                className="w-full py-3 rounded-xl bg-gradient-to-r from-fuchsia-600 to-violet-600 text-white font-bold text-xs shadow-lg shadow-fuchsia-500/20 hover:opacity-95 disabled:opacity-40 transition-all flex items-center justify-center gap-2 cursor-pointer"
              >
                {isAnalyzingDoc ? (
                  <>
                    <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                    <span>Analyse multimodale Agnes AI en cours...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="h-3.5 w-3.5 text-amber-300" />
                    <span>Lancer l'Analyse 512k (Agnes AI)</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Analysis Output (Col 6) */}
          <div className="lg:col-span-6 space-y-4">
            <div className="bg-[#12131e] border border-white/10 p-5 rounded-2xl shadow-xl space-y-3 min-h-[460px] flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between pb-3 border-b border-white/10">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-300 flex items-center gap-2">
                    <Sparkles className="h-4 w-4 text-fuchsia-400" />
                    Résultat de l'Analyse Stratégique
                  </h3>
                  {analysisResult && (
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => navigator.clipboard.writeText(analysisResult)}
                        className="text-[11px] px-2.5 py-1 rounded bg-white/10 text-zinc-300 hover:text-white"
                      >
                        Copier
                      </button>
                      {onSendToNotes && (
                        <button
                          onClick={() => onSendToNotes('Analyse Document Agnes AI', analysisResult)}
                          className="text-[11px] px-2.5 py-1 rounded bg-fuchsia-500/20 text-fuchsia-300 hover:bg-fuchsia-500/30"
                        >
                          → Vers Notes
                        </button>
                      )}
                    </div>
                  )}
                </div>

                <div className="pt-3">
                  {analysisResult ? (
                    <div className="prose prose-invert max-w-none text-xs text-zinc-200 whitespace-pre-wrap leading-relaxed max-h-[500px] overflow-y-auto pr-2">
                      {analysisResult}
                    </div>
                  ) : (
                    <div className="text-center py-20 text-zinc-500 space-y-2">
                      <FileText className="h-10 w-10 mx-auto text-zinc-600" />
                      <p className="text-xs">Collez un document et cliquez sur Analyser.</p>
                      <p className="text-[11px] text-zinc-600">
                        Propulsé par la fenêtre de 512,000 tokens d'Agnes 2.5 Flash.
                      </p>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
      {activeTab === 'cv' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Editor Column */}
          <div className="lg:col-span-6 space-y-4">
            <div className="bg-[#12131e] border border-white/10 p-5 rounded-2xl shadow-xl space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-white flex items-center gap-2">
                  <User className="w-4 h-4 text-emerald-400" /> Profil Candidat
                </h3>
                <button
                  onClick={handleOptimizeCvWithAi}
                  disabled={isOptimizingCv}
                  className="flex items-center gap-2 px-3 py-1.5 text-xs font-bold rounded-lg bg-gradient-to-r from-violet-600 to-cyan-600 hover:from-violet-500 hover:to-cyan-500 text-white transition-all shadow-lg"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  Optimiser par l'IA
                </button>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="text-[10px] font-bold text-zinc-400 uppercase tracking-wider mb-1 block">Nom Complet</label>
                  <input type="text" value={cvData.name} onChange={e => setCvData({...cvData, name: e.target.value})} className="w-full bg-black/40 border border-white/10 rounded-xl px-3 py-2 text-sm text-white" />
                </div>
                <div>
                  <label className="text-[10px] font-bold text-zinc-400 uppercase tracking-wider mb-1 block">Titre Professionnel</label>
                  <input type="text" value={cvData.title} onChange={e => setCvData({...cvData, title: e.target.value})} className="w-full bg-black/40 border border-white/10 rounded-xl px-3 py-2 text-sm text-white" />
                </div>
              </div>

              <div>
                <label className="text-[10px] font-bold text-zinc-400 uppercase tracking-wider mb-1 block">Résumé Pro</label>
                <textarea rows={3} value={cvData.summary} onChange={e => setCvData({...cvData, summary: e.target.value})} className="w-full bg-black/40 border border-white/10 rounded-xl px-3 py-2 text-sm text-white resize-none" />
              </div>

              <div>
                <label className="text-[10px] font-bold text-zinc-400 uppercase tracking-wider mb-1 block flex justify-between items-center">
                  Expériences
                  <button
                    type="button"
                    onClick={() => {
                      setCvData({
                        ...cvData,
                        experience: [
                          ...cvData.experience,
                          {
                            role: 'Nouveau Poste',
                            company: 'Entreprise / Projet',
                            period: '2026 - Présent',
                            bullets: ['Responsabilité clé et résultat mesurable'],
                          },
                        ],
                      });
                    }}
                    className="text-cyan-400 hover:text-cyan-300 flex items-center gap-1 transition"
                  >
                    <Plus className="w-3 h-3"/> Ajouter
                  </button>
                </label>
                <div className="space-y-3">
                  {cvData.experience.map((exp, i) => (
                    <div key={i} className="bg-black/20 border border-white/5 p-3 rounded-xl relative group">
                      <button
                        type="button"
                        onClick={() => {
                          const updated = cvData.experience.filter((_, idx) => idx !== i);
                          setCvData({ ...cvData, experience: updated });
                        }}
                        title="Supprimer cette expérience"
                        className="absolute top-2 right-2 p-1 text-zinc-500 hover:text-red-400 opacity-0 group-hover:opacity-100 transition"
                      >
                        <Trash2 className="w-3.5 h-3.5"/>
                      </button>
                      <input type="text" value={exp.role} onChange={e => { const newExp = [...cvData.experience]; newExp[i].role = e.target.value; setCvData({...cvData, experience: newExp}); }} className="bg-transparent text-sm font-bold text-white outline-none w-[90%]" />
                      <input type="text" value={exp.company} onChange={e => { const newExp = [...cvData.experience]; newExp[i].company = e.target.value; setCvData({...cvData, experience: newExp}); }} className="bg-transparent text-[11px] text-zinc-400 outline-none w-full mt-1" />
                    </div>
                  ))}
                </div>
              </div>

            </div>

            <button
              onClick={handleDownloadCvPDF}
              className="w-full py-3.5 rounded-xl bg-white text-black font-bold text-sm flex items-center justify-center gap-2 hover:bg-zinc-200 transition-all shadow-lg"
            >
              <Download className="w-4 h-4" />
              Exporter en PDF Haute Qualité
            </button>
          </div>

          {/* CV Live Visual Card */}
          <div className="lg:col-span-6">
            <div className="relative rounded-2xl border border-white/10 bg-[#12131e] p-6 shadow-2xl space-y-4 overflow-hidden h-full">
              {isOptimizingCv && (
                <AiActivityProgress
                  isActive={isOptimizingCv}
                  variant="overlay"
                  label="Optimisation du CV par l'IA"
                  modelName="Gemini 3.5 Flash"
                  steps={[
                    'Analyse de la cohérence du parcours & compétences',
                    'Reformulation orientée impact, chiffres & résultats',
                    'Mise en valeur des mots-clés ATS & technologiques',
                  ]}
                />
              )}
              
              <div className="flex items-center justify-between border-b border-white/10 pb-3">
                <div>
                  <h3 className="text-lg font-bold text-white">{cvData.name}</h3>
                  <p className="text-xs text-violet-300 font-medium">{cvData.title}</p>
                </div>
                <div className="text-right text-[11px] text-zinc-400">
                  <div>{cvData.email}</div>
                  <div>{cvData.phone}</div>
                </div>
              </div>

              <div>
                <h4 className="text-xs font-bold uppercase tracking-wider text-cyan-300 mb-1">Profil</h4>
                <p className="text-xs text-zinc-300 leading-relaxed">{cvData.summary}</p>
              </div>

              <div>
                <h4 className="text-xs font-bold uppercase tracking-wider text-cyan-300 mb-2">Expériences Clés</h4>
                <div className="space-y-2.5">
                  {cvData.experience.map((exp, i) => (
                    <div key={i} className="border-l-2 border-violet-500/50 pl-3 py-0.5 space-y-1">
                      <div className="flex justify-between text-xs font-semibold text-white">
                        <span>{exp.role}</span>
                        <span className="text-zinc-500 font-normal">{exp.period}</span>
                      </div>
                      <div className="text-[11px] text-violet-300 italic">{exp.company}</div>
                      <ul className="text-[11px] text-zinc-400 list-disc list-inside space-y-0.5">
                        {exp.bullets.map((b, bIdx) => (
                          <li key={bIdx}>{b}</li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              </div>

              <div>
                <h4 className="text-xs font-bold uppercase tracking-wider text-cyan-300 mb-1.5">Compétences Clés</h4>
                <div className="flex flex-wrap gap-1.5">
                  {cvData.skills.map((skill, sIdx) => (
                    <span key={sIdx} className="rounded-lg bg-white/5 px-2.5 py-1 text-[11px] text-zinc-300">
                      {skill}
                    </span>
                  ))}
                </div>
              </div>

            </div>
          </div>
        </div>
      )}
    </div>
  );
};
