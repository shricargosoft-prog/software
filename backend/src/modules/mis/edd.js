// Expected delivery date = booking date + days from Settings (same state / other state).
// Worked out whenever it is shown and never saved, so a change in Settings counts for old bookings too.
export function expectedDelivery(bookingDate, originState, destState, settings) {
  const days = originState === destState ? settings.eddSameStateDays : settings.eddOtherStateDays;
  return new Date(bookingDate.getTime() + days * 86_400_000);
}
