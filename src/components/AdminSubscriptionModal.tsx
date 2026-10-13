import React, { useState, useEffect } from 'react';
import {
  Users,
  ShieldCheck,
  Search,
  CheckCircle2,
  XCircle,
  Clock,
  Calendar,
  AlertTriangle,
  RefreshCw,
  Edit2,
  Lock,
  Unlock,
  PlusCircle,
  FileText,
  UserCheck,
  UserX,
  X,
  Save,
  Mail,
} from 'lucide-react';
import { UserSubscriptionData, SubscriptionStatus, ADMIN_EMAILS, isUserAdmin } from '../types/subscription';
import { getAllUsersForAdmin, updateUserSubscriptionByAdmin } from '../lib/firebase';

interface AdminSubscriptionModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentUserEmail?: string | null;
}

export const AdminSubscriptionModal: React.FC<AdminSubscriptionModalProps> = ({
  isOpen,
  onClose,
  currentUserEmail,
}) => {
  const [users, setUsers] = useState<UserSubscriptionData[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedFilter, setSelectedFilter] = useState<'all' | 'active' | 'pending' | 'expired' | 'blocked'>('all');
  const [editingUser, setEditingUser] = useState<UserSubscriptionData | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const fetchUsers = async () => {
    setIsLoading(true);
    setMessage(null);
    try {
      const list = await getAllUsersForAdmin();
      setUsers(list);
    } catch (err: any) {
      setMessage({ type: 'error', text: 'Impossible de charger la liste des utilisateurs.' });
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      fetchUsers();
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handleQuickStatusChange = async (targetUser: UserSubscriptionData, newStatus: SubscriptionStatus) => {
    try {
      const now = new Date();
      let validUntil = targetUser.validUntil;

      // If activating or renewing, set validUntil to +30 days by default
      if (newStatus === 'active') {
        const d = new Date();
        d.setDate(d.getDate() + 30);
        validUntil = d.toISOString();
      }

      await updateUserSubscriptionByAdmin(targetUser.userId, {
        status: newStatus,
        validUntil: newStatus === 'active' ? validUntil : targetUser.validUntil,
      });

      setUsers((prev) =>
        prev.map((u) =>
          u.userId === targetUser.userId
            ? { ...u, status: newStatus, validUntil: newStatus === 'active' ? validUntil : u.validUntil }
            : u
        )
      );

      setMessage({
        type: 'success',
        text: `Statut de ${targetUser.email} mis à jour : ${newStatus.toUpperCase()}`,
      });
    } catch (err: any) {
      setMessage({ type: 'error', text: 'Erreur lors de la mise à jour du statut.' });
    }
  };

  const handleExtendDays = async (targetUser: UserSubscriptionData, daysToAdd: number) => {
    try {
      const currentEnd = targetUser.validUntil ? new Date(targetUser.validUntil) : new Date();
      const baseDate = currentEnd.getTime() > Date.now() ? currentEnd : new Date();
      baseDate.setDate(baseDate.getDate() + daysToAdd);

      const newValidUntil = baseDate.toISOString();

      await updateUserSubscriptionByAdmin(targetUser.userId, {
        status: 'active',
        validUntil: newValidUntil,
      });

      setUsers((prev) =>
        prev.map((u) =>
          u.userId === targetUser.userId
            ? { ...u, status: 'active', validUntil: newValidUntil }
            : u
        )
      );

      setMessage({
        type: 'success',
        text: `+${daysToAdd} jours ajoutés à ${targetUser.email} (Valide jusqu'au ${new Date(newValidUntil).toLocaleDateString('fr-FR')})`,
      });
    } catch (err: any) {
      setMessage({ type: 'error', text: "Erreur lors de l'extension de validité." });
    }
  };

  const handleSaveModalUser = async () => {
    if (!editingUser) return;
    setIsSaving(true);
    try {
      await updateUserSubscriptionByAdmin(editingUser.userId, {
        status: editingUser.status,
        planName: editingUser.planName,
        validUntil: editingUser.validUntil,
        notes: editingUser.notes,
      });

      setUsers((prev) =>
        prev.map((u) => (u.userId === editingUser.userId ? editingUser : u))
      );

      setMessage({
        type: 'success',
        text: `Modifications enregistrées pour ${editingUser.email}`,
      });
      setEditingUser(null);
    } catch (err: any) {
      setMessage({ type: 'error', text: 'Erreur lors de la sauvegarde.' });
    } finally {
      setIsSaving(false);
    }
  };

  const filteredUsers = users.filter((u) => {
    const matchesSearch =
      u.email.toLowerCase().includes(searchQuery.toLowerCase()) ||
      u.displayName.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (u.notes && u.notes.toLowerCase().includes(searchQuery.toLowerCase()));

    if (!matchesSearch) return false;

    if (selectedFilter === 'all') return true;

    // Check expiration dynamically
    const isExpired =
      u.status === 'expired' ||
      (u.status === 'active' && u.validUntil && new Date(u.validUntil).getTime() < Date.now());

    if (selectedFilter === 'expired') return isExpired;
    if (selectedFilter === 'active') return u.status === 'active' && !isExpired;
    return u.status === selectedFilter;
  });

  const counts = {
    total: users.length,
    active: users.filter((u) => u.status === 'active' && (!u.validUntil || new Date(u.validUntil).getTime() >= Date.now())).length,
    pending: users.filter((u) => u.status === 'pending').length,
    expired: users.filter((u) => u.status === 'expired' || (u.validUntil && new Date(u.validUntil).getTime() < Date.now())).length,
    blocked: users.filter((u) => u.status === 'blocked').length,
  };

  return (
    <div className="fixed inset-0 z-[9999] flex items-center justify-center p-3 sm:p-6 bg-black/80 backdrop-blur-md animate-fadeIn selection:bg-violet-500/30">
      <div className="w-full max-w-5xl max-h-[92vh] flex flex-col rounded-3xl border border-white/10 bg-[#0d0f18] text-white shadow-2xl overflow-hidden">
        
        {/* Modal Header */}
        <div className="flex items-center justify-between p-5 border-b border-white/10 bg-white/[0.02]">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-2xl bg-amber-500/20 text-amber-400 border border-amber-500/30 flex items-center justify-center shadow-lg shadow-amber-500/10">
              <ShieldCheck className="h-6 w-6" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-lg font-bold text-white">
                  Gestion des Abonnements & Accès Clients
                </h2>
                <span className="px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 text-[10px] font-bold border border-amber-500/30 uppercase tracking-wider">
                  Admin Master
                </span>
              </div>
              <p className="text-xs text-zinc-400">
                Gestion globale des utilisateurs &amp; abonnements • Master Admin : <strong className="text-amber-300">alexis.smartconnect@gmail.com</strong>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={fetchUsers}
              disabled={isLoading}
              className="p-2 rounded-xl border border-white/10 bg-white/5 hover:bg-white/10 text-zinc-300 hover:text-white transition-colors"
              title="Rafraîchir la liste"
            >
              <RefreshCw className={`h-4 w-4 ${isLoading ? 'animate-spin text-amber-400' : ''}`} />
            </button>
            <button
              onClick={onClose}
              className="p-2 rounded-xl border border-white/10 bg-white/5 hover:bg-rose-500/20 hover:border-rose-500/30 text-zinc-400 hover:text-rose-300 transition-colors"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Feedback Alert */}
        {message && (
          <div className={`px-5 py-2.5 text-xs font-medium flex items-center justify-between ${
            message.type === 'success'
              ? 'bg-emerald-950/40 text-emerald-300 border-b border-emerald-500/20'
              : 'bg-rose-950/40 text-rose-300 border-b border-rose-500/20'
          }`}>
            <span>{message.text}</span>
            <button onClick={() => setMessage(null)} className="text-zinc-400 hover:text-white text-xs">
              ✕
            </button>
          </div>
        )}

        {/* Stats and Filter Bar */}
        <div className="p-5 border-b border-white/10 bg-white/[0.01] space-y-4">
          {/* Quick Metrics */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
            <button
              onClick={() => setSelectedFilter('all')}
              className={`p-3 rounded-2xl border text-left transition-all ${
                selectedFilter === 'all'
                  ? 'bg-white/10 border-white/30 text-white'
                  : 'bg-white/[0.02] border-white/5 text-zinc-400 hover:bg-white/5'
              }`}
            >
              <div className="text-[11px] font-medium">Tous les utilisateurs</div>
              <div className="text-xl font-bold text-white mt-1">{counts.total}</div>
            </button>

            <button
              onClick={() => setSelectedFilter('active')}
              className={`p-3 rounded-2xl border text-left transition-all ${
                selectedFilter === 'active'
                  ? 'bg-emerald-950/40 border-emerald-500/50 text-emerald-200'
                  : 'bg-emerald-950/10 border-emerald-500/20 text-emerald-400 hover:bg-emerald-950/20'
              }`}
            >
              <div className="text-[11px] font-medium">Actifs / Payés</div>
              <div className="text-xl font-bold text-emerald-300 mt-1">{counts.active}</div>
            </button>

            <button
              onClick={() => setSelectedFilter('pending')}
              className={`p-3 rounded-2xl border text-left transition-all ${
                selectedFilter === 'pending'
                  ? 'bg-amber-950/40 border-amber-500/50 text-amber-200'
                  : 'bg-amber-950/10 border-amber-500/20 text-amber-400 hover:bg-amber-950/20'
              }`}
            >
              <div className="text-[11px] font-medium">En attente (Non activés)</div>
              <div className="text-xl font-bold text-amber-300 mt-1">{counts.pending}</div>
            </button>

            <button
              onClick={() => setSelectedFilter('expired')}
              className={`p-3 rounded-2xl border text-left transition-all ${
                selectedFilter === 'expired'
                  ? 'bg-orange-950/40 border-orange-500/50 text-orange-200'
                  : 'bg-orange-950/10 border-orange-500/20 text-orange-400 hover:bg-orange-950/20'
              }`}
            >
              <div className="text-[11px] font-medium">Expirés / À renouveler</div>
              <div className="text-xl font-bold text-orange-300 mt-1">{counts.expired}</div>
            </button>

            <button
              onClick={() => setSelectedFilter('blocked')}
              className={`p-3 rounded-2xl border text-left transition-all ${
                selectedFilter === 'blocked'
                  ? 'bg-rose-950/40 border-rose-500/50 text-rose-200'
                  : 'bg-rose-950/10 border-rose-500/20 text-rose-400 hover:bg-rose-950/20'
              }`}
            >
              <div className="text-[11px] font-medium">Bloqués / Suspendus</div>
              <div className="text-xl font-bold text-rose-300 mt-1">{counts.blocked}</div>
            </button>
          </div>

          {/* Search bar */}
          <div className="relative">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-zinc-400" />
            <input
              type="text"
              placeholder="Rechercher par email, nom ou note de paiement..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-10 pr-4 py-2 rounded-xl bg-white/5 border border-white/10 text-white placeholder:text-zinc-500 text-xs focus:outline-none focus:border-amber-500/50 transition-colors"
            />
          </div>
        </div>

        {/* User Table List */}
        <div className="flex-1 overflow-y-auto p-5 space-y-3">
          {isLoading ? (
            <div className="py-16 text-center text-zinc-400 text-xs flex flex-col items-center gap-2">
              <RefreshCw className="h-6 w-6 animate-spin text-amber-400" />
              <span>Chargement des clients Firestore...</span>
            </div>
          ) : filteredUsers.length === 0 ? (
            <div className="py-16 text-center text-zinc-500 text-xs">
              Aucun utilisateur trouvé pour ces critères de recherche.
            </div>
          ) : (
            <div className="space-y-2.5">
              {filteredUsers.map((u) => {
                const isAdmin = isUserAdmin(u.email);
                const isExpired =
                  u.status === 'expired' ||
                  (u.status === 'active' && u.validUntil && new Date(u.validUntil).getTime() < Date.now());
                const effectiveStatus: SubscriptionStatus = isExpired ? 'expired' : u.status;

                return (
                  <div
                    key={u.userId}
                    className="p-4 rounded-2xl border border-white/10 bg-white/[0.02] hover:bg-white/[0.04] transition-all flex flex-col md:flex-row items-start md:items-center justify-between gap-4"
                  >
                    {/* User Info */}
                    <div className="flex items-center gap-3 min-w-[240px]">
                      <div className={`h-10 w-10 rounded-full flex items-center justify-center font-bold text-xs ${
                        isAdmin
                          ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                          : effectiveStatus === 'active'
                          ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                          : effectiveStatus === 'pending'
                          ? 'bg-amber-500/20 text-amber-400 border border-amber-500/30'
                          : effectiveStatus === 'expired'
                          ? 'bg-orange-500/20 text-orange-400 border border-orange-500/30'
                          : 'bg-rose-500/20 text-rose-400 border border-rose-500/30'
                      }`}>
                        {u.email[0]?.toUpperCase() || 'U'}
                      </div>
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-bold text-white">{u.displayName || 'Sans nom'}</span>
                          {isAdmin && (
                            <span className="px-1.5 py-0.2 rounded bg-amber-500/20 text-amber-300 border border-amber-500/30 text-[9px] font-bold">
                              ADMIN
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-zinc-400 font-mono">{u.email}</div>
                        {u.notes && (
                          <div className="text-[11px] text-zinc-500 italic mt-0.5 truncate max-w-xs">
                            📝 {u.notes}
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Status & Validity */}
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      {/* Status badge */}
                      <span className={`px-2.5 py-1 rounded-full text-[11px] font-bold uppercase tracking-wider border flex items-center gap-1.5 ${
                        effectiveStatus === 'active'
                          ? 'bg-emerald-950/40 text-emerald-300 border-emerald-500/30'
                          : effectiveStatus === 'pending'
                          ? 'bg-amber-950/40 text-amber-300 border-amber-500/30'
                          : effectiveStatus === 'expired'
                          ? 'bg-orange-950/40 text-orange-300 border-orange-500/30'
                          : 'bg-rose-950/40 text-rose-300 border-rose-500/30'
                      }`}>
                        {effectiveStatus === 'active' && <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />}
                        {effectiveStatus === 'pending' && <Clock className="h-3.5 w-3.5 text-amber-400" />}
                        {effectiveStatus === 'expired' && <AlertTriangle className="h-3.5 w-3.5 text-orange-400" />}
                        {effectiveStatus === 'blocked' && <XCircle className="h-3.5 w-3.5 text-rose-400" />}
                        {effectiveStatus === 'active' ? 'Actif' : effectiveStatus === 'pending' ? 'En attente' : effectiveStatus === 'expired' ? 'Expiré' : 'Bloqué'}
                      </span>

                      {/* Validity date */}
                      <div className="px-3 py-1 rounded-xl bg-white/5 border border-white/10 text-zinc-300 flex items-center gap-1.5 text-[11px]">
                        <Calendar className="h-3.5 w-3.5 text-zinc-400" />
                        {u.validUntil ? (
                          <span>
                            Jusqu'au : <strong className={isExpired ? 'text-orange-400 font-semibold' : 'text-zinc-100'}>
                              {new Date(u.validUntil).toLocaleDateString('fr-FR')}
                            </strong>
                          </span>
                        ) : (
                          <span className="text-zinc-500">Pas de date</span>
                        )}
                      </div>
                    </div>

                    {/* Fast Action Buttons */}
                    <div className="flex items-center gap-1.5">
                      {/* Activate / Extend button */}
                      <button
                        onClick={() => handleExtendDays(u, 30)}
                        className="px-3 py-1.5 rounded-xl bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/30 text-emerald-300 text-xs font-semibold flex items-center gap-1.5 transition-colors"
                        title="Activer ou ajouter 30 jours"
                      >
                        <PlusCircle className="h-3.5 w-3.5" />
                        +30 Jours
                      </button>

                      {/* Block / Unblock toggle */}
                      {effectiveStatus === 'blocked' ? (
                        <button
                          onClick={() => handleQuickStatusChange(u, 'active')}
                          className="p-1.5 rounded-xl bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/30 text-emerald-300 text-xs transition-colors"
                          title="Débloquer"
                        >
                          <Unlock className="h-4 w-4" />
                        </button>
                      ) : (
                        <button
                          onClick={() => handleQuickStatusChange(u, 'blocked')}
                          disabled={isAdmin}
                          className="p-1.5 rounded-xl bg-rose-600/20 hover:bg-rose-600/30 border border-rose-500/30 text-rose-300 text-xs transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
                          title="Bloquer / Suspendre"
                        >
                          <Lock className="h-4 w-4" />
                        </button>
                      )}

                      {/* Full edit */}
                      <button
                        onClick={() => setEditingUser({ ...u })}
                        className="p-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-zinc-300 hover:text-white text-xs transition-colors"
                        title="Modifier les détails (date, formule, notes)"
                      >
                        <Edit2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Detailed User Edit Modal */}
        {editingUser && (
          <div className="fixed inset-0 z-[10000] flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm">
            <div className="w-full max-w-md rounded-3xl border border-white/10 bg-[#121422] p-6 space-y-4 shadow-2xl">
              <div className="flex items-center justify-between border-b border-white/10 pb-3">
                <h3 className="font-bold text-white text-base">Édition Client : {editingUser.displayName || editingUser.email}</h3>
                <button
                  onClick={() => setEditingUser(null)}
                  className="text-zinc-400 hover:text-white"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              <div className="space-y-3 text-xs">
                <div>
                  <label className="block text-zinc-400 mb-1">Email de l'utilisateur</label>
                  <input
                    type="text"
                    disabled
                    value={editingUser.email}
                    className="w-full p-2.5 rounded-xl bg-white/5 border border-white/10 text-zinc-400 font-mono"
                  />
                </div>

                <div>
                  <label className="block text-zinc-300 mb-1 font-semibold">Statut d'accès</label>
                  <select
                    value={editingUser.status}
                    onChange={(e) =>
                      setEditingUser({ ...editingUser, status: e.target.value as SubscriptionStatus })
                    }
                    className="w-full p-2.5 rounded-xl bg-white/5 border border-white/10 text-white focus:outline-none focus:border-amber-500/50"
                  >
                    <option value="active" className="bg-zinc-900">Actif (Accès débloqué)</option>
                    <option value="pending" className="bg-zinc-900">En attente de paiement (Bloqué)</option>
                    <option value="expired" className="bg-zinc-900">Expiré (Bloqué)</option>
                    <option value="blocked" className="bg-zinc-900">Suspendu / Bloqué manuellement</option>
                  </select>
                </div>

                <div>
                  <label className="block text-zinc-300 mb-1 font-semibold">Formule / Plan</label>
                  <input
                    type="text"
                    value={editingUser.planName}
                    onChange={(e) => setEditingUser({ ...editingUser, planName: e.target.value })}
                    placeholder="Ex: Pro Mensuel (29€/m)"
                    className="w-full p-2.5 rounded-xl bg-white/5 border border-white/10 text-white focus:outline-none focus:border-amber-500/50"
                  />
                </div>

                <div>
                  <label className="block text-zinc-300 mb-1 font-semibold">Date de validité (Fin de période)</label>
                  <input
                    type="date"
                    value={editingUser.validUntil ? editingUser.validUntil.split('T')[0] : ''}
                    onChange={(e) => {
                      const dateVal = e.target.value ? new Date(e.target.value).toISOString() : null;
                      setEditingUser({ ...editingUser, validUntil: dateVal });
                    }}
                    className="w-full p-2.5 rounded-xl bg-white/5 border border-white/10 text-white focus:outline-none focus:border-amber-500/50"
                  />
                  <div className="flex gap-2 mt-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        const d = new Date();
                        d.setDate(d.getDate() + 30);
                        setEditingUser({ ...editingUser, validUntil: d.toISOString(), status: 'active' });
                      }}
                      className="px-2 py-1 rounded bg-white/5 hover:bg-white/10 text-zinc-300 text-[10px]"
                    >
                      +30j dès aujourd'hui
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const d = new Date();
                        d.setDate(d.getDate() + 365);
                        setEditingUser({ ...editingUser, validUntil: d.toISOString(), status: 'active' });
                      }}
                      className="px-2 py-1 rounded bg-white/5 hover:bg-white/10 text-zinc-300 text-[10px]"
                    >
                      +1 an
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-zinc-300 mb-1 font-semibold">Notes internes (Paiement, Virement, Facture)</label>
                  <textarea
                    rows={2}
                    value={editingUser.notes || ''}
                    onChange={(e) => setEditingUser({ ...editingUser, notes: e.target.value })}
                    placeholder="Ex: Réglé par virement le 31/08 - Facture #2026-004 envoyée"
                    className="w-full p-2.5 rounded-xl bg-white/5 border border-white/10 text-white focus:outline-none focus:border-amber-500/50 resize-none"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-white/10">
                <button
                  type="button"
                  onClick={() => setEditingUser(null)}
                  className="px-4 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-zinc-300 text-xs"
                >
                  Annuler
                </button>
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={handleSaveModalUser}
                  className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-black font-bold text-xs flex items-center gap-1.5 transition-colors disabled:opacity-50"
                >
                  <Save className="h-3.5 w-3.5" />
                  {isSaving ? 'Enregistrement...' : 'Enregistrer'}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Modal Footer */}
        <div className="p-4 border-t border-white/10 bg-white/[0.01] flex items-center justify-between text-xs text-zinc-400">
          <div>
            Connecté en tant que Master Admin : <strong className="text-white font-mono">{currentUserEmail}</strong>
          </div>
          <button
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white font-semibold transition-colors"
          >
            Fermer le panneau
          </button>
        </div>

      </div>
    </div>
  );
};
