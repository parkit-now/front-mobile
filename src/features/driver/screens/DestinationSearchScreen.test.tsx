import { fireEvent, screen, waitFor } from '@testing-library/react';
import {
  CommonActions,
  StackActions,
  StackRouter,
} from '@react-navigation/routers';
import { useState, type ComponentProps } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { makeDriverData } from '../../../test/driverData';
import { navigation, resetNavigation } from '../../../test/navigation';
import { renderWithProviders } from '../../../test/render';
import {
  toCurrentLocationDestination,
  type SearchDestination,
} from '../discovery';
import { makeParking } from '../testFixtures';
import { DestinationSearchScreen } from './DestinationSearchScreen';

const state = vi.hoisted(() => ({
  data: null as unknown as ReturnType<typeof makeDriverData>,
}));
const location = vi.hoisted(() => ({ requestCurrentLocation: vi.fn() }));
const destinations = vi.hoisted(() => ({
  searchDestinationSuggestions: vi.fn(),
}));
const recents = vi.hoisted(() => ({
  loadRecentDestinations: vi.fn(),
  saveRecentDestination: vi.fn(),
}));

vi.mock('../hooks/useDriverData', () => ({ useDriverData: () => state.data }));
vi.mock('../services/location', () => location);
vi.mock('../services/destinations', () => destinations);
vi.mock('../recentDestinations', () => recents);

type Props = ComponentProps<typeof DestinationSearchScreen>;

function destination(
  overrides: Partial<SearchDestination> = {},
): SearchDestination {
  return {
    id: 'corrientes-1234',
    name: 'Av. Corrientes 1234',
    address: 'San Nicolás, CABA',
    kind: 'address',
    coordinate: { latitude: -34.6, longitude: -58.38 },
    ...overrides,
  };
}

function renderSearch() {
  renderWithProviders(
    <DestinationSearchScreen {...({ navigation } as unknown as Props)} />,
  );
}

function typeQuery(value: string) {
  fireEvent.change(screen.getByLabelText('Destino'), { target: { value } });
}

function SearchNavigation() {
  const router = StackRouter({ initialRouteName: 'DiscoveryHome' });
  const options = {
    routeNames: ['DiscoveryHome', 'MapResults', 'DestinationSearch'],
    routeParamList: {},
    routeGetIdList: {},
  };
  const transition = (
    current: ReturnType<typeof router.getInitialState>,
    action: Parameters<typeof router.getStateForAction>[1],
  ) =>
    router.getRehydratedState(
      router.getStateForAction(current, action, options) ?? current,
      options,
    );
  const [state, setState] = useState(() => {
    let initial = router.getInitialState(options);
    for (const name of ['MapResults', 'DestinationSearch']) {
      initial = transition(initial, CommonActions.navigate(name));
    }
    return initial;
  });
  const navigate = (
    name: string,
    params?: object,
    navigationOptions?: { pop?: boolean },
  ) => {
    setState((current) =>
      transition(
        current,
        CommonActions.navigate(name, params, navigationOptions),
      ),
    );
  };
  const goBack = () => {
    setState((current) => transition(current, CommonActions.goBack()));
  };
  const popTo = (name: string, params?: object) => {
    setState((current) =>
      transition(current, StackActions.popTo(name, params)),
    );
  };
  return (
    <>
      {state.routes.map((route, index) => (
        <div key={route.key} hidden={index !== state.index}>
          {route.name === 'DestinationSearch' ? (
            <DestinationSearchScreen
              {...({
                navigation: { ...navigation, navigate, goBack, popTo },
              } as unknown as Props)}
            />
          ) : route.name === 'MapResults' ? (
            <>
              <p>
                Mapa:{' '}
                {
                  (
                    route.params as
                      | { destination?: SearchDestination }
                      | undefined
                  )?.destination?.address
                }
              </p>
              <button onClick={goBack}>Volver a resultados</button>
              <button
                onClick={() =>
                  navigate('DestinationSearch', undefined, { pop: true })
                }
              >
                Cambiar destino
              </button>
            </>
          ) : null}
        </div>
      ))}
    </>
  );
}

