import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AvailabilityIndicator } from './AvailabilityIndicator';
const motion = vi.hoisted(() => ({
  reduced: true,
  repeat: vi.fn((value: number) => value),
  cancel: vi.fn(),
}));
vi.mock('react-native-reanimated', async () => {
  const { View } =
    await vi.importActual<typeof import('react-native')>('react-native');
  return {
    default: { View },
    useSharedValue: (value: number) => ({ value }),
    useAnimatedStyle: (factory: () => object) => factory(),
    useReducedMotion: () => motion.reduced,
    withTiming: (value: number) => value,
    withSequence: (...values: number[]) => values[values.length - 1],
    withRepeat: motion.repeat,
    cancelAnimation: motion.cancel,
  };
});
describe('indicador de actualización', () => {
  beforeEach(() => {
    motion.reduced = true;
    vi.clearAllMocks();
  });
  it('permanece estático cuando el usuario reduce movimiento', () => {
    render(<AvailabilityIndicator active />);
    expect(screen.getByTestId('availability-indicator')).toBeTruthy();
    expect(motion.repeat).not.toHaveBeenCalled();
  });
  it('pulsa con datos vigentes y cancela al quedar desactualizados', () => {
    motion.reduced = false;
    const { rerender, unmount } = render(<AvailabilityIndicator active />);
    expect(motion.repeat).toHaveBeenCalledTimes(1);
    rerender(<AvailabilityIndicator active={false} />);
    expect(motion.cancel).toHaveBeenCalled();
    expect(motion.repeat).toHaveBeenCalledTimes(1);
    unmount();
    expect(motion.cancel.mock.calls.length).toBeGreaterThanOrEqual(2);
  });
});
