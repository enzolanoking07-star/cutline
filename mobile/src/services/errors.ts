import { DataSourceError, DataSourceErrorCode } from './dataSource';

/**
 * Maps the machine-readable error messages raised by the database functions
 * (see supabase/migrations/*_functions.sql) to app error codes and user-facing text.
 */
const SERVER_ERRORS: Record<string, [DataSourceErrorCode, string]> = {
  not_authenticated: ['not_authenticated', 'Logga in för att fortsätta.'],
  slot_unavailable: ['slot_unavailable', 'Tyvärr, tiden blev precis bokad. Välj en annan.'],
  too_soon: ['slot_unavailable', 'Tiden ligger för nära i tid. Välj en senare tid.'],
  too_far_ahead: ['invalid_input', 'Du kan boka upp till 90 dagar framåt.'],
  outside_working_hours: ['slot_unavailable', 'Tiden ligger utanför frisörens arbetstider.'],
  invalid_time: ['invalid_input', 'Välj en av de listade tiderna.'],
  service_unavailable: ['not_found', 'Tjänsten erbjuds inte längre.'],
  cannot_book_self: ['forbidden', 'Du kan inte boka dig själv.'],
  too_many_pending: ['forbidden', 'Du har för många obesvarade förfrågningar. Vänta på svar eller avboka en först.'],
  note_too_long: ['invalid_input', 'Meddelandet får vara högst 200 tecken.'],
  booking_not_actionable: ['forbidden', 'Bokningen kan inte längre ändras.'],
  review_not_allowed: ['forbidden', 'Du kan bara recensera dina egna genomförda bokningar.'],
  review_window_closed: ['forbidden', 'Recensioner måste skrivas inom 60 dagar.'],
  already_reviewed: ['forbidden', 'Du har redan recenserat den här bokningen.'],
  review_hidden: ['forbidden', 'Recensionen har dolts av moderatorer.'],
  invalid_target: ['not_found', 'Innehållet kan inte längre anmälas.'],
  rate_limited: ['forbidden', 'Du har gjort det många gånger idag. Försök igen imorgon.'],
  payments_not_configured: ['not_configured', 'Kortbetalningar och utbetalningar är inte tillgängliga än.'],
  bankid_not_configured: ['not_configured', 'BankID-verifiering är inte tillgänglig än.'],
  booking_not_payable: ['forbidden', 'Bokningen kan inte betalas med kort.'],
  barber_cannot_accept_cards: ['forbidden', 'Frisören tar inte emot kortbetalning än. Betala på plats.'],
  already_paid: ['forbidden', 'Bokningen är redan betald.'],
  payments_unavailable: ['network', 'Det gick inte att nå Stripe. Försök igen om en stund.'],
  bankid_unavailable: ['network', 'Det gick inte att nå BankID. Försök igen om en stund.'],
  invalid_rating: ['invalid_input', 'Betyget måste vara mellan 1 och 5.'],
  invalid_hours: ['invalid_input', 'Kontrollera dina arbetstider.'],
  forbidden: ['forbidden', 'Du har inte behörighet att göra det.'],
  invalid_input: ['invalid_input', 'Kontrollera dina uppgifter.'],
  invalid_outcome: ['invalid_input', 'Välj genomförd eller uteblivet.'],
  invalid_image: ['invalid_input', 'Bilden kunde inte användas. Prova en annan bild.'],
  chat_message_too_long: ['invalid_input', 'Meddelandet får vara högst 500 tecken.'],
  message_too_long: ['invalid_input', 'Meddelandet får vara högst 2 000 tecken.'],
  barber_unavailable: ['not_found', 'Frisören tar inte emot meddelanden just nu.'],
  cannot_chat_self: ['forbidden', 'Du kan inte chatta med dig själv.'],
  chat_request_pending: ['forbidden', 'Du har redan skickat en förfrågan. Vänta på frisörens svar.'],
  chat_request_declined: ['forbidden', 'Frisören har tackat nej till att chatta. Du kan fortfarande boka en tid.'],
  too_many_chat_requests: ['forbidden', 'Du har skickat många chattförfrågningar idag. Försök igen imorgon.'],
  chat_closed: ['forbidden', 'Chatten är stängd.'],
  has_upcoming_bookings: ['forbidden', 'Du har kommande bokningar. Avboka eller vänta tills de är klara först.'],
  location_unavailable: ['invalid_input', 'Frisören klipper inte på den platsen. Välj en annan.'],
  address_required: ['invalid_input', 'Skriv din adress så frisören hittar dit.'],
  invalid_budget: ['invalid_input', 'Budgeten ska vara mellan 50 och 3 000 kr.'],
  invalid_price: ['invalid_input', 'Priset ska vara mellan 50 och 3 000 kr.'],
  invalid_date: ['invalid_input', 'Välj en dag inom 30 dagar.'],
  too_many_open_requests: ['forbidden', 'Du kan ha högst 3 förfrågningar öppna samtidigt.'],
  request_closed: ['not_found', 'Förfrågan är inte längre öppen.'],
  offer_unavailable: ['forbidden', 'Svaret gäller inte längre. Välj ett annat.'],
  not_found: ['not_found', 'Det finns inte längre.'],
  role_change_forbidden: ['forbidden', 'Kontotypen kan inte ändras för det här kontot.'],
  portfolio_full: ['invalid_input', 'Din portfolio är full (24 bilder). Ta bort en för att lägga till en ny.'],
};

interface PgLikeError {
  message?: string;
  code?: string;
}

export function toDataSourceError(err: unknown): DataSourceError {
  if (err instanceof DataSourceError) return err;
  const e = (err ?? {}) as PgLikeError;
  const known = e.message ? SERVER_ERRORS[e.message] : undefined;
  if (known) return new DataSourceError(known[0], known[1]);
  if (e.code === '42501') return new DataSourceError('forbidden', 'Du har inte behörighet att göra det.');
  if (e.code === '23505') return new DataSourceError('invalid_input', 'Det finns redan.');
  if (e.code === 'PGRST116') return new DataSourceError('not_found', 'Hittades inte.');
  if (e.code === '23514' || e.code === '22P02') return new DataSourceError('invalid_input', 'Några av uppgifterna är inte giltiga.');
  if (e.message?.includes('Failed to fetch') || e.message?.includes('Network request failed')) {
    return new DataSourceError('network', 'Ingen anslutning. Kontrollera internet och försök igen.');
  }
  return new DataSourceError('unknown', 'Något gick fel. Försök igen.');
}
