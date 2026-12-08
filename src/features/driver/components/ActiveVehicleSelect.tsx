import { Pressable, Text } from 'react-native';
import { useDriverData } from '../hooks/useDriverData';
import { FloatingSelect } from './FloatingSelect';
import { useToast } from '../../../lib/notifications/ToastProvider';
import { translateApiError } from '../../../lib/api/translate';
import { driverColors } from '../theme';

export function ActiveVehicleSelect() {
  const {
    vehicles,
    vehiclesStatus,
    activeVehicle,
    selectingVehicle,
    selectVehicle,
    refreshVehicles,
  } = useDriverData();
  const { showToast } = useToast();
  if (vehiclesStatus === 'error')
    return (
      <Pressable
        accessibilityRole="button"
        onPress={() => void refreshVehicles()}
      >
        <Text style={{ color: driverColors.danger }}>
          No pudimos cargar tus vehículos. Reintentar
        </Text>
      </Pressable>
    );
  if (vehiclesStatus === 'success' && vehicles.length === 0) return null;
  return (
    <FloatingSelect
      label="Vehículo activo"
      value={activeVehicle?.id ?? null}
      placeholder={
        vehiclesStatus === 'loading'
          ? 'Cargando vehículos...'
          : 'Elegí tu vehículo'
      }
      disabled={vehiclesStatus !== 'success' || selectingVehicle}
      options={vehicles.map((v) => ({
        value: v.id,
        label: [v.plate, [v.brand, v.model].filter(Boolean).join(' ')]
          .filter(Boolean)
          .join(' · '),
        icon: 'car' as const,
      }))}
      onChange={(value) => {
        void selectVehicle(value).catch((error: unknown) =>
          showToast({ message: translateApiError(error), kind: 'error' }),
        );
      }}
    />
  );
}
