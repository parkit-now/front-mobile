import { describe, expect, it } from 'vitest';
import { PARKING_LOTS as ALL_PARKING_LOTS } from './mock';

// Fixture estable: los datos de demo pueden crecer sin romper estos casos.
const PARKING_LOTS = ALL_PARKING_LOTS.filter((parking) =>
  ['once-central', 'belgrano-norte', 'microcentro-sur'].includes(parking.id),
);
import {
  calculateDistanceMeters,
  discoverParkingLots,
  parkingFromDevice,
  drivingEstimate,
  formatDrivingTime,
} from './geo';
import { makeParking } from './testFixtures';

describe('tiempo aproximado en vehículo', () => {
  it('calcula tiempos de conducción, no de caminata', () => {
    expect(formatDrivingTime(450)).toBe('1 min');
    expect(formatDrivingTime(2500)).toBe('6 min');
    expect(formatDrivingTime(15300)).toBe('37 min');
    expect(formatDrivingTime(25000)).toBe('60 min');
  });
  it('mantiene un mínimo de un minuto y no inventa tiempos con datos inválidos', () => {
    expect(formatDrivingTime(0)).toBe('1 min');
    expect(formatDrivingTime(-1)).toBe('');
    expect(formatDrivingTime(Number.NaN)).toBe('');
  });
});

describe('distancia mostrada desde el teléfono', () => {
  it('reemplaza distancia de búsqueda sin modificar el orden ni el dato original', () => {
    const parking = makeParking({ distance: '999 km' });
    const projected = parkingFromDevice(parking, parking.coordinate);
    expect(projected.distance).toBe('0 m');
    expect(projected.eta).toBe('1 min');
    expect(drivingEstimate(projected)).toContain('aprox. en vehículo');
    expect(parking.distance).toBe('999 km');
  });
  it('sin ubicación no inventa distancia ni tiempo', () => {
    const projected = parkingFromDevice(makeParking(), null);
    expect(projected.distance).toBe('');
    expect(projected.eta).toBe('');
    expect(drivingEstimate(projected)).toBe('Distancia no disponible');
  });
});

describe('calculateDistanceMeters', () => {
  it('calcula distancia geodésica aproximada', () => {
    const distance = calculateDistanceMeters(
      { latitude: -34.6037, longitude: -58.3816 },
      { latitude: -34.6098, longitude: -58.4079 },
    );

    expect(distance).toBeGreaterThan(2300);
    expect(distance).toBeLessThan(2700);
  });
});

describe('discoverParkingLots', () => {
  it('ordena y separa cocheras dentro del radio', () => {
    const result = discoverParkingLots(
      PARKING_LOTS,
      { latitude: -34.6037, longitude: -58.3816 },
      3000,
    );

    expect(result.nearby.map((parking) => parking.id)).toEqual([
      'microcentro-sur',
      'once-central',
    ]);
    expect(result.nearby[0].distanceLabel).toMatch(/m$/);
    expect(result.nearby[0].drivingTimeLabel).toContain('aprox. en vehículo');
  });

  it('conserva las tres cocheras más cercanas como fallback', () => {
    const result = discoverParkingLots(
      PARKING_LOTS,
      { latitude: -34.92, longitude: -58.53 },
      1000,
    );

    expect(result.nearby).toEqual([]);
    expect(result.nearestFallback).toHaveLength(3);
    expect(result.nearestFallback[0].distanceMeters).toBeLessThanOrEqual(
      result.nearestFallback[1].distanceMeters,
    );
  });
});
