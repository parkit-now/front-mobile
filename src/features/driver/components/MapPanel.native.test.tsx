import { act, render, screen } from '@testing-library/react';
import { forwardRef, useImperativeHandle, type ReactNode } from 'react';
import { View, type TextProps } from 'react-native';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { makeParking } from '../testFixtures';
import { MapPanel } from './MapPanel.native';

const native = vi.hoisted(() => ({
  measures: new Map<string, NonNullable<TextProps['onTextLayout']>>(),
  redraw: vi.fn(),
}));

vi.mock('react-native', async () => {
  const actual =
    await vi.importActual<typeof import('react-native')>('react-native');
  return {
    ...actual,
    Text: ({ onTextLayout, ...props }: TextProps) => {
      if (onTextLayout && typeof props.children === 'string')
        native.measures.set(props.children, onTextLayout);
      return <actual.Text {...props} />;
    },
  };
});
vi.mock('react-native-maps', () => ({
  PROVIDER_GOOGLE: 'google',
  default: forwardRef(function MockMap(
    { children }: { children?: ReactNode },
    ref,
  ) {
    useImperativeHandle(ref, () => ({ animateToRegion: vi.fn() }));
    return <View>{children}</View>;
  }),
  Marker: forwardRef(function MockMarker(
    { children }: { children?: ReactNode },
    ref,
  ) {
    useImperativeHandle(ref, () => ({ redraw: native.redraw }));
    return <View>{children}</View>;
  }),
}));

function measure(label: string, width: number) {
  const handler = native.measures.get(label);
  expect(handler).toBeTruthy();
  act(() =>
    handler!({ nativeEvent: { lines: [{ width }] } } as Parameters<
      NonNullable<TextProps['onTextLayout']>
    >[0]),
  );
}
const parking = makeParking({
  hourlyPriceArs: 100,
  resolvedVehicleCategory: 'car',
});
const props = {
  center: parking.coordinate,
  destination: null,
  parkingLots: [parking],
  selectedParking: parking,
  onSelect: vi.fn(),
  onRegionChangeComplete: vi.fn(),
};
describe('marcadores adaptativos', () => {
  beforeEach(() => {
    native.measures.clear();
    native.redraw.mockClear();
  });
  it('ajusta el fondo al ancho real del importe y mantiene fijo el marco nativo', () => {
    render(<MapPanel {...props} />);
    measure('$100', 29);
    const pill = screen.getByTestId('price-pill-p-1');
    expect(pill.style.width).toBe('52px');
    expect(getComputedStyle(pill.parentElement!).width).toBe('148px');
    expect(getComputedStyle(pill).height).toBe('32px');
  });
  it('adapta textos largos y cambios de precio sin recrear el marcador', () => {
    const { rerender } = render(<MapPanel {...props} />);
    measure('$100', 29);
    const pill = screen.getByTestId('price-pill-p-1');
    const unknown = {
      ...parking,
      resolvedVehicleCategory: null,
      hourlyPriceArs: 0,
    };
    rerender(<MapPanel {...props} parkingLots={[unknown]} />);
    measure('Ver tarifas', 73);
    expect(screen.getByTestId('price-pill-p-1')).toBe(pill);
    expect(pill.style.width).toBe('93px');
    const closed = { ...unknown, acceptsReservations: false };
    rerender(<MapPanel {...props} parkingLots={[closed]} />);
    measure('Sin reservas', 89);
    expect(pill.style.width).toBe('109px');
  });
  it('limita importes largos al marco y omite medidas inválidas', () => {
    render(<MapPanel {...props} />);
    measure('$100', 500);
    expect(screen.getByTestId('price-pill-p-1').style.width).toBe('142px');
    measure('$100', Number.NaN);
    expect(screen.getByTestId('price-pill-p-1').style.width).toBe('142px');
  });
});
