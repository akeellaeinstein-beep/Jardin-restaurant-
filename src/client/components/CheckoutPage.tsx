import { useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Copy,
  ExternalLink,
  Loader2,
  Minus,
  Plus,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Trash2,
  UtensilsCrossed,
} from 'lucide-react';
import type {
  Dish,
  FulfillmentType,
  OpenPayProvider,
  PublicOrderView,
} from '../../shared/types';
import {
  createOrder,
  payOrder,
  verifyOrderPayment,
  type AppRuntimeMode,
} from '../api';
import { formatXaf, getPaymentStatusMeta } from '../format';

export interface CartItem {
  dish: Dish;
  quantity: number;
}

interface CheckoutPageProps {
  runtimeMode: AppRuntimeMode;
  items: CartItem[];
  deliveryFeeXaf: number;
  openpayConfigured: boolean;
  onUpdateQty: (dishId: string, delta: number) => void;
  onRemoveItem: (dishId: string) => void;
  onClearCart: () => void;
  onGoToMenu: () => void;
  onGoToTracking: () => void;
  onOrderCreated: (order: PublicOrderView, accessCode: string) => void;
}

type CheckoutStep = 'cart' | 'details' | 'review' | 'payment';

export function CheckoutPage({
  runtimeMode,
  items,
  deliveryFeeXaf,
  openpayConfigured,
  onUpdateQty,
  onRemoveItem,
  onClearCart,
  onGoToMenu,
  onGoToTracking,
  onOrderCreated,
}: CheckoutPageProps) {
  const [step, setStep] = useState<CheckoutStep>('cart');
  const [fulfillmentType, setFulfillmentType] = useState<FulfillmentType>('delivery');
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [notes, setNotes] = useState('');
  const [submissionToken, setSubmissionToken] = useState(() => crypto.randomUUID());

  const [submittingOrder, setSubmittingOrder] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [createdOrder, setCreatedOrder] = useState<PublicOrderView | null>(null);
  const [accessCode, setAccessCode] = useState('');
  const [copiedCode, setCopiedCode] = useState(false);

  const [provider, setProvider] = useState<OpenPayProvider>('MTN');
  const [momoPhone, setMomoPhone] = useState('');
  const [paying, setPaying] = useState(false);
  const [verifying, setVerifying] = useState(false);

  const subtotalXaf = items.reduce((sum, i) => sum + i.dish.priceXaf * i.quantity, 0);
  const effectiveDeliveryFee =
    fulfillmentType === 'delivery' && items.length > 0 ? deliveryFeeXaf : 0;
  const totalXaf = subtotalXaf + effectiveDeliveryFee;

  const handleGoToReview = () => {
    setErrorMsg(null);
    if (customerName.trim().length < 2) {
      setErrorMsg('Veuillez indiquer votre nom complet.');
      return;
    }
    if (customerPhone.replace(/\D/g, '').length < 9) {
      setErrorMsg('Veuillez saisir un numéro de téléphone congolais valide.');
      return;
    }
    if (fulfillmentType === 'delivery' && deliveryAddress.trim().length < 5) {
      setErrorMsg('Veuillez préciser votre adresse de livraison à Brazzaville.');
      return;
    }
    setStep('review');
  };

  const handleConfirmOrder = async () => {
    setErrorMsg(null);
    setSubmittingOrder(true);
    try {
      const data = await createOrder({
        customerName: customerName.trim(),
        customerPhone: customerPhone.trim(),
        fulfillmentType,
        deliveryAddress: fulfillmentType === 'delivery' ? deliveryAddress.trim() : null,
        notes: notes.trim() || null,
        clientSubmissionToken: submissionToken,
        items: items.map((i) => ({ dishId: i.dish.id, quantity: i.quantity })),
      });
      setCreatedOrder(data.order);
      setAccessCode(data.accessCode);
      setMomoPhone(customerPhone.trim());
      setSubmissionToken(crypto.randomUUID());
      onClearCart();
      onOrderCreated(data.order, data.accessCode);
      setStep('payment');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Impossible de créer la commande.');
    } finally {
      setSubmittingOrder(false);
    }
  };

  const handleOpenPayAction = async (mode: 'openpay_push' | 'openpay_link') => {
    if (!createdOrder) return;
    setErrorMsg(null);
    setPaying(true);
    try {
      const data = await payOrder(createdOrder.orderNumber, {
        accessCode,
        mode,
        provider,
        paymentPhoneNumber: momoPhone.trim() || customerPhone.trim(),
      });
      setCreatedOrder(data.order);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Échec du paiement OpenPay.');
    } finally {
      setPaying(false);
    }
  };

  const handleVerifyStatus = async () => {
    if (!createdOrder) return;
    setErrorMsg(null);
    setVerifying(true);
    try {
      const data = await verifyOrderPayment(createdOrder.orderNumber, accessCode);
      setCreatedOrder(data.order);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Vérification impossible.');
    } finally {
      setVerifying(false);
    }
  };

  const handleSimulateUi = async (
    simulationOutcome:
      | 'awaiting_payment'
      | 'payment_confirmed'
      | 'payment_failed'
      | 'payment_cancelled'
  ) => {
    if (!createdOrder) return;
    setErrorMsg(null);
    setPaying(true);
    try {
      const data = await payOrder(createdOrder.orderNumber, {
        accessCode,
        mode: 'simulation',
        provider,
        simulationOutcome,
      });
      setCreatedOrder(data.order);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erreur de simulation.');
    } finally {
      setPaying(false);
    }
  };

  const copyTrackingInfo = async () => {
    if (!createdOrder) return;
    try {
      await navigator.clipboard.writeText(
        `Commande ${createdOrder.orderNumber} · Code de suivi : ${accessCode}`
      );
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 2000);
    } catch {
      // Ignore clipboard failure
    }
  };

  return (
    <section className="max-w-4xl mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#E5DEC9] pb-5">
        <div className="flex items-center gap-3">
          {(step === 'details' || step === 'review') && (
            <button
              type="button"
              onClick={() => {
                setErrorMsg(null);
                setStep(step === 'review' ? 'details' : 'cart');
              }}
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg bg-white border border-[#E5DEC9] hover:bg-[#F3EFE6] text-[#163829]"
              aria-label="Étape précédente"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
          )}
          <div>
            <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[#163829]">
              Commande et livraison
            </h1>
            <p className="text-xs sm:text-sm text-[#5A665E]">
              {step === 'cart' && '1. Vérifiez votre panier'}
              {step === 'details' && '2. Coordonnées et mode de réception'}
              {step === 'review' && '3. Récapitulatif avant enregistrement'}
              {step === 'payment' && `4. Règlement OpenPay · ${createdOrder?.orderNumber || ''}`}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onGoToMenu}
          className="min-h-[44px] px-4 py-2 rounded-lg border border-[#E5DEC9] bg-white hover:bg-[#F3EFE6] text-xs font-semibold inline-flex items-center gap-2"
        >
          <UtensilsCrossed className="w-4 h-4" />
          <span>Ajouter d’autres plats</span>
        </button>
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="p-4 rounded-xl bg-[#F9E6E4] border border-[#E7C0BC] text-[#8C2B25] text-sm flex items-start gap-2.5"
        >
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* STEP 1: CART */}
      {step === 'cart' && (
        <>
          {items.length === 0 ? (
            <div className="bg-white p-10 rounded-2xl border border-[#E5DEC9] text-center space-y-4">
              <p className="font-display text-2xl text-[#163829]">Votre panier est vide</p>
              <p className="text-sm text-[#5A665E] max-w-md mx-auto">
                Sélectionnez vos plats dans la carte du restaurant pour préparer une commande à
                emporter ou en livraison à Brazzaville.
              </p>
              <button
                type="button"
                onClick={onGoToMenu}
                className="min-h-[48px] px-6 py-2.5 rounded-lg bg-[#163829] hover:bg-[#1E4A36] text-[#FAF7F2] text-sm font-semibold"
              >
                Parcourir le menu
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <div className="lg:col-span-7 bg-white rounded-2xl border border-[#E5DEC9] divide-y divide-[#E5DEC9]">
                {items.map(({ dish, quantity }) => (
                  <div key={dish.id} className="p-4 sm:p-5 flex items-start justify-between gap-4">
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold text-sm sm:text-base text-[#1A241E]">
                        {dish.name}
                      </p>
                      <p className="text-xs text-[#5A665E] font-mono tabular-nums mt-0.5">
                        {formatXaf(dish.priceXaf)} / unité
                      </p>
                      <div className="flex items-center gap-2 mt-3">
                        <button
                          type="button"
                          onClick={() => onUpdateQty(dish.id, -1)}
                          className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg border border-[#E5DEC9] bg-[#FAF7F2] hover:bg-[#EFECE6]"
                          aria-label={`Retirer une portion de ${dish.name}`}
                        >
                          <Minus className="w-4 h-4" />
                        </button>
                        <span className="w-8 text-center font-mono text-sm font-semibold tabular-nums">
                          {quantity}
                        </span>
                        <button
                          type="button"
                          onClick={() => onUpdateQty(dish.id, 1)}
                          disabled={dish.stockQuantity !== null && quantity >= dish.stockQuantity}
                          className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg border border-[#E5DEC9] bg-[#FAF7F2] hover:bg-[#EFECE6] disabled:opacity-40"
                          aria-label={`Ajouter une portion de ${dish.name}`}
                        >
                          <Plus className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onRemoveItem(dish.id)}
                          className="min-h-[44px] min-w-[44px] ml-1 flex items-center justify-center rounded-lg text-[#8C2B25] hover:bg-[#F9E6E4]"
                          aria-label={`Supprimer ${dish.name}`}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                    <p className="font-mono text-sm sm:text-base font-bold text-[#163829] tabular-nums whitespace-nowrap">
                      {formatXaf(dish.priceXaf * quantity)}
                    </p>
                  </div>
                ))}
              </div>

              <div className="lg:col-span-5 bg-white p-6 rounded-2xl border border-[#E5DEC9] space-y-4">
                <h2 className="font-display text-2xl font-semibold text-[#163829]">Résumé</h2>
                <div className="space-y-2 text-sm border-b border-[#E5DEC9] pb-4">
                  <div className="flex justify-between text-[#5A665E]">
                    <span>Sous-total articles</span>
                    <span className="font-mono tabular-nums">{formatXaf(subtotalXaf)}</span>
                  </div>
                  <div className="flex justify-between text-[#5A665E]">
                    <span>Frais de livraison (si livraison)</span>
                    <span className="font-mono tabular-nums">{formatXaf(deliveryFeeXaf)}</span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setErrorMsg(null);
                    setStep('details');
                  }}
                  className="w-full min-h-[48px] px-5 py-3 rounded-lg bg-[#163829] hover:bg-[#1E4A36] text-[#FAF7F2] text-sm font-semibold"
                >
                  Continuer vers les coordonnées
                </button>
              </div>
            </div>
          )}
        </>
      )}

      {/* STEP 2: DETAILS */}
      {step === 'details' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-7 space-y-4">
            <div className="bg-white p-5 rounded-2xl border border-[#E5DEC9] space-y-3">
              <p className="text-sm font-semibold text-[#163829]">Mode de réception</p>
              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setFulfillmentType('delivery')}
                  className={`min-h-[52px] px-4 py-2.5 rounded-lg border text-sm font-medium text-left transition-colors ${
                    fulfillmentType === 'delivery'
                      ? 'bg-[#163829] text-[#FAF7F2] border-[#163829]'
                      : 'bg-[#FAF7F2] text-[#1A241E] border-[#E5DEC9]'
                  }`}
                >
                  <span className="block">Livraison</span>
                  <span className="block text-xs opacity-80 font-mono tabular-nums">
                    + {formatXaf(deliveryFeeXaf)}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setFulfillmentType('pickup')}
                  className={`min-h-[52px] px-4 py-2.5 rounded-lg border text-sm font-medium text-left transition-colors ${
                    fulfillmentType === 'pickup'
                      ? 'bg-[#163829] text-[#FAF7F2] border-[#163829]'
                      : 'bg-[#FAF7F2] text-[#1A241E] border-[#E5DEC9]'
                  }`}
                >
                  <span className="block">Retrait sur place</span>
                  <span className="block text-xs opacity-80 font-mono tabular-nums">0 FCFA</span>
                </button>
              </div>
            </div>

            <div className="bg-white p-5 rounded-2xl border border-[#E5DEC9] space-y-4">
              <div>
                <label htmlFor="order-name" className="block text-xs font-medium mb-1.5 text-[#5A665E]">
                  Nom complet *
                </label>
                <input
                  id="order-name"
                  type="text"
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder="Ex: Chancel Moukoko"
                  className="w-full min-h-[44px] px-3.5 py-2 rounded-lg border border-[#D7D0C0] bg-[#FAF7F2] text-sm"
                />
              </div>

              <div>
                <label htmlFor="order-phone" className="block text-xs font-medium mb-1.5 text-[#5A665E]">
                  Téléphone (Brazzaville) *
                </label>
                <input
                  id="order-phone"
                  type="tel"
                  inputMode="tel"
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                  placeholder="Ex: 06 123 45 67 ou 242061234567"
                  className="w-full min-h-[44px] px-3.5 py-2 rounded-lg border border-[#D7D0C0] bg-[#FAF7F2] text-sm font-mono"
                />
              </div>

              {fulfillmentType === 'delivery' && (
                <div>
                  <label htmlFor="order-address" className="block text-xs font-medium mb-1.5 text-[#5A665E]">
                    Adresse de livraison à Brazzaville *
                  </label>
                  <input
                    id="order-address"
                    type="text"
                    value={deliveryAddress}
                    onChange={(e) => setDeliveryAddress(e.target.value)}
                    placeholder="Quartier, rue, repère"
                    className="w-full min-h-[44px] px-3.5 py-2 rounded-lg border border-[#D7D0C0] bg-[#FAF7F2] text-sm"
                  />
                </div>
              )}

              <div>
                <label htmlFor="order-notes" className="block text-xs font-medium mb-1.5 text-[#5A665E]">
                  Instructions (optionnel)
                </label>
                <textarea
                  id="order-notes"
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Ex: Piment à part"
                  className="w-full px-3.5 py-2 rounded-lg border border-[#D7D0C0] bg-[#FAF7F2] text-sm"
                />
              </div>
            </div>
          </div>

          <div className="lg:col-span-5 bg-white p-6 rounded-2xl border border-[#E5DEC9] space-y-4">
            <h2 className="font-display text-2xl font-semibold text-[#163829]">Total estimé</h2>
            <div className="space-y-1.5 text-sm">
              <div className="flex justify-between text-[#5A665E]">
                <span>Sous-total</span>
                <span className="font-mono tabular-nums">{formatXaf(subtotalXaf)}</span>
              </div>
              <div className="flex justify-between text-[#5A665E]">
                <span>Livraison</span>
                <span className="font-mono tabular-nums">{formatXaf(effectiveDeliveryFee)}</span>
              </div>
              <div className="flex justify-between font-bold text-base text-[#163829] pt-2 border-t border-[#E5DEC9]">
                <span>Total</span>
                <span className="font-mono tabular-nums">{formatXaf(totalXaf)}</span>
              </div>
            </div>
            <button
              type="button"
              onClick={handleGoToReview}
              className="w-full min-h-[48px] px-5 py-3 rounded-lg bg-[#163829] hover:bg-[#1E4A36] text-[#FAF7F2] text-sm font-semibold"
            >
              Vérifier ma commande
            </button>
          </div>
        </div>
      )}

      {/* STEP 3: REVIEW */}
      {step === 'review' && (
        <div className="bg-white p-6 rounded-2xl border border-[#E5DEC9] space-y-5 max-w-2xl">
          <h2 className="font-display text-2xl font-semibold text-[#163829]">
            Récapitulatif avant enregistrement
          </h2>
          <div className="text-sm space-y-1 text-[#404C44]">
            <p>
              <strong>Client :</strong> {customerName}
            </p>
            <p>
              <strong>Téléphone :</strong> <span className="font-mono">{customerPhone}</span>
            </p>
            <p>
              <strong>Réception :</strong>{' '}
              {fulfillmentType === 'delivery'
                ? `Livraison (${deliveryAddress})`
                : 'Retrait sur place'}
            </p>
          </div>

          <div className="border-t border-[#E5DEC9] pt-3 space-y-2">
            {items.map(({ dish, quantity }) => (
              <div key={dish.id} className="flex justify-between text-sm">
                <span>
                  {quantity} × {dish.name}
                </span>
                <span className="font-mono tabular-nums">{formatXaf(dish.priceXaf * quantity)}</span>
              </div>
            ))}
          </div>

          <div className="border-t border-[#E5DEC9] pt-3 space-y-1.5 text-sm">
            <div className="flex justify-between text-[#5A665E]">
              <span>Sous-total</span>
              <span className="font-mono tabular-nums">{formatXaf(subtotalXaf)}</span>
            </div>
            <div className="flex justify-between text-[#5A665E]">
              <span>Livraison</span>
              <span className="font-mono tabular-nums">{formatXaf(effectiveDeliveryFee)}</span>
            </div>
            <div className="flex justify-between font-bold text-base text-[#163829] pt-1">
              <span>Total à valider</span>
              <span className="font-mono tabular-nums">{formatXaf(totalXaf)}</span>
            </div>
          </div>

          <button
            type="button"
            disabled={submittingOrder}
            onClick={handleConfirmOrder}
            className="w-full min-h-[48px] px-5 py-3 rounded-lg bg-[#163829] hover:bg-[#1E4A36] disabled:opacity-60 text-[#FAF7F2] text-sm font-semibold flex items-center justify-center gap-2"
          >
            {submittingOrder && <Loader2 className="w-4 h-4 animate-spin" />}
            <span>Enregistrer la commande et accéder au paiement</span>
          </button>
        </div>
      )}

      {/* STEP 4: PAYMENT & MANUAL LINK + API + SIMULATION */}
      {step === 'payment' && createdOrder && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-6 space-y-4">
            <div className="bg-white p-5 rounded-2xl border border-[#E5DEC9] space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs text-[#5A665E]">Référence unique</p>
                  <p className="font-mono text-xl font-bold text-[#163829] tabular-nums">
                    {createdOrder.orderNumber}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-xs text-[#5A665E]">Code de suivi</p>
                  <p className="font-mono text-xl font-bold text-[#B68938] tabular-nums">
                    {accessCode}
                  </p>
                </div>
              </div>

              <div className="flex items-center justify-between pt-2 border-t border-[#E5DEC9]">
                <span className="text-sm text-[#5A665E]">Montant total</span>
                <span className="font-mono text-lg font-bold text-[#163829] tabular-nums">
                  {formatXaf(createdOrder.totalXaf)}
                </span>
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={copyTrackingInfo}
                  className="flex-1 min-h-[44px] px-3 py-2 rounded-lg border border-[#E5DEC9] bg-[#FAF7F2] hover:bg-[#EFECE6] text-xs font-medium flex items-center justify-center gap-2"
                >
                  {copiedCode ? <CheckCircle2 className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                  <span>{copiedCode ? 'Copié' : 'Copier référence et code'}</span>
                </button>
                <button
                  type="button"
                  onClick={onGoToTracking}
                  className="min-h-[44px] px-4 py-2 rounded-lg border border-[#163829] text-[#163829] hover:bg-[#F3EFE6] text-xs font-semibold"
                >
                  Ouvrir le suivi
                </button>
              </div>
            </div>

            {(() => {
              const statusMeta = getPaymentStatusMeta(
                createdOrder.paymentStatus,
                createdOrder.payment.isSimulation
              );
              return (
                <div className={`p-5 rounded-2xl border space-y-2 ${statusMeta.toneClass}`}>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold">{statusMeta.label}</span>
                    {createdOrder.payment.verifiedByOpenPay && <ShieldCheck className="w-4 h-4" />}
                  </div>
                  <p className="text-xs leading-relaxed">{statusMeta.description}</p>
                  {createdOrder.payment.openpayReference && (
                    <p className="text-xs font-mono">
                      Réf. OpenPay : {createdOrder.payment.openpayReference}
                    </p>
                  )}
                  {(createdOrder.payment.manualPaymentLinkUrl ||
                    createdOrder.payment.paymentLinkUrl) && (
                    <div className="pt-2 space-y-1.5">
                      <a
                        href={
                          createdOrder.payment.manualPaymentLinkUrl ||
                          createdOrder.payment.paymentLinkUrl ||
                          '#'
                        }
                        target="_blank"
                        rel="noopener noreferrer"
                        className="min-h-[44px] px-4 py-2.5 rounded-lg bg-[#163829] text-[#FAF7F2] text-xs font-semibold inline-flex items-center gap-2"
                      >
                        <span>Payer via le lien OpenPay</span>
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                      {createdOrder.payment.manualLinkNote && (
                        <p className="text-xs">{createdOrder.payment.manualLinkNote}</p>
                      )}
                    </div>
                  )}
                  {!createdOrder.payment.isSimulation &&
                    createdOrder.payment.openpayReference &&
                    createdOrder.paymentStatus !== 'payment_confirmed' && (
                      <button
                        type="button"
                        disabled={verifying}
                        onClick={handleVerifyStatus}
                        className="mt-2 w-full min-h-[44px] px-3 py-2 rounded-lg bg-white/85 hover:bg-white text-[#1A241E] border border-black/10 text-xs font-semibold flex items-center justify-center gap-2"
                      >
                        {verifying ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <RefreshCw className="w-4 h-4" />
                        )}
                        <span>Actualiser le statut auprès d’OpenPay</span>
                      </button>
                    )}
                </div>
              );
            })()}
          </div>

          <div className="lg:col-span-6 space-y-4">
            {/* Manual Link workflow note + Production OpenPay API */}
            <div className="bg-white p-5 rounded-2xl border border-[#E5DEC9] space-y-4">
              <div className="space-y-1">
                <h2 className="font-semibold text-sm text-[#163829] flex items-center gap-2">
                  <Smartphone className="w-4 h-4" />
                  <span>Paiement OpenPay (Tableau de bord ou API)</span>
                </h2>
                <p className="text-xs text-[#5A665E] leading-relaxed">
                  Pour la première version, le restaurant peut créer un lien de paiement depuis son
                  tableau de bord OpenPay et l’associer à votre commande{' '}
                  <strong className="font-mono">{createdOrder.orderNumber}</strong> : il apparaîtra
                  automatiquement dans votre page <strong>Suivi de commande</strong>.
                </p>
              </div>

              {runtimeMode === 'demo' ? (
                <p className="text-xs text-[#7A5714] bg-[#FCF7EC] border border-[#DEC895] p-3 rounded-lg">
                  Mode DEMO sans backend : aucun appel réel vers OpenPay n’est envoyé. Vous pouvez
                  tester l’attribution d’un lien depuis l’Admin de démonstration ou utiliser la
                  simulation ci-dessous.
                </p>
              ) : (
                <>
                  {!openpayConfigured && (
                    <p className="text-xs text-[#7A5714] bg-[#F3E9D2] border border-[#DEC895] p-3 rounded-lg">
                      Clé serveur <code className="font-mono">OPENPAY_API_KEY</code> non configurée
                      : les appels directs API ci-dessous renverront une erreur jusqu’à son ajout.
                    </p>
                  )}

                  <div className="grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() => setProvider('MTN')}
                      className={`min-h-[44px] px-3 py-2 rounded-lg border text-sm font-medium ${
                        provider === 'MTN'
                          ? 'bg-[#163829] text-[#FAF7F2] border-[#163829]'
                          : 'bg-[#FAF7F2] text-[#1A241E] border-[#E5DEC9]'
                      }`}
                    >
                      MTN Mobile Money
                    </button>
                    <button
                      type="button"
                      onClick={() => setProvider('AIRTEL')}
                      className={`min-h-[44px] px-3 py-2 rounded-lg border text-sm font-medium ${
                        provider === 'AIRTEL'
                          ? 'bg-[#163829] text-[#FAF7F2] border-[#163829]'
                          : 'bg-[#FAF7F2] text-[#1A241E] border-[#E5DEC9]'
                      }`}
                    >
                      Airtel Money
                    </button>
                  </div>

                  <div>
                    <label htmlFor="momo-phone-page" className="block text-xs font-medium mb-1">
                      Numéro Mobile Money (242XXXXXXXXX)
                    </label>
                    <input
                      id="momo-phone-page"
                      type="tel"
                      inputMode="tel"
                      value={momoPhone}
                      onChange={(e) => setMomoPhone(e.target.value)}
                      placeholder="242061234567"
                      className="w-full min-h-[44px] px-3.5 py-2 rounded-lg border border-[#D7D0C0] bg-[#FAF7F2] text-sm font-mono"
                    />
                  </div>

                  <div className="space-y-2">
                    <button
                      type="button"
                      disabled={paying}
                      onClick={() => handleOpenPayAction('openpay_push')}
                      className="w-full min-h-[48px] px-4 py-2.5 rounded-lg bg-[#163829] hover:bg-[#1E4A36] disabled:opacity-60 text-[#FAF7F2] text-sm font-semibold flex items-center justify-center gap-2"
                    >
                      {paying && <Loader2 className="w-4 h-4 animate-spin" />}
                      <span>Envoyer demande Mobile Money ({provider})</span>
                    </button>
                    <button
                      type="button"
                      disabled={paying}
                      onClick={() => handleOpenPayAction('openpay_link')}
                      className="w-full min-h-[44px] px-4 py-2 rounded-lg border border-[#163829] text-[#163829] hover:bg-[#F3EFE6] disabled:opacity-60 text-xs font-semibold"
                    >
                      Générer un lien de paiement via API OpenPay
                    </button>
                  </div>
                </>
              )}
            </div>

            {/* Isolated Simulation Box */}
            <div className="p-5 rounded-2xl border border-dashed border-[#B68938] bg-[#FCF7EC] space-y-3">
              <div className="space-y-1">
                <p className="text-xs font-bold tracking-wide text-[#7A5714]">
                  SIMULATION — AUCUN ARGENT TRANSFÉRÉ
                </p>
                <p className="text-xs text-[#6B5A34] leading-relaxed">
                  Mode de démonstration isolé : aucune requête OpenPay réelle n’est envoyée.
                </p>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={paying}
                  onClick={() => handleSimulateUi('payment_confirmed')}
                  className="min-h-[44px] px-2.5 py-2 rounded-lg bg-white border border-[#DEC895] hover:bg-[#F7EED8] text-xs font-medium"
                >
                  Simuler succès UI
                </button>
                <button
                  type="button"
                  disabled={paying}
                  onClick={() => handleSimulateUi('payment_failed')}
                  className="min-h-[44px] px-2.5 py-2 rounded-lg bg-white border border-[#DEC895] hover:bg-[#F7EED8] text-xs font-medium"
                >
                  Simuler échec UI
                </button>
                <button
                  type="button"
                  disabled={paying}
                  onClick={() => handleSimulateUi('awaiting_payment')}
                  className="min-h-[44px] px-2.5 py-2 rounded-lg bg-white border border-[#DEC895] hover:bg-[#F7EED8] text-xs font-medium"
                >
                  Simuler attente UI
                </button>
                <button
                  type="button"
                  disabled={paying}
                  onClick={() => handleSimulateUi('payment_cancelled')}
                  className="min-h-[44px] px-2.5 py-2 rounded-lg bg-white border border-[#DEC895] hover:bg-[#F7EED8] text-xs font-medium"
                >
                  Simuler annulation UI
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
