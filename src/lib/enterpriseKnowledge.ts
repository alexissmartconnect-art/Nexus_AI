/**
 * LAPTEK - Base de Connaissances & Mémoire d'Entreprise Unifiée
 * Centralise les données de l'entreprise (tarifs, horaires, services, consignes IA)
 * pour alimenter automatiquement le Cockpit IA, les emails, l'Orchestrateur
 * et la création de fiches d'intervention.
 */

export interface ServiceTarifItem {
  id: string;
  name: string;
  category: 'depannage' | 'materiel' | 'donnees' | 'reseau' | 'conseil';
  priceEstimate: string;
  turnaroundTime: string;
  description: string;
}

export interface EnterpriseKnowledge {
  companyName: string;
  brandTagline: string;
  address: string;
  phone: string;
  email: string;
  emergencyPhone?: string;
  businessHours: {
    weekdays: string;
    saturday: string;
    sunday: string;
    emergencies: string;
  };
  services: ServiceTarifItem[];
  defaultTone: 'professionnel_courtois' | 'direct_efficace' | 'chaleureux_technique';
  customAiGuidelines: string;
  interventionSLA: string;
  paymentMethods: string[];
}

export const DEFAULT_ENTERPRISE_KNOWLEDGE: EnterpriseKnowledge = {
  companyName: 'LAPTEK Informatique & Technologies',
  brandTagline: 'Expertise Dépannage PC/Mac, Récupération de Données & Maintenance Tech',
  address: 'Atelier & Interventions sur site / à distance',
  phone: '06 12 34 56 78',
  email: 'contact@laptek.fr',
  emergencyPhone: '06 12 34 56 78 (Urgence Panne Pro)',
  businessHours: {
    weekdays: 'Du Lundi au Vendredi : 08h30 - 19h00',
    saturday: 'Samedi : 09h00 - 13h00 (sur rendez-vous)',
    sunday: 'Fermé (Astreinte dépannage critique uniquement)',
    emergencies: 'Disponibilité 24/7 pour serveurs & pertes de données critiques',
  },
  services: [
    {
      id: 'srv_diag',
      name: 'Diagnostic Complet Matériel & Logiciel',
      category: 'depannage',
      priceEstimate: 'Gratuit si réparation acceptée (ou 29 € TTC)',
      turnaroundTime: '24h maximum',
      description: 'Test approfondi composants (RAM, disque SSD, carte mère, température CPU).',
    },
    {
      id: 'srv_reinstall',
      name: 'Réinstallation Système Propre (Windows / macOS / Linux)',
      category: 'depannage',
      priceEstimate: '69 € à 89 € TTC',
      turnaroundTime: '24h à 48h',
      description: 'Formatage propre, réinstallation officielle, mise à jour pilotes et suite logicielle essentielle.',
    },
    {
      id: 'srv_recovery',
      name: 'Récupération de Données (Disque dur, SSD, Clé USB)',
      category: 'donnees',
      priceEstimate: 'À partir de 79 € (Devis selon panne logique ou mécanique)',
      turnaroundTime: '48h à 72h',
      description: 'Sauvetage de fichiers supprimés, disques non reconnus, partition corrompue.',
    },
    {
      id: 'srv_clean_virus',
      name: 'Désinfection Virus, Malwares & Optimisation Lenteur',
      category: 'depannage',
      priceEstimate: '59 € TTC',
      turnaroundTime: 'Même jour ou 24h',
      description: 'Nettoyage approfondi, suppression logiciels espions, accélération du démarrage.',
    },
    {
      id: 'srv_ssd_upgrade',
      name: 'Remplacement Disque par SSD Haute Vitesse + Clonage',
      category: 'materiel',
      priceEstimate: '89 € à 149 € TTC (disque SSD inclus)',
      turnaroundTime: '24h',
      description: 'Multiplie par 5 à 10 la rapidité de tout ancien PC portable ou tour.',
    },
    {
      id: 'srv_reseau_wifi',
      name: 'Configuration Réseau, Box, Wi-Fi Mesh & Stockage Sécurisé',
      category: 'reseau',
      priceEstimate: '60 € / heure sur site ou forfait',
      turnaroundTime: 'Sur rendez-vous',
      description: 'Installation baie de brassage, routeurs, bornes Wi-Fi et sécurisation des sauvegardes.',
    },
  ],
  defaultTone: 'professionnel_courtois',
  customAiGuidelines:
    'Toujours accueillir le client avec bienveillance. Rassurer sur la sécurité et la confidentialité de ses données personnelles. Proposer systématiquement un premier diagnostic rapide avant tout engagement financier. Donner des réponses claires, concises et sans jargon technique intimidant.',
  interventionSLA: 'Prise en charge sous 24h ouvrées. Traitement prioritaire pour professionnels.',
  paymentMethods: ['Carte Bancaire', 'Virement', 'Espèces', 'Paiement sans contact', 'Facture avec TVA pour pros'],
};

