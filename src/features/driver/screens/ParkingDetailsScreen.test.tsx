import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import type { ComponentProps } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../../lib/api/client';
import { makeDriverData, makeVehicle } from '../../../test/driverData';
import { navigation, resetNavigation } from '../../../test/navigation';
import { renderWithProviders } from '../../../test/render';
import type { ParkingLot } from '../mock';
import { makeBooking, makeParking } from '../testFixtures';
import { ParkingDetailsScreen } from './ParkingDetailsScreen';

const state = vi.hoisted(() => ({
  data: null as unknown as ReturnType<typeof makeDriverData>,
}));
const driver = vi.hoisted(() => ({
  fetchParkingDetail: vi.fn(),
  fetchParkingQuote: vi.fn(),
}));

vi.mock('../hooks/useDriverData', () => ({ useDriverData: () => state.data }));
vi.mock('../services/driver', () => driver);

type Props = ComponentProps<typeof ParkingDetailsScreen>;

const ALL_DAY = (
  [
    'sunday',
    'monday',
    'tuesday',
    'wednesday',
    'thursday',
    'friday',
    'saturday',
  ] as const
).map((day) => ({ day, openMinute: 0, closeMinute: 1440 }));

const parking = makeParking({ schedules: ALL_DAY, openNow: true });

const QUOTE = {
  durationMinutes: 120,
  entryAt: '2030-05-10T13:00:00.000Z',
  exitAt: '2030-05-10T15:00:00.000Z',
  parkingId: 'p-1',
  rate: {
    fractionPriceArs: 750,
    hourPriceArs: 1500,
    mediaEstadiaPriceArs: 9000,
    stayPriceArs: 15000,
  },
  totalArs: 3000,
};

function renderDetails(routeParking: ParkingLot = parking) {
  const props = {
    navigation,
    route: { params: { parking: routeParking } },
  } as unknown as Props;
  renderWithProviders(<ParkingDetailsScreen {...props} />);
}

