import { useEffect } from 'react';
import { StyleSheet } from 'react-native';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { driverColors } from '../theme';

export function AvailabilityIndicator({ active }: { active: boolean }) {
  const reduced = useReducedMotion();
  const opacity = useSharedValue(1);
  useEffect(() => {
    opacity.value =
      active && !reduced
        ? withRepeat(
            withSequence(
              withTiming(0.4, { duration: 900 }),
              withTiming(1, { duration: 900 }),
            ),
            -1,
          )
        : 1;
    return () => cancelAnimation(opacity);
  }, [active, reduced, opacity]);
  const animated = useAnimatedStyle(() => ({ opacity: opacity.value }));
  return (
    <Animated.View
      testID="availability-indicator"
      accessible={false}
      style={[styles.dot, !active && styles.inactive, animated]}
    />
  );
}
const styles = StyleSheet.create({
  dot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: driverColors.success,
  },
  inactive: { backgroundColor: driverColors.textMuted },
});
