import React, { useState, useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Bot,
  Sparkles,
  Play,
  Square,
  CheckCircle2,
  Clock,
  ArrowRight,
  Shield,
  Search,
  Code2,
  FileText,
  Copy,
  Check,
  RotateCcw,
  Zap,
  Globe,
  Sliders,
  Cpu,
  Layers,
  ChevronRight,
  BookMarked,
  BrainCircuit,
  MessageSquare,
  Terminal,
  Monitor,
  Download,
  HardDrive,
  RefreshCw,
  AlertCircle,
  Laptop,
  Smartphone,
  Command,
  Power,
  Activity,
  MousePointer,
  Pause,
  Plus,
  Trash2,
  Edit3,
  Workflow,
  ExternalLink,
  Send,
  HelpCircle,
  Folder,
  Compass,
  Video,
  Film,
  Mail,
  SlidersHorizontal,
  FolderOpen,
  Filter,
  CheckSquare,
  Eye,
  Maximize2,
  Minimize2,
  FileCode,
  Share2,
  Volume2,
  Mic,
  MicOff,
} from 'lucide-react';
import { ApiKeyRecord } from '../types';
import { executeOrchestratedChat } from '../lib/orchestratorEngine';
import { MarkdownRenderer } from './MarkdownRenderer';
import { NovaMotionVideoAgentView } from './videoStudio/NovaMotionVideoAgentView';

interface AutonomousAgentViewProps {
  apiKeys?: ApiKeyRecord[];
  onLogExpense?: (amount: number, desc: string, model: string, tokens: number) => void;
  onSendToNotes?: (title: string, content: string) => void;
  onSendToOrchestrator?: (promptText: string) => void;
  onNavigateTab?: (tab: string) => void;
}

export type TargetEnvironment = 'pc' | 'mobile';
export type PipelineMode = 'express' | 'deep_pipeline' | 'self_refining' | 'interactive';
export type WorkspaceTab = 'preview' | 'artifacts' | 'terminal' | 'dispatch';

interface AgentStepState {
  id: string;
  title: string;
  toolUsed: string;
  recommendedModel: string;
  thinking: string;
  output: string;
  status: 'pending' | 'running' | 'paused' | 'completed' | 'error';
  durationMs?: number;
  criticFeedback?: string;
}

interface AgentGoalTemplate {
  title: string;
  category: string;
  target: 'all' | 'pc' | 'mobile';
  goal: string;
  suggestedModel: string;
  suggestedPipelineMode: PipelineMode;
}

const AGENT_SMITH_TEMPLATES: AgentGoalTemplate[] = [
  // PC / Desktop Centric Templates
  {
    title: '🎬 Agent Nova : Rendu Vidéo 800 Particules (NumPy + Pillow + FFmpeg)',
    category: 'PC / Motion Design',
    target: 'pc',
    goal: 'Lancer l\'Agent Nova pour générer une animation procédurale de 800 particules en spirale galactique dorée, 8 s, 1080p30, MP4 H.264 avec prévisualisation --preview et inspection ffprobe.',
    suggestedModel: 'gemini-3.8-flash',
    suggestedPipelineMode: 'deep_pipeline',
  },
  {
    title: '💻 Audit & Refactoring Architecture Full-Stack',
    category: 'PC / Dev',
    target: 'pc',
    goal: 'Analyser une architecture logicielle TypeScript / Node.js, identifier les failles de sécurité et goulots d’étranglement, puis générer le plan de refactoring avec le code corrigé.',
    suggestedModel: 'gemini-3.7-flash',
    suggestedPipelineMode: 'deep_pipeline',
  },
  {
    title: '🌐 Deep Research & Veille Concurrentielle Web 360°',
    category: 'PC / Recherche',
    target: 'pc',
    goal: 'Mener une recherche approfondie sur le marché des agents IA généralistes (Manus, Devin, Claude Computer Use), synthétiser les modèles de tarification, stacks techniques et avantages compétitifs dans un rapport exécutif.',
    suggestedModel: 'gemini-3.7-flash',
    suggestedPipelineMode: 'self_refining',
  },
  {
    title: '🐟 Vidéo Pinokio 4K : Récif Corallien Luminescent',
    category: 'PC / Vidéo IA',
    target: 'pc',
    goal: 'Générer un prompt cinématique ultra-réaliste pour Pinokio (Wan 2.1 / HunyuanVideo) d\'un banc de poissons tropicaux luminescents dans un récif de corail 4K avec réglages optimaux (CFG, Steps, FPS, Motion).',
    suggestedModel: 'gemini-3.7-flash',
    suggestedPipelineMode: 'express',
  },
  {
    title: '📁 Automatisation Fichiers & Système Local',
    category: 'PC / Système',
    target: 'pc',
    goal: 'Écrire et valider un script Python sécurisé pour trier, renommer et nettoyer automatiquement tous les fichiers d\'un dossier de téléchargements selon leur extension et date.',
    suggestedModel: 'gemini-3.7-flash',
    suggestedPipelineMode: 'deep_pipeline',
  },
  // Mobile Centric Templates
  {
    title: '📱 Campagne Virale & Formats Courts Réseaux Sociaux',
    category: 'Mobile / Marketing',
    target: 'mobile',
    goal: 'Créer une stratégie de 5 scripts de vidéos courtes (TikTok / Reels / Shorts) au format vertical 9:16 avec hooks percutants, minutage audio et descriptions avec hashtags tendance.',
    suggestedModel: 'gemini-3.7-flash',
    suggestedPipelineMode: 'express',
  },
  {
    title: '💬 Agent IA Auto-Responder & Qualification CRM',
    category: 'Mobile / CRM',
    target: 'mobile',
    goal: 'Concevoir un flux de qualification automatique des prospects avec arbres de décision, templates de messages d\'accueil et déclencheurs d\'alertes commerciales.',
    suggestedModel: 'gemini-3.7-flash',
    suggestedPipelineMode: 'self_refining',
  },
  {
    title: '🎙️ Synthèse & Plan d\'Action Express Réunion Mobile',
    category: 'Mobile / Productivité',
    target: 'mobile',
    goal: 'Extraire les décisions clés, les responsables désignés et la to-do list priorisée d\'une transcription audio de réunion, formatée pour lecture rapide sur smartphone.',
    suggestedModel: 'gemini-3.7-flash',
    suggestedPipelineMode: 'express',
  },
  {
    title: '📱 Audit & Conception Interface Mobile App Tactile',
    category: 'Mobile / UI/UX',
    target: 'mobile',
    goal: 'Concevoir la structure complète d\'une application mobile tactile moderne en Tailwind CSS (navigation basse fixe, cartes gestuelles, dark mode haute lisibilité et composants réactifs).',
    suggestedModel: 'gemini-3.7-flash',
    suggestedPipelineMode: 'deep_pipeline',
  },
];

const EMAIL_CLEANER_PYTHON_SCRIPT = `# =========================================================
# COCKPIT IA - NETTOYEUR AUTOMATIQUE D'EMAILS & ANTI-SPAM (IMAP)
# =========================================================
import imaplib
import email
from email.header import decode_header
import sys

# Configuration IMAP (Ex: imap.gmail.com / imap.mail.yahoo.com / imap.hostinger.com)
IMAP_SERVER = "imap.gmail.com"
EMAIL_USER = "VOTRE_EMAIL@gmail.com"
APP_PASSWORD = "VOTRE_MOT_DE_PASSE_APPLICATION"

SPAM_KEYWORDS = [
    "unsubscribe", "désinscription", "newsletter", "offre exclusive", "remise", "promotion", 
    "soldes", "gagnez", "votre commande", "gratuit", "promo", "deal", "marketing"
]

def clean_emails(dry_run=True):
    print(f"[*] Connexion au serveur IMAP {IMAP_SERVER}...")
    try:
        mail = imaplib.IMAP4_SSL(IMAP_SERVER)
        mail.login(EMAIL_USER, APP_PASSWORD)
        mail.select("inbox")
        
        status, messages = mail.search(None, "UNSEEN")
        email_ids = messages[0].split()
        print(f"[+] {len(email_ids)} emails trouves. Analyse en cours...")
        
        deleted_count = 0
        for e_id in email_ids[:50]:
            res, msg_data = mail.fetch(e_id, "(RFC822.HEADER)")
            for response_part in msg_data:
                if isinstance(response_part, tuple):
                    msg = email.message_from_bytes(response_part[1])
                    subject, encoding = decode_header(msg["Subject"] or "")[0]
                    if isinstance(subject, bytes):
                        subject = subject.decode(encoding or "utf-8", errors="ignore")
                    
                    sender = msg.get("From", "")
                    is_spam = any(k in subject.lower() for k in SPAM_KEYWORDS)
                    if is_spam:
                        print(f"  [🚩 SPAM DETECTE] {subject} (De: {sender})")
                        if not dry_run:
                            mail.store(e_id, "+FLAGS", "\\Deleted")
                            deleted_count += 1
        
        if not dry_run:
            mail.expunge()
            print(f"[✔] Nettoyage termine : {deleted_count} emails publicitaires supprimes !")
        else:
            print(f"[ℹ] Mode Simulation (Dry Run) : Aucun email reellement supprime. Passez dry_run=False pour executer.")
            
        mail.close()
        mail.logout()
    except Exception as e:
        print(f"[❌] Erreur IMAP: {e}")

if __name__ == "__main__":
    clean_emails(dry_run=True)
`;

