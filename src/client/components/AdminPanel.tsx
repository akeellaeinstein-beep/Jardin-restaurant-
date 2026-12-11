import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  Check,
  Edit3,
  Link2,
  Loader2,
  Lock,
  LogOut,
  Plus,
  RefreshCw,
  ShieldCheck,
  Star,
  Trash2,
} from 'lucide-react';
import type {
  Dish,
  FulfillmentStatus,
  ReservationStatus,
  RestaurantSettings,
} from '../../shared/types';
import {
  assignOrderPaymentLink,
  createDishAdmin,
  deleteDishAdmin,
  getAdminAuthStatus,
  getAdminDashboard,
  loginAdmin,
  setupAdminPassword,
  updateDishAdmin,
  updateOrderFulfillment,
  updateReservationStatus,
  updateSettingsAdmin,
  verifyOrderWithOpenPayAdmin,
  type AdminDashboardData,
  type AppRuntimeMode,
} from '../api';
import {
  formatBrazzavilleDateTime,
  formatXaf,
  getFulfillmentStatusLabel,
  getPaymentStatusMeta,
  getReservationStatusMeta,
} from '../format';

interface AdminPanelProps {
  runtimeMode: AppRuntimeMode;
  onRestaurantUpdated: () => void;
}

type AdminTab = 'dashboard' | 'orders' | 'reservations' | 'menu' | 'settings';

