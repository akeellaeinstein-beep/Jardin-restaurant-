import { jsPDF } from 'jspdf';
import QRCode from 'qrcode';
import type {
  HotelBooking,
  Order,
  PublicHotelBookingView,
  PublicOrderView,
  RestaurantSettings,
} from '../shared/types';
import { formatBrazzavilleDateTime, formatXaf, getPaymentStatusMeta } from './format';

export function buildVerificationUrl(verificationToken: string): string {
  const basePath = `${window.location.origin}${window.location.pathname}`;
  return `${basePath}#/verifier/${encodeURIComponent(verificationToken)}`;
}

async function generateQrDataUrl(url: string): Promise<string> {
  return QRCode.toDataURL(url, {
    width: 220,
    margin: 1,
    color: {
      dark: '#163829',
      light: '#FFFFFF',
    },
  });
}

function getReceiptBannerTitle(
  paymentStatus: PublicOrderView['paymentStatus'],
  isSimulation: boolean
): string {
  if (isSimulation) {
    return 'REÇU DE DÉMONSTRATION (SIMULATION — NON VALABLE)';
  }
  switch (paymentStatus) {
    case 'payment_confirmed':
      return 'REÇU DE PAIEMENT CONFIRMÉ';
    case 'payment_failed':
      return 'JUSTIFICATIF DE DEMANDE (PAIEMENT ÉCHOUÉ)';
    case 'payment_cancelled':
      return 'JUSTIFICATIF DE DEMANDE (PAIEMENT ANNULÉ)';
    case 'refunded':
      return 'JUSTIFICATIF DE REMBOURSEMENT';
    case 'awaiting_payment':
    default:
      return 'REÇU DE DEMANDE / RÉSERVATION (PAIEMENT EN ATTENTE)';
  }
}

type OrderReceiptInput = Pick<
  Order | PublicOrderView,
  | 'orderNumber'
  | 'receiptNumber'
  | 'verificationToken'
  | 'customerName'
  | 'fulfillmentType'
  | 'deliveryAddress'
  | 'items'
  | 'subtotalXaf'
  | 'deliveryFeeXaf'
  | 'totalXaf'
  | 'paymentStatus'
  | 'payment'
  | 'createdAt'
> & { customerPhoneMasked?: string; customerPhone?: string };

type HotelReceiptInput = Pick<
  HotelBooking | PublicHotelBookingView,
  | 'bookingNumber'
  | 'receiptNumber'
  | 'verificationToken'
  | 'roomName'
  | 'pricePerNightXaf'
  | 'checkIn'
  | 'checkOut'
  | 'nights'
  | 'guests'
  | 'customerName'
  | 'totalXaf'
  | 'status'
  | 'paymentStatus'
  | 'payment'
  | 'createdAt'
> & { customerPhoneMasked?: string; customerPhone?: string };

