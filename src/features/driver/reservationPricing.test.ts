import { markerPriceLabel } from './reservationPricing';
import { describe, expect, it } from 'vitest';

import {
  formatArs,
  reservationPriceAccessibility,
  reservationPriceLabel,
  reservationRateSummary,
} from './reservationPricing';

describe('etiqueta del marcador', () => {
  it('sin categoría resuelta ofrece todas las tarifas, sin elegir una', () => {
    expect(
      markerPriceLabel({
        acceptsReservations: true,
        hourlyPriceArs: 0,
        resolvedVehicleCategory: null,
      }),
    ).toBe('Ver tarifas');
    expect(
      markerPriceLabel({
        acceptsReservations: true,
        hourlyPriceArs: 1500,
        resolvedVehicleCategory: null,
      }),
    ).toBe('Ver tarifas');
  });
  it('con modelo clasificado muestra la primera hora, incluso importes largos', () => {
    expect(
      markerPriceLabel({
        acceptsReservations: true,
        hourlyPriceArs: 1500,
        resolvedVehicleCategory: 'car',
      }),
    ).toBe('$1.500');
    expect(
      markerPriceLabel({
        acceptsReservations: true,
        hourlyPriceArs: 1234567.89,
        resolvedVehicleCategory: 'suv',
      }),
    ).toBe('$1.234.567,89');
  });
  it('sin reservas o con categoría pausada no publica un precio viejo', () => {
    expect(
      markerPriceLabel({
        acceptsReservations: false,
        hourlyPriceArs: 1500,
        resolvedVehicleCategory: 'car',
      }),
    ).toBe('Sin reservas');
  });
});

describe('reservationPricing', () => {
  it('formatea pesos con separador de miles y hasta dos decimales', () => {
    expect(formatArs(1500)).toBe('$1.500');
    expect(formatArs(12.5)).toBe('$12,5');
  });

  it('muestra el precio de la primera hora, o que no toma reservas', () => {
    expect(reservationPriceLabel(1500)).toBe('$1.500');
    expect(reservationPriceLabel(0)).toBe('Sin reservas');
  });

  it('muestra hora, fracción y los dos topes de la tarifa', () => {
    expect(reservationRateSummary(150, 12.5, 900, 1500)).toBe(
      'Hora $150\nFracción (5 min) $12,5\nMedia estadía $900\nEstadía $1.500',
    );
  });

  it('distingue un tope ausente de uno no informado', () => {
    expect(reservationRateSummary(1500, 0, 0, null)).toBe(
      'Hora $1.500\nFracción (5 min) $0\nMedia estadía Sin tope\nEstadía No informada',
    );
  });

  it('describe el precio para el lector de pantalla', () => {
    expect(reservationPriceAccessibility(1500)).toBe(
      'reserva $1.500 la primera hora',
    );
    expect(reservationPriceAccessibility(0)).toBe('no toma reservas');
  });
});
