/**
 * Cómo se le cuenta al conductor la tarifa de reservas.
 *
 * El dueño la configura en la web igual que las de caja: la primera hora se
 * cobra completa y después se cobra por fracción de 5 minutos (con topes de
 * media estadía y estadía). Se muestran los cuatro valores publicados;
 * el backend aplica estas reglas al cotizar.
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

/** The backend resolves the selected model in each parking's catalog. */
export function markerPriceLabel(parking: {
  acceptsReservations: boolean;
  hourlyPriceArs: number;
  resolvedVehicleCategory?: string | null;
}): string {
  if (!parking.acceptsReservations) return NO_RESERVATIONS_LABEL;
  if (!parking.resolvedVehicleCategory || parking.hourlyPriceArs <= 0)
    return 'Ver tarifas';
  return formatArs(parking.hourlyPriceArs);
}

/** Los cuatro valores de la tarifa, sin calcular ejemplos de duración. */
export function reservationRateSummary(
  hourPriceArs: number,
  fractionPriceArs: number,
  mediaEstadiaPriceArs?: number | null,
  stayPriceArs?: number | null,
): string {
  const capLabel = (price: number | null | undefined) =>
    price == null ? 'No informada' : price > 0 ? formatArs(price) : 'Sin tope';
  return [
    `Hora ${formatArs(hourPriceArs)}`,
    `Fracción (5 min) ${formatArs(fractionPriceArs)}`,
    `Media estadía ${capLabel(mediaEstadiaPriceArs)}`,
    `Estadía ${capLabel(stayPriceArs)}`,
  ].join('\n');
}

/** Lo que lee el lector de pantalla en lugar del precio compacto. */
export function reservationPriceAccessibility(
  hourPriceArs: number,
  acceptsReservations = hourPriceArs > 0,
): string {
  return hourPriceArs > 0
    ? `reserva ${formatArs(hourPriceArs)} la primera hora`
    : acceptsReservations
      ? 'consultar tarifas por categoría'
      : 'no toma reservas';
}