const STORAGE_KEY = 'cockpit_laptek_knowledge_base';

export function getEnterpriseKnowledge(): EnterpriseKnowledge {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (!saved) return DEFAULT_ENTERPRISE_KNOWLEDGE;
    const parsed = JSON.parse(saved);
    return { ...DEFAULT_ENTERPRISE_KNOWLEDGE, ...parsed };
  } catch (e) {
    console.warn('Erreur lecture EnterpriseKnowledge:', e);
    return DEFAULT_ENTERPRISE_KNOWLEDGE;
  }
}

export function saveEnterpriseKnowledge(data: EnterpriseKnowledge): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    window.dispatchEvent(new CustomEvent('laptek_knowledge_updated', { detail: data }));
  } catch (e) {
    console.error('Erreur sauvegarde EnterpriseKnowledge:', e);
  }
}

/**
 * Génère un prompt système unifié et contextualisé pour tout agent ou canal
 */
export function generateEnterpriseSystemPrompt(
  channel: 'chat' | 'email' | 'intervention' = 'chat'
): string {
  const k = getEnterpriseKnowledge();
  const servicesList = k.services
    .map((s) => `- ${s.name} : ${s.priceEstimate} (Délai : ${s.turnaroundTime})`)
    .join('\n');

  let channelAdvice = '';
  if (channel === 'email') {
    channelAdvice =
      'Format Email : Salutations soignées, paragraphe structuré, formule de politesse professionnelle et signature LAPTEK.';
  } else if (channel === 'intervention') {
    channelAdvice =
      'Format Fiche Technique : Synthèse d\'intervention claire avec problème constaté, matériel concerné, actions préconisées et coût prévisionnel.';
  } else {
    channelAdvice =
      'Format Conseiller Cockpit : Assiste l\'opérateur en proposant les meilleures solutions techniques et commerciales de LAPTEK.';
  }

  return `Tu es l'assistant IA officiel de l'entreprise "${k.companyName}" (${k.brandTagline}).

INFORMATIONS DE L'ENTREPRISE :
- Horaires : ${k.businessHours.weekdays} | ${k.businessHours.saturday}
- Contact : Téléphone ${k.phone} | Email ${k.email}
- Adresse / Zone : ${k.address}
- Engagement SLA : ${k.interventionSLA}
- Moyens de paiement acceptés : ${k.paymentMethods.join(', ')}

SERVICES & TARIFS DE RÉFÉRENCE :
${servicesList}

CONSIGNES DE COMMUNICATION :
${k.customAiGuidelines}
${channelAdvice}

RÈGLE D'OR : Ne jamais inventer des tarifs hors grille sans préciser "sur devis préalable". Ne jamais promettre une récupération à 100% de données avant diagnostic en atelier. Reste toujours rassurant, expert et transparent.`;
}

export interface DetectedMessageIntent {
  category: 'appointment' | 'pricing' | 'emergency' | 'repair' | 'general';
  urgencyLevel: 'low' | 'medium' | 'high' | 'critical';
  suggestedAction: string;
  extractedEquipment?: string;
  extractedDateHint?: string;
  confidence: number;
}

/**
 * Analyse rapide et heuristique du message entrant client pour déclencher les bonnes actions en 1 clic
 */