describe('DestinationSearchScreen', () => {
  beforeEach(() => {
    resetNavigation();
    state.data = makeDriverData();
    location.requestCurrentLocation.mockReset();
    destinations.searchDestinationSuggestions.mockReset();
    recents.loadRecentDestinations.mockResolvedValue([]);
    recents.saveRecentDestination.mockImplementation((item) =>
      Promise.resolve([item]),
    );
  });

  it('muestra los destinos recientes antes de escribir', async () => {
    recents.loadRecentDestinations.mockResolvedValue([
      destination({ id: 'recent', name: 'Obelisco' }),
    ]);
    renderSearch();

    fireEvent.click(await screen.findByText('Obelisco'));

    expect(navigation.navigate).toHaveBeenCalledWith('MapResults', {
      destination: expect.objectContaining({ id: 'recent' }) as unknown,
    });
  });

  it('busca desde tres caracteres y abre la dirección elegida', async () => {
    const address = destination();
    destinations.searchDestinationSuggestions.mockResolvedValue({
      places: [],
      addresses: [address],
      parkings: [],
    });
    renderSearch();

    typeQuery('Corr');
    expect(screen.getByText('Buscando…')).toBeTruthy();
    fireEvent.click(await screen.findByText('Av. Corrientes 1234'));

    expect(destinations.searchDestinationSuggestions).toHaveBeenCalledWith(
      'Corr',
      'token',
      undefined,
      undefined,
    );
    expect(recents.saveRecentDestination).toHaveBeenCalledWith(address);
    expect(navigation.navigate).toHaveBeenCalledWith('MapResults', {
      destination: address,
    });
  });

  it('abre directo una cochera que coincide', async () => {
    const parking = makeParking({ name: 'Playa Corrientes' });
    destinations.searchDestinationSuggestions.mockResolvedValue({
      places: [],
      addresses: [],
      parkings: [parking],
    });
    renderSearch();

    typeQuery('Playa');
    fireEvent.click(await screen.findByText('Playa Corrientes'));

    expect(navigation.navigate).toHaveBeenCalledWith('ParkingDetails', {
      parking: { ...parking, distance: '', eta: '' },
    });
  });

  it('completa la calle para que se agregue la altura', async () => {
    destinations.searchDestinationSuggestions.mockResolvedValue({
      places: [],
      addresses: [destination({ kind: 'street', name: 'Av. Corrientes' })],
      parkings: [],
    });
    renderSearch();

    typeQuery('Corrientes');
    fireEvent.click(await screen.findByText('Av. Corrientes'));

    expect(screen.getByLabelText<HTMLInputElement>('Destino').value).toBe(
      'Av. Corrientes ',
    );
    expect(navigation.navigate).not.toHaveBeenCalled();
  });

  it('ofrece buscar en el mapa si nada coincide', async () => {
    destinations.searchDestinationSuggestions.mockResolvedValue({
      places: [],
      addresses: [],
      parkings: [],
    });
    renderSearch();

    typeQuery('zzzz');
    expect(await screen.findByText('Sin resultados para “zzzz”')).toBeTruthy();
    fireEvent.click(screen.getByText('Buscar en el mapa'));

    expect(navigation.navigate).toHaveBeenCalledWith('MapResults', {
      destination: undefined,
    });
  });

  it('conserva la búsqueda y reintenta tras un error de red', async () => {
    destinations.searchDestinationSuggestions
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValue({ places: [], addresses: [], parkings: [] });
    renderSearch();

    typeQuery('Corrientes');
    expect(
      await screen.findByText('No pudimos buscar direcciones'),
    ).toBeTruthy();
    fireEvent.click(screen.getByText('Reintentar'));

    await waitFor(() =>
      expect(destinations.searchDestinationSuggestions).toHaveBeenCalledTimes(
        2,
      ),
    );
  });

  it('limpia la búsqueda', () => {
    renderSearch();

    typeQuery('Co');
    fireEvent.click(screen.getByLabelText('Limpiar búsqueda'));

    expect(screen.getByLabelText<HTMLInputElement>('Destino').value).toBe('');
  });

  it('usa la ubicación actual como destino', async () => {
    const here = toCurrentLocationDestination({
      latitude: -34.61,
      longitude: -58.42,
    });
    location.requestCurrentLocation.mockResolvedValue({
      destination: here,
      issue: null,
    });
    renderSearch();

    fireEvent.click(screen.getByText('Usar mi ubicación actual'));

    await waitFor(() =>
      expect(navigation.navigate).toHaveBeenCalledWith('MapResults', {
        destination: here,
      }),
    );
  });

  it('vuelve atrás', () => {
    renderSearch();

    fireEvent.click(screen.getByLabelText('Volver'));

    expect(navigation.goBack).toHaveBeenCalledOnce();
  });

  it.each(['Volver a resultados', 'Cambiar destino'])(
    'conserva la consulta y las opciones al regresar con %s',
    async (backAction) => {
      destinations.searchDestinationSuggestions.mockResolvedValue({
        places: [],
        addresses: [
          destination({
            id: 'san-fernando',
            name: 'Libertad 2968',
            address: 'San Fernando, Buenos Aires',
          }),
          destination({
            id: 'vicente-lopez',
            name: 'Libertad 2968',
            address: 'Vicente López, Buenos Aires',
          }),
        ],
        parkings: [],
      });
      renderWithProviders(<SearchNavigation />);
      typeQuery('libertad 2968');
      fireEvent.click(
        await screen.findByRole('button', {
          name: 'Libertad 2968, San Fernando, Buenos Aires',
        }),
      );
      expect(screen.queryByRole('textbox', { name: 'Destino' })).toBeNull();
      expect(screen.getByText('Mapa: San Fernando, Buenos Aires')).toBeTruthy();
      fireEvent.click(screen.getByRole('button', { name: backAction }));
      expect(
        screen.getByRole<HTMLInputElement>('textbox', { name: 'Destino' })
          .value,
      ).toBe('libertad 2968');
      fireEvent.click(
        screen.getByRole('button', {
          name: 'Libertad 2968, Vicente López, Buenos Aires',
        }),
      );
      expect(
        screen.getByText('Mapa: Vicente López, Buenos Aires'),
      ).toBeTruthy();
      expect(destinations.searchDestinationSuggestions).toHaveBeenCalledTimes(
        1,
      );
    },
  );

  it('avisa si Photon falla sin afirmar que no hay coincidencias', async () => {
    destinations.searchDestinationSuggestions.mockResolvedValue({
      places: [],
      addresses: [],
      parkings: [],
      failedProviders: ['places'],
    });
    renderSearch();
    typeQuery('Obelisco');
    expect(await screen.findByText('Búsqueda incompleta')).toBeTruthy();
    expect(screen.queryByText('Sin resultados para “Obelisco”')).toBeNull();
    expect(screen.getByText('No pudimos consultar: lugares.')).toBeTruthy();
    expect(screen.getByText('Buscar en el mapa')).toBeTruthy();
  });

  it('no muestra el aviso si un proveedor falla pero hay resultados', async () => {
    const fiuba = destination({
      id: 'fiuba',
      name: 'UBA Facultad de Ingeniería',
      kind: 'place',
    });
    destinations.searchDestinationSuggestions.mockResolvedValue({
      places: [fiuba],
      addresses: [],
      parkings: [],
      failedProviders: ['addresses'],
    });
    renderSearch();
    typeQuery('Facultad de Ingeniería');
    fireEvent.click(await screen.findByText('UBA Facultad de Ingeniería'));
    expect(screen.queryByText('Búsqueda incompleta')).toBeNull();
    expect(screen.queryByText('No pudimos consultar: direcciones.')).toBeNull();
    expect(navigation.navigate).toHaveBeenCalledWith('MapResults', {
      destination: fiuba,
    });
  });

  it('reintenta desde el aviso cuando no hubo resultados y abre el lugar recuperado', async () => {
    let complete!: (value: unknown) => void;
    const place = destination({
      id: 'obelisco',
      name: 'Obelisco',
      kind: 'place',
    });
    destinations.searchDestinationSuggestions
      .mockResolvedValueOnce({
        places: [],
        addresses: [],
        parkings: [],
        failedProviders: ['places'],
      })
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            complete = resolve;
          }),
      );
    renderSearch();
    typeQuery('Obelisco');
    await screen.findByText('Búsqueda incompleta');
    fireEvent.click(screen.getByText('Reintentar'));
    await waitFor(() => expect(complete).toBeTypeOf('function'));
    complete({
      places: [place],
      addresses: [],
      parkings: [],
      failedProviders: [],
    });
    fireEvent.click(await screen.findByText('Obelisco'));
    expect(navigation.navigate).toHaveBeenCalledWith('MapResults', {
      destination: place,
    });
    expect(screen.queryByText('Búsqueda incompleta')).toBeNull();
  });

  it('ignora una respuesta vieja cuando la consulta cambia', async () => {
    let completeOld!: (value: unknown) => void;
    destinations.searchDestinationSuggestions
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            completeOld = resolve;
          }),
      )
      .mockResolvedValueOnce({
        places: [destination({ name: 'Facultad' })],
        addresses: [],
        parkings: [],
        failedProviders: [],
      });
    renderSearch();
    typeQuery('Obelisco');
    await waitFor(() => expect(completeOld).toBeTypeOf('function'));
    typeQuery('Facultad');
    await screen.findByText('Facultad');
    completeOld({
      places: [destination({ name: 'Obelisco' })],
      addresses: [],
      parkings: [],
      failedProviders: [],
    });
    await waitFor(() => expect(screen.queryByText('Obelisco')).toBeNull());
    expect(screen.getByText('Facultad')).toBeTruthy();
  });
});
