import { useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  Clock,
  Copy,
  Loader2,
  Search,
  Users,
} from 'lucide-react';
import type { PublicReservationView } from '../../shared/types';
import { createReservation, getReservation, type AppRuntimeMode } from '../api';
import { formatBrazzavilleDateTime, getReservationStatusMeta } from '../format';

interface ReservationPageProps {
  runtimeMode: AppRuntimeMode;
}

export function ReservationPage({ runtimeMode }: ReservationPageProps) {
  const todayStr = new Date().toISOString().slice(0, 10);
  const [date, setDate] = useState(todayStr);
  const [time, setTime] = useState('19:30');
  const [partySize, setPartySize] = useState('2');
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [notes, setNotes] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [createdResult, setCreatedResult] = useState<{
    reservation: PublicReservationView;
    accessCode: string;
  } | null>(null);
  const [copied, setCopied] = useState(false);

  // Lookup state
  const [lookupNumber, setLookupNumber] = useState('');
  const [lookupSecret, setLookupSecret] = useState('');
  const [lookupLoading, setLookupLoading] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [lookupResult, setLookupResult] = useState<PublicReservationView | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setSubmitting(true);
    try {
      const result = await createReservation({
        customerName,
        customerPhone,
        customerEmail: customerEmail.trim() || undefined,
        date,
        time,
        partySize: Number(partySize),
        notes: notes.trim() || undefined,
      });
      setCreatedResult(result);
      setLookupNumber(result.reservation.reservationNumber);
      setLookupSecret(result.accessCode);
      setLookupResult(result.reservation);
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : 'Impossible d’enregistrer la réservation.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    setLookupError(null);
    setLookupLoading(true);
    try {
      const res = await getReservation(lookupNumber, lookupSecret);
      setLookupResult(res.reservation);
    } catch (err) {
      setLookupResult(null);
      setLookupError(err instanceof Error ? err.message : 'Réservation introuvable.');
    } finally {
      setLookupLoading(false);
    }
  };

  const copyRef = async () => {
    if (!createdResult) return;
    try {
      await navigator.clipboard.writeText(
        `Réservation ${createdResult.reservation.reservationNumber} · Code : ${createdResult.accessCode}`
      );
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore clipboard failure
    }
  };

  return (
    <section className="max-w-5xl mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-8">
      <div className="space-y-2 border-b border-[#E5DEC9] pb-5">
        <h1 className="font-display text-4xl sm:text-5xl font-semibold text-[#163829]">
          Réservation de table
        </h1>
        <p className="text-sm text-[#5A665E] max-w-2xl">
          Réservez votre table au Jardin de Brazzaville. Cette demande est enregistrée
          indépendamment des commandes de plats et reste en statut{' '}
          <strong className="text-[#1A241E]">en attente</strong> jusqu’à validation par l’équipe du
          restaurant.
        </p>
        {runtimeMode === 'demo' && (
          <p className="text-xs font-medium text-[#7A5714] bg-[#FCF7EC] border border-[#DEC895] px-3.5 py-2 rounded-lg inline-block">
            Mode démonstration statique : réservation enregistrée localement dans votre navigateur.
            Exemple existant testable : <span className="font-mono">RES-DEMO-101</span> / code{' '}
            <span className="font-mono">DEMO101</span>.
          </p>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Form */}
        <form
          onSubmit={handleSubmit}
          className="lg:col-span-7 bg-white p-6 rounded-2xl border border-[#E5DEC9] space-y-5"
        >
          <h2 className="font-display text-2xl font-semibold text-[#163829]">
            Nouvelle demande de réservation
          </h2>

          {formError && (
            <div
              role="alert"
              className="p-3.5 rounded-lg bg-[#F9E6E4] border border-[#E7C0BC] text-[#8C2B25] text-sm flex items-start gap-2"
            >
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{formError}</span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label htmlFor="res-date" className="block text-xs font-medium mb-1.5 text-[#5A665E]">
                Date *
              </label>
              <div className="relative">
                <Calendar className="w-4 h-4 text-[#5A665E] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="res-date"
                  type="date"
                  min={todayStr}
                  required
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="w-full min-h-[44px] pl-9 pr-3 py-2 rounded-lg border border-[#D7D0C0] bg-[#FAF7F2] text-sm font-mono"
                />
              </div>
            </div>

            <div>
              <label htmlFor="res-time" className="block text-xs font-medium mb-1.5 text-[#5A665E]">
                Heure *
              </label>
              <div className="relative">
                <Clock className="w-4 h-4 text-[#5A665E] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="res-time"
                  type="time"
                  required
                  value={time}
                  onChange={(e) => setTime(e.target.value)}
                  className="w-full min-h-[44px] pl-9 pr-3 py-2 rounded-lg border border-[#D7D0C0] bg-[#FAF7F2] text-sm font-mono"
                />
              </div>
            </div>

            <div>
              <label htmlFor="res-guests" className="block text-xs font-medium mb-1.5 text-[#5A665E]">
                Personnes *
              </label>
              <div className="relative">
                <Users className="w-4 h-4 text-[#5A665E] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="res-guests"
                  type="number"
                  min={1}
                  max={20}
                  required
                  value={partySize}
                  onChange={(e) => setPartySize(e.target.value)}
                  className="w-full min-h-[44px] pl-9 pr-3 py-2 rounded-lg border border-[#D7D0C0] bg-[#FAF7F2] text-sm font-mono"
                />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="res-name" className="block text-xs font-medium mb-1.5 text-[#5A665E]">
                Nom complet *
              </label>
              <input
                id="res-name"
                type="text"
                required
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder="Ex: Grâce Nzoungou"
                className="w-full min-h-[44px] px-3.5 py-2 rounded-lg border border-[#D7D0C0] bg-[#FAF7F2] text-sm"
              />
            </div>

            <div>
              <label htmlFor="res-phone" className="block text-xs font-medium mb-1.5 text-[#5A665E]">
                Téléphone *
              </label>
              <input
                id="res-phone"
                type="tel"
                inputMode="tel"
                required
                value={customerPhone}
                onChange={(e) => setCustomerPhone(e.target.value)}
                placeholder="Ex: 06 123 45 67"
                className="w-full min-h-[44px] px-3.5 py-2 rounded-lg border border-[#D7D0C0] bg-[#FAF7F2] text-sm font-mono"
              />
            </div>
          </div>

          <div>
            <label htmlFor="res-email" className="block text-xs font-medium mb-1.5 text-[#5A665E]">
              Email (optionnel)
            </label>
            <input
              id="res-email"
              type="email"
              value={customerEmail}
              onChange={(e) => setCustomerEmail(e.target.value)}
              placeholder="client@exemple.cg"
              className="w-full min-h-[44px] px-3.5 py-2 rounded-lg border border-[#D7D0C0] bg-[#FAF7F2] text-sm"
            />
          </div>

          <div>
            <label htmlFor="res-notes" className="block text-xs font-medium mb-1.5 text-[#5A665E]">
              Préférences (terrasse, anniversaire, allergie...)
            </label>
            <textarea
              id="res-notes"
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Ex: Table ombragée sous la véranda"
              className="w-full px-3.5 py-2 rounded-lg border border-[#D7D0C0] bg-[#FAF7F2] text-sm"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full min-h-[48px] px-5 py-3 rounded-lg bg-[#163829] hover:bg-[#1E4A36] disabled:opacity-60 text-[#FAF7F2] text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
          >
            {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
            <span>Envoyer la demande de réservation</span>
          </button>

          {createdResult && (
            <div className="p-4 rounded-xl bg-[#F3E9D2] border border-[#DEC895] text-[#7A5714] space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold">Demande enregistrée : En attente</span>
                <span className="font-mono text-xs font-bold">
                  {createdResult.reservation.reservationNumber}
                </span>
              </div>
              <p className="text-xs leading-relaxed">
                Votre demande n’est pas encore confirmée : elle doit être validée par l’équipe du
                restaurant. Conservez votre code de suivi :{' '}
                <strong className="font-mono">{createdResult.accessCode}</strong>
              </p>
              <button
                type="button"
                onClick={copyRef}
                className="min-h-[40px] px-3 py-1.5 rounded-lg bg-white/85 hover:bg-white text-[#1A241E] text-xs font-semibold inline-flex items-center gap-1.5"
              >
                {copied ? <CheckCircle2 className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copied ? 'Copié' : 'Copier la référence'}</span>
              </button>
            </div>
          )}
        </form>

        {/* Lookup Reservation Status */}
        <div className="lg:col-span-5 space-y-4">
          <form
            onSubmit={handleLookup}
            className="bg-white p-6 rounded-2xl border border-[#E5DEC9] space-y-4"
          >
            <h2 className="font-display text-2xl font-semibold text-[#163829]">
              Vérifier une réservation
            </h2>
            <div>
              <label htmlFor="res-lookup-num" className="block text-xs font-medium mb-1 text-[#5A665E]">
                Référence de réservation
              </label>
              <input
                id="res-lookup-num"
                type="text"
                required
                value={lookupNumber}
                onChange={(e) => setLookupNumber(e.target.value)}
                placeholder="RES-20261211-XXXX"
                className="w-full min-h-[44px] px-3.5 py-2 rounded-lg border border-[#D7D0C0] bg-[#FAF7F2] text-sm font-mono uppercase"
              />
            </div>
            <div>
              <label htmlFor="res-lookup-sec" className="block text-xs font-medium mb-1 text-[#5A665E]">
                Code de suivi ou 4 derniers chiffres du téléphone
              </label>
              <input
                id="res-lookup-sec"
                type="text"
                required
                value={lookupSecret}
                onChange={(e) => setLookupSecret(e.target.value)}
                placeholder="Ex: A4B2C1 ou 4567"
                className="w-full min-h-[44px] px-3.5 py-2 rounded-lg border border-[#D7D0C0] bg-[#FAF7F2] text-sm font-mono"
              />
            </div>
            <button
              type="submit"
              disabled={lookupLoading}
              className="w-full min-h-[44px] px-4 py-2 rounded-lg border border-[#163829] text-[#163829] hover:bg-[#F3EFE6] text-sm font-semibold flex items-center justify-center gap-2"
            >
              {lookupLoading ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Search className="w-4 h-4" />
              )}
              <span>Consulter le statut</span>
            </button>
          </form>

          {lookupError && (
            <div className="p-4 rounded-xl bg-[#F9E6E4] border border-[#E7C0BC] text-[#8C2B25] text-xs">
              {lookupError}
            </div>
          )}

          {lookupResult && (
            <div className="bg-white p-5 rounded-2xl border border-[#E5DEC9] space-y-3">
              {(() => {
                const meta = getReservationStatusMeta(lookupResult.status);
                return (
                  <div className={`p-3.5 rounded-xl border space-y-1 ${meta.toneClass}`}>
                    <p className="text-xs font-medium">Statut actuel de la réservation</p>
                    <p className="text-base font-bold">{meta.label}</p>
                    {lookupResult.adminNote && (
                      <p className="text-xs pt-1">{lookupResult.adminNote}</p>
                    )}
                  </div>
                );
              })()}

              <div className="text-xs space-y-1 text-[#4B5750]">
                <p>
                  <strong className="text-[#1A241E]">Référence :</strong>{' '}
                  <span className="font-mono">{lookupResult.reservationNumber}</span>
                </p>
                <p>
                  <strong className="text-[#1A241E]">Client :</strong> {lookupResult.customerName} (
                  <span className="font-mono">{lookupResult.customerPhoneMasked}</span>)
                </p>
                <p>
                  <strong className="text-[#1A241E]">Date & heure :</strong> {lookupResult.date} à{' '}
                  {lookupResult.time} ({lookupResult.partySize} personne(s))
                </p>
                <p className="text-[11px] text-[#5A665E]">
                  Enregistrée le {formatBrazzavilleDateTime(lookupResult.createdAt)}
                </p>
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
