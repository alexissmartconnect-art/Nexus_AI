import React, { useState } from 'react';
import {
  FileText,
  Download,
  Plus,
  Trash2,
  DollarSign,
  Building2,
  User,
  Mail,
  ShieldCheck,
  CheckCircle2,
  Copy,
  Receipt,
} from 'lucide-react';
import {
  CommercialQuoteData,
  CommercialQuoteItem,
  generateCommercialQuotePDF,
} from '../lib/commercialQuotePdf';

interface QuoteInvoiceGeneratorProps {
  onNotify?: (msg: string) => void;
}

export const QuoteInvoiceGenerator: React.FC<QuoteInvoiceGeneratorProps> = () => {
  const [docType, setDocType] = useState<'quote' | 'invoice'>('quote');
  const [quoteNumber, setQuoteNumber] = useState<string>(() => {
    const d = new Date();
    return `LS-${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}-${Math.floor(100 + Math.random() * 900)}`;
  });
  const [date, setDate] = useState<string>(new Date().toISOString().split('T')[0]);
  const [validityDays, setValidityDays] = useState<number>(30);
  const [currency, setCurrency] = useState<string>('EUR');
  const [taxRate, setTaxRate] = useState<number>(20);

  // Prestataire
  const [providerName, setProviderName] = useState('Laptek Studio Solutions');
  const [providerSiret, setProviderSiret] = useState('892 411 902 00014 (Exemple)');
  const [providerContact, setProviderContact] = useState('contact@laptek-studio.com');

  // Client
  const [clientCompany, setClientCompany] = useState('Startup / Entreprise Partenaire');
  const [clientName, setClientName] = useState('M. / Mme le Directeur');
  const [clientEmail, setClientEmail] = useState('direction@client.com');

  // Prestations
  const [items, setItems] = useState<CommercialQuoteItem[]>([
    {
      id: 'item-1',
      description: 'Conception & Déploiement Usine Web React 19 + Tailwind CSS (Architecture 5 Piliers, Dark Mode, SEO & Performance)',
      category: 'web_react',
      unitPrice: 1850,
      quantity: 1,
    },
    {
      id: 'item-2',
      description: 'Intégration Agent Autonome Smith & Dispatch Sandbox (Workspaces API & Messagerie automatisés)',
      category: 'ai_agent',
      unitPrice: 950,
      quantity: 1,
    },
    {
      id: 'item-3',
      description: 'Pack Média Haute Définition : Composition Sonore Suno v3.5 & B-Rolls Cinématiques LTX Video 4K',
      category: 'audio_suno',
      unitPrice: 450,
      quantity: 1,
    },
  ]);

  const [notes, setNotes] = useState(
    'Inclus : Déploiement certifié sans faille OWASP, transfert complet de propriété intellectuelle, code TypeScript pur et documentation technique.'
  );

  const [copied, setCopied] = useState(false);

  // Calculations
  const subtotal = items.reduce((acc, it) => acc + (it.unitPrice || 0) * (it.quantity || 0), 0);
  const taxAmount = (subtotal * (taxRate || 0)) / 100;
  const totalTTC = subtotal + taxAmount;

  const handleAddItem = () => {
    const newItem: CommercialQuoteItem = {
      id: `item-${Date.now()}`,
      description: 'Prestation digitale d’ingénierie sur-mesure ou maintenance IA',
      category: 'custom',
      unitPrice: 350,
      quantity: 1,
    };
    setItems([...items, newItem]);
  };

  const handleRemoveItem = (id: string) => {
    if (items.length <= 1) return;
    setItems(items.filter((it) => it.id !== id));
  };

  const handleUpdateItem = (id: string, field: keyof CommercialQuoteItem, val: any) => {
    setItems(
      items.map((it) => {
        if (it.id === id) {
          return { ...it, [field]: val };
        }
        return it;
      })
    );
  };

  const handleExportPDF = () => {
    const quoteData: CommercialQuoteData = {
      quoteNumber,
      clientName,
      clientCompany,
      clientEmail,
      providerName,
      providerSiretOrTax: providerSiret,
      providerContact,
      date,
      validityDays,
      currency,
      items,
      taxRate,
      notes,
      terms: 'Paiement à réception ou échelonné 50% commande / 50% livraison • Pénalités de retard légales applicables.',
      isInvoice: docType === 'invoice',
    };
    generateCommercialQuotePDF(quoteData);
  };

  const handleCopySummary = () => {
    const text = `📄 ${docType === 'invoice' ? 'Facture' : 'Devis'} ${quoteNumber}\n` +
      `Client : ${clientCompany} (${clientName})\n` +
      `Total HT : ${subtotal.toFixed(2)} ${currency}\n` +
      `TVA (${taxRate}%) : ${taxAmount.toFixed(2)} ${currency}\n` +
      `Total TTC : ${totalTTC.toFixed(2)} ${currency}\n\n` +
      `Détails :\n` +
      items.map((it) => `- ${it.description} : ${it.quantity} x ${it.unitPrice} ${currency} = ${(it.quantity * it.unitPrice).toFixed(2)} ${currency}`).join('\n');

    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="space-y-6">
      {/* Top Banner / Mode Toggle */}
      <div className="rounded-2xl border border-amber-500/30 bg-gradient-to-r from-amber-500/10 via-orange-500/5 to-transparent p-4 sm:p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-amber-500/20 text-amber-300 border border-amber-500/40">
            {docType === 'invoice' ? <Receipt className="h-6 w-6" /> : <FileText className="h-6 w-6" />}
          </div>
          <div>
            <h3 className="text-base font-bold text-white font-['Plus_Jakarta_Sans'] flex items-center gap-2">
              <span>{docType === 'invoice' ? 'Facture Professionnelle PDF' : 'Générateur de Devis Clients'}</span>
              <span className="rounded-full bg-amber-500/20 text-amber-300 px-2 py-0.5 text-[10px] font-bold uppercase">
                Machine à Cash
              </span>
            </h3>
            <p className="text-xs text-zinc-400 mt-0.5">
              Valorisez et vendez vos créations (sites React 19, agents IA, clips vidéo) avec des livrables contractuels certifiés.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 bg-black/40 p-1 rounded-xl border border-white/10">
          <button
            type="button"
            onClick={() => setDocType('quote')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
              docType === 'quote'
                ? 'bg-amber-500 text-black shadow-md'
                : 'text-zinc-400 hover:text-white'
            }`}
          >
            Devis Commercial
          </button>
          <button
            type="button"
            onClick={() => setDocType('invoice')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
              docType === 'invoice'
                ? 'bg-amber-500 text-black shadow-md'
                : 'text-zinc-400 hover:text-white'
            }`}
          >
            Facture Client
          </button>
        </div>
      </div>

      {/* Main Grid Configuration */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left Column: Metadata & Parties */}
        <div className="lg:col-span-4 space-y-4">
          {/* Doc Metadata */}
          <div className="rounded-2xl border border-white/10 bg-[#0f111c]/90 p-4 space-y-3">
            <h4 className="text-xs font-bold uppercase tracking-wider text-zinc-400 flex items-center gap-1.5">
              <ShieldCheck className="h-3.5 w-3.5 text-amber-400" />
              Référence du Document
            </h4>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-[10px] text-zinc-400 uppercase font-semibold">Numéro</label>
                <input
                  type="text"
                  value={quoteNumber}
                  onChange={(e) => setQuoteNumber(e.target.value)}
                  className="w-full mt-1 rounded-lg border border-white/15 bg-black/40 px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-amber-500/50"
                />
              </div>
              <div>
                <label className="text-[10px] text-zinc-400 uppercase font-semibold">Date</label>
                <input
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="w-full mt-1 rounded-lg border border-white/15 bg-black/40 px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-amber-500/50"
                />
              </div>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="text-[10px] text-zinc-400 uppercase font-semibold">Validité (j)</label>
                <input
                  type="number"
                  value={validityDays}
                  onChange={(e) => setValidityDays(Number(e.target.value) || 30)}
                  className="w-full mt-1 rounded-lg border border-white/15 bg-black/40 px-2.5 py-1.5 text-xs text-white focus:outline-none"
                />
              </div>
              <div>
                <label className="text-[10px] text-zinc-400 uppercase font-semibold">Devise</label>
                <select
                  value={currency}
                  onChange={(e) => setCurrency(e.target.value)}
                  className="w-full mt-1 rounded-lg border border-white/15 bg-black/40 px-2 py-1.5 text-xs text-white focus:outline-none"
                >
                  <option value="EUR">EUR (€)</option>
                  <option value="USD">USD ($)</option>
                  <option value="CHF">CHF</option>
                  <option value="CAD">CAD ($)</option>
                </select>
              </div>
              <div>
                <label className="text-[10px] text-zinc-400 uppercase font-semibold">TVA (%)</label>
                <input
                  type="number"
                  value={taxRate}
                  onChange={(e) => setTaxRate(Number(e.target.value) || 0)}
                  className="w-full mt-1 rounded-lg border border-white/15 bg-black/40 px-2.5 py-1.5 text-xs text-white focus:outline-none"
                />
              </div>
            </div>
          </div>

          {/* Prestataire */}
          <div className="rounded-2xl border border-white/10 bg-[#0f111c]/90 p-4 space-y-2.5">
            <h4 className="text-xs font-bold uppercase tracking-wider text-zinc-400 flex items-center gap-1.5">
              <Building2 className="h-3.5 w-3.5 text-cyan-400" />
              Vos Coordonnées (Émetteur)
            </h4>
            <div>
              <label className="text-[10px] text-zinc-400 uppercase font-semibold">Raison Sociale</label>
              <input
                type="text"
                value={providerName}
                onChange={(e) => setProviderName(e.target.value)}
                className="w-full mt-1 rounded-lg border border-white/15 bg-black/40 px-2.5 py-1.5 text-xs text-white focus:outline-none"
              />
            </div>
            <div>
              <label className="text-[10px] text-zinc-400 uppercase font-semibold">SIRET / Numéro Fiscal</label>
              <input
                type="text"
                value={providerSiret}
                onChange={(e) => setProviderSiret(e.target.value)}
                className="w-full mt-1 rounded-lg border border-white/15 bg-black/40 px-2.5 py-1.5 text-xs text-white focus:outline-none"
              />
            </div>
            <div>
              <label className="text-[10px] text-zinc-400 uppercase font-semibold">Contact / Email</label>
              <input
                type="text"
                value={providerContact}
                onChange={(e) => setProviderContact(e.target.value)}
                className="w-full mt-1 rounded-lg border border-white/15 bg-black/40 px-2.5 py-1.5 text-xs text-white focus:outline-none"
              />
            </div>
          </div>

          {/* Client */}
          <div className="rounded-2xl border border-white/10 bg-[#0f111c]/90 p-4 space-y-2.5">
            <h4 className="text-xs font-bold uppercase tracking-wider text-zinc-400 flex items-center gap-1.5">
              <User className="h-3.5 w-3.5 text-emerald-400" />
              Coordonnées du Client
            </h4>
            <div>
              <label className="text-[10px] text-zinc-400 uppercase font-semibold">Société / Entité Client</label>
              <input
                type="text"
                value={clientCompany}
                onChange={(e) => setClientCompany(e.target.value)}
                className="w-full mt-1 rounded-lg border border-white/15 bg-black/40 px-2.5 py-1.5 text-xs text-white focus:outline-none"
              />
            </div>
            <div>
              <label className="text-[10px] text-zinc-400 uppercase font-semibold">Nom du Contact</label>
              <input
                type="text"
                value={clientName}
                onChange={(e) => setClientName(e.target.value)}
                className="w-full mt-1 rounded-lg border border-white/15 bg-black/40 px-2.5 py-1.5 text-xs text-white focus:outline-none"
              />
            </div>
            <div>
              <label className="text-[10px] text-zinc-400 uppercase font-semibold">Email Client</label>
              <input
                type="text"
                value={clientEmail}
                onChange={(e) => setClientEmail(e.target.value)}
                className="w-full mt-1 rounded-lg border border-white/15 bg-black/40 px-2.5 py-1.5 text-xs text-white focus:outline-none"
              />
            </div>
          </div>
        </div>

        {/* Right Column: Prestations Table & Totals & Action */}
        <div className="lg:col-span-8 space-y-4">
          <div className="rounded-2xl border border-white/10 bg-[#0f111c]/90 p-4 sm:p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <h4 className="text-xs font-bold uppercase tracking-wider text-zinc-300">
                Livrables & Prestations ({items.length})
              </h4>
              <button
                type="button"
                onClick={handleAddItem}
                className="flex items-center gap-1.5 rounded-lg border border-amber-500/40 bg-amber-500/10 px-2.5 py-1 text-xs font-semibold text-amber-300 hover:bg-amber-500/20 transition-all cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Ajouter une ligne</span>
              </button>
            </div>

            {/* Items List */}
            <div className="space-y-3">
              {items.map((it, idx) => (
                <div
                  key={it.id}
                  className="rounded-xl border border-white/10 bg-black/30 p-3 flex flex-col sm:flex-row items-start sm:items-center gap-3 transition-all hover:border-white/20"
                >
                  <span className="h-6 w-6 flex items-center justify-center rounded-full bg-white/10 text-[10px] font-bold text-zinc-300 shrink-0">
                    {idx + 1}
                  </span>

                  <div className="flex-1 w-full">
                    <input
                      type="text"
                      value={it.description}
                      onChange={(e) => handleUpdateItem(it.id, 'description', e.target.value)}
                      placeholder="Description de la prestation..."
                      className="w-full rounded-lg border border-white/10 bg-transparent px-2.5 py-1 text-xs text-white focus:outline-none focus:border-amber-500/40"
                    />
                  </div>

                  <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
                    <div className="w-16">
                      <input
                        type="number"
                        min="1"
                        value={it.quantity}
                        onChange={(e) => handleUpdateItem(it.id, 'quantity', Math.max(1, Number(e.target.value) || 1))}
                        className="w-full rounded-lg border border-white/10 bg-black/40 px-2 py-1 text-xs text-center text-white focus:outline-none"
                        title="Quantité"
                      />
                    </div>

                    <div className="w-24">
                      <input
                        type="number"
                        step="10"
                        value={it.unitPrice}
                        onChange={(e) => handleUpdateItem(it.id, 'unitPrice', Number(e.target.value) || 0)}
                        className="w-full rounded-lg border border-white/10 bg-black/40 px-2 py-1 text-xs text-right font-mono text-white focus:outline-none"
                        title="Prix Unitaire HT"
                      />
                    </div>

                    <span className="w-20 text-right font-mono text-xs font-bold text-amber-300 shrink-0">
                      {((it.unitPrice || 0) * (it.quantity || 0)).toFixed(2)} {currency}
                    </span>

                    <button
                      type="button"
                      onClick={() => handleRemoveItem(it.id)}
                      disabled={items.length <= 1}
                      className="p-1 rounded-lg text-zinc-500 hover:text-red-400 hover:bg-red-500/10 disabled:opacity-30 transition-colors cursor-pointer"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            {/* Notes & Guarantees */}
            <div>
              <label className="text-[10px] text-zinc-400 uppercase font-semibold">Conditions & Engagements de Garantie</label>
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="w-full mt-1 rounded-xl border border-white/15 bg-black/40 p-2 text-xs text-zinc-300 focus:outline-none"
              />
            </div>

            {/* Financial Summary Breakdown */}
            <div className="rounded-xl border border-white/10 bg-gradient-to-b from-white/[0.04] to-transparent p-4 flex flex-col sm:flex-row items-center justify-between gap-4">
              <div className="space-y-1 text-left w-full sm:w-auto">
                <div className="text-xs text-zinc-400 flex items-center gap-2">
                  <span>Sous-total Hors Taxes :</span>
                  <strong className="font-mono text-white">{subtotal.toFixed(2)} {currency}</strong>
                </div>
                <div className="text-xs text-zinc-400 flex items-center gap-2">
                  <span>TVA estimée ({taxRate}%) :</span>
                  <strong className="font-mono text-white">{taxAmount.toFixed(2)} {currency}</strong>
                </div>
                <div className="text-sm font-bold text-white flex items-center gap-2 pt-1 border-t border-white/10">
                  <span>Montant Total Net à Facturer :</span>
                  <strong className="font-mono text-xl text-amber-400">{totalTTC.toFixed(2)} {currency}</strong>
                </div>
              </div>

              {/* Action Buttons */}
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 w-full sm:w-auto">
                <button
                  type="button"
                  onClick={handleCopySummary}
                  className="flex items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-4 py-2.5 text-xs font-semibold text-zinc-300 hover:bg-white/10 transition-colors cursor-pointer"
                >
                  {copied ? <CheckCircle2 className="h-4 w-4 text-emerald-400" /> : <Copy className="h-4 w-4" />}
                  <span>{copied ? 'Copié !' : 'Copier texte'}</span>
                </button>

                <button
                  type="button"
                  onClick={handleExportPDF}
                  className="flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-amber-500 via-orange-500 to-amber-600 px-5 py-2.5 text-xs font-bold text-black shadow-lg shadow-amber-500/20 hover:opacity-95 active:scale-95 transition-all cursor-pointer"
                >
                  <Download className="h-4 w-4" />
                  <span>Générer le PDF Officiel</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