export async function downloadOrderReceiptPdf(
  order: OrderReceiptInput,
  settings: RestaurantSettings
): Promise<void> {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const verifyUrl = buildVerificationUrl(order.verificationToken);
  const qrDataUrl = await generateQrDataUrl(verifyUrl);
  const statusMeta = getPaymentStatusMeta(order.paymentStatus, order.payment.isSimulation);

  // Header band
  doc.setFillColor(22, 56, 41);
  doc.rect(0, 0, 210, 34, 'F');
  doc.setTextColor(250, 247, 242);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(17);
  doc.text(settings.name, 15, 14);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.text(`${settings.address} · ${settings.city}`, 15, 21);
  doc.text(`Contact : ${settings.whatsappDemoNumber} · ${settings.emailDemo}`, 15, 27);

  // Banner title
  const isConfirmed = order.paymentStatus === 'payment_confirmed' && !order.payment.isSimulation;
  doc.setFillColor(isConfirmed ? 226 : 243, isConfirmed ? 239 : 233, isConfirmed ? 232 : 210);
  doc.rect(15, 41, 180, 11, 'F');
  doc.setTextColor(isConfirmed ? 22 : 122, isConfirmed ? 56 : 87, isConfirmed ? 41 : 20);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.text(getReceiptBannerTitle(order.paymentStatus, order.payment.isSimulation), 19, 48);

  // Metadata + QR right column
  doc.setTextColor(26, 36, 30);
  doc.setFontSize(9.5);
  doc.setFont('helvetica', 'bold');
  doc.text(`N° de reçu : ${order.receiptNumber}`, 15, 61);
  doc.setFont('helvetica', 'normal');
  doc.text(`Référence commande : ${order.orderNumber}`, 15, 67);
  doc.text(`Date d'émission : ${formatBrazzavilleDateTime(order.createdAt)} (Brazzaville)`, 15, 73);
  doc.text(`Client : ${order.customerName}`, 15, 79);
  doc.text(
    `Mode : ${order.fulfillmentType === 'delivery' ? `Livraison (${order.deliveryAddress || ''})` : 'Retrait sur place'}`,
    15,
    85,
    { maxWidth: 125 }
  );

  doc.addImage(qrDataUrl, 'PNG', 155, 56, 40, 40);
  doc.setFontSize(7.5);
  doc.setTextColor(90, 102, 94);
  doc.text('Scanner pour vérifier', 175, 99, { align: 'center' });

  // Items table
  let y = 108;
  doc.setDrawColor(229, 222, 201);
  doc.setFillColor(250, 247, 242);
  doc.rect(15, y, 180, 8, 'FD');
  doc.setTextColor(22, 56, 41);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.text('Désignation', 18, y + 5.5);
  doc.text('Qté', 120, y + 5.5, { align: 'right' });
  doc.text('PU', 152, y + 5.5, { align: 'right' });
  doc.text('Total', 192, y + 5.5, { align: 'right' });

  y += 12;
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(26, 36, 30);
  for (const item of order.items) {
    if (y > 250) {
      doc.addPage();
      y = 20;
    }
    doc.text(item.name, 18, y, { maxWidth: 94 });
    doc.text(String(item.quantity), 120, y, { align: 'right' });
    doc.text(formatXaf(item.unitPriceXaf), 152, y, { align: 'right' });
    doc.text(formatXaf(item.lineTotalXaf), 192, y, { align: 'right' });
    y += 7;
  }

  y += 3;
  doc.line(15, y, 195, y);
  y += 7;
  doc.text('Sous-total :', 135, y);
  doc.text(formatXaf(order.subtotalXaf), 192, y, { align: 'right' });
  y += 6;
  doc.text('Livraison :', 135, y);
  doc.text(formatXaf(order.deliveryFeeXaf), 192, y, { align: 'right' });
  y += 7;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('TOTAL :', 135, y);
  doc.text(formatXaf(order.totalXaf), 192, y, { align: 'right' });

  // Payment Status Box
  y += 14;
  doc.setDrawColor(215, 208, 192);
  doc.rect(15, y, 180, 34);
  doc.setFontSize(9.5);
  doc.setTextColor(22, 56, 41);
  doc.text(`Statut du paiement : ${statusMeta.label}`, 19, y + 7);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(64, 76, 68);
  doc.text(
    `Moyen choisi : ${order.payment.chosenMethodLabel || 'Non spécifié'}`,
    19,
    y + 13
  );
  if (order.payment.verifiedBy && order.payment.verifiedAt) {
    doc.text(
      `Vérifié par : ${order.payment.verifiedBy} le ${formatBrazzavilleDateTime(order.payment.verifiedAt)}`,
      19,
      y + 19
    );
  } else {
    doc.text('Vérification manuelle : En attente de validation par l’établissement.', 19, y + 19);
  }
  if (order.payment.externalTransactionRef) {
    doc.text(`Réf. transaction : ${order.payment.externalTransactionRef}`, 19, y + 25);
  }
  doc.setFontSize(7.5);
  doc.setTextColor(90, 102, 94);
  doc.text(`Vérification QR : ${verifyUrl}`, 19, y + 31, { maxWidth: 172 });

  doc.save(`${order.receiptNumber}.pdf`);
}

