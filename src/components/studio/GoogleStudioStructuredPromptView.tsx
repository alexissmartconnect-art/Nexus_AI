import React, { useState } from 'react';
import {
  Table,
  Plus,
  Trash2,
  Play,
  RotateCcw,
  Sparkles,
  Copy,
  Check,
  Code2,
  FileDown,
  BookMarked,
  Sliders,
  Layers,
  ArrowRight,
  Info,
  Loader2,
  HelpCircle,
  FileJson,
} from 'lucide-react';
import { ApiKeyRecord } from '../../types';
import { executeOrchestratedChat } from '../../lib/orchestratorEngine';
import { StudioParametersState } from './LaptekStudioParameterDrawer';
import { useLaptekTheme } from '../../context/LaptekThemeContext';

interface ExamplePair {
  id: string;
  input: string;
  output: string;
}

interface StructuredPreset {
  id: string;
  title: string;
  description: string;
  inputLabel: string;
  outputLabel: string;
  systemPrompt: string;
  examples: Array<{ input: string; output: string }>;
}

const STRUCTURED_PRESETS: StructuredPreset[] = [
  {
    id: 'customer_support',
    title: 'Support Client & Triage',
    description: 'Catégorisation automatique et niveau d\'urgence d\'un ticket client.',
    inputLabel: 'Message du client',
    outputLabel: 'Catégorie, Sentiment & Priorité',
    systemPrompt: 'Tu es un système expert de triage de tickets support. Analyse le message et classe-le de manière concise.',
    examples: [
      {
        input: 'Bonjour, mon compte a été débité deux fois pour ma facture de septembre ! Réglez ça vite.',
        output: 'Catégorie: Facturation | Sentiment: En colère | Priorité: Haute (P1) | Action requise: Remboursement immédiat',
      },
      {
        input: 'Est-ce que votre solution gère l\'authentification SAML SSO pour les entreprises ?',
        output: 'Catégorie: Avant-Vente / Fonctionnalité | Sentiment: Neutre / Intéressé | Priorité: Normale (P2) | Action requise: Transférer aux ventes Enterprise',
      },
    ],
  },
  {
    id: 'sql_generator',
    title: 'Générateur SQL & ORM',
    description: 'Transforme des requêtes métier en langage naturel en requêtes SQL PostgreSQL optimisées.',
    inputLabel: 'Besoin métier en français',
    outputLabel: 'Requête SQL optimisée',
    systemPrompt: 'Tu es un DBA Senior PostgreSQL. Écris des requêtes SQL performantes, sécurisées et conformes aux index.',
    examples: [
      {
        input: 'Donne-moi les 5 clients qui ont dépensé le plus sur les 30 derniers jours.',
        output: 'SELECT u.id, u.name, u.email, SUM(o.total_amount) AS total_spent\nFROM users u\nJOIN orders o ON o.user_id = u.id\nWHERE o.created_at >= NOW() - INTERVAL \'30 days\'\nGROUP BY u.id, u.name, u.email\nORDER BY total_spent DESC\nLIMIT 5;',
      },
      {
        input: 'Tous les produits en rupture de stock avec plus de 10 précommandes en attente.',
        output: 'SELECT p.id, p.title, p.sku, COUNT(po.id) as pending_preorders\nFROM products p\nJOIN preorders po ON po.product_id = p.id\nWHERE p.stock_quantity = 0 AND po.status = \'pending\'\nGROUP BY p.id, p.title, p.sku\nHAVING COUNT(po.id) > 10\nORDER BY pending_preorders DESC;',
      },
    ],
  },
  {
    id: 'json_extractor',
    title: 'Extraction JSON Strict',
    description: 'Extrait les entités clés (personnes, montants, dates, lieux) dans un schéma JSON.',
    inputLabel: 'Texte non structuré',
    outputLabel: 'JSON structuré validé',
    systemPrompt: 'Extrais fidèlement les entités clés au format JSON strict sans balises superflues.',
    examples: [
      {
        input: 'Contrat signé à Lyon le 14 mars 2025 entre Alexis Dupont (CEO de SmartConnect) et la société NovaTech pour un montant de 45 000 € HT.',
        output: '{\n  "date": "2025-03-14",\n  "lieu": "Lyon",\n  "signataire": "Alexis Dupont",\n  "titre": "CEO",\n  "entreprise_prestataire": "SmartConnect",\n  "client": "NovaTech",\n  "montant_ht": 45000,\n  "devise": "EUR"\n}',
      },
    ],
  },
];

