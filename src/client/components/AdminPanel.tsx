import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  BedDouble,
  Calendar,
  Check,
  Download,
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
  HotelBookingStatus,
  HotelRoom,
  PaymentMethodConfig,
  PaymentStatus,
  ReservationStatus,
  RestaurantSettings,
  TransactionKind,
} from '../../shared/types';
import {
  assignTransactionPaymentLinkAdmin,
  createDishAdmin,
  createRoomAdmin,
  deleteDishAdmin,
  deleteRoomAdmin,
  getAdminAuthStatus,
  getAdminDashboard,
  loginAdmin,
  setupAdminPassword,
  updateDishAdmin,
  updateHotelBookingStatusAdmin,
  updateOrderFulfillment,
  updateReservationStatus,
  updateRoomAdmin,
  updateSettingsAdmin,
  verifyTransactionPaymentManualAdmin,
  type AdminDashboardData,
  type AppRuntimeMode,
} from '../api';
import {
  formatBrazzavilleDateTime,
  formatXaf,
  getFulfillmentStatusLabel,
  getHotelBookingStatusMeta,
  getPaymentStatusMeta,
  getReservationStatusMeta,
} from '../format';
import { downloadHotelBookingReceiptPdf, downloadOrderReceiptPdf } from '../receiptPdf';

interface AdminPanelProps {
  runtimeMode: AppRuntimeMode;
  onRestaurantUpdated: () => void;
}

type AdminTab = 'dashboard' | 'orders' | 'hotel' | 'reservations' | 'menu' | 'settings';