export async function downloadHotelBookingReceiptPdf(
  booking: HotelReceiptInput,
  settings: RestaurantSettings
): Promise<void> {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const verifyUrl = buildVerificationUrl(booking.verificationToken);
  const qrDataUrl = await generateQrDataUrl(verifyUrl);
  const statusMeta = getPaymentStatusMeta(booking.paymentStatus, booking.payment.isSimulation);

  // Header band
  doc.setFillColor(22, 56, 41);
  doc.rect(0, 0, 210, 34, 'F');
  doc.setTextColor(250, 247, 242);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(17);
  doc.text(`${settings.name} — Hôtel`, 15, 14);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.text(`${settings.address} · ${settings.city}`, 15, 21);
  doc.text(`Contact : ${settings.whatsappDemoNumber} · ${settings.emailDemo}`, 15, 27);

  // Banner title
  const isConfirmed = booking.paymentStatus === 'payment_confirmed' && !booking.payment.isSimulation;
  doc.setFillColor(isConfirmed ? 226 : 243, isConfirmed ? 239 : 233, isConfirmed ? 232 : 210);
  doc.rect(15, 41, 180, 11, 'F');
  doc.setTextColor(isConfirmed ? 22 : 122, isConfirmed ? 56 : 87, isConfirmed ? 41 : 20);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.text(getReceiptBannerTitle(booking.paymentStatus, booking.payment.isSimulation), 19, 48);

  // Metadata + QR
  doc.setTextColor(26, 36, 30);
  doc.setFontSize(9.5);
  doc.setFont('helvetica', 'bold');
  doc.text(`N° de reçu : ${booking.receiptNumber}`, 15, 61);
  doc.setFont('helvetica', 'normal');
  doc.text(`Référence réservation : ${booking.bookingNumber}`, 15, 67);
  doc.text(`Date d'émission : ${formatBrazzavilleDateTime(booking.createdAt)} (Brazzaville)`, 15, 73);
  doc.text(`Voyageur : ${booking.customerName}`, 15, 79);
  doc.text(`Statut du séjour : ${booking.status.toUpperCase()}`, 15, 85);

  doc.addImage(qrDataUrl, 'PNG', 155, 56, 40, 40);
  doc.setFontSize(7.5);
  doc.setTextColor(90, 102, 94);
  doc.text('Scanner pour vérifier', 175, 99, { align: 'center' });

  // Stay Table
  let y = 108;
  doc.setDrawColor(229, 222, 201);
  doc.setFillColor(250, 247, 242);
  doc.rect(15, y, 180, 8, 'FD');
  doc.setTextColor(22, 56, 41);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.text('Hébergement & Dates', 18, y + 5.5);
  doc.text('Nuits', 120, y + 5.5, { align: 'right' });
  doc.text('Tarif/nuit', 154, y + 5.5, { align: 'right' });
  doc.text('Total', 192, y + 5.5, { align: 'right' });

  y += 14;
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(26, 36, 30);
  doc.text(`${booking.roomName} (${booking.guests} pers.)`, 18, y);
  doc.text(String(booking.nights), 120, y, { align: 'right' });
  doc.text(formatXaf(booking.pricePerNightXaf), 154, y, { align: 'right' });
  doc.text(formatXaf(booking.totalXaf), 192, y, { align: 'right' });
  y += 6;
  doc.setFontSize(8.5);
  doc.setTextColor(90, 102, 94);
  doc.text(
    `Arrivée : ${booking.checkIn} (à partir de ${settings.hotelCheckInTime}) · Départ : ${booking.checkOut} (avant ${settings.hotelCheckOutTime})`,
    18,
    y
  );

  y += 10;
  doc.line(15, y, 195, y);
  y += 8;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(26, 36, 30);
  doc.text('TOTAL DU SÉJOUR :', 115, y);
  doc.text(formatXaf(booking.totalXaf), 192, y, { align: 'right' });

  // Payment Box
  y += 14;
  doc.setDrawColor(215, 208, 192);
  doc.rect(15, y, 180, 34);
  doc.setFontSize(9.5);
  doc.setTextColor(22, 56, 41);
  doc.text(`Statut du paiement : ${statusMeta.label}`, 19, y + 7);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(64, 76, 68);
  doc.text(
    `Moyen choisi : ${booking.payment.chosenMethodLabel || 'Non spécifié'}`,
    19,
    y + 13
  );
  if (booking.payment.verifiedBy && booking.payment.verifiedAt) {
    doc.text(
      `Vérifié par : ${booking.payment.verifiedBy} le ${formatBrazzavilleDateTime(booking.payment.verifiedAt)}`,
      19,
      y + 19
    );
  } else {
    doc.text('Vérification manuelle : En attente de validation par l’établissement.', 19, y + 19);
  }
  if (booking.payment.externalTransactionRef) {
    doc.text(`Réf. transaction : ${booking.payment.externalTransactionRef}`, 19, y + 25);
  }
  doc.setFontSize(7.5);
  doc.setTextColor(90, 102, 94);
  doc.text(`Vérification QR : ${verifyUrl}`, 19, y + 31, { maxWidth: 172 });

  doc.save(`${booking.receiptNumber}.pdf`);
}
