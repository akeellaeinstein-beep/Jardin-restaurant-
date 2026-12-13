import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CalendarDays,
  CheckCircle2,
  Clock,
  Lock,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import type { ReceiptVerificationView } from '../../shared/types';
import { verifyReceiptToken, type AppRuntimeMode } from '../api';
import {
  formatBrazzavilleDateTime,
  formatXaf,
  getFulfillmentStatusLabel,
  getHotelBookingStatusMeta,
  getPaymentStatusMeta,
} from '../format';

interface VerifyReceiptPageProps {
  token: string;
  runtimeMode: AppRuntimeMode;
}

export function VerifyReceiptPage({ token, runtimeMode }: VerifyReceiptPageProps) {
  const [data, setData] = useState<ReceiptVerificationView | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    verifyReceiptToken(token)
      .then((res) => {
        if (active) setData(res.verification);
      })
      .catch((err) => {
        if (active) {
          setData(null);
          setError(err instanceof Error ? err.message : 'Vérification impossible.');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [token]);

  return (
    <section className="max-w-2xl mx-auto px-4 sm:px-6 py-8 sm:py-12 space-y-6">
      <div className="space-y-2 border-b border-[#E5DEC9] pb-4">
        <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#163829]">
          <ShieldCheck className="w-4 h-4 text-[#B68938]" />
          <span>Vérification d’authenticité par QR code</span>
        </div>
        <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[#163829]">
          Contrôle du reçu
        </h1>
        <p className="text-xs text-[#5A665E]">
          Cette page publique affiche uniquement les éléments nécessaires au contrôle du reçu et du
          statut de paiement, sans aucune donnée personnelle sensible du client.
        </p>
      </div>

      {runtimeMode === 'demo' && (
        <div className="p-3.5 rounded-xl bg-[#FCF7EC] border border-[#DEC895] text-xs text-[#7A5714]">
          <strong>Mode DEMO local :</strong> la vérification lit uniquement les données de test
          enregistrées dans ce navigateur. Pour qu’un QR code scanné depuis un autre téléphone soit
          vérifiable, le serveur Node.js doit être hébergé en ligne.
        </div>
      )}

      {loading ? (
        <div className="bg-white p-8 rounded-2xl border border-[#E5DEC9] text-center text-sm text-[#5A665E]">
          Vérification du jeton en cours...
        </div>
      ) : error || !data ? (
        <div className="bg-white p-8 rounded-2xl border border-[#E7C0BC] text-center space-y-3">
          <XCircle className="w-10 h-10 text-[#8C2B25] mx-auto" />
          <p className="font-display text-2xl text-[#8C2B25]">Reçu introuvable</p>
          <p className="text-sm text-[#5A665E]">
            {error || 'Ce QR code ne correspond à aucune transaction enregistrée.'}
          </p>
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-[#E5DEC9] overflow-hidden">
          {(() => {
            const pMeta = getPaymentStatusMeta(data.paymentStatus, data.isSimulation);
            const isPaidReal = data.paymentStatus === 'payment_confirmed' && !data.isSimulation;
            return (
              <div className={`p-5 border-b space-y-2 ${pMeta.toneClass}`}>
                <div className="flex items-center justify-between gap-3">
                  <span className="inline-flex items-center gap-2 text-sm font-bold">
                    {isPaidReal ? (
                      <CheckCircle2 className="w-5 h-5" />
                    ) : data.paymentStatus === 'payment_failed' ||
                      data.paymentStatus === 'payment_cancelled' ? (
                      <AlertTriangle className="w-5 h-5" />
                    ) : (
                      <Clock className="w-5 h-5" />
                    )}
                    <span>{pMeta.label}</span>
                  </span>
                  <span className="font-mono text-xs font-semibold">
                    {data.kind === 'hotel_booking' ? 'HÔTEL' : 'RESTAURANT'}
                  </span>
                </div>
                <p className="text-xs leading-relaxed">{pMeta.description}</p>
                {data.verifiedBy && data.verifiedAt && (
                  <p className="text-xs font-medium pt-1">
                    Vérifié par : <strong>{data.verifiedBy}</strong> · le{' '}
                    {formatBrazzavilleDateTime(data.verifiedAt)}
                  </p>
                )}
              </div>
            );
          })()}

          <div className="p-6 space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
              <div>
                <p className="text-xs text-[#5A665E]">Numéro de reçu</p>
                <p className="font-mono font-bold text-[#163829]">{data.receiptNumber}</p>
              </div>
              <div>
                <p className="text-xs text-[#5A665E]">Référence transaction</p>
                <p className="font-mono font-semibold text-[#1A241E]">{data.reference}</p>
              </div>
              <div>
                <p className="text-xs text-[#5A665E]">Établissement émetteur</p>
                <p className="font-semibold text-[#1A241E]">{data.merchantName}</p>
                <p className="text-xs text-[#5A665E]">{data.merchantCity}</p>
              </div>
              <div>
                <p className="text-xs text-[#5A665E]">Date d’émission</p>
                <p className="text-sm text-[#1A241E]">
                  {formatBrazzavilleDateTime(data.issuedAt)}
                </p>
                {data.chosenMethodLabel && (
                  <p className="text-xs text-[#5A665E] mt-0.5">
                    Moyen : {data.chosenMethodLabel}
                  </p>
                )}
              </div>
            </div>

            {data.stayDates && (
              <div className="p-4 rounded-xl bg-[#FAF7F2] border border-[#E5DEC9] flex flex-wrap items-center justify-between gap-3 text-xs">
                <span className="inline-flex items-center gap-2 font-medium text-[#163829]">
                  <CalendarDays className="w-4 h-4" />
                  <span>
                    Séjour du <strong className="font-mono">{data.stayDates.checkIn}</strong> au{' '}
                    <strong className="font-mono">{data.stayDates.checkOut}</strong> (
                    {data.stayDates.nights} nuit(s))
                  </span>
                </span>
                {data.bookingStatus && (
                  <span
                    className={`px-2.5 py-1 rounded border text-[11px] font-semibold ${
                      getHotelBookingStatusMeta(data.bookingStatus).toneClass
                    }`}
                  >
                    Séjour : {getHotelBookingStatusMeta(data.bookingStatus).label}
                  </span>
                )}
              </div>
            )}

            {data.fulfillmentStatus && (
              <p className="text-xs text-[#5A665E]">
                Préparation cuisine :{' '}
                <strong className="text-[#1A241E]">
                  {getFulfillmentStatusLabel(data.fulfillmentStatus)}
                </strong>
              </p>
            )}

            <div className="border-t border-[#E5DEC9] pt-4 space-y-2">
              {data.summaryItems.map((item, idx) => (
                <div key={`${item.label}-${idx}`} className="flex justify-between text-sm">
                  <span>
                    {item.quantityLabel} {item.label}
                  </span>
                  <span className="font-mono tabular-nums">{formatXaf(item.amountXaf)}</span>
                </div>
              ))}
              {typeof data.extraFeeXaf === 'number' && data.extraFeeLabel && (
                <div className="flex justify-between text-xs text-[#5A665E]">
                  <span>{data.extraFeeLabel}</span>
                  <span className="font-mono tabular-nums">{formatXaf(data.extraFeeXaf)}</span>
                </div>
              )}
              <div className="border-t border-[#E5DEC9] pt-3 flex justify-between font-bold text-base text-[#163829]">
                <span>Total du reçu</span>
                <span className="font-mono tabular-nums">{formatXaf(data.totalXaf)}</span>
              </div>
            </div>

            <div className="p-3 rounded-lg bg-[#FAF7F2] border border-[#E5DEC9] flex items-center gap-2 text-xs text-[#5A665E]">
              <Lock className="w-3.5 h-3.5 shrink-0" />
              <span>
                Protection de la vie privée : nom, téléphone et adresse du client ne sont jamais
                exposés sur la page publique de vérification QR.
              </span>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