export function AdminPanel({ runtimeMode, onRestaurantUpdated }: AdminPanelProps) {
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

  // Orders & Hotel transaction selection
  const [orderFilter, setOrderFilter] = useState<'all' | 'real' | 'simulation'>('all');
  const [selectedOrderNumber, setSelectedOrderNumber] = useState<string | null>(null);
  const [selectedHotelBookingNum, setSelectedHotelBookingNum] = useState<string | null>(null);

  const [linkForm, setLinkForm] = useState({
    url: '',
    note: '',
    methodId: '',
    externalRef: '',
  });
  const [verifyForm, setVerifyForm] = useState<{
    status: PaymentStatus;
    verifierName: string;
    verifierNote: string;
    externalRef: string;
  }>({
    status: 'payment_confirmed',
    verifierName: '',
    verifierNote: '',
    externalRef: '',
  });
  const [savingLink, setSavingLink] = useState(false);
  const [verifyingTx, setVerifyingTx] = useState(false);

  // Table Reservations notes
  const [resNotes, setResNotes] = useState<Record<string, string>>({});
  const [hotelNotes, setHotelNotes] = useState<Record<string, string>>({});

  // Categories
  const [newCategoryName, setNewCategoryName] = useState('');
  const [renamingCategory, setRenamingCategory] = useState<{ from: string; to: string } | null>(
    null
  );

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

  const [editingDishId, setEditingDishId] = useState<string | null>(null);
  const [editDishForm, setEditDishForm] = useState({
    priceXaf: '',
    stockQuantity: '',
    description: '',
    category: '',
  });

  // New room form & edit
  const [newRoom, setNewRoom] = useState({
    name: '',
    description: '',
    pricePerNightXaf: '55000',
    maxGuests: '2',
    totalUnits: '2',
    amenities: 'Climatisation, Wi-Fi, Petit déjeuner inclus',
  });
  const [creatingRoom, setCreatingRoom] = useState(false);

  // Settings & Payment Methods form
  const [settingsForm, setSettingsForm] = useState<{
    deliveryFeeXaf: string;
    address: string;
    tagline: string;
    whatsappDemoNumber: string;
    hotelEnabled: boolean;
    hotelCheckInTime: string;
    hotelCheckOutTime: string;
    openingHours: RestaurantSettings['openingHours'];
    paymentMethods: PaymentMethodConfig[];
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
        hotelEnabled: data.settings.hotelEnabled,
        hotelCheckInTime: data.settings.hotelCheckInTime,
        hotelCheckOutTime: data.settings.hotelCheckOutTime,
        openingHours: data.settings.openingHours,
        paymentMethods: data.settings.paymentMethods,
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
  const selectedBooking =
    dashboard?.hotelBookings.find((b) => b.bookingNumber === selectedHotelBookingNum) || null;

  useEffect(() => {
    if (activeTab === 'orders' && selectedOrder) {
      setLinkForm({
        url: selectedOrder.payment.paymentLinkUrl || '',
        note: selectedOrder.payment.paymentLinkNote || '',
        methodId: selectedOrder.payment.chosenMethodId || '',
        externalRef: selectedOrder.payment.externalTransactionRef || '',
      });
      setVerifyForm({
        status: selectedOrder.paymentStatus,
        verifierName: selectedOrder.payment.verifiedBy || '',
        verifierNote: selectedOrder.payment.verifierNote || '',
        externalRef: selectedOrder.payment.externalTransactionRef || '',
      });
    }
  }, [activeTab, selectedOrder?.orderNumber]);

  useEffect(() => {
    if (activeTab === 'hotel' && selectedBooking) {
      setLinkForm({
        url: selectedBooking.payment.paymentLinkUrl || '',
        note: selectedBooking.payment.paymentLinkNote || '',
        methodId: selectedBooking.payment.chosenMethodId || '',
        externalRef: selectedBooking.payment.externalTransactionRef || '',
      });
      setVerifyForm({
        status: selectedBooking.paymentStatus,
        verifierName: selectedBooking.payment.verifiedBy || '',
        verifierNote: selectedBooking.payment.verifierNote || '',
        externalRef: selectedBooking.payment.externalTransactionRef || '',
      });
    }
  }, [activeTab, selectedBooking?.bookingNumber]);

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

  const handleAssignLink = async (kind: TransactionKind, ref: string, e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    setSavingLink(true);
    setActionError(null);
    setActionNotice(null);
    try {
      await assignTransactionPaymentLinkAdmin(token, kind, ref, {
        paymentLinkUrl: linkForm.url,
        paymentLinkNote: linkForm.note,
        chosenMethodId: linkForm.methodId || undefined,
        externalTransactionRef: linkForm.externalRef || undefined,
      });
      setActionNotice(`Lien de paiement mis à jour pour ${ref}.`);
      await loadDashboard(token);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Enregistrement du lien impossible.');
    } finally {
      setSavingLink(false);
    }
  };

  const handleVerifyManual = async (kind: TransactionKind, ref: string, e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    setVerifyingTx(true);
    setActionError(null);
    setActionNotice(null);
    try {
      await verifyTransactionPaymentManualAdmin(token, kind, ref, {
        paymentStatus: verifyForm.status,
        verifierName: verifyForm.verifierName,
        verifierNote: verifyForm.verifierNote,
        externalTransactionRef: verifyForm.externalRef,
      });
      setActionNotice(`Vérification manuelle enregistrée pour ${ref}.`);
      await loadDashboard(token);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Vérification impossible.');
    } finally {
      setVerifyingTx(false);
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

  const handleUpdateHotelBookingStatus = async (
    bookingNumber: string,
    status: HotelBookingStatus
  ) => {
    if (!token) return;
    setActionError(null);
    setActionNotice(null);
    try {
      await updateHotelBookingStatusAdmin(
        token,
        bookingNumber,
        status,
        hotelNotes[bookingNumber] || ''
      );
      setActionNotice(`Réservation hôtel ${bookingNumber} mise à jour.`);
      await loadDashboard(token);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Mise à jour impossible.');
    }
  };

  const handleToggleHotelModule = async () => {
    if (!token || !dashboard) return;
    setActionError(null);
    setActionNotice(null);
    try {
      const next = !dashboard.settings.hotelEnabled;
      await updateSettingsAdmin(token, { hotelEnabled: next });
      setActionNotice(next ? 'Module Hôtel activé.' : 'Module Hôtel désactivé.');
      await loadDashboard(token);
      onRestaurantUpdated();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Modification impossible.');
    }
  };

  const handleCreateRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    setCreatingRoom(true);
    setActionError(null);
    try {
      await createRoomAdmin(token, {
        name: newRoom.name,
        description: newRoom.description,
        pricePerNightXaf: Number(newRoom.pricePerNightXaf),
        maxGuests: Number(newRoom.maxGuests),
        totalUnits: Number(newRoom.totalUnits),
        amenities: newRoom.amenities
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
      });
      setNewRoom({
        name: '',
        description: '',
        pricePerNightXaf: '55000',
        maxGuests: '2',
        totalUnits: '2',
        amenities: 'Climatisation, Wi-Fi, Petit déjeuner inclus',
      });
      setActionNotice('Nouvelle chambre ajoutée.');
      await loadDashboard(token);
      onRestaurantUpdated();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Création impossible.');
    } finally {
      setCreatingRoom(false);
    }
  };

  const handleToggleRoomAvailability = async (room: HotelRoom) => {
    if (!token) return;
    setActionError(null);
    try {
      await updateRoomAdmin(token, room.id, { available: !room.available });
      await loadDashboard(token);
      onRestaurantUpdated();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Modification impossible.');
    }
  };

  const handleDeleteRoom = async (room: HotelRoom) => {
    if (!token) return;
    setActionError(null);
    try {
      await deleteRoomAdmin(token, room.id);
      setActionNotice(`Chambre « ${room.name} » supprimée.`);
      await loadDashboard(token);
      onRestaurantUpdated();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Suppression impossible.');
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
        hotelEnabled: settingsForm.hotelEnabled,
        hotelCheckInTime: settingsForm.hotelCheckInTime,
        hotelCheckOutTime: settingsForm.hotelCheckOutTime,
        openingHours: settingsForm.openingHours,
        paymentMethods: settingsForm.paymentMethods,
      });
      setActionNotice('Paramètres et moyens de paiement enregistrés.');
      await loadDashboard(token);
      onRestaurantUpdated();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Enregistrement impossible.');
    } finally {
      setSavingSettings(false);
    }
  };

  // Auth Gate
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
                DEMO) ne dispose d’aucun serveur backend. Aucune authentification réelle n’est
                appliquée dans le navigateur et les modifications restent uniquement dans votre{' '}
                <code className="font-mono">localStorage</code>.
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

  const renderPaymentManagementBlock = (
    kind: TransactionKind,
    ref: string,
    paymentStatus: PaymentStatus,
    payment: NonNullable<typeof selectedOrder>['payment']
  ) => {
    const meta = getPaymentStatusMeta(paymentStatus, payment.isSimulation);
    return (
      <div className="space-y-4">
        <div className={`p-3.5 rounded-xl border space-y-1.5 text-xs ${meta.toneClass}`}>
          <div className="flex items-center justify-between">
            <span className="font-semibold">{meta.label}</span>
            {paymentStatus === 'payment_confirmed' && !payment.isSimulation && (
              <ShieldCheck className="w-4 h-4" />
            )}
          </div>
          <p>{meta.description}</p>
          {payment.verifiedBy && payment.verifiedAt && (
            <p className="font-medium">
              Vérifié par <strong>{payment.verifiedBy}</strong> le{' '}
              {formatBrazzavilleDateTime(payment.verifiedAt)}
            </p>
          )}
        </div>

        {/* Assign valid HTTPS Payment Link */}
        <form
          onSubmit={(e) => void handleAssignLink(kind, ref, e)}
          className="p-4 rounded-xl bg-[#FAF7F2] border border-[#E5DEC9] space-y-3"
        >
          <p className="text-xs font-semibold text-[#163829] flex items-center gap-1.5">
            <Link2 className="w-4 h-4" />
            <span>Associer un lien de paiement HTTPS valide</span>
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <div>
              <label className="block text-[11px] text-[#5A665E] mb-1">Moyen de paiement</label>
              <select
                value={linkForm.methodId}
                onChange={(e) => setLinkForm({ ...linkForm, methodId: e.target.value })}
                className="w-full min-h-[40px] px-2.5 py-1.5 rounded-lg border border-[#D7D0C0] bg-white text-xs"
              >
                <option value="">-- Conserver --</option>
                {dashboard?.settings.paymentMethods.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] text-[#5A665E] mb-1">
                Référence transaction (optionnel)
              </label>
              <input
                type="text"
                placeholder="Ex: MOMO-..."
                value={linkForm.externalRef}
                onChange={(e) => setLinkForm({ ...linkForm, externalRef: e.target.value })}
                className="w-full min-h-[40px] px-3 py-1.5 rounded-lg border border-[#D7D0C0] bg-white text-xs font-mono"
              />
            </div>
          </div>
          <div>
            <label className="block text-[11px] text-[#5A665E] mb-1">
              URL du lien de paiement (HTTPS uniquement — ne jamais inventer)
            </label>
            <input
              type="url"
              placeholder="https://..."
              value={linkForm.url}
              onChange={(e) => setLinkForm({ ...linkForm, url: e.target.value })}
              className="w-full min-h-[40px] px-3 py-1.5 rounded-lg border border-[#D7D0C0] bg-white text-xs font-mono"
            />
          </div>
          <div>
            <label className="block text-[11px] text-[#5A665E] mb-1">
              Note affichée au client (optionnel)
            </label>
            <input
              type="text"
              placeholder="Ex: Lien valable 24h"
              value={linkForm.note}
              onChange={(e) => setLinkForm({ ...linkForm, note: e.target.value })}
              className="w-full min-h-[40px] px-3 py-1.5 rounded-lg border border-[#D7D0C0] bg-white text-xs"
            />
          </div>
          <button
            type="submit"
            disabled={savingLink}
            className="min-h-[40px] px-4 py-1.5 rounded-lg bg-[#163829] hover:bg-[#1E4A36] text-white text-xs font-semibold"
          >
            {savingLink ? 'Enregistrement...' : 'Enregistrer et afficher au client'}
          </button>
        </form>

        {/* Manual Verification Form */}
        <form
          onSubmit={(e) => void handleVerifyManual(kind, ref, e)}
          className="p-4 rounded-xl bg-white border border-[#D7D0C0] space-y-3"
        >
          <p className="text-xs font-semibold text-[#163829] flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4 text-[#B68938]" />
            <span>Procédure de vérification manuelle du paiement</span>
          </p>
          <p className="text-[11px] text-[#5A665E]">
            Confirmez uniquement après avoir constaté l’encaissement réel (Mobile Money / caisse).
            Le nom du vérificateur et la date sont enregistrés sur le reçu PDF et le QR code.
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <div>
              <label className="block text-[11px] text-[#5A665E] mb-1">Statut vérifié</label>
              <select
                value={verifyForm.status}
                onChange={(e) =>
                  setVerifyForm({ ...verifyForm, status: e.target.value as PaymentStatus })
                }
                className="w-full min-h-[40px] px-2.5 py-1.5 rounded-lg border border-[#D7D0C0] bg-[#FAF7F2] text-xs"
              >
                <option value="awaiting_payment">En attente de paiement</option>
                <option value="payment_confirmed">Confirmé après vérification</option>
                <option value="payment_failed">Paiement échoué</option>
                <option value="payment_cancelled">Paiement annulé</option>
                <option value="refunded">Remboursé</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] text-[#5A665E] mb-1">
                Vérifié par (nom / rôle) *
              </label>
              <input
                type="text"
                placeholder="Ex: Caisse / Marc B."
                value={verifyForm.verifierName}
                onChange={(e) => setVerifyForm({ ...verifyForm, verifierName: e.target.value })}
                className="w-full min-h-[40px] px-3 py-1.5 rounded-lg border border-[#D7D0C0] bg-[#FAF7F2] text-xs"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <div>
              <label className="block text-[11px] text-[#5A665E] mb-1">
                Réf. opérateur / reçu externe
              </label>
              <input
                type="text"
                placeholder="Ex: TXN-88412"
                value={verifyForm.externalRef}
                onChange={(e) => setVerifyForm({ ...verifyForm, externalRef: e.target.value })}
                className="w-full min-h-[40px] px-3 py-1.5 rounded-lg border border-[#D7D0C0] bg-[#FAF7F2] text-xs font-mono"
              />
            </div>
            <div>
              <label className="block text-[11px] text-[#5A665E] mb-1">Note interne</label>
              <input
                type="text"
                placeholder="Ex: Reçu SMS MTN vérifié"
                value={verifyForm.verifierNote}
                onChange={(e) => setVerifyForm({ ...verifyForm, verifierNote: e.target.value })}
                className="w-full min-h-[40px] px-3 py-1.5 rounded-lg border border-[#D7D0C0] bg-[#FAF7F2] text-xs"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={verifyingTx}
            className="min-h-[40px] px-4 py-1.5 rounded-lg bg-[#163829] hover:bg-[#1E4A36] text-white text-xs font-semibold"
          >
            {verifyingTx ? 'Validation...' : 'Enregistrer la vérification'}
          </button>
        </form>
      </div>
    );
  };

  return (
    <section className="max-w-6xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      {runtimeMode === 'demo' && (
        <div className="p-3.5 rounded-xl bg-[#FCF7EC] border border-[#DEC895] text-xs text-[#7A5714]">
          <strong>ADMINISTRATION DE DÉMONSTRATION :</strong> modifications enregistrées localement
          dans votre navigateur (<code className="font-mono">localStorage</code>). Pour partager une
          base commune entre appareils et protéger l’accès, utilisez le serveur Node.js.
        </div>
      )}

      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#E5DEC9] pb-4">
        <div>
          <h1 className="font-display text-3xl font-semibold text-[#163829]">
            Administration — {dashboard?.settings.name || 'Le Jardin de Brazzaville'}
          </h1>
          <p className="text-xs text-[#5A665E]">
            Restaurant, Hôtel activable, liens de paiement manuels, vérifications et reçus PDF/QR.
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
            ['hotel', `Hôtel (${dashboard?.hotelBookings.length || 0})`],
            ['reservations', `Tables (${dashboard?.reservations.length || 0})`],
            ['menu', `Menu (${dashboard?.dishes.length || 0})`],
            ['settings', 'Paiements & Paramètres'],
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
              <p className="text-xs text-[#5A665E]">Recettes vérifiées</p>
              <p className="font-mono text-2xl font-bold text-[#163829] tabular-nums mt-1">
                {formatXaf(dashboard.stats.confirmedRealRevenueXaf)}
              </p>
              <p className="text-xs text-[#5A665E] mt-1">
                Confirmées manuellement (Resto + Hôtel)
              </p>
            </div>
            <div className="bg-white p-5 rounded-xl border border-[#E5DEC9]">
              <p className="text-xs text-[#5A665E]">Séjours Hôtel</p>
              <p className="font-mono text-2xl font-bold text-[#163829] tabular-nums mt-1">
                {dashboard.stats.pendingHotelBookingsCount}
              </p>
              <p className="text-xs text-[#5A665E] mt-1">
                en attente · {dashboard.stats.confirmedHotelBookingsCount} confirmé(s)
              </p>
            </div>
            <div className="bg-[#FCF7EC] p-5 rounded-xl border border-[#DEC895]">
              <p className="text-xs text-[#7A5714]">Tests Simulation / Démo</p>
              <p className="font-mono text-2xl font-bold text-[#7A5714] tabular-nums mt-1">
                {dashboard.stats.simulationOrdersCount}
              </p>
              <p className="text-xs text-[#7A5714] mt-1">Aucun argent réel transféré</p>
            </div>
          </div>

          <div className="bg-white p-5 rounded-xl border border-[#E5DEC9] flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1">
              <p className="text-sm font-semibold text-[#163829] flex items-center gap-2">
                <BedDouble className="w-4 h-4" />
                <span>Module Hôtel : {dashboard.settings.hotelEnabled ? 'Activé' : 'Désactivé'}</span>
              </p>
              <p className="text-xs text-[#5A665E]">
                {dashboard.rooms.length} catégorie(s) de chambres configurée(s) · Vérification
                anti-double-réservation active.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void handleToggleHotelModule()}
              className="min-h-[42px] px-4 py-2 rounded-lg border border-[#163829] text-[#163829] hover:bg-[#F3EFE6] text-xs font-semibold"
            >
              {dashboard.settings.hotelEnabled ? 'Désactiver le module Hôtel' : 'Activer le module Hôtel'}
            </button>
          </div>
        </div>
      )}

      {/* TAB 2: RESTAURANT ORDERS */}
      {dashboard && activeTab === 'orders' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                ['all', 'Toutes'],
                ['real', 'Réelles'],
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
            <div className="lg:col-span-5 bg-white rounded-xl border border-[#E5DEC9] divide-y divide-[#E5DEC9]">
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

            <div className="lg:col-span-7">
              {selectedOrder ? (
                <div className="bg-white p-5 rounded-xl border border-[#E5DEC9] space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-2 border-b border-[#E5DEC9] pb-3">
                    <div>
                      <p className="font-mono text-base font-bold text-[#163829]">
                        {selectedOrder.orderNumber}
                      </p>
                      <p className="text-xs text-[#5A665E]">
                        Reçu <span className="font-mono">{selectedOrder.receiptNumber}</span> · Code
                        client <span className="font-mono">{selectedOrder.accessCode}</span>
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-base font-bold text-[#163829] tabular-nums">
                        {formatXaf(selectedOrder.totalXaf)}
                      </span>
                      <button
                        type="button"
                        onClick={() => void downloadOrderReceiptPdf(selectedOrder, dashboard.settings)}
                        className="min-h-[38px] px-3 py-1.5 rounded-lg border border-[#163829] text-[#163829] text-xs font-semibold inline-flex items-center gap-1.5"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>PDF</span>
                      </button>
                    </div>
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
                  </div>

                  <div className="border-t border-[#E5DEC9] pt-3 space-y-1 text-xs">
                    {selectedOrder.items.map((i) => (
                      <div key={i.dishId} className="flex justify-between">
                        <span>
                          {i.quantity} × {i.name}
                        </span>
                        <span className="font-mono tabular-nums">{formatXaf(i.lineTotalXaf)}</span>
                      </div>
                    ))}
                  </div>

                  {renderPaymentManagementBlock(
                    'order',
                    selectedOrder.orderNumber,
                    selectedOrder.paymentStatus,
                    selectedOrder.payment
                  )}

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
                  Sélectionnez une commande pour associer un lien de paiement, enregistrer une
                  vérification manuelle ou télécharger le reçu PDF.
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: HOTEL BOOKINGS & ROOMS */}
      {dashboard && activeTab === 'hotel' && (
        <div className="space-y-6">
          {/* Hotel Bookings */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-5 bg-white rounded-xl border border-[#E5DEC9] divide-y divide-[#E5DEC9]">
              <div className="p-4 border-b border-[#E5DEC9] flex items-center justify-between">
                <h2 className="font-display text-xl font-semibold text-[#163829]">
                  Réservations de chambres
                </h2>
                <button
                  type="button"
                  onClick={() => void handleToggleHotelModule()}
                  className="text-xs font-semibold text-[#163829] underline"
                >
                  {dashboard.settings.hotelEnabled ? 'Désactiver module' : 'Activer module'}
                </button>
              </div>
              {dashboard.hotelBookings.length === 0 ? (
                <p className="p-6 text-sm text-[#5A665E]">Aucune réservation hôtel enregistrée.</p>
              ) : (
                dashboard.hotelBookings.map((b) => {
                  const stMeta = getHotelBookingStatusMeta(b.status);
                  const pMeta = getPaymentStatusMeta(b.paymentStatus, b.payment.isSimulation);
                  return (
                    <button
                      key={b.id}
                      type="button"
                      onClick={() => setSelectedHotelBookingNum(b.bookingNumber)}
                      className={`w-full text-left p-4 hover:bg-[#FAF7F2] transition-colors space-y-1 ${
                        selectedHotelBookingNum === b.bookingNumber ? 'bg-[#F5F1E8]' : ''
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-sm font-semibold text-[#163829]">
                          {b.bookingNumber}
                        </span>
                        <span className={`px-2 py-0.5 rounded border text-[11px] ${stMeta.toneClass}`}>
                          {stMeta.label}
                        </span>
                      </div>
                      <p className="text-xs font-medium text-[#1A241E]">
                        {b.roomName} · {b.customerName}
                      </p>
                      <div className="flex items-center justify-between text-[11px] text-[#5A665E]">
                        <span className="font-mono">
                          {b.checkIn} → {b.checkOut}
                        </span>
                        <span>{pMeta.label}</span>
                      </div>
                    </button>
                  );
                })
              )}
            </div>

            <div className="lg:col-span-7">
              {selectedBooking ? (
                <div className="bg-white p-5 rounded-xl border border-[#E5DEC9] space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-2 border-b border-[#E5DEC9] pb-3">
                    <div>
                      <p className="font-mono text-base font-bold text-[#163829]">
                        {selectedBooking.bookingNumber}
                      </p>
                      <p className="text-xs text-[#5A665E]">
                        Reçu <span className="font-mono">{selectedBooking.receiptNumber}</span> · Code{' '}
                        <span className="font-mono">{selectedBooking.accessCode}</span>
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-base font-bold text-[#163829] tabular-nums">
                        {formatXaf(selectedBooking.totalXaf)}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          void downloadHotelBookingReceiptPdf(selectedBooking, dashboard.settings)
                        }
                        className="min-h-[38px] px-3 py-1.5 rounded-lg border border-[#163829] text-[#163829] text-xs font-semibold inline-flex items-center gap-1.5"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>PDF</span>
                      </button>
                    </div>
                  </div>

                  <div className="text-xs space-y-1 text-[#404C44]">
                    <p>
                      <strong>Chambre :</strong> {selectedBooking.roomName} ({selectedBooking.nights}{' '}
                      nuit(s), {selectedBooking.guests} pers.)
                    </p>
                    <p>
                      <strong>Dates :</strong>{' '}
                      <span className="font-mono">
                        {selectedBooking.checkIn} → {selectedBooking.checkOut}
                      </span>
                    </p>
                    <p>
                      <strong>Voyageur :</strong> {selectedBooking.customerName} (
                      <span className="font-mono">{selectedBooking.customerPhone}</span>)
                    </p>
                  </div>

                  {/* Status actions */}
                  <div className="p-3.5 rounded-xl bg-[#FAF7F2] border border-[#E5DEC9] space-y-2.5">
                    <p className="text-xs font-semibold text-[#163829]">Statut du séjour</p>
                    <div className="flex flex-wrap gap-2">
                      {(
                        [
                          ['confirmed', 'Confirmer'],
                          ['pending', 'En attente'],
                          ['refused', 'Refuser'],
                          ['cancelled', 'Annuler'],
                        ] as [HotelBookingStatus, string][]
                      ).map(([st, lbl]) => (
                        <button
                          key={st}
                          type="button"
                          onClick={() =>
                            void handleUpdateHotelBookingStatus(selectedBooking.bookingNumber, st)
                          }
                          className={`min-h-[38px] px-3 py-1.5 rounded-lg border text-xs font-semibold ${
                            selectedBooking.status === st
                              ? 'bg-[#163829] text-white border-[#163829]'
                              : 'bg-white text-[#1A241E] border-[#D7D0C0]'
                          }`}
                        >
                          {lbl}
                        </button>
                      ))}
                    </div>
                    <input
                      type="text"
                      placeholder="Note de réception affichée au client..."
                      value={
                        hotelNotes[selectedBooking.bookingNumber] ??
                        selectedBooking.adminNote ??
                        ''
                      }
                      onChange={(e) =>
                        setHotelNotes({
                          ...hotelNotes,
                          [selectedBooking.bookingNumber]: e.target.value,
                        })
                      }
                      className="w-full min-h-[38px] px-3 py-1.5 rounded-lg border border-[#D7D0C0] bg-white text-xs"
                    />
                  </div>

                  {renderPaymentManagementBlock(
                    'hotel_booking',
                    selectedBooking.bookingNumber,
                    selectedBooking.paymentStatus,
                    selectedBooking.payment
                  )}
                </div>
              ) : (
                <div className="bg-white p-6 rounded-xl border border-[#E5DEC9] text-sm text-[#5A665E]">
                  Sélectionnez une réservation hôtel pour gérer son statut, associer un lien de
                  paiement ou vérifier manuellement le règlement.
                </div>
              )}
            </div>
          </div>

          {/* Hotel Rooms Management */}
          <div className="bg-white p-5 rounded-xl border border-[#E5DEC9] space-y-5">
            <h2 className="font-display text-2xl font-semibold text-[#163829]">
              Chambres configurées ({dashboard.rooms.length})
            </h2>

            <form
              onSubmit={handleCreateRoom}
              className="p-4 rounded-xl bg-[#FAF7F2] border border-[#E5DEC9] space-y-3"
            >
              <p className="text-xs font-semibold text-[#163829]">Ajouter une chambre</p>
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                <input
                  type="text"
                  required
                  placeholder="Nom de la chambre"
                  value={newRoom.name}
                  onChange={(e) => setNewRoom({ ...newRoom, name: e.target.value })}
                  className="sm:col-span-2 min-h-[42px] px-3 py-1.5 rounded-lg border border-[#D7D0C0] bg-white text-xs"
                />
                <input
                  type="number"
                  required
                  min={1000}
                  step={500}
                  placeholder="Tarif/nuit FCFA"
                  value={newRoom.pricePerNightXaf}
                  onChange={(e) => setNewRoom({ ...newRoom, pricePerNightXaf: e.target.value })}
                  className="min-h-[42px] px-3 py-1.5 rounded-lg border border-[#D7D0C0] bg-white text-xs font-mono"
                />
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="number"
                    min={1}
                    max={10}
                    title="Personnes max"
                    value={newRoom.maxGuests}
                    onChange={(e) => setNewRoom({ ...newRoom, maxGuests: e.target.value })}
                    className="min-h-[42px] px-2.5 py-1.5 rounded-lg border border-[#D7D0C0] bg-white text-xs font-mono"
                  />
                  <input
                    type="number"
                    min={1}
                    max={50}
                    title="Unités disponibles"
                    value={newRoom.totalUnits}
                    onChange={(e) => setNewRoom({ ...newRoom, totalUnits: e.target.value })}
                    className="min-h-[42px] px-2.5 py-1.5 rounded-lg border border-[#D7D0C0] bg-white text-xs font-mono"
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <input
                  type="text"
                  required
                  placeholder="Description"
                  value={newRoom.description}
                  onChange={(e) => setNewRoom({ ...newRoom, description: e.target.value })}
                  className="min-h-[42px] px-3 py-1.5 rounded-lg border border-[#D7D0C0] bg-white text-xs"
                />
                <input
                  type="text"
                  placeholder="Équipements séparés par des virgules"
                  value={newRoom.amenities}
                  onChange={(e) => setNewRoom({ ...newRoom, amenities: e.target.value })}
                  className="min-h-[42px] px-3 py-1.5 rounded-lg border border-[#D7D0C0] bg-white text-xs"
                />
              </div>
              <button
                type="submit"
                disabled={creatingRoom}
                className="min-h-[42px] px-4 py-1.5 rounded-lg bg-[#163829] text-white text-xs font-semibold"
              >
                {creatingRoom ? 'Ajout...' : 'Ajouter la chambre'}
              </button>
            </form>

            <div className="divide-y divide-[#E5DEC9]">
              {dashboard.rooms.map((room) => (
                <div
                  key={room.id}
                  className="py-3.5 flex flex-wrap items-center justify-between gap-3"
                >
                  <div>
                    <p className="font-semibold text-sm text-[#1A241E]">{room.name}</p>
                    <p className="text-xs text-[#5A665E]">
                      <span className="font-mono">{formatXaf(room.pricePerNightXaf)}</span> / nuit ·
                      Max {room.maxGuests} pers. · {room.totalUnits} unité(s)
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleToggleRoomAvailability(room)}
                      className={`min-h-[38px] px-3 py-1 rounded-lg border text-xs font-semibold ${
                        room.available
                          ? 'bg-[#E2EFE8] text-[#163829] border-[#B4D4C3]'
                          : 'bg-[#F9E6E4] text-[#8C2B25] border-[#E7C0BC]'
                      }`}
                    >
                      {room.available ? 'Ouverte' : 'Fermée'}
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDeleteRoom(room)}
                      className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg border border-[#E5DEC9] text-[#8C2B25] hover:bg-[#F9E6E4]"
                      aria-label={`Supprimer ${room.name}`}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: TABLE RESERVATIONS */}
      {dashboard && activeTab === 'reservations' && (
        <div className="bg-white rounded-xl border border-[#E5DEC9] divide-y divide-[#E5DEC9]">
          {dashboard.reservations.length === 0 ? (
            <p className="p-6 text-sm text-[#5A665E]">Aucune demande de réservation de table.</p>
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

                  <input
                    type="text"
                    placeholder="Note de réponse affichée au client (ex: Table 4 réservée)"
                    value={resNotes[resItem.reservationNumber] ?? resItem.adminNote ?? ''}
                    onChange={(e) =>
                      setResNotes({ ...resNotes, [resItem.reservationNumber]: e.target.value })
                    }
                    className="w-full min-h-[40px] px-3 py-1.5 rounded-lg border border-[#D7D0C0] bg-[#FAF7F2] text-xs"
                  />
                </div>
              );
            })
          )}
        </div>
      )}

      {/* TAB 5: MENU & CATEGORIES */}
      {dashboard && activeTab === 'menu' && (
        <div className="space-y-6">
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

      {/* TAB 6: PAYMENT METHODS & GENERAL SETTINGS */}
      {dashboard && activeTab === 'settings' && settingsForm && (
        <form
          onSubmit={handleSaveSettings}
          className="space-y-6 max-w-4xl"
        >
          <div className="bg-white p-6 rounded-xl border border-[#E5DEC9] space-y-4">
            <div>
              <h2 className="font-display text-2xl font-semibold text-[#163829]">
                Moyens de paiement configurables (par lien uniquement)
              </h2>
              <p className="text-xs text-[#5A665E] mt-1">
                Activez MTN Mobile Money ou Airtel Money uniquement lorsque vous disposez de liens
                de paiement valides à transmettre aux clients. Ne renseignez jamais de lien inventé.
              </p>
            </div>

            <div className="space-y-3">
              {settingsForm.paymentMethods.map((method, idx) => (
                <div
                  key={method.id}
                  className="p-4 rounded-xl bg-[#FAF7F2] border border-[#E5DEC9] space-y-2.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="inline-flex items-center gap-2 text-sm font-semibold text-[#163829] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={method.enabled}
                        onChange={(e) => {
                          const next = [...settingsForm.paymentMethods];
                          next[idx] = { ...next[idx], enabled: e.target.checked };
                          setSettingsForm({ ...settingsForm, paymentMethods: next });
                        }}
                        className="w-4 h-4 accent-[#163829]"
                      />
                      <span>{method.label}</span>
                    </label>
                    <span className="font-mono text-[11px] text-[#5A665E]">
                      {method.providerCode}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-[11px] text-[#5A665E] mb-1">
                        Lien HTTPS par défaut (optionnel — laisser vide si généré par dossier)
                      </label>
                      <input
                        type="url"
                        placeholder="https://..."
                        value={method.defaultPaymentLinkUrl || ''}
                        onChange={(e) => {
                          const next = [...settingsForm.paymentMethods];
                          next[idx] = {
                            ...next[idx],
                            defaultPaymentLinkUrl: e.target.value || null,
                          };
                          setSettingsForm({ ...settingsForm, paymentMethods: next });
                        }}
                        className="w-full min-h-[38px] px-3 py-1 rounded-lg border border-[#D7D0C0] bg-white text-xs font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-[#5A665E] mb-1">
                        Instructions affichées au client
                      </label>
                      <input
                        type="text"
                        value={method.instructions}
                        onChange={(e) => {
                          const next = [...settingsForm.paymentMethods];
                          next[idx] = { ...next[idx], instructions: e.target.value };
                          setSettingsForm({ ...settingsForm, paymentMethods: next });
                        }}
                        className="w-full min-h-[38px] px-3 py-1 rounded-lg border border-[#D7D0C0] bg-white text-xs"
                      />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="bg-white p-6 rounded-xl border border-[#E5DEC9] space-y-5">
            <h2 className="font-display text-2xl font-semibold text-[#163829]">
              Paramètres restaurant & hôtel
            </h2>

            <div className="p-3.5 rounded-xl bg-[#FAF7F2] border border-[#E5DEC9] flex flex-wrap items-center justify-between gap-3">
              <label className="inline-flex items-center gap-2 text-sm font-semibold text-[#163829] cursor-pointer">
                <input
                  type="checkbox"
                  checked={settingsForm.hotelEnabled}
                  onChange={(e) =>
                    setSettingsForm({ ...settingsForm, hotelEnabled: e.target.checked })
                  }
                  className="w-4 h-4 accent-[#163829]"
                />
                <span>Activer le module Hôtel (chambres & séjours)</span>
              </label>
              <div className="flex items-center gap-2 text-xs">
                <span>Arrivée :</span>
                <input
                  type="text"
                  value={settingsForm.hotelCheckInTime}
                  onChange={(e) =>
                    setSettingsForm({ ...settingsForm, hotelCheckInTime: e.target.value })
                  }
                  className="w-20 px-2 py-1 rounded border border-[#D7D0C0] bg-white font-mono"
                />
                <span>Départ :</span>
                <input
                  type="text"
                  value={settingsForm.hotelCheckOutTime}
                  onChange={(e) =>
                    setSettingsForm({ ...settingsForm, hotelCheckOutTime: e.target.value })
                  }
                  className="w-20 px-2 py-1 rounded border border-[#D7D0C0] bg-white font-mono"
                />
              </div>
            </div>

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
              <label className="block text-xs font-medium mb-1.5">Adresse affichée</label>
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
          </div>
        </form>
      )}
    </section>
  );
}