describe('ParkingDetailsScreen', () => {
  afterEach(() => vi.useRealTimers());
  beforeEach(() => {
    resetNavigation();
    driver.fetchParkingDetail.mockReset();
    driver.fetchParkingQuote.mockReset();
    driver.fetchParkingQuote.mockResolvedValue(QUOTE);
    state.data = makeDriverData({ vehicles: [makeVehicle()] });
  });

  it('actualizar las plazas no cierra ni vuelve a cotizar el formulario abierto', async () => {
    vi.useFakeTimers();
    driver.fetchParkingDetail.mockResolvedValue(parking);
    renderDetails();
    await act(async () => {
      await Promise.resolve();
    });
    fireEvent.click(screen.getByText('Reservar ahora'));
    await act(async () => {
      await Promise.resolve();
    });
    const quoteCalls = driver.fetchParkingQuote.mock.calls.length;
    expect(screen.getByText('Confirmar reserva')).toBeTruthy();
    driver.fetchParkingDetail.mockResolvedValue({
      ...parking,
      availableSpots: 20,
    });
    await act(() => vi.advanceTimersByTimeAsync(30_000));
    expect(driver.fetchParkingDetail).toHaveBeenCalledTimes(2);
    expect(screen.getByText('Confirmar reserva')).toBeTruthy();
    expect(driver.fetchParkingQuote).toHaveBeenCalledTimes(quoteCalls);
    expect(screen.getByText('Plazas disponibles')).toBeTruthy();
  });

  it('muestra los datos de la ruta mientras carga el detalle', () => {
    driver.fetchParkingDetail.mockReturnValue(new Promise(() => {}));
    renderDetails();

    expect(screen.getByText('Estacionamiento Once')).toBeTruthy();
    expect(screen.getByText('Consultando horarios…')).toBeTruthy();
  });

  it('muestra los horarios cuando llega el detalle', async () => {
    driver.fetchParkingDetail.mockResolvedValue(parking);
    renderDetails();

    expect(await screen.findByText('Abierto ahora')).toBeTruthy();
    expect(screen.getByText('Precios')).toBeTruthy();
    expect(screen.queryByText('Reservable')).toBeNull();
    expect(screen.queryByText('Aprox. en línea recta')).toBeNull();
    expect(screen.queryByText('Actualización cada 30 s')).toBeNull();
    expect(screen.getByTestId('availability-indicator')).toBeTruthy();
    expect(driver.fetchParkingDetail).toHaveBeenCalledWith(
      'p-1',
      'token',
      'v-1',
    );
  });

  it('sin vehículo identificado muestra las tarifas publicadas por categoría', async () => {
    state.data = makeDriverData({ vehicles: [], activeVehicle: null });
    driver.fetchParkingDetail.mockResolvedValue(
      makeParking({
        hourlyPriceArs: 0,
        resolvedVehicleCategory: null,
        reservationRates: [
          {
            category: 'car',
            name: 'Auto',
            hourPriceArs: 4000,
            fractionPriceArs: 333.33,
            mediaEstadiaPriceArs: 12000,
            stayPriceArs: 18000,
          },
          {
            category: 'pickup',
            name: 'Pickup',
            hourPriceArs: 5000,
            fractionPriceArs: 416.67,
            mediaEstadiaPriceArs: 16000,
            stayPriceArs: 20000,
          },
        ],
      }),
    );
    renderDetails();
    expect(await screen.findByText('Auto')).toBeTruthy();
    expect(screen.getByText('Pickup')).toBeTruthy();
    expect(
      screen.getByText(
        /Hora \$4.000 Fracción.*Media estadía \$12.000 Estadía \$18.000/,
      ),
    ).toBeTruthy();
    expect(
      screen.getByText(
        /Hora \$5.000 Fracción.*Media estadía \$16.000 Estadía \$20.000/,
      ),
    ).toBeTruthy();
    expect(screen.queryByLabelText('Tipo de vehículo')).toBeNull();
  });

  it('reintenta si falla el detalle', async () => {
    driver.fetchParkingDetail
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValue(parking);
    renderDetails();

    fireEvent.click(await screen.findByText('Reintentar'));

    expect(await screen.findByText('Abierto ahora')).toBeTruthy();
  });

  it('explica cuando la playa no toma reservas', async () => {
    const closed = makeParking({
      acceptsReservations: false,
      openNow: false,
    });
    driver.fetchParkingDetail.mockResolvedValue(closed);
    renderDetails(closed);

    expect(await screen.findByText('Cerrado ahora')).toBeTruthy();
    expect(screen.getByText('Sin reserva anticipada')).toBeTruthy();
    expect(screen.getByText(/no está tomando reservas/)).toBeTruthy();
    expect(screen.queryByText('1ª hora')).toBeNull();
  });

  it('muestra los cuatro componentes de la tarifa de reservas', async () => {
    driver.fetchParkingDetail.mockResolvedValue(parking);
    renderDetails();

    expect(await screen.findByText('Abierto ahora')).toBeTruthy();
    expect(screen.getByText('Precios')).toBeTruthy();
    expect(screen.getByText('Reserva')).toBeTruthy();
    expect(screen.getByText('$1.500')).toBeTruthy();
    expect(screen.getByText('1ª hora')).toBeTruthy();
    expect(
      screen.getByText(
        'Hora $1.500 Fracción (5 min) $125 Media estadía $9.000 Estadía $15.000',
      ),
    ).toBeTruthy();
    expect(screen.queryByText(/\/h/)).toBeNull();
  });

  it('cotiza, crea la reserva y la abre', async () => {
    driver.fetchParkingDetail.mockResolvedValue(parking);
    vi.mocked(state.data.createReservation).mockResolvedValue({
      booking: makeBooking({ id: 'b-new' }),
      checkoutUrl: 'https://mp.test',
      holdExpiresAt: null,
    });
    renderDetails();

    fireEvent.click(await screen.findByText('Reservar ahora'));
    expect(screen.getByText('Confirmar reserva')).toBeTruthy();
    expect(
      await screen.findByText(
        'Hora $1.500 Fracción (5 min) $750 Media estadía $9.000 Estadía $15.000',
      ),
    ).toBeTruthy();
    fireEvent.click(await screen.findByText('Reservar y pagar $3.000'));

    await waitFor(() =>
      expect(navigation.navigate).toHaveBeenCalledWith('ReservationDetail', {
        reservationId: 'b-new',
      }),
    );
    expect(state.data.createReservation).toHaveBeenCalledWith(
      expect.objectContaining({
        parking: expect.objectContaining({ id: 'p-1' }) as unknown,
        vehicle: expect.objectContaining({ id: 'v-1' }) as unknown,
        entryAt: QUOTE.entryAt,
        exitAt: QUOTE.exitAt,
      }),
    );
  });

  it('conserva fechas al cambiar de vehiculo e ignora la cotizacion anterior', async () => {
    state.data = makeDriverData({
      vehicles: [
        makeVehicle(),
        makeVehicle({
          id: 'v-2',
          plate: 'AC456EF',
          category: 'suv',
          isPrimary: false,
        }),
      ],
    });
    driver.fetchParkingDetail.mockResolvedValue(parking);
    let resolveOld!: (value: typeof QUOTE) => void;
    driver.fetchParkingQuote
      .mockReturnValueOnce(
        new Promise((resolve) => {
          resolveOld = resolve;
        }),
      )
      .mockResolvedValue({ ...QUOTE, totalArs: 6000 });
    renderDetails();
    fireEvent.click(await screen.findByText('Reservar ahora'));
    await waitFor(() =>
      expect(driver.fetchParkingQuote).toHaveBeenCalledTimes(1),
    );
    const firstWindow = driver.fetchParkingQuote.mock.calls[0][1] as {
      entryAt: string;
      exitAt: string;
    };
    fireEvent.click(screen.getByRole('radio', { name: /AC.*456.*EF/ }));
    await waitFor(() =>
      expect(state.data.selectVehicle).toHaveBeenCalledWith('v-2'),
    );
    expect(await screen.findByText('Reservar y pagar $6.000')).toBeTruthy();
    expect(driver.fetchParkingQuote.mock.calls[1][1]).toEqual({
      ...firstWindow,
      vehiclePlate: 'AC456EF',
    });
    await act(async () => {
      resolveOld(QUOTE);
      await Promise.resolve();
    });
    expect(screen.queryByText('Reservar y pagar $3.000')).toBeNull();
    expect(screen.getByText('Reservar y pagar $6.000')).toBeTruthy();
    expect(state.data.createReservation).not.toHaveBeenCalled();
  });

  it('si falla guardar el principal conserva el vehiculo y su cotizacion', async () => {
    state.data = makeDriverData({
      vehicles: [
        makeVehicle(),
        makeVehicle({
          id: 'v-2',
          plate: 'AC456EF',
          category: 'suv',
          isPrimary: false,
        }),
      ],
    });
    vi.mocked(state.data.selectVehicle).mockRejectedValue(
      new ApiError(503, 'Unavailable', null),
    );
    driver.fetchParkingDetail.mockResolvedValue(parking);
    renderDetails();
    fireEvent.click(await screen.findByText('Reservar ahora'));
    expect(await screen.findByText('Reservar y pagar $3.000')).toBeTruthy();
    fireEvent.click(screen.getByRole('radio', { name: /AC.*456.*EF/ }));
    await waitFor(() =>
      expect(state.data.selectVehicle).toHaveBeenCalledWith('v-2'),
    );
    expect(driver.fetchParkingQuote).toHaveBeenCalledTimes(1);
    vi.mocked(state.data.createReservation).mockResolvedValue({
      booking: makeBooking({ id: 'b-original' }),
      checkoutUrl: 'https://mp.test',
      holdExpiresAt: null,
    });
    fireEvent.click(screen.getByText('Reservar y pagar $3.000'));
    await waitFor(() =>
      expect(state.data.createReservation).toHaveBeenCalledWith(
        expect.objectContaining({
          vehicle: expect.objectContaining({
            id: 'v-1',
            plate: 'AB123CD',
          }) as unknown,
        }),
      ),
    );
  });

  it('deja el modal abierto y muestra un toast si falla la reserva', async () => {
    driver.fetchParkingDetail.mockResolvedValue(parking);
    vi.mocked(state.data.createReservation).mockRejectedValue(
      new ApiError(409, 'Conflict', null),
    );
    renderDetails();

    fireEvent.click(await screen.findByText('Reservar ahora'));
    fireEvent.click(await screen.findByText('Reservar y pagar $3.000'));

    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.getByText('Confirmar reserva')).toBeTruthy();
  });

  it('muestra el error de cotización dentro del modal', async () => {
    driver.fetchParkingDetail.mockResolvedValue(parking);
    driver.fetchParkingQuote.mockRejectedValue(
      new ApiError(400, 'Bad Request', null),
    );
    renderDetails();

    fireEvent.click(await screen.findByText('Reservar ahora'));

    await waitFor(() =>
      expect(screen.queryByText('Reservar y pagar $3.000')).toBeNull(),
    );
    expect(screen.getByText('Reservar y pagar')).toBeTruthy();
  });

  it('manda al perfil si no hay vehículo', async () => {
    state.data = makeDriverData({ vehicles: [] });
    driver.fetchParkingDetail.mockResolvedValue(parking);
    renderDetails();

    fireEvent.click(await screen.findByText('Reservar ahora'));
    expect(
      screen.getByText('Agregá un vehículo para poder reservar.'),
    ).toBeTruthy();
    fireEvent.click(screen.getByText('Agregar vehículo en Perfil'));

    expect(navigation.navigate).toHaveBeenCalledWith('Profile');
    expect(screen.queryByText('Confirmar reserva')).toBeNull();
  });

  it('cierra el modal al cancelar y vuelve al mapa', async () => {
    driver.fetchParkingDetail.mockResolvedValue(parking);
    renderDetails();

    fireEvent.click(await screen.findByText('Reservar ahora'));
    fireEvent.click(screen.getByText('Cancelar'));
    expect(screen.queryByText('Confirmar reserva')).toBeNull();

    fireEvent.click(screen.getByLabelText('Volver al mapa'));
    expect(navigation.goBack).toHaveBeenCalledOnce();
  });
});
