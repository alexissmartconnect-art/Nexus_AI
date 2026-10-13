import React, { useState } from 'react';
import {
  ShieldAlert,
  ExternalLink,
  Copy,
  Check,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  Globe,
  Sparkles,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import firebaseConfig from '../../firebase-applet-config.json';
import { signInWithGoogle } from '../lib/firebase';

interface GoogleCloudDomainAuthGuideProps {
  currentError?: string | null;
  onSuccess?: () => void;
  compact?: boolean;
}

export const GoogleCloudDomainAuthGuide: React.FC<GoogleCloudDomainAuthGuideProps> = ({
  currentError,
  onSuccess,
  compact = false,
}) => {
  const [copiedDomain, setCopiedDomain] = useState(false);
  const [copiedRootDomain, setCopiedRootDomain] = useState(false);
  const [isTesting, setIsTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ success: boolean; message: string } | null>(null);
  const [isExpanded, setIsExpanded] = useState(true);

  const currentHostname =
    typeof window !== 'undefined' && window.location.hostname
      ? window.location.hostname
      : 'blanchedalmond-okapi-829313.hostingersite.com';

  // Target domain for this user
  const hostingerDomain = 'blanchedalmond-okapi-829313.hostingersite.com';
  const effectiveDomain = currentHostname.includes('hostingersite.com')
    ? currentHostname
    : hostingerDomain;

  const projectId = firebaseConfig.projectId || 'project-441137dc-d838-4c7b-88c';
  const oAuthClientId =
    (firebaseConfig as any).oAuthClientId ||
    '400636158668-j7b1eaanfcklkt1fj9qqvv1vdgu6tcop.apps.googleusercontent.com';

  const firebaseAuthSettingsUrl = `https://console.firebase.google.com/project/${projectId}/authentication/settings`;
  const googleCloudCredentialsUrl = `https://console.cloud.google.com/apis/credentials?project=${projectId}`;

  const copyToClipboard = async (text: string, isRoot = false) => {
    try {
      await navigator.clipboard.writeText(text);
      if (isRoot) {
        setCopiedRootDomain(true);
        setTimeout(() => setCopiedRootDomain(false), 2000);
      } else {
        setCopiedDomain(true);
        setTimeout(() => setCopiedDomain(false), 2000);
      }
    } catch (err) {
      console.error('Erreur copie presse-papier:', err);
    }
  };

  const handleTestConnection = async () => {
    setIsTesting(true);
    setTestResult(null);
    try {
      await signInWithGoogle();
      setTestResult({
        success: true,
        message: 'Connexion Google réussie ! Le domaine est parfaitement autorisé.',
      });
      if (onSuccess) {
        onSuccess();
      }
    } catch (err: any) {
      console.error('Test connexion Google:', err);
      if (err.code === 'auth/unauthorized-domain') {
        setTestResult({
          success: false,
          message: `Le domaine "${effectiveDomain}" n'est pas encore actif dans Firebase Console > Domaines autorisés. Veuillez suivre l'Étape 1 ci-dessous.`,
        });
      } else if (err.code === 'auth/popup-closed-by-user') {
        setTestResult({
          success: false,
          message: 'La popup Google a été fermée avant la fin de l\'autorisation.',
        });
      } else if (err.code === 'auth/popup-blocked') {
        setTestResult({
          success: false,
          message: 'La popup Google a été bloquée par votre navigateur ou votre bloqueur de pub.',
        });
      } else {
        setTestResult({
          success: false,
          message: err.message || 'Erreur inattendue lors de l\'essai.',
        });
      }
    } finally {
      setIsTesting(false);
    }
  };

  return (
    <div
      id="google-domain-auth-guide"
      className="w-full rounded-xl border border-amber-500/30 bg-gradient-to-b from-amber-950/20 via-zinc-950/60 to-zinc-950/90 p-4 sm:p-5 text-left text-zinc-200 shadow-xl backdrop-blur-md"
    >
      {/* Header */}
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-amber-500/10 border border-amber-500/30 text-amber-400">
            <ShieldAlert className="h-5 w-5" />
          </div>
          <div>
            <h4 className="text-sm sm:text-base font-semibold text-zinc-100 flex items-center gap-2">
              <span>Résolution : Connexion Google sur votre domaine</span>
              <span className="inline-flex items-center rounded-full bg-amber-500/20 px-2 py-0.5 text-xs font-medium text-amber-300 border border-amber-500/30">
                Action requise
              </span>
            </h4>
            <p className="text-xs text-zinc-400 mt-0.5">
              Google & Firebase bloquent la connexion tant que votre domaine Hostinger n'est pas inscrit dans les listes blanches autorisées.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setIsExpanded(!isExpanded)}
          className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200 transition-colors"
          title={isExpanded ? 'Réduire' : 'Déplier'}
        >
          {isExpanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
        </button>
      </div>

      {isExpanded && (
        <div className="mt-4 space-y-4 text-xs sm:text-sm">
          {/* Domain copy box */}
          <div className="rounded-lg bg-zinc-900/90 border border-zinc-800 p-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Globe className="h-4 w-4 text-emerald-400 shrink-0" />
                <span className="text-zinc-300 font-medium">Votre domaine Hostinger :</span>
                <code className="rounded bg-zinc-950 px-2 py-1 text-emerald-300 font-mono text-xs border border-zinc-800">
                  {effectiveDomain}
                </code>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => copyToClipboard(effectiveDomain, false)}
                  className="inline-flex items-center gap-1.5 rounded-md bg-emerald-600/20 border border-emerald-500/30 px-2.5 py-1 text-xs font-medium text-emerald-300 hover:bg-emerald-600/30 transition-colors"
                >
                  {copiedDomain ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  <span>{copiedDomain ? 'Copié !' : 'Copier le domaine'}</span>
                </button>
              </div>
            </div>
          </div>

          {/* Step 1: Firebase Authorized Domains (Critical) */}
          <div className="rounded-lg bg-zinc-900/60 border border-amber-500/20 p-3.5 space-y-2">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="flex h-5 w-5 items-center justify-center rounded-full bg-amber-500 text-zinc-950 font-bold text-xs">
                  1
                </span>
                <span className="font-semibold text-zinc-100">
                  Console Firebase (Étape obligatoire - 30 secondes)
                </span>
              </div>
              <a
                href={firebaseAuthSettingsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-xs font-medium text-amber-400 hover:text-amber-300 hover:underline"
              >
                <span>Ouvrir Paramètres Firebase</span>
                <ExternalLink className="h-3 w-3" />
              </a>
            </div>

            <ol className="list-decimal list-inside space-y-1.5 text-zinc-300 text-xs pl-1">
              <li>
                Cliquez sur le lien ci-dessus pour ouvrir le projet{' '}
                <strong className="text-amber-300">{projectId}</strong>.
              </li>
              <li>
                Allez dans l'onglet <strong>Paramètres (Settings)</strong> puis descendez à la section{' '}
                <strong>Domaines autorisés (Authorized domains)</strong>.
              </li>
              <li>
                Cliquez sur <strong>Ajouter un domaine (Add domain)</strong>.
              </li>
              <li>
                Collez <code className="text-emerald-300 font-mono bg-zinc-950 px-1.5 py-0.5 rounded border border-zinc-800">{effectiveDomain}</code> (et optionnellement <code className="text-emerald-300 font-mono bg-zinc-950 px-1.5 py-0.5 rounded border border-zinc-800">hostingersite.com</code>) puis validez.
              </li>
            </ol>
          </div>

          {/* Step 2: Google Cloud Console Credentials (OAuth Client ID) */}
          <div className="rounded-lg bg-zinc-900/60 border border-zinc-800 p-3.5 space-y-2">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="flex h-5 w-5 items-center justify-center rounded-full bg-blue-500 text-zinc-950 font-bold text-xs">
                  2
                </span>
                <span className="font-semibold text-zinc-100">
                  Google Cloud Console (Identifiants OAuth)
                </span>
              </div>
              <a
                href={googleCloudCredentialsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-xs font-medium text-blue-400 hover:text-blue-300 hover:underline"
              >
                <span>Ouvrir Google Cloud Console</span>
                <ExternalLink className="h-3 w-3" />
              </a>
            </div>

            <ol className="list-decimal list-inside space-y-1.5 text-zinc-300 text-xs pl-1">
              <li>
                Dans <strong>Identifiants</strong>, cliquez sur le client OAuth Web (ID: <code className="text-zinc-400 font-mono text-[11px]">{oAuthClientId.substring(0, 20)}...</code>).
              </li>
              <li>
                Sous <strong>Origines JavaScript autorisées</strong>, ajoutez :{' '}
                <code className="text-blue-300 font-mono bg-zinc-950 px-1.5 py-0.5 rounded border border-zinc-800">
                  https://{effectiveDomain}
                </code>
              </li>
              <li>
                Sous <strong>URI de redirection autorisés</strong>, assurez-vous que figurent :<br />
                <code className="text-blue-300 font-mono bg-zinc-950 px-1.5 py-0.5 rounded border border-zinc-800 inline-block mt-1">
                  https://{projectId}.firebaseapp.com/__/auth/handler
                </code>
              </li>
              <li>Cliquez sur <strong>Enregistrer</strong> en bas de page.</li>
            </ol>
          </div>

          {/* Actions: Test & Retry */}
          <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-2 border-t border-zinc-800/80">
            <p className="text-xs text-zinc-400">
              Une fois ajouté, le changement est immédiat (ou prend 1 à 2 minutes max).
            </p>

            <button
              type="button"
              onClick={handleTestConnection}
              disabled={isTesting}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-lg bg-gradient-to-r from-amber-500 to-orange-500 px-4 py-2 text-xs sm:text-sm font-semibold text-zinc-950 hover:brightness-110 active:scale-98 transition-all disabled:opacity-50"
            >
              <RefreshCw className={`h-4 w-4 ${isTesting ? 'animate-spin' : ''}`} />
              <span>{isTesting ? 'Test de connexion...' : 'Tester la connexion Google'}</span>
            </button>
          </div>

          {/* Test feedback banner */}
          {testResult && (
            <div
              className={`rounded-lg p-3 text-xs sm:text-sm flex items-start gap-2.5 ${
                testResult.success
                  ? 'bg-emerald-950/40 border border-emerald-500/40 text-emerald-200'
                  : 'bg-rose-950/40 border border-rose-500/40 text-rose-200'
              }`}
            >
              {testResult.success ? (
                <CheckCircle2 className="h-5 w-5 text-emerald-400 shrink-0 mt-0.5" />
              ) : (
                <AlertTriangle className="h-5 w-5 text-rose-400 shrink-0 mt-0.5" />
              )}
              <div className="flex-1">
                <span className="font-semibold">
                  {testResult.success ? 'Succès :' : 'Résultat :'}
                </span>{' '}
                {testResult.message}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
