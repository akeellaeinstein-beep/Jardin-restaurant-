import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Download,
  ExternalLink,
  Loader2,
  QrCode,
  Search,
  ShieldCheck,
} from 'lucide-react';
import type {
  PublicHotelBookingView,
  PublicOrderView,
  RestaurantSettings,
} from '../../shared/types';
import { getHotelBooking, getOrder, type AppRuntimeMode } from '../api';
import {
  formatBrazzavilleDateTime,
  formatXaf,
  getFulfillmentStatusLabel,
  getHotelBookingStatusMeta,
  getPaymentStatusMeta,
} from '../format';
import { downloadHotelBookingReceiptPdf, downloadOrderReceiptPdf } from '../receiptPdf';

interface OrderTrackingViewProps {
  runtimeMode: AppRuntimeMode;
  settings: RestaurantSettings;
  initialOrderNumber?: string;
  initialAccessCode?: string;
  onOpenVerifyToken: (token: string) => void;
}

export function OrderTrackingView({
  runtimeMode,
  settings,
  initialOrderNumber = '',
  initialAccessCode = '',
  onOpenVerifyToken,
}: OrderTrackingViewProps) {
  const [refInput, setRefInput] = useState(initialOrderNumber);
  const [secretInput, setSecretInput] = useState(initialAccessCode);
  const [order, setOrder] = useState<PublicOrderView | null>(null);
  const [booking, setBooking] = useState<PublicHotelBookingView | null>(null);
  const [loading, setLoading] = useState(false);
  const [pdfBusy, setPdfBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (initialOrderNumber) setRefInput(initialOrderNumber);
    if (initialAccessCode) setSecretInput(initialAccessCode);
  }, [initialOrderNumber, initialAccessCode]);

  const fetchDetails = async (num: string, secret: string) => {
    const trimmedNum = num.trim().toUpperCase();
    const trimmedSecret = secret.trim();
    if (!trimmedNum || !trimmedSecret) {
      setError(
        'Saisissez votre référence (JDB-... ou HTL-...) ainsi que votre code de suivi ou les 4 derniers chiffres du téléphone.'
      );
      return;
    }

    setError(null);
    setLoading(true);
    try {
      if (trimmedNum.startsWith('HTL-')) {
        const res = await getHotelBooking(trimmedNum, trimmedSecret);
        setBooking(res.booking);
        setOrder(null);
      } else {
        const res = await getOrder(trimmedNum, trimmedSecret);
        setOrder(res.order);
        setBooking(null);
      }
    } catch (err) {
      setOrder(null);
      setBooking(null);
      setError(err instanceof Error ? err.message : 'Dossier introuvable.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (initialOrderNumber && initialAccessCode) {
      void fetchDetails(initialOrderNumber, initialAccessCode);
    }
  }, [initialOrderNumber, initialAccessCode]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void fetchDetails(refInput, secretInput);
  };

  const activeTx = order || booking;

  return (
    <section className="max-w-3xl mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-6">
      <div className="space-y-2 border-b border-[#E5DEC9] pb-5">
        <h1 className="font-display text-4xl sm:text-5xl font-semibold text-[#163829]">
          Suivi & Reçus
        </h1>
        <p className="text-sm text-[#5A665E] max-w-2xl">
          Consultez l’état de votre commande restaurant (<span className="font-mono">JDB-...</span>)
          ou séjour hôtel (<span className="font-mono">HTL-...</span>), ouvrez le lien de paiement
          transmis et téléchargez votre reçu PDF avec QR code. Un retour sur le site ne suffit
          jamais à confirmer un paiement.
        </p>
      </div>

      {runtimeMode === 'demo' && (
        <div className="p-3.5 rounded-xl bg-[#FCF7EC] border border-[#DEC895] text-xs text-[#7A5714]">
          <strong>Mode DEMO :</strong> les dossiers sont enregistrés dans ce navigateur. Exemple
          hôtel pré-enregistré : référence <strong className="font-mono">HTL-DEMO-101</strong> ·
          code <strong className="font-mono">HTL101</strong>.
        </div>
      )}

      <form
        onSubmit={handleSubmit}
        className="bg-white p-5 rounded-xl border border-[#E5DEC9] grid grid-cols-1 sm:grid-cols-12 gap-3"
      >
        <div className="sm:col-span-5">
          <label htmlFor="track-number" className="block text-xs font-medium mb-1.5 text-[#5A665E]">
            Référence (JDB-... ou HTL-...)
          </label>
          <input
            id="track-number"
            type="text"
            value={refInput}
            onChange={(e) => setRefInput(e.target.value)}
            placeholder="JDB-... ou HTL-..."
            className="w-full min-h-[44px] px-3.5 py-2 rounded-lg border border-[#D7D0C0] bg-[#FAF7F2] text-sm font-mono uppercase focus:outline-none focus:ring-2 focus:ring-[#163829]"
          />
        </div>

        <div className="sm:col-span-4">
          <label htmlFor="track-code" className="block text-xs font-medium mb-1.5 text-[#5A665E]">
            Code de suivi ou 4 derniers chiffres
          </label>
          <input
            id="track-code"
            type="text"
            value={secretInput}
            onChange={(e) => setSecretInput(e.target.value)}
            placeholder="Ex: HTL101 ou 4567"
            className="w-full min-h-[44px] px-3.5 py-2 rounded-lg border border-[#D7D0C0] bg-[#FAF7F2] text-sm font-mono focus:outline-none focus:ring-2 focus:ring-[#163829]"
          />
        </div>

        <div className="sm:col-span-3 flex items-end">
          <button
            type="submit"
            disabled={loading}
            className="w-full min-h-[44px] px-4 py-2 rounded-lg bg-[#163829] hover:bg-[#1E4A36] disabled:opacity-60 text-[#FAF7F2] text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
          >
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
            <span>Consulter</span>
          </button>
        </div>
      </form>

      {error && (
        <div
          role="alert"
          className="p-4 rounded-xl bg-[#F9E6E4] border border-[#E7C0BC] text-[#8C2B25] text-sm flex items-start gap-2.5"
        >
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {activeTx && (
        <div className="bg-white rounded-xl border border-[#E5DEC9] overflow-hidden">
          <div className="p-5 border-b border-[#E5DEC9] flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="text-xs text-[#5A665E]">
                {order ? 'Commande restaurant' : 'Réservation hôtel'}
              </p>
              <p className="font-mono text-xl font-semibold text-[#163829] tabular-nums">
                {order ? order.orderNumber : booking?.bookingNumber}
              </p>
              <p className="text-xs text-[#5A665E] mt-1">
                Reçu <span className="font-mono">{activeTx.receiptNumber}</span> · Créé le{' '}
                {formatBrazzavilleDateTime(activeTx.createdAt)}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {order && (
                <span className="text-xs font-semibold px-3 py-1 rounded-lg bg-[#FAF7F2] border border-[#E5DEC9] text-[#1A241E]">
                  {getFulfillmentStatusLabel(order.fulfillmentStatus)}
                </span>
              )}
              {booking && (
                <span
                  className={`text-xs font-semibold px-3 py-1 rounded-lg border ${
                    getHotelBookingStatusMeta(booking.status).toneClass
                  }`}
                >
                  Séjour : {getHotelBookingStatusMeta(booking.status).label}
                </span>
              )}
            </div>
          </div>

          <div className="p-5 space-y-5">
            {(() => {
              const statusMeta = getPaymentStatusMeta(
                activeTx.paymentStatus,
                activeTx.payment.isSimulation
              );
              return (
                <div className={`p-4 rounded-xl border space-y-2 ${statusMeta.toneClass}`}>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold">{statusMeta.label}</span>
                    {activeTx.paymentStatus === 'payment_confirmed' &&
                      !activeTx.payment.isSimulation && <ShieldCheck className="w-4 h-4" />}
                  </div>
                  <p className="text-xs leading-relaxed">{statusMeta.description}</p>
                  <p className="text-xs">
                    <strong>Moyen choisi :</strong>{' '}
                    {activeTx.payment.chosenMethodLabel || 'Non spécifié'}
                  </p>
                  {activeTx.payment.verifiedBy && activeTx.payment.verifiedAt && (
                    <p className="text-xs font-medium">
                      Vérifié manuellement par <strong>{activeTx.payment.verifiedBy}</strong> le{' '}
                      {formatBrazzavilleDateTime(activeTx.payment.verifiedAt)}
                    </p>
                  )}
                  {activeTx.payment.externalTransactionRef && (
                    <p className="text-xs font-mono">
                      Réf. transaction : {activeTx.payment.externalTransactionRef}
                    </p>
                  )}

                  {activeTx.payment.paymentLinkUrl &&
                    activeTx.paymentStatus !== 'payment_confirmed' && (
                      <div className="pt-2 space-y-1.5">
                        <a
                          href={activeTx.payment.paymentLinkUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="min-h-[44px] px-4 py-2 rounded-lg bg-[#163829] text-[#FAF7F2] text-xs font-semibold inline-flex items-center gap-2"
                        >
                          <span>Ouvrir le lien de paiement</span>
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                        {activeTx.payment.paymentLinkNote && (
                          <p className="text-xs">{activeTx.payment.paymentLinkNote}</p>
                        )}
                      </div>
                    )}
                </div>
              );
            })()}

            <div className="flex flex-wrap gap-2.5">
              <button
                type="button"
                disabled={pdfBusy}
                onClick={async () => {
                  setPdfBusy(true);
                  try {
                    if (order) {
                      await downloadOrderReceiptPdf(order, settings);
                    } else if (booking) {
                      await downloadHotelBookingReceiptPdf(booking, settings);
                    }
                  } finally {
                    setPdfBusy(false);
                  }
                }}
                className="min-h-[44px] px-4 py-2 rounded-lg bg-[#163829] hover:bg-[#1E4A36] text-[#FAF7F2] text-xs font-semibold inline-flex items-center gap-2"
              >
                <Download className="w-4 h-4" />
                <span>{pdfBusy ? 'Génération PDF...' : 'Télécharger le reçu PDF (avec QR)'}</span>
              </button>
              <button
                type="button"
                onClick={() => onOpenVerifyToken(activeTx.verificationToken)}
                className="min-h-[44px] px-4 py-2 rounded-lg border border-[#163829] text-[#163829] hover:bg-[#F3EFE6] text-xs font-semibold inline-flex items-center gap-2"
              >
                <QrCode className="w-4 h-4" />
                <span>Ouvrir la vérification QR</span>
              </button>
            </div>

            {order && (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm pt-2 border-t border-[#E5DEC9]">
                  <div className="space-y-1">
                    <p className="text-xs text-[#5A665E]">Client</p>
                    <p className="font-medium">{order.customerName}</p>
                    <p className="font-mono text-xs text-[#5A665E]">
                      {order.customerPhoneMasked}
                    </p>
                  </div>
                  <div className="space-y-1">
                    <p className="text-xs text-[#5A665E]">Mode de réception</p>
                    <p className="font-medium">
                      {order.fulfillmentType === 'delivery'
                        ? 'Livraison à Brazzaville'
                        : 'Retrait sur place'}
                    </p>
                    {order.deliveryAddress && (
                      <p className="text-xs text-[#5A665E]">{order.deliveryAddress}</p>
                    )}
                  </div>
                </div>

                <div className="border-t border-[#E5DEC9] pt-4 space-y-2">
                  {order.items.map((item) => (
                    <div key={item.dishId} className="flex justify-between text-sm">
                      <span>
                        {item.quantity} × {item.name}
                      </span>
                      <span className="font-mono tabular-nums">{formatXaf(item.lineTotalXaf)}</span>
                    </div>
                  ))}
                  <div className="border-t border-[#E5DEC9] pt-3 space-y-1 text-sm">
                    <div className="flex justify-between text-[#5A665E]">
                      <span>Sous-total</span>
                      <span className="font-mono tabular-nums">{formatXaf(order.subtotalXaf)}</span>
                    </div>
                    <div className="flex justify-between text-[#5A665E]">
                      <span>Frais de livraison</span>
                      <span className="font-mono tabular-nums">
                        {formatXaf(order.deliveryFeeXaf)}
                      </span>
                    </div>
                    <div className="flex justify-between font-semibold text-base text-[#163829] pt-1">
                      <span>Total</span>
                      <span className="font-mono tabular-nums">{formatXaf(order.totalXaf)}</span>
                    </div>
                  </div>
                </div>
              </>
            )}

            {booking && (
              <div className="border-t border-[#E5DEC9] pt-4 space-y-2 text-sm">
                <p className="font-semibold text-[#163829]">{booking.roomName}</p>
                <p className="text-xs text-[#5A665E]">
                  Voyageur : {booking.customerName} (<span className="font-mono">{booking.customerPhoneMasked}</span>)
                </p>
                <p className="text-xs text-[#5A665E]">
                  Séjour : <strong className="font-mono">{booking.checkIn}</strong> →{' '}
                  <strong className="font-mono">{booking.checkOut}</strong> ({booking.nights}{' '}
                  nuit(s), {booking.guests} pers.)
                </p>
                {booking.adminNote && (
                  <p className="text-xs text-[#163829]">Note réception : {booking.adminNote}</p>
                )}
                <div className="flex justify-between font-semibold text-base text-[#163829] pt-2 border-t border-[#E5DEC9]">
                  <span>Total séjour</span>
                  <span className="font-mono tabular-nums">{formatXaf(booking.totalXaf)}</span>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
