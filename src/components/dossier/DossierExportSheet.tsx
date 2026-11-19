/**
 * Dossier Renseignement — planche infographique 1200×1600 (PNG export & impression PDF).
 *
 * Rendu offscreen à largeur fixe. html2canvas la capture telle quelle ;
 * window.print() l'affiche seule via les règles @media print du composant hôte.
 * Aucune dépendance Tailwind critique ici : styles inline pour une capture déterministe.
 */

import React from 'react';
import type { DossierData } from '../../lib/dossier/types';
import { countWords } from '../../lib/dossier/generate';
import { VOICEOFF_MAX_WORDS, VOICEOFF_MIN_WORDS } from '../../lib/dossier/constants';

const CYAN = '#22d3ee';
const PANEL = '#0b101c';
const PANEL_2 = '#0e1424';
const LINE = 'rgba(103, 232, 249, 0.28)';
const TEXT = '#e5e7eb';
const MUTED = '#8aa0b6';

const legalColor = { proven: '#34d399', ongoing: '#fbbf24', unproven: '#fb7185' } as const;

const SectionTitle: React.FC<{ children: React.ReactNode; color?: string }> = ({ children, color = CYAN }) => (
  <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
    <div style={{ width: 18, height: 2, background: color }} />
    <span style={{ fontSize: 12, fontWeight: 800, letterSpacing: '0.18em', color, textTransform: 'uppercase', fontFamily: "'Plus Jakarta Sans', system-ui, sans-serif" }}>
      {children}
    </span>
  </div>
);

const Gauge: React.FC<{ name: string; score: number; impact: string }> = ({ name, score, impact }) => (
  <div style={{ marginBottom: 8 }}>
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 3 }}>
      <span style={{ fontSize: 11, fontWeight: 700, color: TEXT }}>{name}</span>
      <span style={{ fontSize: 12, fontWeight: 800, color: CYAN, fontFamily: "'JetBrains Mono', monospace" }}>{score}<span style={{ fontSize: 9, color: MUTED }}>/100</span></span>
    </div>
    <div style={{ height: 7, borderRadius: 4, background: 'rgba(148,163,184,0.15)', overflow: 'hidden' }}>
      <div style={{ height: '100%', width: `${score}%`, borderRadius: 4, background: `linear-gradient(90deg, #0e7490, ${CYAN})` }} />
    </div>
    <div style={{ fontSize: 9, color: MUTED, marginTop: 2, lineHeight: 1.35 }}>{impact}</div>
  </div>
);

const LegalColumn: React.FC<{ title: string; tone: keyof typeof legalColor; entries: DossierData['legal']['proven'] }> = ({ title, tone, entries }) => (
  <div style={{ flex: 1, border: `1px solid ${legalColor[tone]}55`, background: `${legalColor[tone]}0d`, borderRadius: 10, padding: '8px 10px', minWidth: 0 }}>
    <div style={{ fontSize: 10, fontWeight: 800, letterSpacing: '0.12em', color: legalColor[tone], marginBottom: 6, textTransform: 'uppercase' }}>{title}</div>
    {entries.length === 0 && <div style={{ fontSize: 10, color: MUTED, fontStyle: 'italic' }}>Aucun élément connu publiquement.</div>}
    {entries.slice(0, 4).map((e, i) => (
      <div key={i} style={{ marginBottom: 6 }}>
        <div style={{ fontSize: 10.5, fontWeight: 700, color: TEXT, lineHeight: 1.35 }}>{e.title}</div>
        <div style={{ fontSize: 9, color: MUTED, lineHeight: 1.35 }}>{e.detail}</div>
      </div>
    ))}
  </div>
);

