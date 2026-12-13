import type {
  FulfillmentStatus,
  HotelBookingStatus,
  PaymentStatus,
  ReservationStatus,
} from '../shared/types';

export function resolveAssetUrl(url: string | null): string | null {
  if (!url) return null;
  if (url.startsWith('http://') || url.startsWith('https://')) return url;
  const base = import.meta.env.BASE_URL || '/';
  if (base === './' && url.startsWith('/')) {
    return `.${url}`;
  }
  return url;
}

export function formatXaf(amount: number): string {
  return `${new Intl.NumberFormat('fr-FR').format(Math.round(amount))} FCFA`;
}

export function formatBrazzavilleDateTime(iso: string): string {
  try {
    return new Intl.DateTimeFormat('fr-FR', {
      timeZone: 'Africa/Brazzaville',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export function getPaymentStatusMeta(
  status: PaymentStatus,
  isSimulation = false
): {
  label: string;
  description: string;
  toneClass: string;
} {
  if (isSimulation) {
    switch (status) {
      case 'payment_confirmed':
        return {
          label: 'Simulation : Paiement confirmé (factice)',
          description: 'SIMULATION — AUCUN ARGENT TRANSFÉRÉ. État d’interface uniquement.',
          toneClass: 'bg-[#F3E9D2] text-[#7A5714] border-[#DEC895]',
        };
      case 'payment_failed':
        return {
          label: 'Simulation : Paiement échoué (factice)',
          description: 'SIMULATION — AUCUN ARGENT TRANSFÉRÉ. Scénario d’échec simulé.',
          toneClass: 'bg-[#F9E6E4] text-[#8C2B25] border-[#E7C0BC]',
        };
      case 'payment_cancelled':
        return {
          label: 'Simulation : Paiement annulé (factice)',
          description: 'SIMULATION — AUCUN ARGENT TRANSFÉRÉ. Scénario d’annulation simulé.',
          toneClass: 'bg-[#EFECE6] text-[#4F5752] border-[#D7D2C7]',
        };
      default:
        return {
          label: 'Simulation : En attente (factice)',
          description: 'SIMULATION — AUCUN ARGENT TRANSFÉRÉ.',
          toneClass: 'bg-[#F3E9D2] text-[#7A5714] border-[#DEC895]',
        };
    }
  }

  switch (status) {
    case 'awaiting_payment':
      return {
        label: 'En attente de paiement',
        description:
          'Aucun règlement confirmé. Utilisez le lien de paiement transmis (si disponible) puis attendez la vérification manuelle par l’établissement. Revenir sur le site ne confirme pas le paiement.',
        toneClass: 'bg-[#F3E9D2] text-[#7A5714] border-[#DEC895]',
      };
    case 'payment_confirmed':
      return {
        label: 'Confirmé après vérification',
        description: 'Paiement vérifié et validé manuellement par l’établissement.',
        toneClass: 'bg-[#E2EFE8] text-[#163829] border-[#B4D4C3]',
      };
    case 'payment_failed':
      return {
        label: 'Paiement échoué',
        description: 'La transaction n’a pas abouti lors de la vérification.',
        toneClass: 'bg-[#F9E6E4] text-[#8C2B25] border-[#E7C0BC]',
      };
    case 'payment_cancelled':
      return {
        label: 'Paiement annulé',
        description: 'La demande de paiement a été annulée.',
        toneClass: 'bg-[#EFECE6] text-[#4F5752] border-[#D7D2C7]',
      };
    case 'refunded':
      return {
        label: 'Remboursé',
        description: 'Remboursement enregistré et vérifié par l’établissement.',
        toneClass: 'bg-[#EFECE6] text-[#4F5752] border-[#D7D2C7]',
      };
  }
}

export function getFulfillmentStatusLabel(status: FulfillmentStatus): string {
  switch (status) {
    case 'received':
      return 'Commande reçue';
    case 'preparing':
      return 'En préparation';
    case 'ready':
      return 'Prête';
    case 'delivered':
      return 'Livrée / Remise';
    case 'cancelled':
      return 'Annulée';
  }
}

export function getReservationStatusMeta(status: ReservationStatus): {
  label: string;
  toneClass: string;
} {
  switch (status) {
    case 'confirmed':
      return {
        label: 'Confirmée',
        toneClass: 'bg-[#E2EFE8] text-[#163829] border-[#B4D4C3]',
      };
    case 'refused':
      return {
        label: 'Refusée',
        toneClass: 'bg-[#F9E6E4] text-[#8C2B25] border-[#E7C0BC]',
      };
    case 'pending':
    default:
      return {
        label: 'En attente',
        toneClass: 'bg-[#F3E9D2] text-[#7A5714] border-[#DEC895]',
      };
  }
}

export function getHotelBookingStatusMeta(status: HotelBookingStatus): {
  label: string;
  toneClass: string;
} {
  switch (status) {
    case 'confirmed':
      return {
        label: 'Confirmée',
        toneClass: 'bg-[#E2EFE8] text-[#163829] border-[#B4D4C3]',
      };
    case 'refused':
      return {
        label: 'Refusée',
        toneClass: 'bg-[#F9E6E4] text-[#8C2B25] border-[#E7C0BC]',
      };
    case 'cancelled':
      return {
        label: 'Annulée',
        toneClass: 'bg-[#EFECE6] text-[#4F5752] border-[#D7D2C7]',
      };
    case 'pending':
    default:
      return {
        label: 'En attente',
        toneClass: 'bg-[#F3E9D2] text-[#7A5714] border-[#DEC895]',
      };
  }
}