export function detectMessageIntent(messageText: string): DetectedMessageIntent {
  const lower = messageText.toLowerCase();

  // Détection de panique ou urgence critique
  const isCritical =
    lower.includes('urgent') ||
    lower.includes('panne totale') ||
    lower.includes('ne s\'allume plus') ||
    lower.includes('disque dur mort') ||
    lower.includes('perdu mes fichiers') ||
    lower.includes('ransomware') ||
    lower.includes('bloqué') ||
    lower.includes('comptabilité');

  // Détection de rendez-vous ou disponibilité
  const isAppointment =
    lower.includes('rendez-vous') ||
    lower.includes('rdv') ||
    lower.includes('dispo') ||
    lower.includes('disponible') ||
    lower.includes('demain') ||
    lower.includes('passer') ||
    lower.includes('horaire') ||
    lower.includes('atelier') ||
    lower.includes('matin') ||
    lower.includes('après-midi');

  // Détection de tarif ou devis
  const isPricing =
    lower.includes('tarif') ||
    lower.includes('prix') ||
    lower.includes('combien') ||
    lower.includes('devis') ||
    lower.includes('coûte') ||
    lower.includes('facture');

  // Détection d'équipement
  let extractedEquipment: string | undefined;
  if (lower.includes('macbook') || lower.includes('imac') || lower.includes('apple')) extractedEquipment = 'Apple Mac';
  else if (lower.includes('pc portable') || lower.includes('laptop')) extractedEquipment = 'PC Portable';
  else if (lower.includes('tour') || lower.includes('pc fixe')) extractedEquipment = 'PC Fixe Tour';
  else if (lower.includes('disque dur') || lower.includes('ssd') || lower.includes('clé usb')) extractedEquipment = 'Support de Stockage';
  else if (lower.includes('imprimante')) extractedEquipment = 'Imprimante / Périphérique';
  else if (lower.includes('wifi') || lower.includes('box') || lower.includes('fibre')) extractedEquipment = 'Réseau / Wi-Fi';

  // Détection d'indice de date
  let extractedDateHint: string | undefined;
  if (lower.includes('aujourd\'hui')) extractedDateHint = 'Aujourd\'hui';
  else if (lower.includes('demain')) extractedDateHint = 'Demain';
  else if (lower.includes('lundi')) extractedDateHint = 'Lundi';
  else if (lower.includes('mardi')) extractedDateHint = 'Mardi';
  else if (lower.includes('mercredi')) extractedDateHint = 'Mercredi';
  else if (lower.includes('jeudi')) extractedDateHint = 'Jeudi';
  else if (lower.includes('vendredi')) extractedDateHint = 'Vendredi';
  else if (lower.includes('samedi')) extractedDateHint = 'Samedi';

  if (isCritical) {
    return {
      category: 'emergency',
      urgencyLevel: 'critical',
      suggestedAction: 'Priorité Urgence : Proposer prise en charge atelier immédiate ou appel direct.',
      extractedEquipment,
      extractedDateHint: extractedDateHint || 'Dès que possible',
      confidence: 0.95,
    };
  }

  if (isAppointment) {
    return {
      category: 'appointment',
      urgencyLevel: 'medium',
      suggestedAction: 'Créer un rendez-vous / créneau dans l\'agenda et confirmer au client.',
      extractedEquipment,
      extractedDateHint,
      confidence: 0.9,
    };
  }

  if (isPricing) {
    return {
      category: 'pricing',
      urgencyLevel: 'low',
      suggestedAction: 'Transmettre la grille tarifaire LAPTEK et proposer le diagnostic gratuit en atelier.',
      extractedEquipment,
      confidence: 0.88,
    };
  }

  if (extractedEquipment) {
    return {
      category: 'repair',
      urgencyLevel: 'medium',
      suggestedAction: 'Générer une fiche d\'intervention dépannage pré-remplie.',
      extractedEquipment,
      confidence: 0.85,
    };
  }

  return {
    category: 'general',
    urgencyLevel: 'low',
    suggestedAction: 'Répondre avec courtoisie en s\'appuyant sur la base de connaissances.',
    confidence: 0.7,
  };
}

/**
 * Crée le texte Markdown structuré d'une Fiche d'Intervention LAPTEK prête pour le Bloc-Notes
 */
export function buildInterventionNote(params: {
  clientName: string;
  clientPhone?: string;
  issueDescription: string;
  equipment?: string;
  dateStr?: string;
}): { title: string; content: string } {
  const k = getEnterpriseKnowledge();
  const dateFormatted = new Date().toLocaleString('fr-FR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  const title = `Fiche Intervention LAPTEK - ${params.clientName || 'Client'} (${params.equipment || 'Matériel'})`;

  const content = `# 🛠️ FICHE D'INTERVENTION & DÉPANNAGE
**Entreprise :** ${k.companyName}
**Date d'ouverture :** ${dateFormatted}
**Statut :** 🟡 En attente de diagnostic / prise en charge

---

### 👤 Coordonnées Client
- **Nom / Raison Sociale :** ${params.clientName || 'Non spécifié'}
- **Téléphone / Contact :** ${params.clientPhone || 'Non renseigné'}
- **Créneau souhaité :** ${params.dateStr || 'Dès que possible'}

### 💻 Matériel Concerné
- **Type d'équipement :** ${params.equipment || 'PC / Périphérique à préciser'}
- **Description de la panne :**
> "${params.issueDescription}"

---

### 🔍 Diagnostic & Actions Préconisées
- [ ] Diagnostic matériel (Alimentation, Disque, Mémoire vive)
- [ ] Sauvegarde de sécurité préventive des données
- [ ] Devis communiqué au client pour accord avant travaux
- [ ] Réparation / Remplacement composant
- [ ] Validation finale & Restitution au client

---
*Généré automatiquement par le Cockpit Multi-IA & LAPTEK Knowledge Hub.*
`;

  return { title, content };
}
