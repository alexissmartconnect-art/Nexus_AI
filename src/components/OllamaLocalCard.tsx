/**
 * Carte « Ollama local » : un bouton Détecter, un voyant, un choix de modèle.
 * Le navigateur parle directement à http://127.0.0.1:11434 — rien ne passe par le serveur.
 */
import React, { useEffect, useState } from 'react';
import { Cpu, Loader2 } from 'lucide-react';
import {
  OLLAMA_ORIGINS_HELP,
  isSafariBrowser,
  loadOllamaPrefs,
  refreshOllamaDetection,
  saveOllamaPrefs,
  type OllamaStatus,
} from '../lib/ollamaLocal';

const card: React.CSSProperties = { background: 'var(--studio-surface)', border: '1px solid var(--studio-border)', borderRadius: 16, padding: 20 };
const btn: React.CSSProperties = { background: '#4f46e5', color: '#fff', border: 0, borderRadius: 10, padding: '10px 16px', fontWeight: 600, fontSize: 14, cursor: 'pointer' };
const code: React.CSSProperties = { display: 'block', background: 'var(--studio-bg)', border: '1px solid var(--studio-border)', borderRadius: 8, padding: '6px 8px', fontSize: 12, overflowX: 'auto', whiteSpace: 'pre' };

export function OllamaLocalCard() {
  const [prefs, setPrefs] = useState(loadOllamaPrefs);
  const [status, setStatus] = useState<OllamaStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const safari = isSafariBrowser();

  const [checkedAt, setCheckedAt] = useState<number | null>(null);
  const busyRef = React.useRef(false);

  const detect = React.useCallback(async () => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    try {
      setStatus(await refreshOllamaDetection());
      setPrefs(loadOllamaPrefs());
      setCheckedAt(Date.now());
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }, []);

  // Détection à l'ouverture (même désactivé : le voyant doit refléter l'état réel), puis à chaque
  // retour sur l'onglet (après avoir lancé Ollama / réglé OLLAMA_ORIGINS, plus besoin de recharger).
  useEffect(() => {
    if (safari) return;
    void detect();
    const onFocus = () => { if (document.visibilityState !== 'hidden') void detect(); };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onFocus);
    return () => {
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onFocus);
    };
  }, [detect, safari]);

  const update = (patch: Partial<typeof prefs>) => {
    const next = { ...prefs, ...patch };
    saveOllamaPrefs(next);
    setPrefs(next);
  };

  const ok = status?.ok === true;
  const models = ok ? status.models : prefs.models || [];
  const label = busy ? 'Détection…' : ok ? `Détecté · ${models.length} modèle(s)` : status ? 'Non détecté' : 'Non vérifié';

  return (
    <section style={card} aria-label="Ollama local" data-testid="ollama-local-card">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
        <strong style={{ display: 'flex', gap: 8, alignItems: 'center' }}><Cpu size={18} /> Ollama local <span style={{ fontSize: 11, color: '#10b981' }}>GRATUIT</span></strong>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, opacity: 0.85 }}>
          <span aria-hidden style={{ width: 8, height: 8, borderRadius: 99, background: ok ? '#10b981' : status ? '#f59e0b' : '#94a3b8' }} />
          {label}
        </span>
      </div>

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <select
          aria-label="Modèle Ollama"
          value={prefs.model || ''}
          disabled={models.length === 0}
          onChange={(e) => update({ model: e.target.value })}
          style={{ flex: 1, minWidth: 0, background: 'var(--studio-bg)', border: '1px solid var(--studio-border)', borderRadius: 10, padding: '10px 12px', color: 'inherit', fontSize: 14 }}
        >
          {models.length === 0 && <option value="">Aucun modèle détecté</option>}
          {models.map((m) => <option key={m} value={m}>{m}</option>)}
        </select>
        <button style={btn} disabled={busy || safari} onClick={detect}>
          {busy ? <Loader2 size={16} className="animate-spin" /> : 'Détecter'}
        </button>
      </div>

      <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 13, marginTop: 10 }}>
        <input type="checkbox" checked={prefs.enabled} disabled={safari} onChange={(e) => update({ enabled: e.target.checked })} />
        Utiliser en premier (gratuit, privé) quand il est détecté — sur ce navigateur uniquement
      </label>

      {status && status.ok === false && <p role="status" data-reason={status.reason} style={{ fontSize: 13, color: '#f59e0b', margin: '8px 0 0' }}>{status.message} Repli automatique sur les modèles gratuits en ligne.</p>}
      {checkedAt && <p style={{ fontSize: 11, opacity: 0.6, margin: '4px 0 0' }}>Dernière vérification : {new Date(checkedAt).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}</p>}

      <details style={{ marginTop: 10, fontSize: 12, opacity: 0.85 }} open={!!status && !status.ok}>
        <summary style={{ cursor: 'pointer' }}>Comment l’activer ?</summary>
        <ol style={{ paddingLeft: 18, display: 'grid', gap: 6, margin: '8px 0 0' }}>
          <li>Installez Ollama (ollama.com) puis un modèle : <code>ollama pull llama3.2</code></li>
          <li>Autorisez ce site (OLLAMA_ORIGINS), puis redémarrez Ollama :
            <span style={{ display: 'grid', gap: 4, marginTop: 4 }}>
              <span>Windows : <code style={code}>{OLLAMA_ORIGINS_HELP.windows}</code></span>
              <span>Mac : <code style={code}>{OLLAMA_ORIGINS_HELP.mac}</code></span>
              <span>Linux : <code style={code}>{OLLAMA_ORIGINS_HELP.linux}</code></span>
            </span>
          </li>
          <li>Chrome/Edge peuvent demander « accès au réseau local » : acceptez.</li>
          <li>Safari n’est pas pris en charge (il bloque http://127.0.0.1 depuis un site https) : utilisez Chrome, Edge ou Firefox.</li>
        </ol>
      </details>
      <p style={{ fontSize: 12, opacity: 0.65, margin: '8px 0 0' }}>Vos messages vont de ce navigateur à votre ordinateur : rien ne passe par nos serveurs.</p>
    </section>
  );
}

export default OllamaLocalCard;