interface GoogleStudioStructuredPromptViewProps {
  apiKeys: ApiKeyRecord[];
  studioParams: StudioParametersState;
  onOpenStudioParams: () => void;
  onSendToNotes?: (title: string, content: string) => void;
  onSavePrompt?: (prompt: { title: string; content: string; tags: string[] }) => void;
}

export const GoogleStudioStructuredPromptView: React.FC<GoogleStudioStructuredPromptViewProps> = ({
  apiKeys,
  studioParams,
  onOpenStudioParams,
  onSendToNotes,
  onSavePrompt,
}) => {
  const { isDark } = useLaptekTheme();

  const [inputLabel, setInputLabel] = useState<string>('Entrée (Texte brut ou requête)');
  const [outputLabel, setOutputLabel] = useState<string>('Sortie attendue du modèle');
  const [examples, setExamples] = useState<ExamplePair[]>([
    {
      id: 'ex_1',
      input: 'Bonjour, mon colis #45892 n\'est toujours pas arrivé depuis 8 jours.',
      output: 'Urgence: Moyenne | Type: Logistique / Livraison | Numéro: 45892 | Action: Vérifier transporteur',
    },
    {
      id: 'ex_2',
      input: 'Urgent ! Notre serveur de paiement renvoie une erreur 502 Bad Gateway.',
      output: 'Urgence: Critique (P0) | Type: Panne Infrastructure | Service: Paiement | Action: Alerte astreinte immédiate',
    },
  ]);

  const [testInput, setTestInput] = useState<string>('');
  const [testOutput, setTestOutput] = useState<string>('');
  const [isRunning, setIsRunning] = useState<boolean>(false);
  const [runError, setRunError] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState<boolean>(false);
  const [showCodeExport, setShowCodeExport] = useState<boolean>(false);
  const [exportLanguage, setExportLanguage] = useState<'python' | 'node' | 'curl' | 'json'>('python');

  // Load Preset
  const handleLoadPreset = (preset: StructuredPreset) => {
    setInputLabel(preset.inputLabel);
    setOutputLabel(preset.outputLabel);
    setExamples(
      preset.examples.map((ex, idx) => ({
        id: `preset_ex_${idx}_${Date.now()}`,
        input: ex.input,
        output: ex.output,
      }))
    );
    setTestInput('');
    setTestOutput('');
  };

  // Add Example Row
  const handleAddExample = () => {
    setExamples((prev) => [
      ...prev,
      {
        id: `ex_${Date.now()}`,
        input: '',
        output: '',
      },
    ]);
  };

  // Delete Example Row
  const handleDeleteExample = (id: string) => {
    if (examples.length <= 1) return;
    setExamples((prev) => prev.filter((e) => e.id !== id));
  };

  // Run Test Few-Shot Prompt using Studio Parameters & Multi-API
  const handleRunTest = async () => {
    if (!testInput.trim()) return;
    setIsRunning(true);
    setRunError(null);
    setTestOutput('');

    try {
      // Build few-shot conversation
      let constructedPrompt = `${studioParams.systemInstruction}\n\n`;
      constructedPrompt += `### RÈGLE D'EXÉCUTION STRUCTURÉE :\n`;
      constructedPrompt += `Tu dois strictement suivre le schéma d'exemples ci-dessous. Lorsque tu reçois une nouvelle entrée, produis directement la sortie au format attendu.\n\n`;

      examples.forEach((ex, idx) => {
        if (ex.input.trim() && ex.output.trim()) {
          constructedPrompt += `[EXEMPLE ${idx + 1}]\n`;
          constructedPrompt += `${inputLabel} :\n${ex.input.trim()}\n\n`;
          constructedPrompt += `${outputLabel} :\n${ex.output.trim()}\n\n`;
        }
      });

      constructedPrompt += `[NOUVELLE REQUÊTE À TRAITER]\n`;
      constructedPrompt += `${inputLabel} :\n${testInput.trim()}\n\n`;
      constructedPrompt += `${outputLabel} :\n`;

      const result = await executeOrchestratedChat({
        messages: [{ id: 'm_1', role: 'user', content: constructedPrompt, timestamp: String(Date.now()) }],
        selectedModel: studioParams.modelId,
        apiKeys: apiKeys,
        systemInstruction: studioParams.systemInstruction,
        webSearch: studioParams.enableSearchGrounding,
      });

      if (result && result.text) {
        setTestOutput(result.text.trim());
      } else {
        setRunError('Aucune réponse générée par le modèle.');
      }
    } catch (err: any) {
      console.error('Erreur exécution structured prompt:', err);
      setRunError(err.message || 'Erreur lors de l\'exécution du modèle.');
    } finally {
      setIsRunning(false);
    }
  };

  // Generate Code Snippets
  const getCodeSnippet = () => {
    const serializedExamples = examples.map((e) => ({
      input: e.input,
      output: e.output,
    }));

    if (exportLanguage === 'python') {
      return `# Google AI Studio / Laptek Studio Structured Prompt
import os
from google import genai

client = genai.Client(api_key=os.environ.get("GEMINI_API_KEY"))

system_prompt = """${studioParams.systemInstruction}"""
examples = ${JSON.stringify(serializedExamples, null, 2)}

def generate_structured_response(user_input: str) -> str:
    prompt = system_prompt + "\\n\\n"
    for idx, ex in enumerate(examples, 1):
        prompt += f"[EXEMPLE {idx}]\\n${inputLabel}: {ex['input']}\\n${outputLabel}: {ex['output']}\\n\\n"
    prompt += f"[TEST]\\n${inputLabel}: {user_input}\\n${outputLabel}:"
    
    response = client.models.generate_content(
        model="${studioParams.modelId}",
        contents=prompt,
        config={
            "temperature": ${studioParams.temperature},
            "top_p": ${studioParams.topP},
            "max_output_tokens": ${studioParams.maxOutputTokens}
        }
    )
    return response.text

if __name__ == "__main__":
    result = generate_structured_response("${testInput || 'Exemple de test'}")
    print(result)`;
    }

    if (exportLanguage === 'node') {
      return `// Laptek Studio AI Structured Prompt (Node.js / TypeScript)
import { GoogleGenAI } from '@google/genai';

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

const examples = ${JSON.stringify(serializedExamples, null, 2)};

async function runStructured(userInput: string) {
  let prompt = \`${studioParams.systemInstruction}\\n\\n\`;
  examples.forEach((ex, idx) => {
    prompt += \`[EXEMPLE \${idx + 1}]\\n${inputLabel}: \${ex.input}\\n${outputLabel}: \${ex.output}\\n\\n\`;
  });
  prompt += \`[TEST]\\n${inputLabel}: \${userInput}\\n${outputLabel}:\`;

  const response = await ai.models.generateContent({
    model: '${studioParams.modelId}',
    contents: prompt,
    config: {
      temperature: ${studioParams.temperature},
      topP: ${studioParams.topP},
      maxOutputTokens: ${studioParams.maxOutputTokens},
    },
  });

  return response.text;
}`;
    }

    if (exportLanguage === 'json') {
      return JSON.stringify(
        {
          studio: 'Laptek Studio AI',
          type: 'structured_prompt',
          model: studioParams.modelId,
          parameters: {
            temperature: studioParams.temperature,
            topP: studioParams.topP,
            maxOutputTokens: studioParams.maxOutputTokens,
          },
          inputLabel,
          outputLabel,
          examples: serializedExamples,
        },
        null,
        2
      );
    }

    return `curl "https://generativelanguage.googleapis.com/v1beta/models/${studioParams.modelId}:generateContent?key=$GEMINI_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{
    "contents": [{
      "parts": [{ "text": "Structured prompt with ${examples.length} examples" }]
    }],
    "generationConfig": {
      "temperature": ${studioParams.temperature}
    }
  }'`;
  };

  return (
    <div
      className={`mx-auto max-w-7xl w-full p-3 sm:p-6 space-y-6 ${
        isDark ? 'text-slate-100' : 'text-slate-900'
      }`}
    >
      {/* Studio Header Banner */}
      <div
        className={`flex flex-col md:flex-row md:items-center justify-between gap-4 rounded-2xl border p-4 sm:p-6 transition-all ${
          isDark
            ? 'border-white/10 bg-[#121622] shadow-xl'
            : 'border-slate-200 bg-white shadow-sm'
        }`}
      >
        <div className="space-y-1">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-tr from-amber-500 to-orange-600 text-white shadow-md shadow-amber-500/20">
              <Table className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-xl sm:text-2xl font-bold font-['Plus_Jakarta_Sans'] tracking-tight">
                  Prompt Structuré (Few-Shot Studio)
                </h1>
                <span className="rounded-full bg-amber-500/20 px-2.5 py-0.5 text-[11px] font-bold text-amber-400 border border-amber-500/30">
                  Google Studio Format
                </span>
              </div>
              <p className="text-xs sm:text-sm text-slate-400">
                Guidez n'importe quelle IA par l'exemple (Entrée ➔ Sortie) avec exécution live et export de code.
              </p>
            </div>
          </div>
        </div>

        {/* Quick Actions */}
        <div className="flex items-center flex-wrap gap-2">
          <button
            onClick={onOpenStudioParams}
            className={`flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold transition-all cursor-pointer ${
              isDark
                ? 'border-white/10 bg-white/5 text-slate-300 hover:border-amber-500 hover:text-white'
                : 'border-slate-300 bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
            title="Ajuster le modèle, la température et les paramètres"
          >
            <Sliders className="h-3.5 w-3.5 text-amber-400" />
            <span>Paramètres Modèle ({studioParams.modelId})</span>
          </button>

          <button
            onClick={() => setShowCodeExport((prev) => !prev)}
            className={`flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold transition-all cursor-pointer ${
              showCodeExport
                ? 'bg-amber-500 text-slate-950 border-amber-400 font-bold'
                : isDark
                ? 'border-white/10 bg-white/5 text-slate-300 hover:text-white'
                : 'border-slate-300 bg-slate-100 text-slate-700'
            }`}
          >
            <Code2 className="h-3.5 w-3.5" />
            <span>{showCodeExport ? 'Masquer Code' : 'Obtenir le Code'}</span>
          </button>
        </div>
      </div>

      {/* Code Export Drawer / Card */}
      {showCodeExport && (
        <div
          className={`rounded-2xl border p-4 space-y-3 transition-all ${
            isDark ? 'border-amber-500/30 bg-[#0d101a]' : 'border-amber-300 bg-amber-50/50'
          }`}
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold uppercase tracking-wider text-amber-400">
                Code d'Intégration Direct
              </span>
              <div className="flex gap-1">
                {(['python', 'node', 'curl', 'json'] as const).map((lang) => (
                  <button
                    key={lang}
                    onClick={() => setExportLanguage(lang)}
                    className={`rounded-md px-2 py-0.5 text-[11px] font-mono font-bold uppercase transition-all ${
                      exportLanguage === lang
                        ? 'bg-amber-500 text-slate-950 shadow-sm'
                        : 'text-slate-400 hover:text-white hover:bg-white/10'
                    }`}
                  >
                    {lang}
                  </button>
                ))}
              </div>
            </div>

            <button
              onClick={() => {
                navigator.clipboard.writeText(getCodeSnippet());
                setCopiedCode(true);
                setTimeout(() => setCopiedCode(false), 2000);
              }}
              className="flex items-center gap-1.5 rounded-lg bg-amber-500 px-3 py-1 text-xs font-bold text-slate-950 hover:bg-amber-400 transition-all shadow-sm"
            >
              {copiedCode ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
              <span>{copiedCode ? 'Copié !' : 'Copier'}</span>
            </button>
          </div>

          <pre
            className={`max-h-64 overflow-x-auto rounded-xl p-3 font-mono text-[11px] leading-relaxed ${
              isDark ? 'bg-[#090b12] text-amber-200/90 border border-white/10' : 'bg-white text-slate-800 border border-slate-300'
            }`}
          >
            {getCodeSnippet()}
          </pre>
        </div>
      )}

      {/* Presets Bar */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1">
        <span className="text-xs font-bold text-slate-400 uppercase tracking-wider shrink-0 flex items-center gap-1">
          <Sparkles className="h-3 w-3 text-amber-400" /> Modèles Types :
        </span>
        {STRUCTURED_PRESETS.map((p) => (
          <button
            key={p.id}
            onClick={() => handleLoadPreset(p)}
            className={`shrink-0 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-all cursor-pointer ${
              isDark
                ? 'border-white/10 bg-white/5 text-slate-300 hover:border-amber-400 hover:text-white hover:bg-white/10'
                : 'border-slate-200 bg-white text-slate-700 hover:border-amber-500 hover:text-amber-700'
            }`}
          >
            {p.title}
          </button>
        ))}
      </div>

      {/* Examples Table Section (Google AI Studio Look & Feel) */}
      <div
        className={`rounded-2xl border overflow-hidden transition-all ${
          isDark ? 'border-white/10 bg-[#121622]' : 'border-slate-200 bg-white shadow-sm'
        }`}
      >
        {/* Table Column Headers */}
        <div
          className={`grid grid-cols-1 md:grid-cols-12 gap-3 border-b px-4 py-3 font-bold text-xs uppercase tracking-wider ${
            isDark ? 'border-white/10 bg-[#171c2b] text-slate-300' : 'border-slate-200 bg-slate-50 text-slate-700'
          }`}
        >
          <div className="md:col-span-5 flex items-center justify-between">
            <input
              type="text"
              value={inputLabel}
              onChange={(e) => setInputLabel(e.target.value)}
              className={`font-bold uppercase tracking-wider bg-transparent border-b border-dashed border-amber-400/40 focus:outline-none focus:border-amber-400 text-amber-400 w-full`}
              title="Cliquer pour renommer la colonne d'entrée"
            />
          </div>
          <div className="md:col-span-6 flex items-center justify-between">
            <input
              type="text"
              value={outputLabel}
              onChange={(e) => setOutputLabel(e.target.value)}
              className={`font-bold uppercase tracking-wider bg-transparent border-b border-dashed border-emerald-400/40 focus:outline-none focus:border-emerald-400 text-emerald-400 w-full`}
              title="Cliquer pour renommer la colonne de sortie"
            />
          </div>
          <div className="md:col-span-1 text-right">Actions</div>
        </div>

        {/* Examples Rows */}
        <div className="divide-y divide-white/5">
          {examples.map((ex, index) => (
            <div
              key={ex.id}
              className={`grid grid-cols-1 md:grid-cols-12 gap-3 p-4 items-start transition-colors ${
                isDark ? 'hover:bg-white/[0.02]' : 'hover:bg-slate-50/80'
              }`}
            >
              {/* Input Cell */}
              <div className="md:col-span-5 space-y-1">
                <div className="flex items-center gap-1.5 text-[10px] text-slate-400 md:hidden">
                  <span className="font-bold text-amber-400">Exemple #{index + 1}</span> : {inputLabel}
                </div>
                <textarea
                  value={ex.input}
                  onChange={(e) => {
                    const val = e.target.value;
                    setExamples((prev) =>
                      prev.map((item) => (item.id === ex.id ? { ...item, input: val } : item))
                    );
                  }}
                  rows={3}
                  placeholder={`Exemple d'entrée #${index + 1}...`}
                  className={`w-full rounded-xl border p-2.5 text-xs font-sans focus:outline-none focus:ring-2 focus:ring-amber-500/40 transition-all ${
                    isDark ? 'border-white/10 bg-[#0c0e17] text-white' : 'border-slate-300 bg-white text-slate-900'
                  }`}
                />
              </div>

              {/* Output Cell */}
              <div className="md:col-span-6 space-y-1">
                <div className="flex items-center gap-1.5 text-[10px] text-slate-400 md:hidden">
                  <span className="font-bold text-emerald-400">Sortie attendue</span> : {outputLabel}
                </div>
                <textarea
                  value={ex.output}
                  onChange={(e) => {
                    const val = e.target.value;
                    setExamples((prev) =>
                      prev.map((item) => (item.id === ex.id ? { ...item, output: val } : item))
                    );
                  }}
                  rows={3}
                  placeholder={`Résultat parfait attendu pour cet exemple...`}
                  className={`w-full rounded-xl border p-2.5 text-xs font-sans focus:outline-none focus:ring-2 focus:ring-emerald-500/40 transition-all ${
                    isDark ? 'border-white/10 bg-[#0c0e17] text-emerald-300' : 'border-slate-300 bg-white text-emerald-900'
                  }`}
                />
              </div>

              {/* Actions */}
              <div className="md:col-span-1 flex md:flex-col items-center justify-end md:justify-center gap-2 pt-2">
                <button
                  onClick={() => handleDeleteExample(ex.id)}
                  disabled={examples.length <= 1}
                  className={`rounded-lg p-2 transition-colors cursor-pointer ${
                    examples.length <= 1
                      ? 'opacity-30 cursor-not-allowed text-slate-500'
                      : 'text-rose-400 hover:bg-rose-500/20 hover:text-rose-300'
                  }`}
                  title="Supprimer cet exemple"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
          ))}
        </div>

        {/* Add Example Footer */}
        <div
          className={`flex items-center justify-between border-t p-3.5 ${
            isDark ? 'border-white/10 bg-[#161b27]' : 'border-slate-200 bg-slate-50'
          }`}
        >
          <button
            onClick={handleAddExample}
            className="flex items-center gap-2 rounded-xl bg-amber-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-amber-400 transition-all shadow-md cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            <span>Ajouter un Exemple (+ Row)</span>
          </button>

          <span className="text-xs text-slate-400 font-mono">
            {examples.length} exemple{examples.length > 1 ? 's' : ''} configuré{examples.length > 1 ? 's' : ''}
          </span>
        </div>
      </div>

      {/* Test Bench Section (Interactive Run) */}
      <div
        className={`rounded-2xl border p-4 sm:p-6 space-y-4 transition-all ${
          isDark ? 'border-amber-500/40 bg-[#121622] shadow-xl' : 'border-slate-300 bg-white shadow-md'
        }`}
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="flex h-3 w-3 rounded-full bg-amber-400 animate-pulse" />
            <h2 className="text-base font-bold tracking-tight">Banc d'Essai & Test Live</h2>
            <span className="text-xs text-slate-400 font-mono">({studioParams.modelId})</span>
          </div>

          <button
            onClick={handleRunTest}
            disabled={isRunning || !testInput.trim()}
            className={`flex items-center gap-2 rounded-xl px-5 py-2.5 text-xs font-bold transition-all shadow-lg cursor-pointer ${
              isRunning || !testInput.trim()
                ? 'opacity-50 cursor-not-allowed bg-slate-700 text-slate-300'
                : 'bg-gradient-to-r from-amber-500 to-orange-600 text-slate-950 hover:brightness-110 shadow-amber-500/20'
            }`}
          >
            {isRunning ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Inférence en cours...</span>
              </>
            ) : (
              <>
                <Play className="h-4 w-4 fill-current" />
                <span>Exécuter (Run Ctrl+Enter)</span>
              </>
            )}
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Test Input */}
          <div className="space-y-1.5">
            <label className="text-xs font-bold text-amber-400 flex items-center justify-between">
              <span>{inputLabel} (Test)</span>
              <button
                onClick={() => setTestInput('')}
                className="text-[10px] text-slate-400 hover:text-white"
              >
                Effacer
              </button>
            </label>
            <textarea
              value={testInput}
              onChange={(e) => setTestInput(e.target.value)}
              onKeyDown={(e) => {
                if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                  e.preventDefault();
                  handleRunTest();
                }
              }}
              rows={5}
              placeholder="Tapez une nouvelle entrée pour tester comment le modèle l'analyse en appliquant vos exemples..."
              className={`w-full rounded-xl border p-3 text-xs font-sans focus:outline-none focus:ring-2 focus:ring-amber-500/50 ${
                isDark ? 'border-white/10 bg-[#0c0e17] text-white' : 'border-slate-300 bg-white text-slate-900'
              }`}
            />
          </div>

          {/* Test Output */}
          <div className="space-y-1.5">
            <label className="text-xs font-bold text-emerald-400 flex items-center justify-between">
              <span>{outputLabel} (Génération Modèle)</span>
              {testOutput && (
                <button
                  onClick={() => {
                    navigator.clipboard.writeText(testOutput);
                  }}
                  className="text-[10px] text-emerald-400 hover:underline flex items-center gap-1"
                >
                  <Copy className="h-3 w-3" /> Copier
                </button>
              )}
            </label>
            <div
              className={`w-full h-[126px] overflow-y-auto rounded-xl border p-3 text-xs font-mono leading-relaxed transition-all ${
                runError
                  ? 'border-rose-500/40 bg-rose-500/10 text-rose-300'
                  : isDark
                  ? 'border-white/10 bg-[#0c0e17] text-emerald-300'
                  : 'border-slate-300 bg-slate-50 text-emerald-900'
              }`}
            >
              {isRunning ? (
                <div className="flex h-full items-center justify-center gap-2 text-slate-400 animate-pulse font-sans text-xs">
                  <Sparkles className="h-4 w-4 text-amber-400" />
                  <span>Le modèle applique vos {examples.length} exemples en Few-Shot...</span>
                </div>
              ) : runError ? (
                <span className="text-rose-400">{runError}</span>
              ) : testOutput ? (
                <pre className="whitespace-pre-wrap font-mono">{testOutput}</pre>
              ) : (
                <span className="text-slate-500 italic font-sans">
                  Le résultat généré par le modèle s'affichera ici après avoir cliqué sur "Exécuter".
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Action to Save to Notes or Prompt Library */}
        {testOutput && (
          <div className="flex items-center justify-end gap-2 pt-2 border-t border-white/5">
            {onSendToNotes && (
              <button
                onClick={() =>
                  onSendToNotes(
                    `Test Prompt Structuré (${inputLabel})`,
                    `### Entrée :\n${testInput}\n\n### Sortie Générée :\n${testOutput}`
                  )
                }
                className="flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-3 py-1.5 text-xs font-semibold text-slate-300 hover:text-white transition-all cursor-pointer"
              >
                <BookMarked className="h-3.5 w-3.5 text-amber-400" />
                <span>Enregistrer dans Bloc-notes</span>
              </button>
            )}
            {onSavePrompt && (
              <button
                onClick={() =>
                  onSavePrompt({
                    title: `Prompt Structuré : ${inputLabel} ➔ ${outputLabel}`,
                    content: getCodeSnippet(),
                    tags: ['structured', 'few-shot', studioParams.modelId],
                  })
                }
                className="flex items-center gap-1.5 rounded-lg bg-amber-500/20 border border-amber-500/40 px-3 py-1.5 text-xs font-bold text-amber-300 hover:bg-amber-500/30 transition-all cursor-pointer"
              >
                <Sparkles className="h-3.5 w-3.5 text-amber-400" />
                <span>Ajouter à la Bibliothèque de Prompts</span>
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
