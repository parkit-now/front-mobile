import { describe, expect, it } from 'vitest';

import {
  formatArs,
  reservationPriceAccessibility,
  reservationPriceLabel,
  reservationRateSummary,
} from './reservationPricing';

describe('reservationPricing', () => {
  it('formatea pesos con separador de miles y hasta dos decimales', () => {
    expect(formatArs(1500)).toBe('$1.500');
    expect(formatArs(12.5)).toBe('$12,5');
  });

  it('muestra el precio de la primera hora, o que no toma reservas', () => {
    expect(reservationPriceLabel(1500)).toBe('$1.500');
    expect(reservationPriceLabel(0)).toBe('Sin reservas');
  });

  it('resume la tarifa como primera hora más fracción de 5 minutos', () => {
    expect(reservationRateSummary(150, 12.5)).toBe(
      'Primera hora $150 · después $12,5 cada 5 min',
    );
  });

  it('sin fracción sólo informa la primera hora', () => {
    expect(reservationRateSummary(1500, 0)).toBe('Primera hora $1.500');
  });

  it('describe el precio para el lector de pantalla', () => {
    expect(reservationPriceAccessibility(1500)).toBe(
      'reserva $1.500 la primera hora',
    );
    expect(reservationPriceAccessibility(0)).toBe('no toma reservas');
  });
});
