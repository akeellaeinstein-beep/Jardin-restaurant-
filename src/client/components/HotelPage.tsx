import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  BedDouble,
  CalendarDays,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Loader2,
  QrCode,
  Search,
  ShieldCheck,
  Users,
} from 'lucide-react';
import type {
  HotelRoom,
  PaymentStatus,
  PublicHotelBookingView,
  RestaurantSettings,
} from '../../shared/types';
import { addDaysIso, computeStayNights, getTodayBrazzavilleIso } from '../../shared/hotelUtils';
import {
  checkHotelAvailability,
  createHotelBooking,
  getHotelBooking,
  simulateTransactionUi,
  updateTransactionPaymentMethod,
  type AppRuntimeMode,
  type RoomAvailabilityResult,
} from '../api';
import {
  formatBrazzavilleDateTime,
  formatXaf,
  getHotelBookingStatusMeta,
  getPaymentStatusMeta,
  resolveAssetUrl,
} from '../format';
import { downloadHotelBookingReceiptPdf } from '../receiptPdf';

interface HotelPageProps {
  runtimeMode: AppRuntimeMode;
  settings: RestaurantSettings;
  rooms: HotelRoom[];
  onOpenVerifyToken: (token: string) => void;
}

export function HotelPage({
  runtimeMode,
  settings,
  rooms,
  onOpenVerifyToken,
}: HotelPageProps) {
  const today = getTodayBrazzavilleIso();
  const [checkIn, setCheckIn] = useState(() => addDaysIso(today, 1));
  const [checkOut, setCheckOut] = useState(() => addDaysIso(today, 3));
  const [guests, setGuests] = useState(2);

  const [availability, setAvailability] = useState<RoomAvailabilityResult[] | null>(null);
  const [checkingAvail, setCheckingAvail] = useState(false);
  const [availError, setAvailError] = useState<string | null>(null);

  const [selectedRoomId, setSelectedRoomId] = useState<string | null>(null);
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [notes, setNotes] = useState('');

  const enabledMethods = settings.paymentMethods.filter((m) => m.enabled);
  const [paymentMethodId, setPaymentMethodId] = useState<string>(enabledMethods[0]?.id || '');
  const [submissionToken, setSubmissionToken] = useState(() => crypto.randomUUID());

  const [submitting, setSubmitting] = useState(false);
  const [bookingError, setBookingError] = useState<string | null>(null);
  const [createdBooking, setCreatedBooking] = useState<PublicHotelBookingView | null>(null);
  const [accessCode, setAccessCode] = useState('');
  const [copied, setCopied] = useState(false);
  const [pdfBusy, setPdfBusy] = useState(false);

  // Lookup existing hotel booking
  const [lookupRef, setLookupRef] = useState('');
  const [lookupSecret, setLookupSecret] = useState('');
  const [lookupBusy, setLookupBusy] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);

  useEffect(() => {
    if (!enabledMethods.some((m) => m.id === paymentMethodId)) {
      setPaymentMethodId(enabledMethods[0]?.id || '');
    }
  }, [enabledMethods, paymentMethodId]);

  const runAvailabilityCheck = async (ci = checkIn, co = checkOut, g = guests) => {
    setAvailError(null);
    setCheckingAvail(true);
    try {
      const res = await checkHotelAvailability({ checkIn: ci, checkOut: co, guests: g });
      setAvailability(res.availability);
    } catch (err) {
      setAvailError(err instanceof Error ? err.message : 'Vérification impossible.');
      setAvailability(null);
    } finally {
      setCheckingAvail(false);
    }
  };

  useEffect(() => {
    if (settings.hotelEnabled) {
      void runAvailabilityCheck();
    }
  }, [settings.hotelEnabled]);

  if (!settings.hotelEnabled) {
    return (
      <section className="max-w-3xl mx-auto px-4 sm:px-6 py-12">
        <div className="bg-white p-8 rounded-2xl border border-[#E5DEC9] text-center space-y-3">
          <BedDouble className="w-8 h-8 text-[#5A665E] mx-auto" />
          <h1 className="font-display text-3xl font-semibold text-[#163829]">
            Module Hôtel désactivé
          </h1>
          <p className="text-sm text-[#5A665E]">
            La réservation de chambres est actuellement désactivée dans les paramètres de
            l’établissement. Activez-la depuis l’espace Administration pour l’utiliser.
          </p>
        </div>
      </section>
    );
  }

  const nightsPreview = computeStayNights(checkIn, checkOut);
  const activeSelection = availability?.find((a) => a.room.id === selectedRoomId) || null;

  const handleBookRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedRoomId) return;
    setBookingError(null);
    setSubmitting(true);
    try {
      const res = await createHotelBooking({
        roomId: selectedRoomId,
        checkIn,
        checkOut,
        guests,
        customerName: customerName.trim(),
        customerPhone: customerPhone.trim(),
        customerEmail: customerEmail.trim() || undefined,
        notes: notes.trim() || undefined,
        paymentMethodId: paymentMethodId || undefined,
        clientSubmissionToken: submissionToken,
      });
      setCreatedBooking(res.booking);
      setAccessCode(res.accessCode);
      setSubmissionToken(crypto.randomUUID());
      setSelectedRoomId(null);
      await runAvailabilityCheck();
    } catch (err) {
      setBookingError(err instanceof Error ? err.message : 'Réservation impossible.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleLookupBooking = async (e: React.FormEvent) => {
    e.preventDefault();
    setLookupError(null);
    setLookupBusy(true);
    try {
      const res = await getHotelBooking(lookupRef, lookupSecret);
      setCreatedBooking(res.booking);
      setAccessCode(lookupSecret.trim());
    } catch (err) {
      setLookupError(err instanceof Error ? err.message : 'Dossier introuvable.');
    } finally {
      setLookupBusy(false);
    }
  };

  const handleSwitchMethod = async (nextMethodId: string) => {
    if (!createdBooking) return;
    setBookingError(null);
    try {
      const isLast4 = /^\d{4}$/.test(accessCode.trim());
      const res = await updateTransactionPaymentMethod('hotel_booking', createdBooking.bookingNumber, {
        ...(isLast4 ? { phoneLast4: accessCode.trim() } : { accessCode }),
        paymentMethodId: nextMethodId,
      });
      if (res.booking) setCreatedBooking(res.booking);
    } catch (err) {
      setBookingError(err instanceof Error ? err.message : 'Changement de moyen impossible.');
    }
  };

  const handleSimulateUi = async (outcome: PaymentStatus) => {
    if (!createdBooking) return;
    setBookingError(null);
    try {
      const isLast4 = /^\d{4}$/.test(accessCode.trim());
      const res = await simulateTransactionUi('hotel_booking', createdBooking.bookingNumber, {
        ...(isLast4 ? { phoneLast4: accessCode.trim() } : { accessCode }),
        simulationOutcome: outcome,
      });
      if (res.booking) setCreatedBooking(res.booking);
    } catch (err) {
      setBookingError(err instanceof Error ? err.message : 'Simulation impossible.');
    }
  };

  const handleDownloadPdf = async () => {
    if (!createdBooking) return;
    setPdfBusy(true);
    try {
      await downloadHotelBookingReceiptPdf(createdBooking, settings);
    } finally {
      setPdfBusy(false);
    }
  };

  const handleCopyRef = async () => {
    if (!createdBooking) return;
    try {
      await navigator.clipboard.writeText(
        `Réservation Hôtel ${createdBooking.bookingNumber} · Code de suivi : ${accessCode}`
      );
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore
    }
  };

  return (
    <section className="max-w-7xl mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#E5DEC9] pb-5">
        <div className="space-y-1.5">
          <p className="text-xs font-semibold text-[#B68938]">
            Résidence & Chambres à Brazzaville · Arrivée {settings.hotelCheckInTime} / Départ{' '}
            {settings.hotelCheckOutTime}
          </p>
          <h1 className="font-display text-4xl sm:text-5xl font-semibold text-[#163829]">
            Hôtel & Hébergement
          </h1>
          <p className="text-sm text-[#5A665E] max-w-2xl">
            Vérifiez la disponibilité réelle par dates sans double réservation, calculez votre séjour
            en FCFA et réglez uniquement via un lien vérifié par l’établissement.
          </p>
        </div>

        {/* Quick lookup */}
        <form
          onSubmit={handleLookupBooking}
          className="bg-white p-3 rounded-xl border border-[#E5DEC9] flex flex-wrap items-center gap-2"
        >
          <input
            type="text"
            value={lookupRef}
            onChange={(e) => setLookupRef(e.target.value)}
            placeholder="Réf. HTL-..."
            className="w-36 min-h-[40px] px-3 py-1.5 rounded-lg border border-[#D7D0C0] bg-[#FAF7F2] text-xs font-mono uppercase"
          />
          <input
            type="text"
            value={lookupSecret}
            onChange={(e) => setLookupSecret(e.target.value)}
            placeholder="Code ou 4 derniers ch."
            className="w-36 min-h-[40px] px-3 py-1.5 rounded-lg border border-[#D7D0C0] bg-[#FAF7F2] text-xs font-mono"
          />
          <button
            type="submit"
            disabled={lookupBusy}
            className="min-h-[40px] px-3.5 py-1.5 rounded-lg bg-[#163829] text-white text-xs font-semibold inline-flex items-center gap-1.5"
          >
            {lookupBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
            <span>Retrouver</span>
          </button>
        </form>
      </div>

      {lookupError && (
        <div className="p-4 rounded-xl bg-[#F9E6E4] border border-[#E7C0BC] text-[#8C2B25] text-sm">
          {lookupError}
        </div>
      )}

      {/* Created or retrieved Hotel Booking summary + Payment Link + PDF Receipt */}
      {createdBooking && (
        <div className="bg-white rounded-2xl border border-[#E5DEC9] p-6 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#E5DEC9] pb-4">
            <div>
              <p className="text-xs text-[#5A665E]">Dossier séjour hôtel</p>
              <p className="font-mono text-2xl font-bold text-[#163829] tabular-nums">
                {createdBooking.bookingNumber}
              </p>
              <p className="text-xs text-[#5A665E] mt-1">
                Reçu <strong className="font-mono">{createdBooking.receiptNumber}</strong> · Créé le{' '}
                {formatBrazzavilleDateTime(createdBooking.createdAt)}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`px-3 py-1 rounded-lg border text-xs font-semibold ${
                  getHotelBookingStatusMeta(createdBooking.status).toneClass
                }`}
              >
                Séjour : {getHotelBookingStatusMeta(createdBooking.status).label}
              </span>
              {accessCode && (
                <button
                  type="button"
                  onClick={handleCopyRef}
                  className="min-h-[40px] px-3 py-1.5 rounded-lg border border-[#E5DEC9] bg-[#FAF7F2] text-xs font-medium inline-flex items-center gap-1.5"
                >
                  {copied ? <CheckCircle2 className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>Code : {accessCode}</span>
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-6 space-y-4">
              <div className="p-4 rounded-xl bg-[#FAF7F2] border border-[#E5DEC9] space-y-2 text-sm">
                <p className="font-display text-xl font-semibold text-[#163829]">
                  {createdBooking.roomName}
                </p>
                <p className="text-xs text-[#4B5750]">
                  Arrivée : <strong className="font-mono">{createdBooking.checkIn}</strong> · Départ
                  : <strong className="font-mono">{createdBooking.checkOut}</strong> (
                  {createdBooking.nights} nuit(s))
                </p>
                <p className="text-xs text-[#4B5750]">
                  {createdBooking.guests} voyageur(s) ·{' '}
                  <span className="font-mono tabular-nums">
                    {formatXaf(createdBooking.pricePerNightXaf)} / nuit
                  </span>
                </p>
                <div className="pt-2 border-t border-[#E5DEC9] flex justify-between font-bold text-base text-[#163829]">
                  <span>Total à régler</span>
                  <span className="font-mono tabular-nums">{formatXaf(createdBooking.totalXaf)}</span>
                </div>
                {createdBooking.adminNote && (
                  <p className="text-xs text-[#163829] pt-1">
                    Note réception : {createdBooking.adminNote}
                  </p>
                )}
              </div>

              <div className="flex flex-wrap gap-2.5">
                <button
                  type="button"
                  disabled={pdfBusy}
                  onClick={handleDownloadPdf}
                  className="min-h-[44px] px-4 py-2 rounded-lg bg-[#163829] hover:bg-[#1E4A36] text-[#FAF7F2] text-xs font-semibold inline-flex items-center gap-2"
                >
                  <Download className="w-4 h-4" />
                  <span>{pdfBusy ? 'Génération PDF...' : 'Télécharger le reçu PDF (avec QR)'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => onOpenVerifyToken(createdBooking.verificationToken)}
                  className="min-h-[44px] px-4 py-2 rounded-lg border border-[#163829] text-[#163829] hover:bg-[#F3EFE6] text-xs font-semibold inline-flex items-center gap-2"
                >
                  <QrCode className="w-4 h-4" />
                  <span>Vérifier l’authenticité QR</span>
                </button>
              </div>
            </div>

            <div className="lg:col-span-6 space-y-4">
              {(() => {
                const pMeta = getPaymentStatusMeta(
                  createdBooking.paymentStatus,
                  createdBooking.payment.isSimulation
                );
                return (
                  <div className={`p-4 rounded-xl border space-y-2.5 ${pMeta.toneClass}`}>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold">{pMeta.label}</span>
                      {createdBooking.paymentStatus === 'payment_confirmed' &&
                        !createdBooking.payment.isSimulation && <ShieldCheck className="w-4 h-4" />}
                    </div>
                    <p className="text-xs leading-relaxed">{pMeta.description}</p>
                    <p className="text-xs">
                      <strong>Moyen choisi :</strong>{' '}
                      {createdBooking.payment.chosenMethodLabel || 'Aucun'}
                    </p>
                    {createdBooking.payment.verifiedBy && createdBooking.payment.verifiedAt && (
                      <p className="text-xs font-medium">
                        Vérifié par <strong>{createdBooking.payment.verifiedBy}</strong> le{' '}
                        {formatBrazzavilleDateTime(createdBooking.payment.verifiedAt)}
                      </p>
                    )}

                    {createdBooking.payment.paymentLinkUrl &&
                      createdBooking.paymentStatus !== 'payment_confirmed' && (
                        <div className="pt-2 space-y-1.5">
                          <a
                            href={createdBooking.payment.paymentLinkUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="min-h-[44px] px-4 py-2 rounded-lg bg-[#163829] text-[#FAF7F2] text-xs font-semibold inline-flex items-center gap-2"
                          >
                            <span>Ouvrir le lien de paiement</span>
                            <ExternalLink className="w-3.5 h-3.5" />
                          </a>
                          {createdBooking.payment.paymentLinkNote && (
                            <p className="text-xs">{createdBooking.payment.paymentLinkNote}</p>
                          )}
                          <p className="text-[11px] opacity-90">
                            Après paiement, revenez sur cette page : le statut restera « En attente »
                            jusqu’à vérification manuelle par l’établissement.
                          </p>
                        </div>
                      )}
                  </div>
                );
              })()}

              {enabledMethods.length > 0 &&
                createdBooking.paymentStatus !== 'payment_confirmed' && (
                  <div className="p-4 rounded-xl bg-[#FAF7F2] border border-[#E5DEC9] space-y-2">
                    <p className="text-xs font-semibold text-[#163829]">
                      Changer de moyen de paiement configuré
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {enabledMethods.map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => void handleSwitchMethod(m.id)}
                          className={`min-h-[38px] px-3 py-1.5 rounded-lg border text-xs font-medium ${
                            createdBooking.payment.chosenMethodId === m.id
                              ? 'bg-[#163829] text-white border-[#163829]'
                              : 'bg-white text-[#1A241E] border-[#D7D0C0]'
                          }`}
                        >
                          {m.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

              {runtimeMode === 'demo' && (
                <div className="p-4 rounded-xl border border-dashed border-[#B68938] bg-[#FCF7EC] space-y-2">
                  <p className="text-xs font-bold text-[#7A5714]">
                    SIMULATION — AUCUN ARGENT TRANSFÉRÉ
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => void handleSimulateUi('payment_confirmed')}
                      className="min-h-[38px] px-2.5 py-1.5 rounded bg-white border border-[#DEC895] text-xs font-medium"
                    >
                      Simuler confirmé UI
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleSimulateUi('awaiting_payment')}
                      className="min-h-[38px] px-2.5 py-1.5 rounded bg-white border border-[#DEC895] text-xs font-medium"
                    >
                      Simuler attente UI
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Date & Availability Filter Bar */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void runAvailabilityCheck();
        }}
        className="bg-white p-5 rounded-2xl border border-[#E5DEC9] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-4 items-end"
      >
        <div className="lg:col-span-3">
          <label htmlFor="hotel-checkin" className="block text-xs font-medium mb-1.5 text-[#5A665E]">
            Date d’arrivée
          </label>
          <input
            id="hotel-checkin"
            type="date"
            min={today}
            value={checkIn}
            onChange={(e) => setCheckIn(e.target.value)}
            className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-[#D7D0C0] bg-[#FAF7F2] text-sm"
          />
        </div>

        <div className="lg:col-span-3">
          <label htmlFor="hotel-checkout" className="block text-xs font-medium mb-1.5 text-[#5A665E]">
            Date de départ
          </label>
          <input
            id="hotel-checkout"
            type="date"
            min={addDaysIso(checkIn, 1)}
            value={checkOut}
            onChange={(e) => setCheckOut(e.target.value)}
            className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-[#D7D0C0] bg-[#FAF7F2] text-sm"
          />
        </div>

        <div className="lg:col-span-2">
          <label htmlFor="hotel-guests" className="block text-xs font-medium mb-1.5 text-[#5A665E]">
            Voyageurs
          </label>
          <select
            id="hotel-guests"
            value={guests}
            onChange={(e) => setGuests(Number(e.target.value))}
            className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-[#D7D0C0] bg-[#FAF7F2] text-sm"
          >
            {[1, 2, 3, 4, 5, 6].map((n) => (
              <option key={n} value={n}>
                {n} personne{n > 1 ? 's' : ''}
              </option>
            ))}
          </select>
        </div>

        <div className="lg:col-span-4 flex items-center gap-3">
          <button
            type="submit"
            disabled={checkingAvail}
            className="flex-1 min-h-[44px] px-5 py-2.5 rounded-lg bg-[#163829] hover:bg-[#1E4A36] text-[#FAF7F2] text-sm font-semibold inline-flex items-center justify-center gap-2"
          >
            {checkingAvail ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <CalendarDays className="w-4 h-4" />
            )}
            <span>
              Vérifier disponibilités{nightsPreview ? ` (${nightsPreview} nuit${nightsPreview > 1 ? 's' : ''})` : ''}
            </span>
          </button>
        </div>
      </form>

      {availError && (
        <div
          role="alert"
          className="p-4 rounded-xl bg-[#F9E6E4] border border-[#E7C0BC] text-[#8C2B25] text-sm flex items-start gap-2"
        >
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{availError}</span>
        </div>
      )}

      {/* Room Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {(availability ||
          rooms.map((room) => ({
            room,
            nights: nightsPreview || 1,
            totalXaf: room.pricePerNightXaf * (nightsPreview || 1),
            availableUnits: room.available ? room.totalUnits : 0,
            bookable: room.available && guests <= room.maxGuests,
            fitsGuests: guests <= room.maxGuests,
          }))).map((entry) => {
          const { room, nights, totalXaf, availableUnits, bookable, fitsGuests } = entry;
          const img = resolveAssetUrl(room.imageUrl);
          return (
            <article
              key={room.id}
              className="bg-white rounded-2xl border border-[#E5DEC9] overflow-hidden flex flex-col justify-between"
            >
              <div>
                <div className="aspect-[4/3] bg-[#ECE6DA] relative overflow-hidden">
                  {img ? (
                    <img
                      src={img}
                      alt={room.name}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full bg-[#183829] text-[#FAF7F2] p-6 flex flex-col justify-between">
                      <span className="text-xs text-[#D4B46A]">Hébergement</span>
                      <p className="font-display text-2xl">{room.name}</p>
                    </div>
                  )}
                </div>

                <div className="p-5 space-y-3">
                  <div className="flex items-center justify-between gap-2 text-xs text-[#5A665E]">
                    <span className="inline-flex items-center gap-1">
                      <Users className="w-3.5 h-3.5" />
                      Max {room.maxGuests} pers.
                    </span>
                    <span
                      className={`font-semibold ${
                        availableUnits > 0 ? 'text-[#163829]' : 'text-[#8C2B25]'
                      }`}
                    >
                      {!room.available
                        ? 'Fermée'
                        : availableUnits > 0
                          ? `${availableUnits} chambre(s) libre(s)`
                          : 'Complet sur ces dates'}
                    </span>
                  </div>

                  <h2 className="font-display text-2xl font-semibold text-[#163829]">{room.name}</h2>
                  <p className="text-sm text-[#4B5750] leading-relaxed">{room.description}</p>
                  <p className="text-xs text-[#5A665E]">{room.amenities.join(' · ')}</p>
                </div>
              </div>

              <div className="p-5 pt-4 border-t border-[#EFEAE0] space-y-3">
                <div className="flex items-baseline justify-between">
                  <div>
                    <p className="font-mono text-lg font-bold text-[#163829] tabular-nums">
                      {formatXaf(room.pricePerNightXaf)}
                    </p>
                    <p className="text-[11px] text-[#5A665E]">par nuit</p>
                  </div>
                  <div className="text-right">
                    <p className="font-mono text-sm font-bold text-[#1A241E] tabular-nums">
                      {formatXaf(totalXaf)}
                    </p>
                    <p className="text-[11px] text-[#5A665E]">total {nights} nuit(s)</p>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={!bookable || Boolean(availError)}
                  onClick={() => {
                    setBookingError(null);
                    setSelectedRoomId(room.id);
                  }}
                  className="w-full min-h-[44px] px-4 py-2.5 rounded-lg bg-[#163829] hover:bg-[#1E4A36] disabled:bg-[#C6C2B8] disabled:cursor-not-allowed text-[#FAF7F2] text-xs font-semibold transition-colors"
                >
                  {!fitsGuests
                    ? `Capacité max ${room.maxGuests} pers.`
                    : !bookable
                      ? 'Indisponible sur ces dates'
                      : 'Demander cette chambre'}
                </button>
              </div>
            </article>
          );
        })}
      </div>

      {/* Selected Room Booking Request Form */}
      {activeSelection && (
        <form
          onSubmit={handleBookRoom}
          className="bg-white p-6 sm:p-8 rounded-2xl border-2 border-[#163829] space-y-5 max-w-3xl"
        >
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#E5DEC9] pb-4">
            <div>
              <p className="text-xs font-semibold text-[#B68938]">Nouvelle demande de séjour</p>
              <h2 className="font-display text-3xl font-semibold text-[#163829]">
                {activeSelection.room.name}
              </h2>
              <p className="text-xs text-[#5A665E] mt-1">
                Du <strong className="font-mono">{checkIn}</strong> au{' '}
                <strong className="font-mono">{checkOut}</strong> · {activeSelection.nights}{' '}
                nuit(s) · {guests} voyageur(s)
              </p>
            </div>
            <div className="text-right">
              <p className="text-xs text-[#5A665E]">Total calculé</p>
              <p className="font-mono text-2xl font-bold text-[#163829] tabular-nums">
                {formatXaf(activeSelection.totalXaf)}
              </p>
            </div>
          </div>

          {bookingError && (
            <div
              role="alert"
              className="p-3.5 rounded-xl bg-[#F9E6E4] border border-[#E7C0BC] text-[#8C2B25] text-sm"
            >
              {bookingError}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium mb-1.5 text-[#5A665E]">
                Nom complet *
              </label>
              <input
                type="text"
                required
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder="Ex: Mireille Ngouabi"
                className="w-full min-h-[44px] px-3.5 py-2 rounded-lg border border-[#D7D0C0] bg-[#FAF7F2] text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1.5 text-[#5A665E]">
                Téléphone (Brazzaville) *
              </label>
              <input
                type="tel"
                required
                value={customerPhone}
                onChange={(e) => setCustomerPhone(e.target.value)}
                placeholder="Ex: 06 123 45 67"
                className="w-full min-h-[44px] px-3.5 py-2 rounded-lg border border-[#D7D0C0] bg-[#FAF7F2] text-sm font-mono"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium mb-1.5 text-[#5A665E]">
                Email (optionnel)
              </label>
              <input
                type="email"
                value={customerEmail}
                onChange={(e) => setCustomerEmail(e.target.value)}
                placeholder="voyageur@exemple.com"
                className="w-full min-h-[44px] px-3.5 py-2 rounded-lg border border-[#D7D0C0] bg-[#FAF7F2] text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1.5 text-[#5A665E]">
                Moyen de paiement souhaité
              </label>
              <select
                value={paymentMethodId}
                onChange={(e) => setPaymentMethodId(e.target.value)}
                className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-[#D7D0C0] bg-[#FAF7F2] text-sm"
              >
                {enabledMethods.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium mb-1.5 text-[#5A665E]">
              Précisions d’arrivée (optionnel)
            </label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Heure d’arrivée estimée, besoin particulier..."
              className="w-full min-h-[44px] px-3.5 py-2 rounded-lg border border-[#D7D0C0] bg-[#FAF7F2] text-sm"
            />
          </div>

          <div className="flex flex-wrap gap-3 pt-2">
            <button
              type="submit"
              disabled={submitting}
              className="min-h-[48px] px-6 py-2.5 rounded-lg bg-[#163829] hover:bg-[#1E4A36] text-[#FAF7F2] text-sm font-semibold inline-flex items-center gap-2"
            >
              {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>Envoyer la demande de réservation</span>
            </button>
            <button
              type="button"
              onClick={() => setSelectedRoomId(null)}
              className="min-h-[48px] px-5 py-2.5 rounded-lg border border-[#D7D0C0] text-sm font-medium"
            >
              Annuler
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
