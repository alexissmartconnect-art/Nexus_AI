# Vérification réelle des paliers gratuits (25/10/2026)

Script : `scripts/verify-free-tiers.ts` (requêtes minimales, aucune donnée personnelle, clés jamais affichées).
Lancement : `set -a; . <fichier d'env>; set +a; npx tsx scripts/verify-free-tiers.ts`

| Tâche | Modèle | Palier | Résultat |
|---|---|---|---|
| Chat | gemini-3.5-flash | gratuit | OK (le 1er essai « vide » venait d'un plafond de 64 tokens trop bas pour un modèle à réflexion ; sonde passée à 512) |
| Chat | gemini-3.5-flash-lite | gratuit | OK |
| Chat | Groq openai/gpt-oss-120b | gratuit | OK |
| Chat | OpenRouter openrouter/free | gratuit | OK sans filtre ZDR (exception opérateur du 02/12/2026 : aucun modèle :free n'a d'endpoint ZDR, entraînement accepté) |
| Chat | OpenRouter openai/gpt-4o-mini | PAYANT | OK (dernier recours) |
| Chat | agnes-3.0-flash | PAYANT (catalogue) | OK |
| Chat | qwen3.8-flash | gratuit | OK (quota faible) |
| Notes | gemini-3.5-flash-lite | gratuit | OK |
| Web Studio | gemini-3.5-flash-lite | gratuit | OK |
| Web Studio (repli) | gemini-3-flash-preview | gratuit | KO : délai 20 s |
| TTS | gemini-3.8-flash-lite-tts | gratuit | OK |
| STT | gemini-3.5-flash-lite | gratuit | OK |
| STT | Groq whisper-large-v3-turbo | gratuit | OK |
| Images | agnes-image-2.0-flash | PAYANT | OK |
| Images | Gemini image | gratuit | KO : quota épuisé (429) |
| ORB Live | gemini-3.8-live | gratuit | OK (connexion + setupComplete) |
| OpenRouter `models:[free, gpt-4o-mini]` | bascule côté serveur | PAYANT | OK |

Crédit OpenRouter restant : ~8,45 $. Le catalogue vivant liste 17 modèles `:free`.

## Limites
- `data_collection: deny` (+ zdr) réduit fortement le pool gratuit OpenRouter : les modèles `:free` collectent presque tous les données. Exception explicite d'Alex (02/12/2026) : les modèles `:free` (seuls) sont appelés sans filtre ZDR, sur contenu public ; les modèles payants gardent ZDR.
- Images : seul Agnes fonctionne aujourd'hui (payant selon le catalogue). Aucun palier gratuit d'image n'est disponible tant que le quota Gemini image est épuisé.

## Variables d'environnement
- `AI_PAID_BUDGET_EUR_PER_DAY` : plafond payant par jour (défaut 0,5 €, jour Europe/Paris, état en mémoire).
- `AI_PAID_MIN_CREDIT_USD` : plancher de crédit OpenRouter.
- `AI_FREE_ROTATION=round_robin` : rotation entre fournisseurs gratuits.
- `AI_AGNES_TIER`, `AI_QWEN_TIER`, `AI_MODEL_QWEN_FREE` : classement gratuit/payant.
- `AI_OR_CATALOG_TTL_MS`, `AI_OR_LIVE_CATALOG` : catalogue OpenRouter vivant.
- `AI_RATE_LIMIT_COOLDOWN_SEC`, `AI_CREDIT_COOLDOWN_SEC`, `AI_NOT_FOUND_COOLDOWN_SEC` : pauses par modèle.
- `AI_MODEL_OPENROUTER_FALLBACK` : modèle de repli OpenRouter.
- `FETCH_DEFAULT_TIMEOUT_MS`, `AI_ORCHESTRATOR_DEADLINE_MS` : délais.
