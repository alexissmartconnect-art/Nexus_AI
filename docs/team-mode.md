# Mode Équipe (projet lourd)

API typée pour faire travailler plusieurs fournisseurs **en parallèle** sur un projet lourd, puis relire et assembler le livrable. Le mode séquentiel existant (`@equipe`, relais Avengers) n'est pas modifié.

Cette API est le point d'accroche prévu pour le créateur d'applis (branche `feat/app-builder`) : il suffit d'importer `runTeam` (et optionnellement `planAndRunTeam`) depuis `src/lib/heavyTeamEngine.ts`.

## Signature

```ts
import { runTeam, planAndRunTeam, type TeamRunOptions, type TeamRunResult } from '../src/lib/heavyTeamEngine';

const result: TeamRunResult = await runTeam({
  tasks: [
    { id: 't1', title: 'Plan', prompt: '…', need: 'reasoning' },
    { id: 't2', title: 'Image', prompt: '…', need: 'vision' },
  ],
  roles: [
    { id: 'worker', kind: 'worker' },
    { id: 'reviewer', kind: 'reviewer', providers: ['ifm', 'zai'] },
    { id: 'assembler', kind: 'assembler' },
  ],
  onProgress: (event) => {
    // event.status : waiting | running | done | error | cancelled | reassigned
    // event.elapsedMs : temps réel (jamais un pourcentage inventé)
  },
  signal,                 // AbortSignal : annule les tâches encore en attente
  runMember,              // exécuteur injectable (aucun appel réseau dans le moteur)
  availableProviders: [   // uniquement les clés réellement présentes dans le Coffre
    { provider: 'ifm', model: 'IFM/K2-Horizon-375B-A23B', free: true },
    { provider: 'zai', model: 'glm-4.6v-flash', free: true, supportsVision: true },
    { provider: 'cloudflare', model: '@cf/meta/llama-3.1-8b-instruct', free: true },
  ],
  allowPaid: false,       // les fournisseurs payants restent exclus sans accord explicite
});

// result.results : un élément par tâche (ordre d'entrée)
// result.review / result.assembled : présents seulement si ces étapes ont réussi
// une tâche en échec n'a pas de texte inventé (status: 'error', error renseigné)
```

`runMember({ prompt, provider, model, role, taskId, signal })` doit renvoyer `{ text, provider, model }`. En cas de saturation, lever une erreur dont `status === 429` (ou `TeamProviderError`) : la tâche est alors **réaffectée** au fournisseur suivant.

## Rôles et affectation

| Besoin de la tâche (`need`) | Fournisseurs préférés (parmi ceux qui ont une clé) |
| --- | --- |
| `plan`, `reasoning` | IFM, Z.ai, Groq, … |
| `vision` | Z.ai (GLM-4.6V) d'abord |
| `fast` | Groq, Z.ai, Cloudflare |
| `code` | Z.ai, IFM, Groq, … |
| filet de secours | Cloudflare en dernier |

Sans `roles`, le moteur ajoute un équipier, un relecteur et un assembleur. Le relecteur et l'assembleur ne tournent que si au moins une tâche a réussi.

Pour laisser le coordinateur découper un brief :

```ts
await planAndRunTeam({ brief, runMember, availableProviders, onProgress, signal });
```

Si le plan n'est pas un JSON lisible, une seule tâche reprend le brief **tel quel**. Rien n'est inventé.

## Garanties

- **Parallèle**, avec une concurrence limitée par fournisseur (défaut : 1) pour respecter les quotas.
- **429 / quota** : réaffectation automatique, jamais de résultat fabriqué.
- **Annulation** : `signal` interrompt les tâches restantes (`status: 'cancelled'`).
- **Gratuit d'abord** : `allowPaid` doit être `true` pour toucher un fournisseur `free: false`. Le palier payant côté `/api/ai/run` exige déjà une confirmation explicite.
- **Isolation** : le moteur ne lit aucune clé ; l'appelant (Chat, créateur d'applis) passe un `runMember` déjà lié au compte de l'utilisateur.

## Accroche Chat / ORB

Dans le Chat, le mode **Projet lourd** (mentions `@lourd`, `@projet-lourd`, `@equipe-parallele`) appelle `executeChatHeavyTeam` (`src/lib/heavyTeamChat.ts`), qui s'appuie sur `planAndRunTeam`. Le relais `@equipe` reste séquentiel.

Ne pas modifier `WebLiveSandboxChat` ni `WebFactoryStudioView` depuis cette branche.