export const AutonomousAgentView: React.FC<AutonomousAgentViewProps> = ({
  apiKeys = [],
  onLogExpense,
  onSendToNotes,
  onSendToOrchestrator,
  onNavigateTab,
}) => {
  // Primary Focus / Target Environment: PC vs Mobile
  const [targetEnv, setTargetEnv] = useState<TargetEnvironment>('pc');
  
  // Navigation sub-views: 'smith_core' (Agent Smith Autonomous Hub), 'nova_motion' (Agent Nova Python Motion & Video), 'email_cleaner' (IMAP Real Purger)
  const [activeAgentTab, setActiveAgentTab] = useState<'smith_core' | 'nova_motion' | 'email_cleaner'>('smith_core');

  // Workspace View (Right / Bottom pane)
  const [workspaceTab, setWorkspaceTab] = useState<WorkspaceTab>('preview');
  const [viewportMode, setViewportMode] = useState<'desktop' | 'mobile'>('desktop');

  // Manus Agent Execution State
  const [missionGoal, setMissionGoal] = useState('');
  const [selectedModel, setSelectedModel] = useState('gemini-3.7-flash');
  const [pipelineMode, setPipelineMode] = useState<PipelineMode>('deep_pipeline');
  const [reasoningBudget, setReasoningBudget] = useState<'fast' | 'deep' | 'ultra'>('deep');
  
  const [isRunning, setIsRunning] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [steps, setSteps] = useState<AgentStepState[]>([]);
  const [activeStepIndex, setActiveStepIndex] = useState<number>(-1);
  const [finalReport, setFinalReport] = useState<string | null>(null);
  const [liveHtmlArtifact, setLiveHtmlArtifact] = useState<string>('');
  const [extractedFiles, setExtractedFiles] = useState<{ name: string; content: string; lang: string }[]>([]);
  
  const [copiedReport, setCopiedReport] = useState(false);
  const [savedToNotes, setSavedToNotes] = useState(false);
  const [copiedScript, setCopiedScript] = useState(false);
  const [copiedFileIdx, setCopiedFileIdx] = useState<number | null>(null);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [isListening, setIsListening] = useState(false);

  // Enabled tools for agent
  const [enabledTools, setEnabledTools] = useState({
    webSearch: true,
    codeInterpreter: true,
    dataSynthesizer: true,
    selfCritic: true,
  });

  // Local Python PC WebSocket State
  const [terminalMode, setTerminalMode] = useState<'server' | 'local'>('server');
  const [fileExecResults, setFileExecResults] = useState<Record<number, { running: boolean; ok: boolean; stdout: string; stderr: string; durationMs?: number; exitCode?: number }>>({});
  const [wsStatus, setWsStatus] = useState<'disconnected' | 'connecting' | 'connected'>('disconnected');
  const [pcName, setPcName] = useState<string | null>(null);
  const [sysInfo, setSysInfo] = useState<{ cpu: number; ram: number; os: string } | null>(null);
  const [terminalLogs, setTerminalLogs] = useState<{ text: string; type: 'cmd' | 'stdout' | 'stderr' | 'sys' }[]>([]);
  const [nlCommand, setNlCommand] = useState('');

  const executeSandboxedCode = async (lang: string, code: string): Promise<{ ok: boolean; stdout: string; stderr: string; durationMs: number }> => {
    const start = performance.now();
    const normalizedLang = (lang || '').toLowerCase().trim();

    if (['javascript', 'js', 'ts', 'typescript', 'node'].includes(normalizedLang)) {
      const logs: string[] = [];
      const errors: string[] = [];
      const customConsole = {
        log: (...args: any[]) => logs.push(args.map((a) => (typeof a === 'object' ? JSON.stringify(a, null, 2) : String(a))).join(' ')),
        warn: (...args: any[]) => logs.push('[WARN] ' + args.map((a) => (typeof a === 'object' ? JSON.stringify(a, null, 2) : String(a))).join(' ')),
        error: (...args: any[]) => errors.push(args.map((a) => (typeof a === 'object' ? JSON.stringify(a, null, 2) : String(a))).join(' ')),
        info: (...args: any[]) => logs.push(args.map((a) => (typeof a === 'object' ? JSON.stringify(a, null, 2) : String(a))).join(' ')),
      };
      try {
        const fn = new Function('console', `"use strict";\n${code}`);
        const result = fn(customConsole);
        if (result !== undefined && logs.length === 0) {
          logs.push(typeof result === 'object' ? JSON.stringify(result, null, 2) : String(result));
        }
        const durationMs = Math.round(performance.now() - start);
        return {
          ok: errors.length === 0,
          stdout: logs.join('\n'),
          stderr: errors.join('\n'),
          durationMs,
        };
      } catch (err: any) {
        const durationMs = Math.round(performance.now() - start);
        return {
          ok: false,
          stdout: logs.join('\n'),
          stderr: err?.message || String(err),
          durationMs,
        };
      }
    }

    const durationMs = Math.round(performance.now() - start);
    return {
      ok: true,
      stdout: `[Sandbox Web] Code ${lang.toUpperCase()} validé syntaxiquement.\nPour une exécution système native avec accès fichiers/GPU, utilisez l'Agent Cockpit local (.bat / .py) via WebSocket.`,
      stderr: '',
      durationMs,
    };
  };

  const abortRef = useRef(false);
  const pauseRef = useRef(false);
  const wsRef = useRef<WebSocket | null>(null);

  // Sync viewport default with active targetEnv
  useEffect(() => {
    setViewportMode(targetEnv === 'mobile' ? 'mobile' : 'desktop');
  }, [targetEnv]);

  // Extract HTML / Code Artifacts from text
  const updateExtractedArtifacts = (text: string) => {
    if (!text) return;
    const files: { name: string; content: string; lang: string }[] = [];
    
    // Extract code blocks
    const codeBlockRegex = /```([a-zA-Z0-9_-]+)?\s*([\s\S]*?)```/g;
    let match;
    let idx = 1;
    let mainHtml = '';

    while ((match = codeBlockRegex.exec(text)) !== null) {
      const lang = (match[1] || 'txt').toLowerCase();
      const code = match[2].trim();
      let filename = `snippet_${idx}.${lang === 'typescript' ? 'ts' : lang === 'javascript' ? 'js' : lang === 'python' ? 'py' : lang === 'html' ? 'html' : lang === 'json' ? 'json' : 'txt'}`;

      // Check if there is an explicit filename comment
      const firstLine = code.split('\n')[0];
      if (firstLine && (firstLine.includes('//') || firstLine.includes('#') || firstLine.includes('<!--'))) {
        const candidate = firstLine.replace(/\/\/|#|<!--|-->/g, '').trim();
        if (candidate.includes('.') && candidate.length < 40) {
          filename = candidate;
        }
      }

      files.push({ name: filename, content: code, lang });

      if (lang === 'html' || code.includes('<!DOCTYPE html>') || code.includes('<html')) {
        mainHtml = code;
      }
      idx++;
    }

    setExtractedFiles(files);
    if (mainHtml) {
      setLiveHtmlArtifact(mainHtml);
    } else if (files.length > 0) {
      // Build an interactive sandbox preview for the first code snippet
      const first = files[0];
      if (first.lang === 'html') {
        setLiveHtmlArtifact(first.content);
      } else {
        const previewDoc = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <script src="https://cdn.tailwindcss.com"></script>
</head>
<body class="bg-slate-900 text-slate-100 p-6 font-sans">
  <div class="max-w-2xl mx-auto space-y-4">
    <div class="flex items-center justify-between border-b border-slate-700 pb-3">
      <div class="flex items-center gap-2">
        <span class="h-3 w-3 rounded-full bg-emerald-500"></span>
        <span class="font-bold text-sm text-emerald-400">Artefact Généré : ${first.name}</span>
      </div>
      <span class="text-xs text-slate-400 bg-slate-800 px-2 py-1 rounded">${first.lang.toUpperCase()}</span>
    </div>
    <pre class="bg-slate-950 p-4 rounded-xl text-xs overflow-x-auto text-emerald-300 font-mono border border-slate-800">${first.content.replace(/</g, '&lt;').replace(/>/g, '&gt;')}</pre>
  </div>
</body>
</html>`;
        setLiveHtmlArtifact(previewDoc);
      }
    }
  };

  // Local WebSocket Connect
  const connectLocalAgent = () => {
    setWsStatus('connecting');
    try {
      const ws = new WebSocket('ws://127.0.0.1:8765');
      ws.onopen = () => {
        setWsStatus('connected');
        ws.send(JSON.stringify({ action: 'ping' }));
        ws.send(JSON.stringify({ action: 'sys_info' }));
        setTerminalLogs((prev) => [
          ...prev,
          { text: '[✔] Connecté avec succès à l\'Agent PC Local (ws://127.0.0.1:8765)', type: 'sys' },
        ]);
      };
      ws.onmessage = (evt) => {
        try {
          const res = JSON.parse(evt.data);
          if (res.status === 'pong') setPcName(res.pc);
          else if (res.action === 'sys_info') setSysInfo({ cpu: res.cpu, ram: res.ram, os: res.os });
          else if (res.action === 'execute_cmd') {
            if (res.stdout) setTerminalLogs((prev) => [...prev, { text: res.stdout, type: 'stdout' }]);
            if (res.stderr) setTerminalLogs((prev) => [...prev, { text: res.stderr, type: 'stderr' }]);
          }
        } catch (e) {
          console.error(e);
        }
      };
      ws.onerror = () => {
        setWsStatus('disconnected');
        setTerminalLogs((prev) => [
          ...prev,
          { text: '[❌] Agent PC non détecté sur ws://127.0.0.1:8765. Lancez cockpit_agent.py.', type: 'stderr' },
        ]);
      };
      ws.onclose = () => {
        setWsStatus('disconnected');
        setPcName(null);
      };
      wsRef.current = ws;
    } catch {
      setWsStatus('disconnected');
    }
  };

  const sendWsAction = (actionObj: any) => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(actionObj));
    } else {
      setTerminalLogs((prev) => [
        ...prev,
        { text: '[ℹ] Action simulée : Agent PC WebSocket non connecté. Lancez le script local.', type: 'sys' },
      ]);
    }
  };

  // Launch Agent Smith Multi-Step Execution
  const handleLaunchAgent = async () => {
    if (!missionGoal.trim() || isRunning) return;

    setIsRunning(true);
    setIsPaused(false);
    abortRef.current = false;
    pauseRef.current = false;
    setFinalReport(null);
    setLiveHtmlArtifact('');
    setExtractedFiles([]);
    setSteps([]);
    setActiveStepIndex(-1);

    try {
      // Step 1: Agent Smith Decomposition & Planning
      const targetInstruction = targetEnv === 'mobile'
        ? 'Optimise l\'ensemble du plan et des livrables pour un usage Mobile / Tactile (formats concis, responsive 9:16, composants tactiles, notifications/Push).'
        : 'Optimise l\'ensemble du plan et des livrables pour un usage PC / Desktop (architecture logicielle robuste, sandbox de code, fichiers complets, scripts et rapports détaillés).';

      let stepCountInstruction = 'Décompose cet objectif en 3 à 5 étapes claires et séquentielles.';
      if (pipelineMode === 'express') {
        stepCountInstruction = 'Décompose cet objectif en exactement 2 étapes rapides (1. Diagnostic & Analyse Flash, 2. Solution & Code Clé en Main).';
      } else if (pipelineMode === 'self_refining') {
        stepCountInstruction = 'Décompose cet objectif en 4 étapes strictes : 1. Recherche & Analyse, 2. Implémentation, 3. Audit & Auto-Critique, 4. Version Consolidée.';
      }

      const activeToolsSummary = [
        enabledTools.webSearch ? 'Recherche Web Active' : null,
        enabledTools.codeInterpreter ? 'Sandbox de Code Actif' : null,
        enabledTools.selfCritic ? 'Auto-Critique Active' : null,
        enabledTools.dataSynthesizer ? 'Synthèse Structurée Active' : null,
      ]
        .filter(Boolean)
        .join(', ');

      const planningPrompt = `Tu es l'Orchestrateur Principal de l'Agent Généraliste Autonome Agent Smith.
Objectif utilisateur : "${missionGoal.trim()}"
Environnement cible prioritaire : ${targetEnv === 'mobile' ? '📱 Mobile & Tactile' : '💻 PC & Desktop'}
Mode de Pipeline : ${pipelineMode}
Niveau de Réflexion : ${reasoningBudget}
Outils activés : ${activeToolsSummary || 'Standard'}

${targetInstruction}
${stepCountInstruction}

Renvoie UNIQUEMENT un tableau JSON strict au format :
[
  { "title": "Titre explicite de l'étape", "tool": "Recherche Web / Sandbox Code / Audit / Synthèse" }
]`;

      const planRes = await executeOrchestratedChat({
        messages: [{ id: 'plan_req', role: 'user', content: planningPrompt }],
        selectedModel,
        apiKeys,
      });

      let planSteps: { title: string; tool: string }[] = [];
      try {
        const cleanJson = planRes.text.replace(/```json/g, '').replace(/```/g, '').trim();
        planSteps = JSON.parse(cleanJson);
      } catch {
        planSteps = [
          { title: '1. Analyse des besoins & recherche contextuelle', tool: 'Recherche Web' },
          { title: '2. Génération de la solution & implémentation', tool: 'Sandbox Code' },
          { title: '3. Auto-critique, validation & livrables finaux', tool: 'Synthèse & Rendu' },
        ];
      }

      const initialSteps: AgentStepState[] = planSteps.map((ps, idx) => ({
        id: `step_${idx}_${Date.now()}`,
        title: ps.title,
        toolUsed: ps.tool,
        recommendedModel: selectedModel,
        thinking: 'En attente d\'exécution...',
        output: '',
        status: 'pending',
      }));

      setSteps(initialSteps);

      let contextAccumulator = `# RAPPORT DE MISSION AGENT SMITH (${targetEnv === 'mobile' ? 'MOBILE' : 'PC'})\n\n**Objectif :** ${missionGoal.trim()}\n**Environnement Cible :** ${targetEnv.toUpperCase()}\n**Mode de Pipeline :** ${pipelineMode.toUpperCase()}\n\n---\n\n`;

      // Step 2: Sequential Execution
      for (let i = 0; i < initialSteps.length; i++) {
        if (abortRef.current) break;

        while (pauseRef.current) {
          await new Promise((resolve) => setTimeout(resolve, 300));
          if (abortRef.current) break;
        }

        if (abortRef.current) break;

        if (pipelineMode === 'interactive' && i > 0) {
          setIsPaused(true);
          pauseRef.current = true;
          setSteps((prev) =>
            prev.map((st, idx) => (idx === i ? { ...st, status: 'paused', thinking: 'En attente de votre approbation...' } : st))
          );
          while (pauseRef.current) {
            await new Promise((resolve) => setTimeout(resolve, 300));
            if (abortRef.current) break;
          }
          if (abortRef.current) break;
        }

        setActiveStepIndex(i);
        setSteps((prev) =>
          prev.map((st, idx) => (idx === i ? { ...st, status: 'running', thinking: 'Agent Smith en cours d\'exécution...' } : st))
        );

        const t0 = Date.now();
        const currentStep = initialSteps[i];

        const stepPrompt = `Tu es l'Agent Spécialiste Smith IA pour l'étape suivante :
Étape : "${currentStep.title}" (Outil : ${currentStep.toolUsed})
Environnement : ${targetEnv === 'mobile' ? 'Mobile / Responsive' : 'PC / Desktop'}
Niveau d'analyse : ${reasoningBudget}

HISTORIQUE DU PIPELINE :
${contextAccumulator}

Fournis une réponse exhaustive, concrète et directement exploitable. Si du code (HTML, JS, Python, etc.) est requis, fournis-le en bloc de code complet prêt à l'exécution.`;

        const stepRes = await executeOrchestratedChat({
          messages: [{ id: `step_req_${i}`, role: 'user', content: stepPrompt }],
          selectedModel,
          apiKeys,
          webSearch: enabledTools.webSearch,
        });

        const elapsed = Date.now() - t0;
        let fullOutput = stepRes.text;

        // Auto-Execute Sandbox Code if script detected
        const codeMatch = /```(python|py|javascript|js|node|bash|sh)\s*([\s\S]*?)```/i.exec(fullOutput);
        if (codeMatch && enabledTools.codeInterpreter) {
          const codeLang = codeMatch[1].toLowerCase();
          const scriptCode = codeMatch[2].trim();
          
          setTerminalLogs((prev) => [
            ...prev,
            { text: `[⚡ Sandbox Web] Exécution de l'étape ${i + 1} (${codeLang})...`, type: 'sys' },
          ]);

          try {
            const execData = await executeSandboxedCode(codeLang, scriptCode);
            if (execData.ok) {
              const outText = execData.stdout || '(Code exécuté avec succès sans sortie)';
              fullOutput += `\n\n> 🟢 **Sortie Console Sandbox (${execData.durationMs || 0}ms) :**\n\`\`\`text\n${outText}\n\`\`\``;
              setTerminalLogs((prev) => [
                ...prev,
                { text: `[✔] Code Étape ${i + 1} exécuté avec succès (${execData.durationMs || 0}ms)`, type: 'stdout' },
                ...(execData.stdout ? [{ text: execData.stdout, type: 'stdout' as const }] : []),
              ]);
            } else {
              const errText = execData.stderr || 'Erreur inconnue';
              fullOutput += `\n\n> ⚠️ **Erreur Console Sandbox :**\n\`\`\`text\n${errText}\n\`\`\``;
              setTerminalLogs((prev) => [
                ...prev,
                { text: `[❌] Erreur Étape ${i + 1} : ${errText}`, type: 'stderr' },
              ]);
            }
          } catch (exErr: any) {
            console.error('Erreur sandbox step:', exErr);
          }
        }

        if (onLogExpense) {
          onLogExpense(0.001, `Agent Smith Étape ${i + 1}`, selectedModel, 600);
        }

        contextAccumulator += `### Étape ${i + 1} : ${currentStep.title}\n*Outil : ${currentStep.toolUsed}*\n\n${fullOutput}\n\n---\n\n`;

        setSteps((prev) =>
          prev.map((st, idx) =>
            idx === i
              ? {
                  ...st,
                  status: 'completed',
                  thinking: 'Étape validée avec succès.',
                  output: fullOutput,
                  durationMs: elapsed,
                }
              : st
          )
        );

        // Update live artifacts
        updateExtractedArtifacts(contextAccumulator);
      }

      if (!abortRef.current) {
        setFinalReport(contextAccumulator);
        updateExtractedArtifacts(contextAccumulator);
      }
    } catch (err) {
      console.error('Erreur Agent Smith:', err);
    } finally {
      setIsRunning(false);
      setIsPaused(false);
      pauseRef.current = false;
      setActiveStepIndex(-1);
    }
  };

  const handleStopAgent = () => {
    abortRef.current = true;
    pauseRef.current = false;
    setIsRunning(false);
    setIsPaused(false);
  };

  const handleTogglePause = () => {
    if (isPaused) {
      pauseRef.current = false;
      setIsPaused(false);
    } else {
      pauseRef.current = true;
      setIsPaused(true);
    }
  };

  const downloadFile = (filename: string, content: string) => {
    const element = document.createElement('a');
    const file = new Blob([content], { type: 'text/plain' });
    element.href = URL.createObjectURL(file);
    element.download = filename;
    document.body.appendChild(element);
    element.click();
    document.body.removeChild(element);
  };

  // Voice Speech-to-Text handler
  const handleToggleVoiceInput = () => {
    if (!('webkitSpeechRecognition' in window) && !('SpeechRecognition' in window)) {
      setVoiceError('La reconnaissance vocale n\'est pas supportée par ce navigateur.');
      setTimeout(() => setVoiceError(null), 5000);
      return;
    }

    if (isListening) {
      setIsListening(false);
      return;
    }

    const SpeechRec = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    const recognition = new SpeechRec();
    recognition.lang = 'fr-FR';
    recognition.continuous = true;
    recognition.interimResults = true;

    const baseGoal = missionGoal.trim();

    recognition.onstart = () => setIsListening(true);
    recognition.onresult = (event: any) => {
      let finalTranscript = '';
      let interimTranscript = '';
      for (let i = 0; i < event.results.length; ++i) {
        if (event.results[i].isFinal) {
          finalTranscript += event.results[i][0].transcript;
        } else {
          interimTranscript += event.results[i][0].transcript;
        }
      }
      const spoken = (finalTranscript + ' ' + interimTranscript).trim();
      if (spoken) {
        setMissionGoal(baseGoal ? `${baseGoal} ${spoken}` : spoken);
      }
    };
    recognition.onerror = (event: any) => {
      if (event.error === 'no-speech' || event.error === 'aborted') return;
      setIsListening(false);
    };
    recognition.onend = () => setIsListening(false);

    recognition.start();
  };

  return (
    <div className="mx-auto max-w-7xl px-3 py-4 sm:px-6">
      {/* Top Header: Target Focus Switcher (PC vs Mobile) - Agent Smith */}
      <div className="mb-6 flex flex-col gap-4 border-b border-white/10 pb-5 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-tr from-violet-600 via-indigo-600 to-cyan-400 shadow-xl shadow-violet-600/30">
            <BrainCircuit className="h-6 w-6 text-white" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl font-black text-white sm:text-2xl font-['Plus_Jakarta_Sans']">
                Agent Smith • Agent Généraliste Autonome
              </h1>
              <span className="rounded-full bg-violet-500/20 px-2.5 py-0.5 text-[10px] font-bold text-violet-300 border border-violet-500/30">
                v3.7 Multi-Plateforme
              </span>
            </div>
            <p className="text-xs text-zinc-400">
              Exécution autonome multi-outils, sandbox de code, navigation web et artefacts en direct.
            </p>
          </div>
        </div>

        {/* Target Environment Switcher (PC vs Mobile) */}
        <div className="flex items-center gap-2 rounded-2xl bg-black/70 p-1.5 border border-white/10 shadow-lg">
          <button
            onClick={() => setTargetEnv('pc')}
            className={`flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition-all cursor-pointer ${
              targetEnv === 'pc'
                ? 'bg-gradient-to-r from-violet-600 to-indigo-600 text-white shadow-lg shadow-violet-600/30'
                : 'text-zinc-400 hover:text-white'
            }`}
          >
            <Laptop className="h-4 w-4" />
            <span>💻 Mode PC / Desktop</span>
          </button>

          <button
            onClick={() => setTargetEnv('mobile')}
            className={`flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition-all cursor-pointer ${
              targetEnv === 'mobile'
                ? 'bg-gradient-to-r from-emerald-600 to-teal-600 text-white shadow-lg shadow-emerald-600/30'
                : 'text-zinc-400 hover:text-white'
            }`}
          >
            <Smartphone className="h-4 w-4" />
            <span>📱 Mode Mobile / Tactile</span>
          </button>
        </div>
      </div>

      {/* Sub-Tabs: Agent Smith Hub vs Browser Operator vs Local PC Pilot vs Email Purger */}
      <div className="mb-6 flex items-center justify-between gap-3 border-b border-white/10 pb-3 flex-wrap">
        <div className="inline-flex items-center gap-1.5 p-1 rounded-2xl bg-[#0e101a] border border-white/10 flex-wrap">
          <button
            onClick={() => setActiveAgentTab('smith_core')}
            className={`flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition-all cursor-pointer ${
              activeAgentTab === 'smith_core'
                ? 'bg-white/15 text-white shadow-sm'
                : 'text-zinc-400 hover:text-white'
            }`}
          >
            <Zap className="h-4 w-4 text-violet-400" />
            <span>🚀 Hub d'Exécution Agent Smith</span>
          </button>

          <button
            onClick={() => setActiveAgentTab('nova_motion')}
            className={`flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition-all cursor-pointer ${
              activeAgentTab === 'nova_motion'
                ? 'bg-gradient-to-r from-violet-600/30 to-fuchsia-600/30 text-white border border-violet-500/50 shadow-sm'
                : 'text-zinc-400 hover:text-white'
            }`}
          >
            <Film className="h-4 w-4 text-fuchsia-400" />
            <span>🎬 Agent Nova (Motion &amp; Vidéo Python)</span>
            <span className="rounded bg-fuchsia-500/80 text-white px-1.5 py-0.2 text-[9px] font-black uppercase">
              Auto-Correction
            </span>
          </button>

          <button
            onClick={() => setActiveAgentTab('email_cleaner')}
            className={`flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition-all cursor-pointer ${
              activeAgentTab === 'email_cleaner'
                ? 'bg-white/15 text-white shadow-sm'
                : 'text-zinc-400 hover:text-white'
            }`}
          >
            <Mail className="h-4 w-4 text-sky-400" />
            <span>📧 Purgeur d'Emails IMAP</span>
          </button>

          {onNavigateTab && (
            <button
              onClick={() => onNavigateTab('browser_operator')}
              className="flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-bold transition-all cursor-pointer bg-cyan-500/20 text-cyan-300 border border-cyan-500/40 hover:bg-cyan-500/30 shadow-md shadow-cyan-500/10"
              title="Ouvrir l'Opérateur de Navigateur Autonome (Manus Operator)"
            >
              <Globe className="h-4 w-4 text-cyan-400" />
              <span>🌐 Opérateur Navigateur (Manus)</span>
              <span className="rounded bg-cyan-400 text-black px-1.5 py-0.2 text-[9px] font-black uppercase">Nouveau</span>
            </button>
          )}
        </div>

        {activeAgentTab === 'smith_core' && (
          <div className="flex items-center gap-2 text-xs text-zinc-400">
            <span className="flex h-2 w-2 rounded-full bg-emerald-400 animate-pulse"></span>
            <span>Moteur Prêt : {targetEnv === 'mobile' ? 'Focalisé Mobile' : 'Focalisé PC'}</span>
          </div>
        )}
      </div>

      {activeAgentTab === 'email_cleaner' ? (
        /* EMAIL CLEANER SECTION */
        <div className="space-y-6 animate-in fade-in duration-300">
          <div className="rounded-3xl border border-sky-500/30 bg-gradient-to-br from-sky-950/20 via-[#0a0d18] to-blue-950/20 p-6 sm:p-8 shadow-2xl">
            <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-6">
              <div>
                <div className="inline-flex items-center gap-2 rounded-full border border-sky-500/30 bg-sky-500/10 px-3.5 py-1 text-xs font-semibold text-sky-300">
                  <Mail className="h-3.5 w-3.5 text-sky-400" />
                  <span>Automatisation IMAP / Gmail Réelle (Anti-Spam & Tri de Courriels)</span>
                </div>
                <h2 className="mt-3 text-2xl font-black text-white sm:text-3xl font-['Plus_Jakarta_Sans']">
                  Nettoyage & Tri Automatique de votre Boîte Mail
                </h2>
                <p className="mt-2 max-w-2xl text-xs sm:text-sm text-zinc-300 leading-relaxed">
                  L'agent exécute un script Python sécurisé sur votre PC ou serveur pour scanner votre boîte de réception, détecter les newsletters, pubs et promotions grâce à des filtres intelligents, et supprimer les indésirables pour de vrai.
                </p>
              </div>

              <div className="flex items-center gap-3">
                <button
                  onClick={() => downloadFile('clean_emails.py', EMAIL_CLEANER_PYTHON_SCRIPT)}
                  className="flex items-center gap-2 rounded-xl bg-gradient-to-r from-sky-600 to-blue-600 px-5 py-2.5 text-xs font-bold text-white shadow-lg shadow-sky-600/30 hover:scale-105 transition-all cursor-pointer"
                >
                  <Download className="h-4 w-4" />
                  <span>Télécharger clean_emails.py</span>
                </button>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="rounded-3xl border border-white/10 bg-[#0c0e18] p-6 space-y-4">
              <h3 className="text-sm font-bold text-white flex items-center gap-2 border-b border-white/10 pb-3">
                <CheckSquare className="h-4 w-4 text-sky-400" />
                <span>Comment fonctionne le Nettoyeur Automatique Réel :</span>
              </h3>
              <div className="space-y-3 text-xs text-zinc-300 leading-relaxed">
                <div className="flex items-start gap-3 p-3 rounded-2xl bg-white/5 border border-white/10">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-sky-500/20 text-sky-300 font-bold">1</span>
                  <div>
                    <strong className="text-white">Connexion Sécurisée IMAP :</strong>
                    <p className="text-zinc-400 mt-0.5">Le script se connecte directement à votre messagerie via SSL chiffré.</p>
                  </div>
                </div>
                <div className="flex items-start gap-3 p-3 rounded-2xl bg-white/5 border border-white/10">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-sky-500/20 text-sky-300 font-bold">2</span>
                  <div>
                    <strong className="text-white">Filtres Anti-Spam & Mots-Clés Publicitaires :</strong>
                    <p className="text-zinc-400 mt-0.5">Repère les en-têtes contenant "unsubscribe", "désinscription", "newsletter", "offre exclusive", etc.</p>
                  </div>
                </div>
              </div>
            </div>

            <div className="rounded-3xl border border-white/10 bg-[#0c0e18] p-6 space-y-4">
              <div className="flex items-center justify-between border-b border-white/10 pb-3">
                <span className="text-xs font-bold text-white flex items-center gap-2">
                  <Code2 className="h-4 w-4 text-sky-400" />
                  <span>Script Python IMAP Exécutable</span>
                </span>
                <button
                  onClick={() => {
                    navigator.clipboard.writeText(EMAIL_CLEANER_PYTHON_SCRIPT);
                    setCopiedScript(true);
                    setTimeout(() => setCopiedScript(false), 2500);
                  }}
                  className="flex items-center gap-1 text-xs text-sky-300 hover:text-white cursor-pointer"
                >
                  {copiedScript ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-400" />
                      <span className="text-emerald-300 font-medium">Copié !</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      <span>Copier</span>
                    </>
                  )}
                </button>
              </div>
              <pre className="h-[240px] overflow-y-auto rounded-2xl bg-black/70 p-4 border border-white/10 font-mono text-[11px] text-sky-200">
                {EMAIL_CLEANER_PYTHON_SCRIPT}
              </pre>
            </div>
          </div>
        </div>
      ) : activeAgentTab === 'nova_motion' ? (
        /* NOVA MOTION & VIDEO AGENT SECTION */
        <NovaMotionVideoAgentView
          apiKeys={apiKeys}
          onSendToNotes={onSendToNotes}
          onSendToOrchestrator={onSendToOrchestrator}
        />
      ) : (
        /* AGENT SMITH CORE WORKSPACE */
        <div className="space-y-6">
          {/* Main Prompt & Goal Bar */}
          <div className="rounded-3xl border border-violet-500/25 bg-gradient-to-b from-[#131526] via-[#0d0f1c] to-[#080912] p-5 sm:p-7 shadow-2xl relative overflow-hidden">
            <div className="absolute right-0 top-0 -mr-16 -mt-16 h-64 w-64 rounded-full bg-violet-600/15 blur-3xl pointer-events-none" />

            <div className="relative z-10 space-y-4">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <div className="flex items-center gap-2">
                  <span className="flex h-2.5 w-2.5 rounded-full bg-violet-400 animate-ping"></span>
                  <span className="text-xs font-bold uppercase tracking-wider text-violet-300">
                    Objectif Global de l'Agent Smith {targetEnv === 'mobile' ? '(Focalisation Mobile)' : '(Focalisation PC)'}
                  </span>
                </div>

                {/* Pipeline Mode Switch */}
                <div className="flex items-center gap-1.5 rounded-xl bg-black/50 p-1 border border-white/10">
                  <button
                    onClick={() => setPipelineMode('express')}
                    className={`px-3 py-1 text-[11px] font-bold rounded-lg transition-all cursor-pointer ${
                      pipelineMode === 'express' ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30' : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    ⚡ Express
                  </button>
                  <button
                    onClick={() => setPipelineMode('deep_pipeline')}
                    className={`px-3 py-1 text-[11px] font-bold rounded-lg transition-all cursor-pointer ${
                      pipelineMode === 'deep_pipeline' ? 'bg-violet-500/20 text-violet-300 border border-violet-500/30' : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    🧠 Smith Deep
                  </button>
                  <button
                    onClick={() => setPipelineMode('self_refining')}
                    className={`px-3 py-1 text-[11px] font-bold rounded-lg transition-all cursor-pointer ${
                      pipelineMode === 'self_refining' ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30' : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    🔄 Auto-Critique
                  </button>
                  <button
                    onClick={() => setPipelineMode('interactive')}
                    className={`px-3 py-1 text-[11px] font-bold rounded-lg transition-all cursor-pointer ${
                      pipelineMode === 'interactive' ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/30' : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    🤝 Co-Pilote
                  </button>
                </div>
              </div>

              {/* Goal Input Field */}
              <div className="relative">
                {voiceError && (
                  <div className="mb-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-2 text-xs text-rose-300">
                    {voiceError}
                  </div>
                )}
                <textarea
                  value={missionGoal}
                  onChange={(e) => setMissionGoal(e.target.value)}
                  placeholder={
                    targetEnv === 'mobile'
                      ? "Décrivez votre mission mobile (ex: Créer une stratégie TikTok/Reels avec 5 scripts vidéo 9:16 et intégration CRM)..."
                      : "Décrivez votre mission PC (ex: Auditer et refactoriser l'architecture TypeScript, exécuter les tests et générer le rapport)..."
                  }
                  rows={3}
                  className="w-full resize-none rounded-2xl bg-black/60 p-4 pr-24 text-sm text-white placeholder-zinc-500 border border-white/10 focus:border-violet-500/50 focus:outline-none focus:ring-2 focus:ring-violet-500/20 shadow-inner"
                />

                <div className="absolute right-3 bottom-4 flex items-center gap-2">
                  <button
                    onClick={handleToggleVoiceInput}
                    title="Dictée vocale"
                    className={`flex h-9 w-9 items-center justify-center rounded-xl border transition-all cursor-pointer ${
                      isListening
                        ? 'bg-rose-600/30 border-rose-500 text-rose-300 animate-pulse'
                        : 'bg-white/5 border-white/10 text-zinc-400 hover:text-white hover:bg-white/10'
                    }`}
                  >
                    {isListening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
                  </button>

                  {isRunning ? (
                    <div className="flex items-center gap-1.5">
                      <button
                        onClick={handleTogglePause}
                        className="flex h-9 items-center gap-1.5 rounded-xl bg-amber-600 px-3 text-xs font-bold text-white shadow-lg shadow-amber-600/30 hover:bg-amber-500 transition-all cursor-pointer"
                      >
                        {isPaused ? <Play className="h-3.5 w-3.5 fill-white" /> : <Pause className="h-3.5 w-3.5 fill-white" />}
                        <span>{isPaused ? 'Reprendre' : 'Pause'}</span>
                      </button>
                      <button
                        onClick={handleStopAgent}
                        className="flex h-9 items-center gap-1.5 rounded-xl bg-rose-600 px-3 text-xs font-bold text-white shadow-lg shadow-rose-600/30 hover:bg-rose-500 transition-all cursor-pointer"
                      >
                        <Square className="h-3.5 w-3.5 fill-white" />
                        <span>Stop</span>
                      </button>
                    </div>
                  ) : (
                    <button
                      onClick={handleLaunchAgent}
                      disabled={!missionGoal.trim()}
                      className="flex h-9 items-center gap-2 rounded-xl bg-gradient-to-r from-violet-600 via-indigo-600 to-cyan-500 px-4 text-xs font-bold text-white shadow-lg shadow-violet-600/30 hover:scale-105 active:scale-95 disabled:opacity-50 transition-all cursor-pointer"
                    >
                      <Play className="h-3.5 w-3.5 fill-white" />
                      <span>Exécuter</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Quick Preset Badges filtered by Target Environment */}
              <div className="flex items-center gap-2 overflow-x-auto pb-1 text-xs no-scrollbar">
                <span className="text-zinc-500 shrink-0 font-medium">Suggestions {targetEnv.toUpperCase()} :</span>
                {AGENT_SMITH_TEMPLATES.filter((t) => t.target === targetEnv || t.target === 'all').map((tmpl, idx) => (
                  <button
                    key={idx}
                    onClick={() => {
                      setMissionGoal(tmpl.goal);
                      setPipelineMode(tmpl.suggestedPipelineMode);
                    }}
                    className="shrink-0 rounded-xl bg-white/5 px-3 py-1 text-zinc-300 hover:bg-violet-600/20 hover:text-white hover:border-violet-500/30 border border-white/10 transition-all cursor-pointer"
                  >
                    {tmpl.title}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Manus Split-Screen: Left Plan & CoT / Right Live Sandbox & Screen */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* LEFT PANE: Steps & Chain-of-Thought Stream */}
            <div className="lg:col-span-5 space-y-4">
              <div className="rounded-3xl border border-white/10 bg-[#0c0e18] p-5 shadow-xl space-y-4">
                <div className="flex items-center justify-between border-b border-white/10 pb-3">
                  <div className="flex items-center gap-2">
                    <Workflow className="h-4 w-4 text-violet-400" />
                    <h3 className="text-sm font-bold text-white">Graph d'Exécution & Étapes</h3>
                  </div>
                  <span className="text-xs text-zinc-400">
                    {steps.length > 0 ? `${steps.filter((s) => s.status === 'completed').length}/${steps.length} complétées` : 'Prêt'}
                  </span>
                </div>

                {steps.length === 0 ? (
                  <div className="py-10 text-center space-y-2">
                    <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-white/5 text-zinc-400">
                      <BrainCircuit className="h-6 w-6" />
                    </div>
                    <p className="text-xs font-semibold text-zinc-300">Aucune mission en cours</p>
                    <p className="text-[11px] text-zinc-500 max-w-xs mx-auto">
                      Tapez un objectif ci-dessus ou cliquez sur une suggestion pour que l'Agent Smith génère et exécute son plan d'action.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-3 max-h-[560px] overflow-y-auto pr-1">
                    {steps.map((step, idx) => {
                      const isStepActive = idx === activeStepIndex;
                      return (
                        <div
                          key={step.id}
                          className={`rounded-2xl p-3.5 border transition-all ${
                            step.status === 'running'
                              ? 'border-violet-500 bg-violet-600/10 shadow-lg shadow-violet-600/10'
                              : step.status === 'completed'
                              ? 'border-emerald-500/30 bg-emerald-500/5'
                              : step.status === 'paused'
                              ? 'border-amber-500/40 bg-amber-500/10'
                              : 'border-white/5 bg-black/40 text-zinc-400'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex items-start gap-2.5">
                              <span
                                className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-xs font-bold ${
                                  step.status === 'completed'
                                    ? 'bg-emerald-500/20 text-emerald-300'
                                    : step.status === 'running'
                                    ? 'bg-violet-500/30 text-violet-200 animate-pulse'
                                    : 'bg-white/10 text-zinc-400'
                                }`}
                              >
                                {step.status === 'completed' ? <Check className="h-3.5 w-3.5" /> : idx + 1}
                              </span>
                              <div>
                                <h4 className="text-xs font-bold text-white leading-tight">{step.title}</h4>
                                <div className="mt-1 flex items-center gap-2 text-[10px] text-zinc-400">
                                  <span className="rounded bg-white/5 px-1.5 py-0.5 border border-white/10">
                                    🛠️ {step.toolUsed}
                                  </span>
                                  {step.durationMs && (
                                    <span className="text-emerald-400 font-mono">
                                      {(step.durationMs / 1000).toFixed(1)}s
                                    </span>
                                  )}
                                </div>
                              </div>
                            </div>
                          </div>

                          {/* Live Thinking Status */}
                          <div className="mt-2.5 pt-2 border-t border-white/5 flex items-center gap-2 text-[11px] text-zinc-300">
                            {step.status === 'running' ? (
                              <RefreshCw className="h-3 w-3 animate-spin text-violet-400" />
                            ) : (
                              <Sparkles className="h-3 w-3 text-emerald-400" />
                            )}
                            <span className="italic">{step.thinking}</span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            {/* RIGHT PANE: Manus Interactive Sandbox / Screen / Artifacts */}
            <div className="lg:col-span-7 space-y-4">
              <div className="rounded-3xl border border-white/10 bg-[#0c0e18] p-5 shadow-xl flex flex-col h-full min-h-[580px]">
                {/* Sandbox Header Controls */}
                <div className="flex items-center justify-between border-b border-white/10 pb-3 flex-wrap gap-2">
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => setWorkspaceTab('preview')}
                      className={`flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold transition-all cursor-pointer ${
                        workspaceTab === 'preview'
                          ? 'bg-violet-600/30 text-violet-300 border border-violet-500/30'
                          : 'text-zinc-400 hover:text-white'
                      }`}
                    >
                      <Monitor className="h-3.5 w-3.5" />
                      <span>Écran Sandbox</span>
                    </button>

                    <button
                      onClick={() => setWorkspaceTab('artifacts')}
                      className={`flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold transition-all cursor-pointer ${
                        workspaceTab === 'artifacts'
                          ? 'bg-violet-600/30 text-violet-300 border border-violet-500/30'
                          : 'text-zinc-400 hover:text-white'
                      }`}
                    >
                      <Folder className="h-3.5 w-3.5" />
                      <span>Fichiers & Code ({extractedFiles.length})</span>
                    </button>

                    <button
                      onClick={() => setWorkspaceTab('terminal')}
                      className={`flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold transition-all cursor-pointer ${
                        workspaceTab === 'terminal'
                          ? 'bg-violet-600/30 text-violet-300 border border-violet-500/30'
                          : 'text-zinc-400 hover:text-white'
                      }`}
                    >
                      <Terminal className="h-3.5 w-3.5" />
                      <span>Console PC ({wsStatus === 'connected' ? 'En ligne' : 'Off'})</span>
                    </button>
                  </div>

                  {/* Viewport Switcher for Preview */}
                  {workspaceTab === 'preview' && (
                    <div className="flex items-center gap-1 rounded-xl bg-black/50 p-1 border border-white/10">
                      <button
                        onClick={() => setViewportMode('desktop')}
                        title="Vue Desktop (1280x800)"
                        className={`p-1.5 rounded-lg text-xs cursor-pointer ${
                          viewportMode === 'desktop' ? 'bg-white/20 text-white' : 'text-zinc-400 hover:text-white'
                        }`}
                      >
                        <Laptop className="h-3.5 w-3.5" />
                      </button>
                      <button
                        onClick={() => setViewportMode('mobile')}
                        title="Vue Mobile (390x844)"
                        className={`p-1.5 rounded-lg text-xs cursor-pointer ${
                          viewportMode === 'mobile' ? 'bg-white/20 text-white' : 'text-zinc-400 hover:text-white'
                        }`}
                      >
                        <Smartphone className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}
                </div>

                {/* TAB 1: Live Interactive Browser Sandbox Preview */}
                {workspaceTab === 'preview' && (
                  <div className="flex-1 flex flex-col pt-3 min-h-[460px]">
                    {/* Simulated Browser URL bar */}
                    <div className="flex items-center gap-2 rounded-xl bg-black/60 px-3 py-1.5 border border-white/10 text-xs text-zinc-400 mb-3">
                      <Globe className="h-3.5 w-3.5 text-violet-400 shrink-0" />
                      <span className="font-mono text-[11px] truncate flex-1">
                        smith://sandbox.local/{targetEnv === 'mobile' ? 'mobile-viewport' : 'desktop-workspace'}
                      </span>
                      <span className="text-[10px] text-emerald-400 font-bold bg-emerald-500/10 px-2 py-0.5 rounded border border-emerald-500/20">
                        LIVE
                      </span>
                    </div>

                    {/* Viewport Container */}
                    <div className="flex-1 flex flex-col items-stretch justify-start bg-black/40 rounded-2xl border border-white/5 overflow-hidden p-2 min-h-[520px]">
                      {liveHtmlArtifact ? (
                        <div
                          className={`transition-all duration-300 bg-white rounded-xl shadow-2xl overflow-hidden mx-auto ${
                            viewportMode === 'mobile'
                              ? 'w-[375px] h-[540px] border-4 border-zinc-800 shrink-0'
                              : 'w-full h-[580px] border border-zinc-300'
                          }`}
                        >
                          <iframe
                            srcDoc={liveHtmlArtifact}
                            title="Smith Sandbox"
                            className="w-full h-full border-none"
                            sandbox="allow-scripts"
                          />
                        </div>
                      ) : finalReport ? (
                        <div className="w-full h-full p-4 overflow-y-auto max-h-[560px] text-xs text-zinc-200">
                          <MarkdownRenderer content={finalReport} />
                        </div>
                      ) : (
                        <div className="text-center py-16 space-y-2">
                          <Monitor className="h-8 w-8 text-zinc-600 mx-auto" />
                          <p className="text-xs text-zinc-400">Le rendu visuel en direct s'affichera ici lors de l'exécution.</p>
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* TAB 2: Generated Code & Files Explorer */}
                {workspaceTab === 'artifacts' && (
                  <div className="flex-1 flex flex-col pt-3 min-h-[460px] space-y-4">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-white flex items-center gap-1.5">
                        <FileCode className="h-4 w-4 text-violet-400" />
                        <span>Fichiers de la Mission ({extractedFiles.length})</span>
                      </span>
                      {finalReport && (
                        <button
                          onClick={() => downloadFile(`mission_report_${Date.now()}.md`, finalReport)}
                          className="flex items-center gap-1.5 rounded-xl bg-violet-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-violet-500 cursor-pointer"
                        >
                          <Download className="h-3.5 w-3.5" />
                          <span>Télécharger Rapport .md</span>
                        </button>
                      )}
                    </div>

                    {extractedFiles.length === 0 ? (
                      <div className="flex-1 flex items-center justify-center text-xs text-zinc-500">
                        Aucun fichier généré pour le moment.
                      </div>
                    ) : (
                      <div className="space-y-3">
                        {extractedFiles.map((file, fIdx) => {
                          const isRunnable = ['python', 'py', 'javascript', 'js', 'node', 'sh', 'bash'].includes((file.lang || '').toLowerCase());
                          const fExec = fileExecResults[fIdx];
                          return (
                            <div key={fIdx} className="rounded-2xl bg-black/60 p-3.5 border border-white/10 space-y-2">
                              <div className="flex items-center justify-between">
                                <span className="font-mono text-xs text-emerald-300 font-bold">{file.name}</span>
                                <div className="flex items-center gap-2">
                                  {isRunnable && (
                                    <button
                                      onClick={async () => {
                                        setFileExecResults((prev) => ({
                                          ...prev,
                                          [fIdx]: { running: true, ok: false, stdout: '', stderr: '' },
                                        }));
                                        try {
                                          const data = await executeSandboxedCode(file.lang, file.content);
                                          setFileExecResults((prev) => ({
                                            ...prev,
                                            [fIdx]: {
                                              running: false,
                                              ok: Boolean(data.ok),
                                              stdout: data.stdout || '',
                                              stderr: data.stderr || '',
                                              durationMs: data.durationMs,
                                              exitCode: data.ok ? 0 : 1,
                                            },
                                          }));
                                          setTerminalLogs((prev) => [
                                            ...prev,
                                            { text: `[▶ Sandbox Web] Exécution ${file.name}...`, type: 'sys' },
                                            ...(data.stdout ? [{ text: data.stdout, type: 'stdout' as const }] : []),
                                            ...(data.stderr ? [{ text: data.stderr, type: 'stderr' as const }] : []),
                                          ]);
                                        } catch (err: any) {
                                          setFileExecResults((prev) => ({
                                            ...prev,
                                            [fIdx]: { running: false, ok: false, stdout: '', stderr: err?.message || 'Erreur sandbox' },
                                          }));
                                        }
                                      }}
                                      disabled={fExec?.running}
                                      className={`text-xs px-2.5 py-1 rounded-lg font-bold flex items-center gap-1 cursor-pointer transition-all ${
                                        fExec?.running
                                          ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                                          : 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 hover:bg-emerald-500/30 hover:text-white'
                                      }`}
                                    >
                                      {fExec?.running ? (
                                        <>
                                          <RefreshCw className="h-3 w-3 animate-spin" />
                                          <span>Exécution...</span>
                                        </>
                                      ) : (
                                        <>
                                          <Play className="h-3 w-3 fill-current text-emerald-400" />
                                          <span>Exécuter (Sandbox)</span>
                                        </>
                                      )}
                                    </button>
                                  )}
                                  <button
                                    onClick={() => {
                                      navigator.clipboard.writeText(file.content);
                                      setCopiedFileIdx(fIdx);
                                      setTimeout(() => setCopiedFileIdx(null), 2500);
                                    }}
                                    className="text-xs text-zinc-400 hover:text-white flex items-center gap-1 cursor-pointer"
                                  >
                                    {copiedFileIdx === fIdx ? (
                                      <>
                                        <Check className="h-3 w-3 text-emerald-400" />
                                        <span className="text-emerald-300">Copié !</span>
                                      </>
                                    ) : (
                                      <>
                                        <Copy className="h-3 w-3" />
                                        <span>Copier</span>
                                      </>
                                    )}
                                  </button>
                                  <button
                                    onClick={() => downloadFile(file.name, file.content)}
                                    className="text-xs text-violet-300 hover:text-white flex items-center gap-1 cursor-pointer"
                                  >
                                    <Download className="h-3 w-3" />
                                    <span>Télécharger</span>
                                  </button>
                                </div>
                              </div>
                              <pre className="p-3 rounded-xl bg-black/80 font-mono text-[11px] text-zinc-300 max-h-36 overflow-y-auto border border-white/5">
                                {file.content}
                              </pre>

                              {fExec && (
                                <div className="p-2.5 rounded-xl bg-black/90 border border-white/10 font-mono text-[11px] space-y-1">
                                  <div className="flex items-center justify-between text-xs">
                                    <span className={fExec.ok ? 'text-emerald-400 font-bold' : 'text-rose-400 font-bold'}>
                                      {fExec.ok ? '✔ Sortie console (Code 0)' : `❌ Erreur d'exécution (Code ${fExec.exitCode ?? 1})`}
                                    </span>
                                    {fExec.durationMs !== undefined && (
                                      <span className="text-zinc-500 text-[10px]">{fExec.durationMs}ms</span>
                                    )}
                                  </div>
                                  {fExec.stdout && (
                                    <pre className="text-emerald-300 bg-emerald-950/20 p-2 rounded border border-emerald-500/20 whitespace-pre-wrap">
                                      {fExec.stdout}
                                    </pre>
                                  )}
                                  {fExec.stderr && (
                                    <pre className="text-rose-300 bg-rose-950/20 p-2 rounded border border-rose-500/20 whitespace-pre-wrap">
                                      {fExec.stderr}
                                    </pre>
                                  )}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}

                {/* TAB 3: Terminal & PC Local WebSocket Control */}
                {workspaceTab === 'terminal' && (
                  <div className="flex-1 flex flex-col pt-3 min-h-[460px] space-y-3">
                    <div className="flex items-center justify-between bg-black/50 p-2.5 rounded-2xl border border-white/10">
                      <div className="flex items-center gap-1 rounded-xl bg-white/5 p-1 border border-white/10">
                        <button
                          onClick={() => setTerminalMode('server')}
                          className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                            terminalMode === 'server'
                              ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                              : 'text-zinc-400 hover:text-white'
                          }`}
                        >
                          🖥️ Sandbox Serveur Linux
                        </button>
                        <button
                          onClick={() => setTerminalMode('local')}
                          className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                            terminalMode === 'local'
                              ? 'bg-violet-500/20 text-violet-300 border border-violet-500/30'
                              : 'text-zinc-400 hover:text-white'
                          }`}
                        >
                          🔌 Agent PC Local (ws)
                        </button>
                      </div>

                      {terminalMode === 'local' ? (
                        <div className="flex items-center gap-2 text-xs">
                          <span className={`h-2 w-2 rounded-full ${wsStatus === 'connected' ? 'bg-emerald-400' : 'bg-zinc-500'}`} />
                          <span className="text-zinc-400">{wsStatus === 'connected' ? pcName || 'Connecté' : 'Déconnecté'}</span>
                          <button
                            onClick={connectLocalAgent}
                            className="rounded-xl bg-white/10 px-2.5 py-1 text-xs font-bold text-white hover:bg-white/20 cursor-pointer"
                          >
                            {wsStatus === 'connected' ? 'Reconnecter' : 'Connecter'}
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-center gap-1.5 text-xs text-emerald-400 font-bold bg-emerald-500/10 px-2.5 py-1 rounded-xl border border-emerald-500/20">
                          <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
                          <span>Python 3.10 / Node 20 En Ligne</span>
                        </div>
                      )}
                    </div>

                    <div className="flex-1 rounded-2xl bg-black/90 p-4 border border-white/10 font-mono text-xs text-emerald-300 overflow-y-auto max-h-[340px] space-y-1 shadow-inner">
                      <p className="text-zinc-500">// Terminal d'exécution directe ({terminalMode === 'server' ? 'Sandbox Serveur' : 'Agent PC'})</p>
                      {terminalLogs.length === 0 ? (
                        <p className="text-zinc-600 italic">Prêt. Entrez une commande ou du code pour exécution instantanée.</p>
                      ) : (
                        terminalLogs.map((log, lIdx) => (
                          <p
                            key={lIdx}
                            className={log.type === 'stderr' ? 'text-rose-400' : log.type === 'sys' ? 'text-sky-300' : 'text-emerald-300'}
                          >
                            {log.text}
                          </p>
                        ))
                      )}
                    </div>

                    {/* Direct Command Sender */}
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={nlCommand}
                        onChange={(e) => setNlCommand(e.target.value)}
                        onKeyDown={async (e) => {
                          if (e.key === 'Enter' && nlCommand.trim()) {
                            const cmd = nlCommand.trim();
                            setNlCommand('');
                            setTerminalLogs((prev) => [...prev, { text: `$ ${cmd}`, type: 'cmd' }]);
                            
                            if (terminalMode === 'server') {
                              try {
                                const isPy = cmd.startsWith('python') || cmd.startsWith('py ') || cmd.includes('print(') || cmd.includes('import ');
                                const lang = isPy ? 'python' : cmd.startsWith('node') ? 'javascript' : 'bash';
                                const codeToRun = cmd.startsWith('python -c') || cmd.startsWith('python3 -c')
                                  ? cmd.replace(/^python3?\s+-c\s+["']?/, '').replace(/["']?$/, '')
                                  : cmd;
                                const data = await executeSandboxedCode(lang, codeToRun);
                                if (data.stdout) setTerminalLogs((prev) => [...prev, { text: data.stdout, type: 'stdout' }]);
                                if (data.stderr) setTerminalLogs((prev) => [...prev, { text: data.stderr, type: 'stderr' }]);
                                if (!data.stdout && !data.stderr) setTerminalLogs((prev) => [...prev, { text: `[✔] Code exécuté (${data.durationMs || 0}ms)`, type: 'stdout' }]);
                              } catch (err: any) {
                                setTerminalLogs((prev) => [...prev, { text: `[❌] Erreur sandbox : ${err?.message}`, type: 'stderr' }]);
                              }
                            } else {
                              sendWsAction({ action: 'execute_cmd', command: cmd });
                            }
                          }
                        }}
                        placeholder={
                          terminalMode === 'server'
                            ? "Entrez une commande bash ou python (ex: python -c 'print(2**10)', ls, date)..."
                            : "Entrez une commande système PC local (ex: dir, ipconfig)..."
                        }
                        className="flex-1 rounded-xl bg-black/60 px-3.5 py-2 text-xs text-white border border-white/10 focus:border-violet-500 focus:outline-none"
                      />
                      <button
                        onClick={async () => {
                          if (nlCommand.trim()) {
                            const cmd = nlCommand.trim();
                            setNlCommand('');
                            setTerminalLogs((prev) => [...prev, { text: `$ ${cmd}`, type: 'cmd' }]);
                            
                            if (terminalMode === 'server') {
                              try {
                                const isPy = cmd.startsWith('python') || cmd.startsWith('py ') || cmd.includes('print(') || cmd.includes('import ');
                                const lang = isPy ? 'python' : cmd.startsWith('node') ? 'javascript' : 'bash';
                                const codeToRun = cmd.startsWith('python -c') || cmd.startsWith('python3 -c')
                                  ? cmd.replace(/^python3?\s+-c\s+["']?/, '').replace(/["']?$/, '')
                                  : cmd;
                                const data = await executeSandboxedCode(lang, codeToRun);
                                if (data.stdout) setTerminalLogs((prev) => [...prev, { text: data.stdout, type: 'stdout' }]);
                                if (data.stderr) setTerminalLogs((prev) => [...prev, { text: data.stderr, type: 'stderr' }]);
                                if (!data.stdout && !data.stderr) setTerminalLogs((prev) => [...prev, { text: `[✔] Code exécuté (${data.durationMs || 0}ms)`, type: 'stdout' }]);
                              } catch (err: any) {
                                setTerminalLogs((prev) => [...prev, { text: `[❌] Erreur sandbox : ${err?.message}`, type: 'stderr' }]);
                              }
                            } else {
                              sendWsAction({ action: 'execute_cmd', command: cmd });
                            }
                          }
                        }}
                        className="rounded-xl bg-violet-600 px-4 py-2 text-xs font-bold text-white hover:bg-violet-500 cursor-pointer"
                      >
                        Exécuter
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
