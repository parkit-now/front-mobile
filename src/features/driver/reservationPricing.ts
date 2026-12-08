/**
 * Cómo se le cuenta al conductor la tarifa de reservas.
 *
 * El dueño la configura en la web igual que las de caja: la primera hora se
 * cobra completa y después se cobra por fracción de 5 minutos (con topes de
 * media estadía y estadía). La app sólo recibe la hora y la fracción; los topes
 * los aplica el backend al cotizar, así que acá no se promete nada sobre ellos.
 *
 * Por eso el precio que se muestra es el de la PRIMERA HORA, nunca "por hora":
 * después de esa hora el conductor no paga horas enteras sino fracciones.
 */

/** Unidad corta que acompaña al precio en listas y en el resumen. */
export const FIRST_HOUR_UNIT = '1ª hora';

/** Texto cuando la playa no toma reservas: no hay tarifa que mostrar. */
export const NO_RESERVATIONS_LABEL = 'Sin reservas';

/** "$1.500", "$12,5". La fracción puede tener centavos (hora ÷ 12). */
export function formatArs(amount: number): string {
  return `$${amount.toLocaleString('es-AR', { maximumFractionDigits: 2 })}`;
}

/** Precio compacto de la primera hora, o "Sin reservas". */
export function reservationPriceLabel(hourPriceArs: number): string {
  return hourPriceArs > 0 ? formatArs(hourPriceArs) : NO_RESERVATIONS_LABEL;
}

/**
 * "Primera hora $1.500 · después $125 cada 5 min". Sin fracción, la estadía
 * después de la primera hora no suma nada, así que sólo se informa la hora.
 */
export function reservationRateSummary(
  hourPriceArs: number,
  fractionPriceArs: number,
): string {
  const firstHour = `Primera hora ${formatArs(hourPriceArs)}`;
  return fractionPriceArs > 0
    ? `${firstHour} · después ${formatArs(fractionPriceArs)} cada 5 min`
    : firstHour;
}

/** Lo que lee el lector de pantalla en lugar del precio compacto. */
export function reservationPriceAccessibility(hourPriceArs: number): string {
  return hourPriceArs > 0
    ? `reserva ${formatArs(hourPriceArs)} la primera hora`
    : 'no toma reservas';
}
