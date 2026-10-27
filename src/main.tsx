import React, { StrictMode, Component, ReactNode, ErrorInfo } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { initSecurityShield } from './lib/securityShield';
import { clearServerIdTokenCache, installServerIdentityFetch } from './lib/serverIdentity';
import { installPaidTextConfirmFetch } from './lib/costGuardClient';
import { CostAlertHost } from './components/cost/CostAlertDialog';
import { onAuthStateChanged } from 'firebase/auth';
import { auth } from './lib/firebase';
import { LaptekThemeProvider } from './context/LaptekThemeContext';
import { TaskActivityProvider } from './context/TaskActivityContext';
import { clearTransientStoragePreservingAccount } from './lib/userStorageKeys';
// Nettoyer les Service Workers en développement ou enregistrer en production
if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  if (!import.meta.env.PROD) {
    navigator.serviceWorker.getRegistrations().then((registrations) => {
      for (const registration of registrations) {
        registration.unregister().catch(() => {});
      }
    });
  } else {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => {});
    });
  }
}

// Activer le bouclier de sécurité anti-copie & anti-piratage
initSecurityShield();

// Le cockpit prouve son identité administrateur avec un Firebase ID Token signé
// (le serveur vérifie la signature) : le jeton est ajouté à tous les /api/*.
installServerIdentityFetch();
// Garde-fou de coût : un 402 « palier payant » de /api/ai/run affiche le montant, puis rejoue avec l'accord de l'utilisateur.
installPaidTextConfirmFetch();
onAuthStateChanged(auth, () => {
  // Changement de session -> le cache de jeton doit être invalidé.
  clearServerIdTokenCache();
});

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
}

class RootErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('CRITICAL REACT ERROR CAUGHT:', error, errorInfo);
  }

  handleReload = () => {
    window.location.reload();
  };

  handleHardReset = () => {
    try {
      // Reset d'interface : purge UNIQUEMENT le cache transitoire.
      // Ne supprime jamais les clés API (cockpit_api_keys*), les sessions auth
      // (firebase:auth*) ni les préférences de compte (cockpit_account_settings*).
      clearTransientStoragePreservingAccount();
      sessionStorage.clear();
    } catch {}
    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#090a12] text-white flex flex-col items-center justify-center p-6 select-text">
          <div className="max-w-lg w-full bg-zinc-900/90 border border-red-500/40 rounded-2xl p-6 shadow-2xl space-y-4">
            <div className="flex items-center gap-3 text-red-400">
              <span className="text-2xl">⚠️</span>
              <h2 className="text-lg font-bold text-white">Une erreur d'affichage est survenue</h2>
            </div>
            <p className="text-sm text-zinc-300">
              L'application a rencontré un problème inattendu lors du rendu. Vous pouvez recharger la page ou réinitialiser le cache temporaire.
            </p>
            {this.state.error && (
              <div className="bg-black/60 border border-zinc-800 rounded-xl p-3 text-xs font-mono text-red-300 overflow-x-auto max-h-40">
                {this.state.error.message || String(this.state.error)}
              </div>
            )}
            <div className="flex items-center gap-3 pt-2">
              <button
                onClick={this.handleReload}
                className="flex-1 py-2.5 px-4 rounded-xl bg-gradient-to-r from-amber-500 via-orange-500 to-amber-600 hover:from-amber-400 hover:to-orange-500 text-black font-bold text-sm transition-all shadow-lg shadow-amber-500/25"
              >
                Recharger le Studio
              </button>
              <button
                onClick={this.handleHardReset}
                className="py-2.5 px-4 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-300 font-semibold text-xs transition-all border border-zinc-700"
              >
                Réinitialiser le cache
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <RootErrorBoundary>
      <LaptekThemeProvider>
        <TaskActivityProvider>
          <App />
          <CostAlertHost />
        </TaskActivityProvider>
      </LaptekThemeProvider>
    </RootErrorBoundary>
  </StrictMode>
);
