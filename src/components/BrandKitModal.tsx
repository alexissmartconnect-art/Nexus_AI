import React, { useState, useEffect } from 'react';
import { auth, saveUserDataToCloud, loadUserDataFromCloud } from '../lib/firebase';
import { Palette, X, Upload, Check, RefreshCw } from 'lucide-react';
import { BrandKit, DEFAULT_BRAND_KIT, getStoredBrandKit, saveStoredBrandKit } from '../lib/brandKit';

interface BrandKitModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave?: (kit: BrandKit) => void;
}

export const BrandKitModal: React.FC<BrandKitModalProps> = ({ isOpen, onClose, onSave }) => {
  const [kit, setKit] = useState<BrandKit>(DEFAULT_BRAND_KIT);
  const [hasLoadedCloud, setHasLoadedCloud] = useState(false);
  const [savedSuccess, setSavedSuccess] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setKit(getStoredBrandKit());
    }
  }, [isOpen]);




  useEffect(() => {
    const loadCloud = async () => {
      if (auth.currentUser) {
        try {
          const cloudData = await loadUserDataFromCloud(auth.currentUser.uid);
          if (cloudData && cloudData.brandKit) {
            setKit(cloudData.brandKit);
          }
        } catch (error) {}
      }
      setHasLoadedCloud(true);
    };
    loadCloud();
  }, []);

  if (!isOpen) return null;
  
  const handleSave = () => {
    saveStoredBrandKit(kit);
    if (hasLoadedCloud && auth.currentUser) {
      saveUserDataToCloud(auth.currentUser.uid, { brandKit: kit }).catch(() => {});
    }
    if (onSave) onSave(kit);
    setSavedSuccess(true);
    setTimeout(() => {
      setSavedSuccess(false);
      onClose();
    }, 1200);
  };

  const handleReset = () => {
    setKit(DEFAULT_BRAND_KIT);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm animate-fade-in">
      <div className="relative w-full max-w-lg rounded-2xl border border-white/10 bg-[#12131e] p-6 shadow-2xl text-white space-y-5">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 pb-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-purple-500/20 text-purple-400 border border-purple-500/30">
              <Palette className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-lg font-bold">Brand Kit Enterprise</h3>
              <p className="text-xs text-zinc-400">
                Personnalisez la charte graphique de vos PDF, Slides & Exports
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-zinc-400 hover:bg-white/10 hover:text-white transition-all"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Form Body */}
        <div className="space-y-4 text-sm">
          {/* Brand Name */}
          <div>
            <label className="block text-xs font-semibold text-zinc-300 mb-1">
              Nom de la Marque / Entreprise
            </label>
            <input
              type="text"
              value={kit.brandName}
              onChange={(e) => setKit({ ...kit, brandName: e.target.value })}
              placeholder="Ex: Acme Corp Labs"
              className="w-full rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-white placeholder-zinc-500 focus:border-purple-500 focus:outline-none"
            />
          </div>

          {/* Logo URL */}
          <div>
            <label className="block text-xs font-semibold text-zinc-300 mb-1">
              URL du Logo (PNG / SVG sur fond transparent)
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={kit.logoUrl || ''}
                onChange={(e) => setKit({ ...kit, logoUrl: e.target.value })}
                placeholder="https://mon-entreprise.com/logo.png"
                className="w-full rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-xs text-white placeholder-zinc-500 focus:border-purple-500 focus:outline-none"
              />
            </div>
          </div>

          {/* Colors Selection */}
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-zinc-300 mb-1">
                Couleur Primaire
              </label>
              <div className="flex items-center gap-2 rounded-xl border border-white/10 bg-black/40 p-1.5">
                <input
                  type="color"
                  value={kit.primaryColor}
                  onChange={(e) => setKit({ ...kit, primaryColor: e.target.value })}
                  className="h-7 w-7 rounded-lg border-0 bg-transparent cursor-pointer"
                />
                <span className="font-mono text-xs text-zinc-300">{kit.primaryColor}</span>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-zinc-300 mb-1">
                Couleur Secondaire
              </label>
              <div className="flex items-center gap-2 rounded-xl border border-white/10 bg-black/40 p-1.5">
                <input
                  type="color"
                  value={kit.secondaryColor}
                  onChange={(e) => setKit({ ...kit, secondaryColor: e.target.value })}
                  className="h-7 w-7 rounded-lg border-0 bg-transparent cursor-pointer"
                />
                <span className="font-mono text-xs text-zinc-300">{kit.secondaryColor}</span>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-zinc-300 mb-1">
                Couleur d’Accent
              </label>
              <div className="flex items-center gap-2 rounded-xl border border-white/10 bg-black/40 p-1.5">
                <input
                  type="color"
                  value={kit.accentColor}
                  onChange={(e) => setKit({ ...kit, accentColor: e.target.value })}
                  className="h-7 w-7 rounded-lg border-0 bg-transparent cursor-pointer"
                />
                <span className="font-mono text-xs text-zinc-300">{kit.accentColor}</span>
              </div>
            </div>
          </div>

          {/* Typography */}
          <div>
            <label className="block text-xs font-semibold text-zinc-300 mb-1">
              Typographie Principale
            </label>
            <select
              value={kit.fontFamily}
              onChange={(e) => setKit({ ...kit, fontFamily: e.target.value })}
              className="w-full rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-xs text-white focus:border-purple-500 focus:outline-none"
            >
              <option value="Plus Jakarta Sans">Plus Jakarta Sans (Moderne & Clean)</option>
              <option value="Inter">Inter (SaaS & Tech Standard)</option>
              <option value="Playfair Display">Playfair Display (Luxe & Éditorial)</option>
              <option value="Space Grotesk">Space Grotesk (Futuriste & Cyber)</option>
              <option value="Roboto">Roboto (Google Standard)</option>
            </select>
          </div>

          {/* Visual Preview Badge */}
          <div className="rounded-xl border border-white/10 bg-black/20 p-4 space-y-2">
            <span className="text-[10px] font-bold tracking-wider uppercase text-zinc-400">
              Aperçu en temps réel
            </span>
            <div
              className="flex items-center justify-between rounded-lg p-3 text-white font-semibold text-xs"
              style={{ backgroundColor: kit.primaryColor }}
            >
              <span>{kit.brandName || 'Nom de la Marque'}</span>
              <span
                className="rounded px-2 py-0.5 text-[10px]"
                style={{ backgroundColor: kit.accentColor, color: '#000' }}
              >
                ACCENT
              </span>
            </div>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="flex items-center justify-between border-t border-white/10 pt-4">
          <button
            onClick={handleReset}
            className="flex items-center gap-1.5 rounded-xl border border-white/10 px-3 py-2 text-xs text-zinc-400 hover:bg-white/5 hover:text-white transition-all"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>Réinitialiser</span>
          </button>

          <div className="flex gap-2">
            <button
              onClick={onClose}
              className="rounded-xl px-4 py-2 text-xs font-semibold text-zinc-400 hover:bg-white/10 hover:text-white transition-all"
            >
              Annuler
            </button>
            <button
              onClick={handleSave}
              className="flex items-center gap-2 rounded-xl bg-purple-600 px-5 py-2 text-xs font-bold text-white hover:bg-purple-500 transition-all shadow-lg shadow-purple-600/30"
            >
              {savedSuccess ? (
                <>
                  <Check className="h-4 w-4" />
                  <span>Enregistré !</span>
                </>
              ) : (
                <span>Enregistrer la Charte</span>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