export const DossierExportSheet: React.FC<{ dossier: DossierData; portraitUrl: string | null }> = ({ dossier, portraitUrl }) => {
  const d = dossier;
  const words = countWords(d.voiceOff.script);
  const generated = new Date(d.generatedAt);
  const ref = `REF-${Math.abs(hashCode(d.fullName)).toString(36).toUpperCase().padStart(6, '0')}`;

  return (
    <div
      id="dossier-export-sheet"
      style={{
        width: 1200,
        height: 1600,
        background: 'radial-gradient(1200px 700px at 70% -10%, #0b2436 0%, #05070d 55%)',
        color: TEXT,
        fontFamily: "'Plus Jakarta Sans', system-ui, sans-serif",
        padding: '26px 30px 20px',
        boxSizing: 'border-box',
        display: 'flex',
        flexDirection: 'column',
        gap: 12,
        overflow: 'hidden',
        position: 'relative',
      }}
    >
      {/* ═══ BANDEAU ═══ */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: `2px solid ${CYAN}`, paddingBottom: 12 }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div style={{ width: 12, height: 12, background: CYAN, borderRadius: 2, boxShadow: `0 0 12px ${CYAN}` }} />
            <div style={{ fontSize: 25, fontWeight: 900, letterSpacing: '0.22em', color: '#f0fdff' }}>DOSSIER DE RENSEIGNEMENT</div>
          </div>
          <div style={{ fontSize: 10, letterSpacing: '0.3em', color: MUTED, marginTop: 3, marginLeft: 22 }}>UNITÉ DE RENSEIGNEMENT · STUDIO NEXUS</div>
        </div>
        <div style={{ textAlign: 'right' }}>
          <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end' }}>
            {d.entityType === 'fictional' && (
              <div style={{ display: 'inline-block', border: '1px solid #c084fc', color: '#e9d5ff', fontSize: 10, fontWeight: 800, letterSpacing: '0.2em', borderRadius: 4, padding: '3px 10px' }}>PERSONNAGE DE FICTION</div>
            )}
            <div style={{ display: 'inline-block', border: '1px solid #fb7185', color: '#fda4af', fontSize: 10, fontWeight: 800, letterSpacing: '0.2em', borderRadius: 4, padding: '3px 10px' }}>CONFIDENTIEL · SYNTHÈSE IA</div>
          </div>
          <div style={{ fontSize: 10, color: MUTED, marginTop: 6, fontFamily: "'JetBrains Mono', monospace" }}>{ref} · {generated.toLocaleDateString('fr-FR')} {generated.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}</div>
        </div>
      </div>

      {/* ═══ CORPS HAUT : IDENTITÉ + PORTRAIT + BIOMÉTRIE ═══ */}
      <div style={{ display: 'flex', gap: 14, minHeight: 0 }}>
        {/* Portrait */}
        <div style={{ width: 300, flexShrink: 0 }}>
          <div style={{ position: 'relative', width: 300, height: 380, borderRadius: 12, overflow: 'hidden', border: `1px solid ${LINE}`, background: '#060a14' }}>
            {portraitUrl ? (
              <img src={portraitUrl} alt={`Portrait biométrique IA de ${d.fullName}`} crossOrigin="anonymous" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
            ) : (
              <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
                <div style={{ fontSize: 84, fontWeight: 900, color: LINE }}>{initials(d.fullName)}</div>
                <div style={{ fontSize: 9, letterSpacing: '0.2em', color: MUTED }}>PORTRAIT IA NON GÉNÉRÉ</div>
              </div>
            )}
            {/* HUD scan */}
            <div style={{ position: 'absolute', inset: 10, border: `1px solid ${CYAN}66`, borderRadius: 8, pointerEvents: 'none' }} />
            {[
              { top: 6, left: 6, borderRight: 'none', borderBottom: 'none' },
              { top: 6, right: 6, borderLeft: 'none', borderBottom: 'none' },
              { bottom: 6, left: 6, borderRight: 'none', borderTop: 'none' },
              { bottom: 6, right: 6, borderLeft: 'none', borderTop: 'none' },
            ].map((s, i) => (
              <div key={i} style={{ position: 'absolute', width: 26, height: 26, border: `2px solid ${CYAN}`, borderRadius: 3, ...s }} />
            ))}
            <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, padding: '6px 10px', background: 'linear-gradient(180deg, transparent, rgba(2,6,16,0.92))' }}>
              <div style={{ fontSize: 8, letterSpacing: '0.25em', color: CYAN }}>◉ PORTRAIT BIOMÉTRIQUE · IA</div>
            </div>
          </div>
          <div style={{ fontSize: 8.5, color: MUTED, marginTop: 5, lineHeight: 1.4 }}>Reconstruction artistique générée par IA — pas une photographie d'identité réelle.</div>
        </div>

        {/* Identité + biométrie */}
        <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div>
            <div style={{ fontSize: 34, fontWeight: 900, color: '#f8fafc', lineHeight: 1.08, letterSpacing: '-0.01em' }}>{d.fullName}</div>
            <div style={{ fontSize: 13, color: CYAN, fontWeight: 700, marginTop: 4 }}>{d.title}</div>
            <div style={{ display: 'flex', gap: 6, marginTop: 8, flexWrap: 'wrap' }}>
              {[d.era, d.nationality, d.domain].map((chip, i) => (
                <span key={i} style={{ fontSize: 9.5, fontWeight: 700, letterSpacing: '0.08em', color: '#a5f3fc', border: `1px solid ${LINE}`, borderRadius: 999, padding: '3px 10px', background: '#0e2130' }}>{chip}</span>
              ))}
            </div>
          </div>

          <div style={{ background: PANEL, border: `1px solid ${LINE}`, borderRadius: 10, padding: '10px 12px', fontSize: 11.5, lineHeight: 1.5, color: '#dbe4ee' }}>
            {d.summary}
          </div>

          <div style={{ background: PANEL_2, border: `1px solid ${LINE}`, borderRadius: 10, padding: '10px 12px' }}>
            <SectionTitle>Biométrie vérifiée</SectionTitle>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '4px 14px', fontSize: 11 }}>
              {[
                ['Taille', d.biometrics.heightCm != null ? `${d.biometrics.heightCm} cm` : '—'],
                ['Poids', d.biometrics.weightKg != null ? `${d.biometrics.weightKg} kg (${d.biometrics.weightKind})` : `— (${d.biometrics.weightKind})`],
                ['Corpulence', d.biometrics.build],
                ['Posture', d.biometrics.posture],
                ['Signes distinctifs', d.biometrics.distinctiveSigns],
                ['Mensuration', d.biometrics.measurementContext],
              ].map(([k, v], i) => (
                <div key={i} style={{ display: 'flex', gap: 8, borderBottom: '1px dashed rgba(148,163,184,0.18)', paddingBottom: 3 }}>
                  <span style={{ color: MUTED, minWidth: 96, fontSize: 9.5, textTransform: 'uppercase', letterSpacing: '0.06em', paddingTop: 1 }}>{k}</span>
                  <span style={{ color: TEXT, fontWeight: 600, fontSize: 10.5 }}>{v}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* ═══ PROFIL PSYCHO + JAUGE ═══ */}
      <div style={{ display: 'flex', gap: 14 }}>
        <div style={{ flex: 1.05, background: PANEL, border: `1px solid ${LINE}`, borderRadius: 10, padding: '10px 12px' }}>
          <SectionTitle>Profil psychologique dominant</SectionTitle>
          <div style={{ fontSize: 15, fontWeight: 800, color: '#f0f9ff' }}>{d.psychology.dominantProfile}</div>
          <div style={{ fontSize: 10, color: CYAN, marginTop: 1 }}>Courant : {d.psychology.philosophicalCurrent}</div>
          <div style={{ fontSize: 10.5, color: '#c7d4e2', marginTop: 6, lineHeight: 1.45 }}>{d.psychology.translationInActs}</div>
          <div style={{ display: 'flex', gap: 5, marginTop: 6, flexWrap: 'wrap' }}>
            {[...d.psychology.temperament, ...d.psychology.motivators].slice(0, 7).map((t, i) => (
              <span key={i} style={{ fontSize: 9, color: '#bae6fd', background: '#0b2a3a', borderRadius: 4, padding: '2px 7px' }}>{t}</span>
            ))}
          </div>
        </div>
        <div style={{ flex: 1, background: PANEL_2, border: `1px solid ${LINE}`, borderRadius: 10, padding: '10px 12px' }}>
          <SectionTitle>4 compétences /100</SectionTitle>
          {d.skills.map((s, i) => <Gauge key={i} {...s} />)}
        </div>
      </div>

      {/* ═══ FORCES / FAILLES / ACCOMPLISSEMENTS ═══ */}
      <div style={{ display: 'flex', gap: 14 }}>
        <div style={{ flex: 1, background: PANEL, border: '1px solid rgba(52,211,153,0.35)', borderRadius: 10, padding: '9px 12px' }}>
          <SectionTitle color="#34d399">Forces</SectionTitle>
          {d.strengths.map((s, i) => (
            <div key={i} style={{ fontSize: 10.5, color: TEXT, lineHeight: 1.4, marginBottom: 4 }}>▸ {s}</div>
          ))}
        </div>
        <div style={{ flex: 1, background: PANEL, border: '1px solid rgba(251,191,36,0.35)', borderRadius: 10, padding: '9px 12px' }}>
          <SectionTitle color="#fbbf24">Failles</SectionTitle>
          {d.weaknesses.map((s, i) => (
            <div key={i} style={{ fontSize: 10.5, color: TEXT, lineHeight: 1.4, marginBottom: 4 }}>▸ {s}</div>
          ))}
        </div>
        <div style={{ flex: 1.25, background: PANEL, border: `1px solid ${LINE}`, borderRadius: 10, padding: '9px 12px' }}>
          <SectionTitle>Accomplissements mesurables</SectionTitle>
          {d.accomplishments.map((a, i) => (
            <div key={i} style={{ fontSize: 10, lineHeight: 1.35, marginBottom: 4 }}>
              <span style={{ color: TEXT, fontWeight: 700 }}>{a.label}</span>
              {(a.metric || a.year) && (
                <span style={{ color: CYAN, fontFamily: "'JetBrains Mono', monospace", fontSize: 9 }}>{a.metric ? ` — ${a.metric}` : ''}{a.year ? ` (${a.year})` : ''}</span>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* ═══ CLOISONNEMENT JURIDIQUE ═══ */}
      <div style={{ background: PANEL_2, border: `1px solid ${LINE}`, borderRadius: 10, padding: '9px 12px' }}>
        <SectionTitle color="#fda4af">Cloisonnement juridique</SectionTitle>
        <div style={{ display: 'flex', gap: 10 }}>
          <LegalColumn title="[PROUVÉ / CONDAMNÉ]" tone="proven" entries={d.legal.proven} />
          <LegalColumn title="[EN COURS]" tone="ongoing" entries={d.legal.ongoing} />
          <LegalColumn title="[NON PROUVÉ] · conditionnel" tone="unproven" entries={d.legal.unproven} />
        </div>
      </div>

      {/* ═══ PIED : VOIX OFF + ROTATION ═══ */}
      <div style={{ display: 'flex', gap: 14, alignItems: 'stretch', marginTop: 'auto' }}>
        <div style={{ flex: 1.6, background: '#081120', border: `1px solid ${CYAN}44`, borderRadius: 10, padding: '9px 12px' }}>
          <SectionTitle>Script voix off · {words} mots (cible {VOICEOFF_MIN_WORDS}–{VOICEOFF_MAX_WORDS})</SectionTitle>
          <div style={{ fontSize: 10, color: '#dbe4ee', lineHeight: 1.5, fontStyle: 'italic' }}>« {truncateWords(d.voiceOff.script, 46)}… »</div>
        </div>
        <div style={{ flex: 1, background: PANEL, border: `1px solid ${LINE}`, borderRadius: 10, padding: '9px 12px', display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 4 }}>
          <div style={{ fontSize: 9, letterSpacing: '0.2em', color: MUTED, textTransform: 'uppercase' }}>Rotation holographique</div>
          <div style={{ fontSize: 12, fontWeight: 800, color: CYAN, fontFamily: "'JetBrains Mono', monospace" }}>FACE → PROFIL → ARRIÈRE → DESSUS</div>
          <div style={{ fontSize: 9, color: MUTED }}>0 s&nbsp;&nbsp;·&nbsp;&nbsp;12,5 s&nbsp;&nbsp;·&nbsp;&nbsp;25 s&nbsp;&nbsp;·&nbsp;&nbsp;37,5 s&nbsp;&nbsp;·&nbsp;&nbsp;50 s</div>
          <div style={{ fontSize: 8, color: '#5b7086', marginTop: 4 }}>LAPTEK NEXUS IA · Dossier Renseignement — synthèse assistée, vérifiez les sources primaires.</div>
        </div>
      </div>
    </div>
  );
};

function initials(name: string): string {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase() ?? '').join('');
}

function hashCode(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) { h = (h << 5) - h + s.charCodeAt(i); h |= 0; }
  return h;
}

function truncateWords(text: string, maxWords: number): string {
  const words = (text || '').trim().split(/\s+/).filter(Boolean);
  return words.slice(0, maxWords).join(' ');
}
