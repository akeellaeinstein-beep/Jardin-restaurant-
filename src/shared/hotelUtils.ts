import type { HotelBooking, HotelRoom } from './types.ts';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function parseIsoDateOnly(value: string): Date | null {
  if (typeof value !== 'string' || !DATE_RE.test(value.trim())) return null;
  const [y, m, d] = value.trim().split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (
    dt.getUTCFullYear() !== y ||
    dt.getUTCMonth() !== m - 1 ||
    dt.getUTCDate() !== d
  ) {
    return null;
  }
  return dt;
}

export function computeStayNights(checkIn: string, checkOut: string): number | null {
  const start = parseIsoDateOnly(checkIn);
  const end = parseIsoDateOnly(checkOut);
  if (!start || !end) return null;
  const diffMs = end.getTime() - start.getTime();
  const nights = Math.round(diffMs / (1000 * 60 * 60 * 24));
  if (nights < 1 || nights > 60) return null;
  return nights;
}

export function dateRangesOverlap(
  startA: string,
  endA: string,
  startB: string,
  endB: string
): boolean {
  return startA < endB && startB < endA;
}

export function countOverlappingBookings(
  bookings: HotelBooking[],
  roomId: string,
  checkIn: string,
  checkOut: string,
  excludeBookingNumber?: string
): number {
  return bookings.filter((b) => {
    if (excludeBookingNumber && b.bookingNumber === excludeBookingNumber) return false;
    if (b.roomId !== roomId) return false;
    if (b.status !== 'pending' && b.status !== 'confirmed') return false;
    return dateRangesOverlap(checkIn, checkOut, b.checkIn, b.checkOut);
  }).length;
}

export function getRoomAvailableUnits(
  room: HotelRoom,
  bookings: HotelBooking[],
  checkIn: string,
  checkOut: string,
  excludeBookingNumber?: string
): number {
  if (!room.available || room.totalUnits <= 0) return 0;
  const occupied = countOverlappingBookings(
    bookings,
    room.id,
    checkIn,
    checkOut,
    excludeBookingNumber
  );
  return Math.max(0, room.totalUnits - occupied);
}

export function getTodayBrazzavilleIso(): string {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Africa/Brazzaville',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(new Date());
    const y = parts.find((p) => p.type === 'year')?.value;
    const m = parts.find((p) => p.type === 'month')?.value;
    const d = parts.find((p) => p.type === 'day')?.value;
    if (y && m && d) return `${y}-${m}-${d}`;
  } catch {
    // Fallback
  }
  return new Date().toISOString().slice(0, 10);
}

export function addDaysIso(isoDate: string, days: number): string {
  const dt = parseIsoDateOnly(isoDate);
  if (!dt) return isoDate;
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}