export function AdminPanel({ runtimeMode, onRestaurantUpdated }: AdminPanelProps) {
  // Keep admin token exclusively in React memory (never localStorage)
  const [token, setToken] = useState<string | null>(null);
  const [authStatus, setAuthStatus] = useState<{
    mode: 'env' | 'claimed' | 'unconfigured' | 'demo';
    needsSetup: boolean;
  } | null>(null);
  const [passwordInput, setPasswordInput] = useState('');
  const [confirmPasswordInput, setConfirmPasswordInput] = useState('');
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<AdminTab>('dashboard');
  const [dashboard, setDashboard] = useState<AdminDashboardData | null>(null);
  const [loadingDash, setLoadingDash] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<string | null>(null);

  // Orders state
  const [orderFilter, setOrderFilter] = useState<'all' | 'real' | 'simulation'>('all');
  const [selectedOrderNumber, setSelectedOrderNumber] = useState<string | null>(null);
  const [verifyingOrder, setVerifyingOrder] = useState<string | null>(null);
  const [manualLinkForm, setManualLinkForm] = useState({
    url: '',
    note: '',
    reference: '',
  });
  const [savingLink, setSavingLink] = useState(false);

  // Reservations state
  const [resNotes, setResNotes] = useState<Record<string, string>>({});

  // Categories management
  const [newCategoryName, setNewCategoryName] = useState('');
  const [renamingCategory, setRenamingCategory] = useState<{
    from: string;
    to: string;
  } | null>(null);

  // New dish form
  const [newDish, setNewDish] = useState({
    name: '',
    description: '',
    priceXaf: '4500',
    category: 'Plats principaux',
    stockQuantity: '15',
    prepMinutes: '20',
  });
  const [creatingDish, setCreatingDish] = useState(false);

  // Dish inline edits
  const [editingDishId, setEditingDishId] = useState<string | null>(null);
  const [editDishForm, setEditDishForm] = useState({
    priceXaf: '',
    stockQuantity: '',
    description: '',
    category: '',
  });

  // Settings form
  const [settingsForm, setSettingsForm] = useState<{
    deliveryFeeXaf: string;
    address: string;
    tagline: string;
    whatsappDemoNumber: string;
    openingHours: RestaurantSettings['openingHours'];
  } | null>(null);
  const [savingSettings, setSavingSettings] = useState(false);

  useEffect(() => {
    getAdminAuthStatus()
      .then((data) => setAuthStatus(data))
      .catch(() => setAuthError('Impossible de vérifier le statut d’authentification.'));
  }, [runtimeMode]);

  const loadDashboard = useCallback(async (authToken: string) => {
    setLoadingDash(true);
    setActionError(null);
    try {
      const data = await getAdminDashboard(authToken);
      setDashboard(data);
      setSettingsForm({
        deliveryFeeXaf: String(data.settings.deliveryFeeXaf),
        address: data.settings.address,
        tagline: data.settings.tagline,
        whatsappDemoNumber: data.settings.whatsappDemoNumber,
        openingHours: data.settings.openingHours,
      });
      if (data.settings.categories.length > 0) {
        setNewDish((prev) =>
          data.settings.categories.includes(prev.category)
            ? prev
            : { ...prev, category: data.settings.categories[0] }
        );
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erreur lors du chargement.';
      if (msg.toLowerCase().includes('session') || msg.toLowerCase().includes('authentification')) {
        setToken(null);
        setAuthError(msg);
      } else {
        setActionError(msg);
      }
    } finally {
      setLoadingDash(false);
    }
  }, []);

  useEffect(() => {
    if (token) {
      void loadDashboard(token);
    }
  }, [token, loadDashboard]);

  const selectedOrder =
    dashboard?.orders.find((o) => o.orderNumber === selectedOrderNumber) || null;

  useEffect(() => {
    if (selectedOrder) {
      setManualLinkForm({
        url: selectedOrder.payment.manualPaymentLinkUrl || '',
        note: selectedOrder.payment.manualLinkNote || '',
        reference: selectedOrder.payment.openpayReference || '',
      });
    }
  }, [selectedOrder?.orderNumber]);

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authStatus) return;
    setAuthError(null);

    if (runtimeMode === 'demo') {
      const session = await loginAdmin('');
      setToken(session.token);
      return;
    }

    if (authStatus.needsSetup) {
      if (passwordInput.trim().length < 8) {
        setAuthError('Le mot de passe doit contenir au moins 8 caractères.');
        return;
      }
      if (passwordInput !== confirmPasswordInput) {
        setAuthError('Les mots de passe ne correspondent pas.');
        return;
      }
    }

    setAuthLoading(true);
    try {
      const session = authStatus.needsSetup
        ? await setupAdminPassword(passwordInput)
        : await loginAdmin(passwordInput);
      setPasswordInput('');
      setConfirmPasswordInput('');
      setAuthStatus({ mode: 'claimed', needsSetup: false });
      setToken(session.token);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Échec de l’authentification.');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleSaveManualLink = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !selectedOrder) return;
    setSavingLink(true);
    setActionError(null);
    setActionNotice(null);
    try {
      await assignOrderPaymentLink(token, selectedOrder.orderNumber, {
        manualPaymentLinkUrl: manualLinkForm.url,
        manualLinkNote: manualLinkForm.note,
        openpayReference: manualLinkForm.reference,
      });
      setActionNotice(
        `Lien OpenPay enregistré pour ${selectedOrder.orderNumber} et visible dans le suivi client.`
      );
      await loadDashboard(token);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Impossible d’enregistrer le lien.');
    } finally {
      setSavingLink(false);
    }
  };

  const handleVerifyOrderWithOpenPay = async (orderNumber: string) => {
    if (!token) return;
    setVerifyingOrder(orderNumber);
    setActionError(null);
    setActionNotice(null);
    try {
      await verifyOrderWithOpenPayAdmin(token, orderNumber, manualLinkForm.reference || undefined);
      setActionNotice(`Statut de ${orderNumber} actualisé auprès d’OpenPay.`);
      await loadDashboard(token);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Vérification OpenPay impossible.');
    } finally {
      setVerifyingOrder(null);
    }
  };

  const handleFulfillmentChange = async (
    orderNumber: string,
    fulfillmentStatus: FulfillmentStatus
  ) => {
    if (!token) return;
    setActionError(null);
    setActionNotice(null);
    try {
      await updateOrderFulfillment(token, orderNumber, fulfillmentStatus);
      setActionNotice(`Préparation de ${orderNumber} mise à jour.`);
      await loadDashboard(token);
      onRestaurantUpdated();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Mise à jour impossible.');
    }
  };

  const handleUpdateReservation = async (
    reservationNumber: string,
    status: ReservationStatus
  ) => {
    if (!token) return;
    setActionError(null);
    setActionNotice(null);
    try {
      await updateReservationStatus(
        token,
        reservationNumber,
        status,
        resNotes[reservationNumber] || ''
      );
      setActionNotice(`Réservation ${reservationNumber} mise à jour.`);
      await loadDashboard(token);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Mise à jour impossible.');
    }
  };

  const handleAddCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !dashboard) return;
    const clean = newCategoryName.trim();
    if (!clean) return;
    if (dashboard.settings.categories.includes(clean)) {
      setActionError('Cette catégorie existe déjà.');
      return;
    }
    setActionError(null);
    try {
      await updateSettingsAdmin(token, {
        categories: [...dashboard.settings.categories, clean],
      });
      setNewCategoryName('');
      setActionNotice(`Catégorie « ${clean} » ajoutée.`);
      await loadDashboard(token);
      onRestaurantUpdated();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Ajout impossible.');
    }
  };

  const handleRenameCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !renamingCategory || !renamingCategory.to.trim()) return;
    setActionError(null);
    try {
      await updateSettingsAdmin(token, {
        renameCategory: {
          from: renamingCategory.from,
          to: renamingCategory.to.trim(),
        },
      });
      setRenamingCategory(null);
      setActionNotice('Catégorie renommée.');
      await loadDashboard(token);
      onRestaurantUpdated();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Renommage impossible.');
    }
  };

  const handleDeleteCategory = async (cat: string) => {
    if (!token || !dashboard) return;
    const hasDishes = dashboard.dishes.some((d) => d.category === cat);
    if (hasDishes) {
      setActionError(
        `Impossible de supprimer « ${cat} » : déplacez ou supprimez d’abord les plats associés.`
      );
      return;
    }
    setActionError(null);
    try {
      await updateSettingsAdmin(token, {
        categories: dashboard.settings.categories.filter((c) => c !== cat),
      });
      setActionNotice(`Catégorie « ${cat} » supprimée.`);
      await loadDashboard(token);
      onRestaurantUpdated();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Suppression impossible.');
    }
  };

  const handleToggleDishAvailability = async (dish: Dish) => {
    if (!token) return;
    setActionError(null);
    try {
      await updateDishAdmin(token, dish.id, { available: !dish.available });
      await loadDashboard(token);
      onRestaurantUpdated();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Modification impossible.');
    }
  };

  const handleSetDishOfTheDay = async (dishId: string) => {
    if (!token) return;
    setActionError(null);
    setActionNotice(null);
    try {
      await updateSettingsAdmin(token, { dishOfTheDayId: dishId });
      setActionNotice('Plat du jour mis à jour.');
      await loadDashboard(token);
      onRestaurantUpdated();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Modification impossible.');
    }
  };

  const handleSaveDishEdit = async (dishId: string) => {
    if (!token) return;
    setActionError(null);
    try {
      await updateDishAdmin(token, dishId, {
        priceXaf: Number(editDishForm.priceXaf),
        stockQuantity:
          editDishForm.stockQuantity.trim() === ''
            ? null
            : Number(editDishForm.stockQuantity),
        description: editDishForm.description,
        category: editDishForm.category,
      });
      setEditingDishId(null);
      setActionNotice('Plat mis à jour.');
      await loadDashboard(token);
      onRestaurantUpdated();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Échec de l’enregistrement.');
    }
  };

  const handleCreateDish = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    setCreatingDish(true);
    setActionError(null);
    try {
      const res = await createDishAdmin(token, {
        name: newDish.name,
        description: newDish.description,
        priceXaf: Number(newDish.priceXaf),
        category: newDish.category,
        stockQuantity:
          newDish.stockQuantity.trim() === '' ? null : Number(newDish.stockQuantity),
        prepMinutes: Number(newDish.prepMinutes),
      });
      setNewDish((prev) => ({
        ...prev,
        name: '',
        description: '',
        priceXaf: '4500',
        stockQuantity: '15',
        prepMinutes: '20',
      }));
      setActionNotice(`Plat « ${res.dish.name} » ajouté au menu.`);
      await loadDashboard(token);
      onRestaurantUpdated();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Création impossible.');
    } finally {
      setCreatingDish(false);
    }
  };

  const handleDeleteDish = async (dish: Dish) => {
    if (!token) return;
    setActionError(null);
    try {
      await deleteDishAdmin(token, dish.id);
      setActionNotice(`Plat « ${dish.name} » supprimé.`);
      await loadDashboard(token);
      onRestaurantUpdated();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Suppression impossible.');
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !settingsForm) return;
    setSavingSettings(true);
    setActionError(null);
    setActionNotice(null);
    try {
      await updateSettingsAdmin(token, {
        deliveryFeeXaf: Number(settingsForm.deliveryFeeXaf),
        address: settingsForm.address,
        tagline: settingsForm.tagline,
        whatsappDemoNumber: settingsForm.whatsappDemoNumber,
        openingHours: settingsForm.openingHours,
      });
      setActionNotice('Paramètres du restaurant enregistrés.');
      await loadDashboard(token);
      onRestaurantUpdated();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Enregistrement impossible.');
    } finally {
      setSavingSettings(false);
    }
  };

  // Unauthenticated / Demo Gate
  if (!token) {
    return (
      <section className="max-w-md mx-auto px-4 py-12">
        <div className="bg-white p-6 sm:p-8 rounded-2xl border border-[#E5DEC9] space-y-5">
          <div className="flex items-center gap-3 text-[#163829]">
            <div className="w-10 h-10 rounded-xl bg-[#EEF3EF] flex items-center justify-center">
              <Lock className="w-5 h-5" />
            </div>
            <div>
              <h1 className="font-display text-2xl font-semibold">
                {runtimeMode === 'demo'
                  ? 'Administration de démonstration'
                  : 'Espace Administration'}
              </h1>
              <p className="text-xs text-[#5A665E]">
                {runtimeMode === 'demo'
                  ? 'Données fictives locales · Aucun backend sécurisé actif'
                  : authStatus?.needsSetup
                    ? 'Configuration initiale du mot de passe administrateur'
                    : 'Authentification vérifiée côté serveur'}
              </p>
            </div>
          </div>

          {authError && (
            <div
              role="alert"
              className="p-3 rounded-lg bg-[#F9E6E4] border border-[#E7C0BC] text-[#8C2B25] text-xs"
            >
              {authError}
            </div>
          )}

          {runtimeMode === 'demo' ? (
            <div className="space-y-4">
              <div className="p-3.5 rounded-xl bg-[#FCF7EC] border border-[#DEC895] text-xs text-[#7A5714] leading-relaxed">
                <strong>Limitation importante :</strong> cette version statique (GitHub Pages /
                DEMO) ne dispose d’aucun backend sécurisé. Aucun vrai mot de passe n’est vérifié
                dans le navigateur et aucune donnée réelle n’est stockée ici.
              </div>
              <button
                type="button"
                onClick={handleAuthSubmit}
                className="w-full min-h-[48px] px-4 py-2.5 rounded-lg bg-[#163829] hover:bg-[#1E4A36] text-[#FAF7F2] text-sm font-semibold"
              >
                Ouvrir l’administration de démonstration
              </button>
            </div>
          ) : (
            <form onSubmit={handleAuthSubmit} className="space-y-4">
              {authStatus?.needsSetup && (
                <p className="text-xs text-[#5A665E] leading-relaxed bg-[#FAF7F2] p-3 rounded-lg border border-[#E5DEC9]">
                  Aucun <code className="font-mono">ADMIN_PASSWORD</code> défini dans
                  l’environnement serveur. Définissez le mot de passe initial (haché via{' '}
                  <code className="font-mono">scrypt</code> côté serveur).
                </p>
              )}

              <div>
                <label htmlFor="admin-password" className="block text-xs font-medium mb-1.5">
                  {authStatus?.needsSetup
                    ? 'Nouveau mot de passe (min. 8 caractères)'
                    : 'Mot de passe administrateur'}
                </label>
                <input
                  id="admin-password"
                  type="password"
                  required
                  value={passwordInput}
                  onChange={(e) => setPasswordInput(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 py-2 rounded-lg border border-[#D7D0C0] bg-[#FAF7F2] text-sm"
                />
              </div>

              {authStatus?.needsSetup && (
                <div>
                  <label
                    htmlFor="admin-password-confirm"
                    className="block text-xs font-medium mb-1.5"
                  >
                    Confirmer le mot de passe
                  </label>
                  <input
                    id="admin-password-confirm"
                    type="password"
                    required
                    value={confirmPasswordInput}
                    onChange={(e) => setConfirmPasswordInput(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 py-2 rounded-lg border border-[#D7D0C0] bg-[#FAF7F2] text-sm"
                  />
                </div>
              )}

              <button
                type="submit"
                disabled={authLoading || !authStatus}
                className="w-full min-h-[48px] px-4 py-2.5 rounded-lg bg-[#163829] hover:bg-[#1E4A36] disabled:opacity-60 text-[#FAF7F2] text-sm font-semibold flex items-center justify-center gap-2"
              >
                {authLoading && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>
                  {authStatus?.needsSetup ? 'Enregistrer et ouvrir' : 'Se connecter'}
                </span>
              </button>
            </form>
          )}
        </div>
      </section>
    );
  }

  const filteredOrders =
    dashboard?.orders.filter((o) => {
      if (orderFilter === 'real') return !o.payment.isSimulation;
      if (orderFilter === 'simulation') return o.payment.isSimulation;
      return true;
    }) || [];

  return (
    <section className="max-w-6xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      {runtimeMode === 'demo' && (
        <div className="p-3.5 rounded-xl bg-[#FCF7EC] border border-[#DEC895] text-xs text-[#7A5714]">
          <strong>ADMINISTRATION DE DÉMONSTRATION :</strong> modifications enregistrées localement
          dans votre navigateur (<code className="font-mono">localStorage</code>) sur des données
          fictives. Pour une vraie protection et OpenPay en production, déployez le serveur Node.js.
        </div>
      )}

      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#E5DEC9] pb-4">
        <div>
          <h1 className="font-display text-3xl font-semibold text-[#163829]">
            Administration — Le Jardin de Brazzaville
          </h1>
          <p className="text-xs text-[#5A665E]">
            Gestion des catégories, plats, réservations, liens de paiement OpenPay et frais de
            livraison.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void loadDashboard(token)}
            className="min-h-[44px] px-3.5 py-2 rounded-lg border border-[#D7D0C0] bg-white hover:bg-[#F3EFE6] text-xs font-medium flex items-center gap-2"
          >
            <RefreshCw className={`w-4 h-4 ${loadingDash ? 'animate-spin' : ''}`} />
            <span>Actualiser</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setToken(null);
              setDashboard(null);
            }}
            className="min-h-[44px] px-3.5 py-2 rounded-lg border border-[#D7D0C0] bg-white hover:bg-[#F9E6E4] text-xs font-medium text-[#8C2B25] flex items-center gap-2"
          >
            <LogOut className="w-4 h-4" />
            <span>Quitter</span>
          </button>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="flex flex-wrap gap-1.5 p-1 bg-[#EFEAE0] rounded-xl w-fit">
        {(
          [
            ['dashboard', 'Tableau de bord'],
            ['orders', `Commandes (${dashboard?.orders.length || 0})`],
            ['reservations', `Réservations (${dashboard?.reservations.length || 0})`],
            ['menu', `Plats & Catégories (${dashboard?.dishes.length || 0})`],
            ['settings', 'Horaires & Livraison'],
          ] as [AdminTab, string][]
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setActiveTab(id)}
            className={`min-h-[40px] px-3.5 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
              activeTab === id
                ? 'bg-white text-[#163829] shadow-xs'
                : 'text-[#5A665E] hover:text-[#1A241E]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {actionError && (
        <div
          role="alert"
          className="p-3.5 rounded-xl bg-[#F9E6E4] border border-[#E7C0BC] text-[#8C2B25] text-sm flex items-center gap-2"
        >
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{actionError}</span>
        </div>
      )}

      {actionNotice && (
        <div className="p-3.5 rounded-xl bg-[#E2EFE8] border border-[#B4D4C3] text-[#163829] text-sm flex items-center gap-2">
          <Check className="w-4 h-4 shrink-0" />
          <span>{actionNotice}</span>
        </div>
      )}

      {/* TAB 1: DASHBOARD */}
      {dashboard && activeTab === 'dashboard' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white p-5 rounded-xl border border-[#E5DEC9]">
              <p className="text-xs text-[#5A665E]">Commandes réelles</p>
              <p className="font-mono text-2xl font-bold text-[#163829] tabular-nums mt-1">
                {dashboard.stats.totalRealOrders}
              </p>
              <p className="text-xs text-[#5A665E] mt-1">
                {dashboard.stats.pendingRealOrders} en attente de paiement
              </p>
            </div>
            <div className="bg-white p-5 rounded-xl border border-[#E5DEC9]">
              <p className="text-xs text-[#5A665E]">Recettes confirmées OpenPay</p>
              <p className="font-mono text-2xl font-bold text-[#163829] tabular-nums mt-1">
                {formatXaf(dashboard.stats.confirmedRealRevenueXaf)}
              </p>
              <p className="text-xs text-[#5A665E] mt-1">
                {dashboard.stats.confirmedRealOrders} commande(s) vérifiée(s)
              </p>
            </div>
            <div className="bg-white p-5 rounded-xl border border-[#E5DEC9]">
              <p className="text-xs text-[#5A665E]">Réservations en attente</p>
              <p className="font-mono text-2xl font-bold text-[#163829] tabular-nums mt-1">
                {dashboard.stats.pendingReservationsCount}
              </p>
              <p className="text-xs text-[#5A665E] mt-1">À confirmer ou refuser</p>
            </div>
            <div className="bg-[#FCF7EC] p-5 rounded-xl border border-[#DEC895]">
              <p className="text-xs text-[#7A5714]">Tests Simulation / Démo</p>
              <p className="font-mono text-2xl font-bold text-[#7A5714] tabular-nums mt-1">
                {dashboard.stats.simulationOrdersCount}
              </p>
              <p className="text-xs text-[#7A5714] mt-1">Aucun argent réel transféré</p>
            </div>
          </div>

          <div className="bg-white p-5 rounded-xl border border-[#E5DEC9] grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <div className="p-3 rounded-lg bg-[#FAF7F2] border border-[#E5DEC9]">
              <span className="text-[#5A665E] block">Mode actif</span>
              <span className="font-semibold text-[#1A241E]">
                {runtimeMode === 'demo' ? 'DEMO (statique local)' : 'PRODUCTION (serveur Express)'}
              </span>
            </div>
            <div className="p-3 rounded-lg bg-[#FAF7F2] border border-[#E5DEC9]">
              <span className="text-[#5A665E] block">Clé serveur OPENPAY_API_KEY</span>
              <span className="font-semibold text-[#1A241E]">
                {dashboard.openpay.configured ? 'Configurée côté serveur' : 'Non configurée'}
              </span>
            </div>
            <div className="p-3 rounded-lg bg-[#FAF7F2] border border-[#E5DEC9]">
              <span className="text-[#5A665E] block">Signature Webhook HMAC</span>
              <span className="font-semibold text-[#1A241E]">
                {dashboard.openpay.callbackSignatureConfigured
                  ? 'Active'
                  : 'Non activée (double vérif API active)'}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: ORDERS & MANUAL OPENPAY LINKS */}
      {dashboard && activeTab === 'orders' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                ['all', 'Toutes'],
                ['real', 'Réelles OpenPay'],
                ['simulation', 'Simulations / Démo'],
              ] as const
            ).map(([k, lbl]) => (
              <button
                key={k}
                type="button"
                onClick={() => setOrderFilter(k)}
                className={`min-h-[40px] px-3.5 py-1.5 rounded-lg border text-xs font-medium ${
                  orderFilter === k
                    ? 'bg-[#163829] text-[#FAF7F2] border-[#163829]'
                    : 'bg-white text-[#1A241E] border-[#E5DEC9]'
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-6 bg-white rounded-xl border border-[#E5DEC9] divide-y divide-[#E5DEC9]">
              {filteredOrders.length === 0 ? (
                <p className="p-6 text-sm text-[#5A665E]">Aucune commande dans cette vue.</p>
              ) : (
                filteredOrders.map((o) => {
                  const pMeta = getPaymentStatusMeta(o.paymentStatus, o.payment.isSimulation);
                  return (
                    <button
                      key={o.id}
                      type="button"
                      onClick={() => setSelectedOrderNumber(o.orderNumber)}
                      className={`w-full text-left p-4 hover:bg-[#FAF7F2] transition-colors flex flex-wrap items-center justify-between gap-3 ${
                        selectedOrderNumber === o.orderNumber ? 'bg-[#F5F1E8]' : ''
                      }`}
                    >
                      <div>
                        <p className="font-mono text-sm font-semibold text-[#163829] tabular-nums">
                          {o.orderNumber}
                        </p>
                        <p className="text-xs text-[#5A665E] mt-0.5">
                          {o.customerName} · {formatBrazzavilleDateTime(o.createdAt)}
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="font-mono text-sm font-semibold tabular-nums">
                          {formatXaf(o.totalXaf)}
                        </p>
                        <p className="text-[11px] font-medium mt-0.5 text-[#5A665E]">
                          {pMeta.label}
                        </p>
                      </div>
                    </button>
                  );
                })
              )}
            </div>

            <div className="lg:col-span-6">
              {selectedOrder ? (
                <div className="bg-white p-5 rounded-xl border border-[#E5DEC9] space-y-4">
                  <div className="flex items-start justify-between gap-2 border-b border-[#E5DEC9] pb-3">
                    <div>
                      <p className="font-mono text-base font-bold text-[#163829]">
                        {selectedOrder.orderNumber}
                      </p>
                      <p className="text-xs text-[#5A665E]">
                        Code suivi client :{' '}
                        <span className="font-mono">{selectedOrder.accessCode}</span>
                      </p>
                    </div>
                    <span className="font-mono text-base font-bold text-[#163829] tabular-nums">
                      {formatXaf(selectedOrder.totalXaf)}
                    </span>
                  </div>

                  <div className="text-xs space-y-1 text-[#404C44]">
                    <p>
                      <strong>Client :</strong> {selectedOrder.customerName} (
                      <span className="font-mono">{selectedOrder.customerPhone}</span>)
                    </p>
                    <p>
                      <strong>Réception :</strong>{' '}
                      {selectedOrder.fulfillmentType === 'delivery'
                        ? `Livraison — ${selectedOrder.deliveryAddress}`
                        : 'Retrait sur place'}
                    </p>
                    {selectedOrder.notes && (
                      <p>
                        <strong>Note :</strong> {selectedOrder.notes}
                      </p>
                    )}
                  </div>

                  <div className="border-t border-[#E5DEC9] pt-3 space-y-1.5 text-xs">
                    {selectedOrder.items.map((i) => (
                      <div key={i.dishId} className="flex justify-between">
                        <span>
                          {i.quantity} × {i.name}
                        </span>
                        <span className="font-mono tabular-nums">{formatXaf(i.lineTotalXaf)}</span>
                      </div>
                    ))}
                  </div>

                  {/* Manual OpenPay Payment Link Assignment */}
                  <form
                    onSubmit={handleSaveManualLink}
                    className="p-4 rounded-xl bg-[#FAF7F2] border border-[#E5DEC9] space-y-3"
                  >
                    <p className="text-xs font-semibold text-[#163829] flex items-center gap-1.5">
                      <Link2 className="w-4 h-4" />
                      <span>Lien de paiement OpenPay manuel (tableau de bord OpenPay)</span>
                    </p>
                    <div>
                      <label className="block text-[11px] text-[#5A665E] mb-1">
                        URL du lien OpenPay (HTTPS)
                      </label>
                      <input
                        type="url"
                        placeholder="https://openpay.cg/pay/..."
                        value={manualLinkForm.url}
                        onChange={(e) =>
                          setManualLinkForm({ ...manualLinkForm, url: e.target.value })
                        }
                        className="w-full min-h-[40px] px-3 py-1.5 rounded-lg border border-[#D7D0C0] bg-white text-xs font-mono"
                      />
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[11px] text-[#5A665E] mb-1">
                          Référence OpenPay (optionnel)
                        </label>
                        <input
                          type="text"
                          placeholder="PTXN..."
                          value={manualLinkForm.reference}
                          onChange={(e) =>
                            setManualLinkForm({ ...manualLinkForm, reference: e.target.value })
                          }
                          className="w-full min-h-[40px] px-3 py-1.5 rounded-lg border border-[#D7D0C0] bg-white text-xs font-mono"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-[#5A665E] mb-1">
                          Message au client (optionnel)
                        </label>
                        <input
                          type="text"
                          placeholder="Lien valable 2h"
                          value={manualLinkForm.note}
                          onChange={(e) =>
                            setManualLinkForm({ ...manualLinkForm, note: e.target.value })
                          }
                          className="w-full min-h-[40px] px-3 py-1.5 rounded-lg border border-[#D7D0C0] bg-white text-xs"
                        />
                      </div>
                    </div>
                    <button
                      type="submit"
                      disabled={savingLink}
                      className="min-h-[40px] px-4 py-1.5 rounded-lg bg-[#163829] hover:bg-[#1E4A36] text-white text-xs font-semibold"
                    >
                      {savingLink ? 'Enregistrement...' : 'Enregistrer et transmettre au client'}
                    </button>
                  </form>

                  {/* Payment status + strict OpenPay verification */}
                  {(() => {
                    const meta = getPaymentStatusMeta(
                      selectedOrder.paymentStatus,
                      selectedOrder.payment.isSimulation
                    );
                    return (
                      <div className={`p-3.5 rounded-lg border space-y-2 text-xs ${meta.toneClass}`}>
                        <div className="flex items-center justify-between">
                          <span className="font-semibold">{meta.label}</span>
                          {selectedOrder.payment.verifiedByOpenPay && (
                            <ShieldCheck className="w-4 h-4" />
                          )}
                        </div>
                        {selectedOrder.payment.openpayReference && (
                          <p className="font-mono">
                            Réf. OpenPay : {selectedOrder.payment.openpayReference}
                          </p>
                        )}
                        {selectedOrder.payment.lastGatewayMessage && (
                          <p>{selectedOrder.payment.lastGatewayMessage}</p>
                        )}
                        {runtimeMode === 'production' &&
                          !selectedOrder.payment.isSimulation &&
                          (selectedOrder.payment.openpayReference || manualLinkForm.reference) && (
                            <button
                              type="button"
                              disabled={verifyingOrder === selectedOrder.orderNumber}
                              onClick={() =>
                                handleVerifyOrderWithOpenPay(selectedOrder.orderNumber)
                              }
                              className="w-full min-h-[40px] px-3 py-1.5 rounded-md bg-white text-[#1A241E] border border-black/10 font-semibold flex items-center justify-center gap-2"
                            >
                              {verifyingOrder === selectedOrder.orderNumber ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <RefreshCw className="w-3.5 h-3.5" />
                              )}
                              <span>Vérifier auprès d’OpenPay</span>
                            </button>
                          )}
                      </div>
                    );
                  })()}

                  <div className="space-y-1.5 pt-2 border-t border-[#E5DEC9]">
                    <label
                      htmlFor="admin-fulfillment"
                      className="block text-xs font-medium text-[#5A665E]"
                    >
                      Statut cuisine / remise
                    </label>
                    <select
                      id="admin-fulfillment"
                      value={selectedOrder.fulfillmentStatus}
                      onChange={(e) =>
                        void handleFulfillmentChange(
                          selectedOrder.orderNumber,
                          e.target.value as FulfillmentStatus
                        )
                      }
                      className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-[#D7D0C0] bg-[#FAF7F2] text-sm"
                    >
                      {(
                        [
                          'received',
                          'preparing',
                          'ready',
                          'delivered',
                          'cancelled',
                        ] as FulfillmentStatus[]
                      ).map((st) => (
                        <option key={st} value={st}>
                          {getFulfillmentStatusLabel(st)}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              ) : (
                <div className="bg-white p-6 rounded-xl border border-[#E5DEC9] text-sm text-[#5A665E]">
                  Sélectionnez une commande pour consulter les détails, renseigner un lien de
                  paiement OpenPay manuel ou vérifier son statut auprès d’OpenPay.
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: RESERVATIONS */}
      {dashboard && activeTab === 'reservations' && (
        <div className="bg-white rounded-xl border border-[#E5DEC9] divide-y divide-[#E5DEC9]">
          {dashboard.reservations.length === 0 ? (
            <p className="p-6 text-sm text-[#5A665E]">Aucune demande de réservation enregistrée.</p>
          ) : (
            dashboard.reservations.map((resItem) => {
              const meta = getReservationStatusMeta(resItem.status);
              return (
                <div key={resItem.id} className="p-5 space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <p className="font-mono text-sm font-bold text-[#163829] flex items-center gap-2">
                        <Calendar className="w-4 h-4" />
                        <span>{resItem.reservationNumber}</span>
                        <span className={`px-2 py-0.5 rounded border text-[11px] ${meta.toneClass}`}>
                          {meta.label}
                        </span>
                      </p>
                      <p className="text-sm font-medium text-[#1A241E] mt-1">
                        {resItem.customerName} ·{' '}
                        <span className="font-mono text-xs">{resItem.customerPhone}</span>
                      </p>
                      <p className="text-xs text-[#5A665E] mt-0.5">
                        {resItem.date} à {resItem.time} · {resItem.partySize} personne(s) · Code :{' '}
                        <span className="font-mono">{resItem.accessCode}</span>
                      </p>
                      {resItem.notes && (
                        <p className="text-xs text-[#404C44] mt-1">Note client : {resItem.notes}</p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void handleUpdateReservation(resItem.reservationNumber, 'confirmed')}
                        className="min-h-[40px] px-3 py-1.5 rounded-lg bg-[#E2EFE8] hover:bg-[#CEE5D8] text-[#163829] border border-[#B4D4C3] text-xs font-semibold"
                      >
                        Confirmer
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleUpdateReservation(resItem.reservationNumber, 'pending')}
                        className="min-h-[40px] px-3 py-1.5 rounded-lg bg-[#F3E9D2] hover:bg-[#EADBB8] text-[#7A5714] border border-[#DEC895] text-xs font-semibold"
                      >
                        En attente
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleUpdateReservation(resItem.reservationNumber, 'refused')}
                        className="min-h-[40px] px-3 py-1.5 rounded-lg bg-[#F9E6E4] hover:bg-[#F3D1CD] text-[#8C2B25] border border-[#E7C0BC] text-xs font-semibold"
                      >
                        Refuser
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      placeholder="Note de réponse affichée au client (ex: Table 4 réservée)"
                      value={resNotes[resItem.reservationNumber] ?? resItem.adminNote ?? ''}
                      onChange={(e) =>
                        setResNotes({ ...resNotes, [resItem.reservationNumber]: e.target.value })
                      }
                      className="flex-1 min-h-[40px] px-3 py-1.5 rounded-lg border border-[#D7D0C0] bg-[#FAF7F2] text-xs"
                    />
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* TAB 4: MENU & CATEGORIES */}
      {dashboard && activeTab === 'menu' && (
        <div className="space-y-6">
          {/* Editable Categories */}
          <div className="bg-white p-5 rounded-xl border border-[#E5DEC9] space-y-4">
            <h2 className="font-display text-xl font-semibold text-[#163829]">
              Catégories du menu (modifiables)
            </h2>
            <div className="space-y-2">
              {dashboard.settings.categories.map((cat) => (
                <div
                  key={cat}
                  className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-lg bg-[#FAF7F2] border border-[#E5DEC9]"
                >
                  {renamingCategory?.from === cat ? (
                    <form onSubmit={handleRenameCategory} className="flex items-center gap-2 flex-1">
                      <input
                        type="text"
                        required
                        value={renamingCategory.to}
                        onChange={(e) =>
                          setRenamingCategory({ from: cat, to: e.target.value })
                        }
                        className="flex-1 min-h-[38px] px-3 py-1 rounded border border-[#D7D0C0] bg-white text-xs"
                      />
                      <button
                        type="submit"
                        className="min-h-[38px] px-3 py-1 rounded bg-[#163829] text-white text-xs font-semibold"
                      >
                        Valider
                      </button>
                      <button
                        type="button"
                        onClick={() => setRenamingCategory(null)}
                        className="min-h-[38px] px-3 py-1 rounded border border-[#D7D0C0] text-xs"
                      >
                        Annuler
                      </button>
                    </form>
                  ) : (
                    <>
                      <span className="text-sm font-medium text-[#1A241E]">
                        {cat} ({dashboard.dishes.filter((d) => d.category === cat).length} plat(s))
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setRenamingCategory({ from: cat, to: cat })}
                          className="min-h-[36px] px-2.5 py-1 rounded border border-[#D7D0C0] bg-white text-xs inline-flex items-center gap-1"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          <span>Renommer</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeleteCategory(cat)}
                          className="min-h-[36px] px-2.5 py-1 rounded border border-[#E7C0BC] bg-white text-[#8C2B25] text-xs"
                        >
                          Supprimer
                        </button>
                      </div>
                    </>
                  )}
                </div>
              ))}
            </div>

            <form onSubmit={handleAddCategory} className="flex flex-col sm:flex-row gap-2 pt-2">
              <input
                type="text"
                placeholder="Nouvelle catégorie (ex: Spécialités du Fleuve)"
                value={newCategoryName}
                onChange={(e) => setNewCategoryName(e.target.value)}
                className="flex-1 min-h-[44px] px-3.5 py-2 rounded-lg border border-[#D7D0C0] bg-[#FAF7F2] text-sm"
              />
              <button
                type="submit"
                className="min-h-[44px] px-4 py-2 rounded-lg bg-[#163829] text-white text-xs font-semibold"
              >
                Ajouter la catégorie
              </button>
            </form>
          </div>

          {/* Add Dish */}
          <form
            onSubmit={handleCreateDish}
            className="bg-white p-5 rounded-xl border border-[#E5DEC9] space-y-4"
          >
            <h2 className="font-display text-xl font-semibold text-[#163829] flex items-center gap-2">
              <Plus className="w-4 h-4" />
              <span>Ajouter un plat au menu</span>
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <input
                type="text"
                required
                placeholder="Nom du plat"
                value={newDish.name}
                onChange={(e) => setNewDish({ ...newDish, name: e.target.value })}
                className="min-h-[44px] px-3 py-2 rounded-lg border border-[#D7D0C0] bg-[#FAF7F2] text-sm"
              />
              <select
                value={newDish.category}
                onChange={(e) => setNewDish({ ...newDish, category: e.target.value })}
                className="min-h-[44px] px-3 py-2 rounded-lg border border-[#D7D0C0] bg-[#FAF7F2] text-sm"
              >
                {dashboard.settings.categories.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="number"
                  min={100}
                  step={100}
                  required
                  placeholder="Prix FCFA"
                  value={newDish.priceXaf}
                  onChange={(e) => setNewDish({ ...newDish, priceXaf: e.target.value })}
                  className="min-h-[44px] px-3 py-2 rounded-lg border border-[#D7D0C0] bg-[#FAF7F2] text-sm font-mono"
                />
                <input
                  type="number"
                  min={0}
                  placeholder="Stock"
                  value={newDish.stockQuantity}
                  onChange={(e) => setNewDish({ ...newDish, stockQuantity: e.target.value })}
                  className="min-h-[44px] px-3 py-2 rounded-lg border border-[#D7D0C0] bg-[#FAF7F2] text-sm font-mono"
                />
              </div>
            </div>
            <div className="flex flex-col sm:flex-row gap-3">
              <input
                type="text"
                required
                placeholder="Description courte du plat"
                value={newDish.description}
                onChange={(e) => setNewDish({ ...newDish, description: e.target.value })}
                className="flex-1 min-h-[44px] px-3 py-2 rounded-lg border border-[#D7D0C0] bg-[#FAF7F2] text-sm"
              />
              <button
                type="submit"
                disabled={creatingDish}
                className="min-h-[44px] px-5 py-2 rounded-lg bg-[#163829] hover:bg-[#1E4A36] text-[#FAF7F2] text-sm font-semibold whitespace-nowrap"
              >
                {creatingDish ? 'Ajout...' : 'Ajouter le plat'}
              </button>
            </div>
          </form>

          {/* Dish list */}
          <div className="bg-white rounded-xl border border-[#E5DEC9] divide-y divide-[#E5DEC9]">
            {dashboard.dishes.map((dish) => {
              const isDayDish = dashboard.settings.dishOfTheDayId === dish.id;
              const isEditing = editingDishId === dish.id;
              return (
                <div key={dish.id} className="p-4 space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <p className="font-semibold text-sm text-[#1A241E]">{dish.name}</p>
                        {isDayDish && (
                          <span className="text-xs font-semibold text-[#B68938] inline-flex items-center gap-1">
                            <Star className="w-3.5 h-3.5 fill-current" />
                            Plat du jour
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-[#5A665E] mt-0.5">
                        {dish.category} ·{' '}
                        <span className="font-mono tabular-nums">{formatXaf(dish.priceXaf)}</span>{' '}
                        ·{' '}
                        {dish.stockQuantity === null
                          ? 'Stock illimité'
                          : `Stock : ${dish.stockQuantity}`}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void handleToggleDishAvailability(dish)}
                        className={`min-h-[40px] px-3 py-1.5 rounded-lg border text-xs font-semibold ${
                          dish.available
                            ? 'bg-[#E2EFE8] text-[#163829] border-[#B4D4C3]'
                            : 'bg-[#F9E6E4] text-[#8C2B25] border-[#E7C0BC]'
                        }`}
                      >
                        {dish.available ? 'Disponible' : 'Indisponible'}
                      </button>

                      {!isDayDish && (
                        <button
                          type="button"
                          onClick={() => void handleSetDishOfTheDay(dish.id)}
                          className="min-h-[40px] px-3 py-1.5 rounded-lg border border-[#E5DEC9] bg-[#FAF7F2] hover:bg-[#F3E9D2] text-xs font-medium"
                        >
                          Plat du jour
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => {
                          if (isEditing) {
                            setEditingDishId(null);
                          } else {
                            setEditingDishId(dish.id);
                            setEditDishForm({
                              priceXaf: String(dish.priceXaf),
                              stockQuantity:
                                dish.stockQuantity === null ? '' : String(dish.stockQuantity),
                              description: dish.description,
                              category: dish.category,
                            });
                          }
                        }}
                        className="min-h-[40px] px-3 py-1.5 rounded-lg border border-[#E5DEC9] bg-white hover:bg-[#F3EFE6] text-xs font-medium"
                      >
                        {isEditing ? 'Annuler' : 'Modifier'}
                      </button>

                      <button
                        type="button"
                        onClick={() => void handleDeleteDish(dish)}
                        className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg border border-[#E5DEC9] text-[#8C2B25] hover:bg-[#F9E6E4]"
                        aria-label={`Supprimer ${dish.name}`}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {isEditing && (
                    <div className="pt-2 border-t border-[#E5DEC9] grid grid-cols-1 sm:grid-cols-5 gap-3">
                      <div>
                        <label className="block text-[11px] text-[#5A665E] mb-1">Catégorie</label>
                        <select
                          value={editDishForm.category}
                          onChange={(e) =>
                            setEditDishForm({ ...editDishForm, category: e.target.value })
                          }
                          className="w-full min-h-[40px] px-2.5 py-1.5 rounded-lg border border-[#D7D0C0] bg-[#FAF7F2] text-xs"
                        >
                          {dashboard.settings.categories.map((c) => (
                            <option key={c} value={c}>
                              {c}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-[11px] text-[#5A665E] mb-1">Prix (FCFA)</label>
                        <input
                          type="number"
                          min={100}
                          step={100}
                          value={editDishForm.priceXaf}
                          onChange={(e) =>
                            setEditDishForm({ ...editDishForm, priceXaf: e.target.value })
                          }
                          className="w-full min-h-[40px] px-3 py-1.5 rounded-lg border border-[#D7D0C0] bg-[#FAF7F2] text-xs font-mono"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-[#5A665E] mb-1">Stock</label>
                        <input
                          type="number"
                          min={0}
                          value={editDishForm.stockQuantity}
                          onChange={(e) =>
                            setEditDishForm({ ...editDishForm, stockQuantity: e.target.value })
                          }
                          className="w-full min-h-[40px] px-3 py-1.5 rounded-lg border border-[#D7D0C0] bg-[#FAF7F2] text-xs font-mono"
                        />
                      </div>
                      <div className="sm:col-span-2 flex items-end gap-2">
                        <div className="flex-1">
                          <label className="block text-[11px] text-[#5A665E] mb-1">
                            Description
                          </label>
                          <input
                            type="text"
                            value={editDishForm.description}
                            onChange={(e) =>
                              setEditDishForm({ ...editDishForm, description: e.target.value })
                            }
                            className="w-full min-h-[40px] px-3 py-1.5 rounded-lg border border-[#D7D0C0] bg-[#FAF7F2] text-xs"
                          />
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleSaveDishEdit(dish.id)}
                          className="min-h-[40px] px-4 py-1.5 rounded-lg bg-[#163829] text-white text-xs font-semibold"
                        >
                          Enregistrer
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 5: SETTINGS */}
      {dashboard && activeTab === 'settings' && settingsForm && (
        <form
          onSubmit={handleSaveSettings}
          className="bg-white p-6 rounded-xl border border-[#E5DEC9] space-y-5 max-w-3xl"
        >
          <h2 className="font-display text-2xl font-semibold text-[#163829]">
            Paramètres du restaurant
          </h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium mb-1.5">
                Frais de livraison à Brazzaville (FCFA)
              </label>
              <input
                type="number"
                min={0}
                step={100}
                value={settingsForm.deliveryFeeXaf}
                onChange={(e) =>
                  setSettingsForm({ ...settingsForm, deliveryFeeXaf: e.target.value })
                }
                className="w-full min-h-[44px] px-3.5 py-2 rounded-lg border border-[#D7D0C0] bg-[#FAF7F2] text-sm font-mono"
              />
            </div>

            <div>
              <label className="block text-xs font-medium mb-1.5">
                Numéro WhatsApp (démonstration)
              </label>
              <input
                type="text"
                value={settingsForm.whatsappDemoNumber}
                onChange={(e) =>
                  setSettingsForm({ ...settingsForm, whatsappDemoNumber: e.target.value })
                }
                className="w-full min-h-[44px] px-3.5 py-2 rounded-lg border border-[#D7D0C0] bg-[#FAF7F2] text-sm font-mono"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium mb-1.5">Adresse fictive affichée</label>
            <input
              type="text"
              value={settingsForm.address}
              onChange={(e) => setSettingsForm({ ...settingsForm, address: e.target.value })}
              className="w-full min-h-[44px] px-3.5 py-2 rounded-lg border border-[#D7D0C0] bg-[#FAF7F2] text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-medium mb-1.5">Horaires d’ouverture</label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {settingsForm.openingHours.map((item, idx) => (
                <div key={item.day} className="flex items-center gap-2">
                  <span className="w-24 text-xs font-medium text-[#5A665E]">{item.day}</span>
                  <input
                    type="text"
                    value={item.hours}
                    onChange={(e) => {
                      const next = [...settingsForm.openingHours];
                      next[idx] = { ...next[idx], hours: e.target.value };
                      setSettingsForm({ ...settingsForm, openingHours: next });
                    }}
                    className="flex-1 min-h-[40px] px-3 py-1.5 rounded-lg border border-[#D7D0C0] bg-[#FAF7F2] text-xs font-mono"
                  />
                </div>
              ))}
            </div>
          </div>

          <button
            type="submit"
            disabled={savingSettings}
            className="min-h-[48px] px-6 py-2.5 rounded-lg bg-[#163829] hover:bg-[#1E4A36] text-[#FAF7F2] text-sm font-semibold"
          >
            {savingSettings ? 'Enregistrement...' : 'Enregistrer les paramètres'}
          </button>
        </form>
      )}
    </section>
  );
}
