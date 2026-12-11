import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ExternalLink,
  Loader2,
  RefreshCw,
  Search,
  ShieldCheck,
} from 'lucide-react';
import type { PublicOrderView } from '../../shared/types';
import { getOrder, verifyOrderPayment, type AppRuntimeMode } from '../api';
import {
  formatBrazzavilleDateTime,
  formatXaf,
  getFulfillmentStatusLabel,
  getPaymentStatusMeta,
} from '../format';

interface OrderTrackingViewProps {
  runtimeMode: AppRuntimeMode;
  initialOrderNumber?: string;
  initialAccessCode?: string;
}

export function OrderTrackingView({
  runtimeMode,
  initialOrderNumber = '',
  initialAccessCode = '',
}: OrderTrackingViewProps) {
  const [orderNumber, setOrderNumber] = useState(initialOrderNumber);
  const [secretInput, setSecretInput] = useState(initialAccessCode);
  const [order, setOrder] = useState<PublicOrderView | null>(null);
  const [loading, setLoading] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (initialOrderNumber) setOrderNumber(initialOrderNumber);
    if (initialAccessCode) setSecretInput(initialAccessCode);
  }, [initialOrderNumber, initialAccessCode]);

  const fetchOrderDetails = async (num: string, secret: string) => {
    const trimmedNum = num.trim().toUpperCase();
    const trimmedSecret = secret.trim();
    if (!trimmedNum || !trimmedSecret) {
      setError(
        'Saisissez votre numéro de commande ainsi que votre code de suivi (ou les 4 derniers chiffres du téléphone).'
      );
      return;
    }

    setError(null);
    setLoading(true);
    try {
      const data = await getOrder(trimmedNum, trimmedSecret);
      setOrder(data.order);
    } catch (err) {
      setOrder(null);
      setError(err instanceof Error ? err.message : 'Commande introuvable.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (initialOrderNumber && initialAccessCode) {
      void fetchOrderDetails(initialOrderNumber, initialAccessCode);
    }
  }, [initialOrderNumber, initialAccessCode]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void fetchOrderDetails(orderNumber, secretInput);
  };

  const handleVerifyOpenPay = async () => {
    if (!order) return;
    setError(null);
    setVerifying(true);
    try {
      const data = await verifyOrderPayment(order.orderNumber, secretInput);
      setOrder(data.order);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Vérification impossible auprès d’OpenPay.');
    } finally {
      setVerifying(false);
    }
  };

  const activePaymentLink =
    order?.payment.manualPaymentLinkUrl || order?.payment.paymentLinkUrl || null;

  return (
    <section className="max-w-3xl mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-6">
      <div className="space-y-2 border-b border-[#E5DEC9] pb-5">
        <h1 className="font-display text-4xl sm:text-5xl font-semibold text-[#163829]">
          Suivi de commande
        </h1>
        <p className="text-sm text-[#5A665E] max-w-2xl">
          Consultez l’avancement de votre commande et le lien de paiement OpenPay transmis par le
          restaurant. Un retour sur cette page après paiement ne suffit jamais à confirmer la
          transaction : seule la vérification serveur OpenPay fait foi.
        </p>
      </div>

      <form
        onSubmit={handleSubmit}
        className="bg-white p-5 rounded-xl border border-[#E5DEC9] grid grid-cols-1 sm:grid-cols-12 gap-3"
      >
        <div className="sm:col-span-5">
          <label htmlFor="track-number" className="block text-xs font-medium mb-1.5 text-[#5A665E]">
            Référence de commande
          </label>
          <input
            id="track-number"
            type="text"
            value={orderNumber}
            onChange={(e) => setOrderNumber(e.target.value)}
            placeholder="JDB-20261211-XXXX"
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
            placeholder="Ex: A4F2C1 ou 4567"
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

      {order && (
        <div className="bg-white rounded-xl border border-[#E5DEC9] overflow-hidden">
          <div className="p-5 border-b border-[#E5DEC9] flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="text-xs text-[#5A665E]">Commande</p>
              <p className="font-mono text-xl font-semibold text-[#163829] tabular-nums">
                {order.orderNumber}
              </p>
              <p className="text-xs text-[#5A665E] mt-1">
                Créée le {formatBrazzavilleDateTime(order.createdAt)} (heure de Brazzaville)
              </p>
            </div>
            <div className="text-left sm:text-right">
              <p className="text-xs text-[#5A665E]">Préparation</p>
              <p className="text-sm font-semibold text-[#1A241E]">
                {getFulfillmentStatusLabel(order.fulfillmentStatus)}
              </p>
            </div>
          </div>

          <div className="p-5 space-y-5">
            {(() => {
              const statusMeta = getPaymentStatusMeta(
                order.paymentStatus,
                order.payment.isSimulation
              );
              return (
                <div className={`p-4 rounded-xl border space-y-2 ${statusMeta.toneClass}`}>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold">{statusMeta.label}</span>
                    {order.payment.verifiedByOpenPay && <ShieldCheck className="w-4 h-4" />}
                  </div>
                  <p className="text-xs leading-relaxed">{statusMeta.description}</p>
                  {order.payment.openpayReference && (
                    <p className="text-xs font-mono">
                      Référence OpenPay : {order.payment.openpayReference}
                    </p>
                  )}
                  {order.payment.lastGatewayMessage && (
                    <p className="text-xs">{order.payment.lastGatewayMessage}</p>
                  )}

                  {activePaymentLink && order.paymentStatus !== 'payment_confirmed' && (
                    <div className="pt-2 space-y-1.5">
                      <a
                        href={activePaymentLink}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="min-h-[44px] px-4 py-2 rounded-lg bg-[#163829] text-[#FAF7F2] text-xs font-semibold inline-flex items-center gap-2"
                      >
                        <span>Régler via le lien OpenPay transmis</span>
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                      {order.payment.manualLinkNote && (
                        <p className="text-xs">{order.payment.manualLinkNote}</p>
                      )}
                    </div>
                  )}

                  {runtimeMode === 'production' &&
                    !order.payment.isSimulation &&
                    order.payment.openpayReference && (
                      <button
                        type="button"
                        disabled={verifying}
                        onClick={handleVerifyOpenPay}
                        className="mt-2 min-h-[44px] px-4 py-2 rounded-lg bg-white/85 hover:bg-white border border-black/10 text-xs font-semibold text-[#1A241E] inline-flex items-center gap-2 transition-colors"
                      >
                        {verifying ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <RefreshCw className="w-4 h-4" />
                        )}
                        <span>Actualiser le statut via OpenPay</span>
                      </button>
                    )}
                </div>
              );
            })()}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
              <div className="space-y-1">
                <p className="text-xs text-[#5A665E]">Client</p>
                <p className="font-medium">{order.customerName}</p>
                <p className="font-mono text-xs text-[#5A665E]">{order.customerPhoneMasked}</p>
              </div>
              <div className="space-y-1">
                <p className="text-xs text-[#5A665E]">Mode de réception</p>
                <p className="font-medium">
                  {order.fulfillmentType === 'delivery' ? 'Livraison à Brazzaville' : 'Retrait sur place'}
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
                  <span className="font-mono tabular-nums">{formatXaf(order.deliveryFeeXaf)}</span>
                </div>
                <div className="flex justify-between font-semibold text-base text-[#163829] pt-1">
                  <span>Total</span>
                  <span className="font-mono tabular-nums">{formatXaf(order.totalXaf)}</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
