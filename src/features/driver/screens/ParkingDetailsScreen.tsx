import { useNavigation, type NavigationProp } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useCallback, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { translateApiError } from '../../../lib/api/translate';
import { useToast } from '../../../lib/notifications/ToastProvider';
import { availabilityLabel, availabilityLevel } from '../availability';
import { DriverIcon } from '../components/DriverIcon';
import { ActiveVehicleSelect } from '../components/ActiveVehicleSelect';
import { FloatingLayerHost } from '../components/FloatingLayer';
import { ReservationModal } from '../components/ReservationModal';
import { useDriverData } from '../hooks/useDriverData';
import { useParkingDetail } from '../hooks/useParkingDetail';
import type { ParkingLot } from '../mock';
import type {
  DiscoveryStackParamList,
  DriverRootParamList,
} from '../navigation';
import { AvailabilityIndicator } from '../components/AvailabilityIndicator';
import { LocationIssueModal } from '../components/LocationIssueModal';
import { useDeviceLocation } from '../hooks/useDeviceLocation';
import { parkingFromDevice } from '../geo';
import { acceptedCategoriesLabel, categoryLabel } from '../vehicles';
import { weeklySchedule } from '../schedules';
import { fetchParkingQuote } from '../services/driver';
import { FIRST_HOUR_UNIT, reservationRateSummary } from '../reservationPricing';
import {
  availabilityColors,
  driverColors,
  driverLayout,
  driverRadius,
  driverSpacing,
} from '../theme';

type Props = NativeStackScreenProps<DiscoveryStackParamList, 'ParkingDetails'>;

export function ParkingDetailsScreen({ navigation, route }: Props) {
  const insets = useSafeAreaInsets();
  const { showToast } = useToast();
  const rootNavigation = useNavigation<NavigationProp<DriverRootParamList>>();
  const { accessToken, createReservation, vehicles, vehicleCategories } =
    useDriverData();
  const [reservationParking, setReservationParking] =
    useState<ParkingLot | null>(null);
  const routeParking = route.params.parking;
  const device = useDeviceLocation();
  const [locationRequested, setLocationRequested] = useState(false);
  const detail = useParkingDetail(routeParking.id, accessToken);
  const parking: ParkingLot = detail.parking
    ? parkingFromDevice(detail.parking, device.location?.coordinate ?? null)
    : {
        ...parkingFromDevice(routeParking, device.location?.coordinate ?? null),
        acceptsReservations: false,
        hourlyPriceArs: 0,
        priceLabel: '',
        reservationVehicleCategories: [],
      };
  // Sólo hay precio que mostrar si la playa toma reservas con tarifa cargada.
  const hasReservationPrice =
    parking.acceptsReservations && parking.hourlyPriceArs > 0;
  const quoteReservation = useCallback(
    (input: { entryAt: string; exitAt: string; vehiclePlate: string }) =>
      fetchParkingQuote(parking.id, input, accessToken),
    [accessToken, parking.id],
  );
  const availableSpots = detail.parking?.availableSpots ?? null;
  const availabilityFresh = detail.fresh && availableSpots !== null;
  const updatedTime = detail.updatedAt
    ? new Date(detail.updatedAt).toLocaleTimeString('es-AR', {
        hour: '2-digit',
        minute: '2-digit',
      })
    : null;
  const activateLocation = () => {
    setLocationRequested(true);
    void device.request();
  };
  const availability =
    availabilityColors[
      availabilityLevel(parking.availableSpots, parking.totalSpots)
    ];

  return (
    <FloatingLayerHost style={styles.page}>
      <ScrollView
        contentContainerStyle={[
          styles.content,
          {
            paddingTop: insets.top + driverSpacing.sm,
            paddingBottom: Math.max(insets.bottom, driverSpacing.lg),
          },
        ]}
      >
        <View style={styles.header}>
          <Pressable
            style={({ pressed }) => [
              styles.backButton,
              pressed && styles.pressed,
            ]}
            onPress={navigation.goBack}
            accessibilityRole="button"
            accessibilityLabel="Volver al mapa"
          >
            <DriverIcon name="back" size={22} color={driverColors.text} />
          </Pressable>
          <View style={styles.headerCopy}>
            <Text style={styles.eyebrow}>ESTACIONAMIENTO</Text>
            <Text style={styles.title}>{parking.name}</Text>
          </View>
        </View>

        <View style={styles.addressRow}>
          <DriverIcon name="pin" size={20} color={driverColors.brand} />
          <Text style={styles.address}>{parking.address}</Text>
        </View>

        <ActiveVehicleSelect />

        <View style={styles.summary}>
          {/* Es la tarifa de RESERVAS: la de caja depende del vehículo y la
              app no la conoce. Se aclara que es la primera hora porque
              después se cobra por fracción. */}
          {hasReservationPrice && (
            <SummaryValue
              label="Reserva"
              value={hasReservationPrice ? parking.priceLabel : '—'}
              hint={hasReservationPrice ? FIRST_HOUR_UNIT : undefined}
            />
          )}
          <View style={styles.summaryValue}>
            <Text style={styles.summaryLabel}>Distancia</Text>
            <Text style={styles.summaryText}>{parking.distance || '—'}</Text>
            {!parking.distance ? (
              <Pressable
                onPress={activateLocation}
                disabled={device.pending}
                accessibilityRole="button"
              >
                <Text style={styles.retryText}>
                  {device.pending ? 'Buscando ubicación…' : 'Activar ubicación'}
                </Text>
              </Pressable>
            ) : null}
          </View>
          <View style={styles.summaryValue}>
            <View style={styles.availabilityHeading}>
              <Text style={styles.summaryLabel}>Plazas disponibles</Text>
              <AvailabilityIndicator active={availabilityFresh} />
            </View>
            <Text style={styles.summaryText}>
              {availableSpots === null ? 'Sin datos' : String(availableSpots)}
            </Text>
            {!availabilityFresh ? (
              <Text style={styles.summaryHint}>
                {updatedTime
                  ? `Sin actualizar · ${updatedTime}`
                  : detail.status === 'error'
                    ? 'No pudimos actualizar'
                    : availableSpots === null && detail.status === 'success'
                      ? 'Disponibilidad no informada'
                      : 'Consultando disponibilidad'}
              </Text>
            ) : null}
            {detail.status === 'error' ? (
              <Pressable
                onPress={detail.retry}
                accessibilityRole="button"
                accessibilityLabel="Reintentar disponibilidad"
              >
                <Text style={styles.retryText}>Actualizar plazas</Text>
              </Pressable>
            ) : null}
          </View>
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Horarios</Text>
          <Text
            style={[
              styles.openStatus,
              detail.status === 'success' &&
                parking.openNow === true &&
                styles.openStatusOpen,
              detail.status === 'success' &&
                parking.openNow === false &&
                styles.openStatusClosed,
            ]}
          >
            {detail.status === 'loading'
              ? 'Consultando horarios…'
              : detail.status === 'error'
                ? 'No pudimos cargar los horarios.'
                : parking.openNow === null
                  ? 'Horario no informado'
                  : parking.openNow
                    ? 'Abierto ahora'
                    : 'Cerrado ahora'}
          </Text>
          {detail.status === 'error' ? (
            <Pressable
              style={({ pressed }) => [
                styles.retryButton,
                pressed && styles.pressed,
              ]}
              onPress={detail.retry}
              accessibilityRole="button"
            >
              <Text style={styles.retryText}>Reintentar</Text>
            </Pressable>
          ) : null}
          {parking.schedules.length > 0 ? (
            <View style={styles.scheduleList}>
              {weeklySchedule(parking.schedules).map((row) => (
                <View key={row.day} style={styles.scheduleRow}>
                  <Text style={styles.scheduleDay}>{row.label}</Text>
                  <Text
                    style={[
                      styles.scheduleHours,
                      row.closed && styles.scheduleHoursClosed,
                    ]}
                  >
                    {row.hours}
                  </Text>
                </View>
              ))}
            </View>
          ) : null}
        </View>

        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Precios</Text>
          </View>
          {parking.acceptsReservations ? (
            <>
              {parking.resolvedVehicleCategory ||
              !parking.reservationRates?.length ? (
                <Text style={styles.reservationLine}>
                  {reservationRateSummary(
                    parking.hourlyPriceArs,
                    parking.fractionPriceArs,
                    parking.mediaEstadiaPriceArs,
                    parking.stayPriceArs,
                  )}
                </Text>
              ) : (
                parking.reservationRates.map((rate) => (
                  <View key={rate.category} style={{ marginBottom: 12 }}>
                    <Text style={styles.sectionTitle}>
                      {categoryLabel(
                        rate.category as Parameters<typeof categoryLabel>[0],
                        vehicleCategories,
                      )}
                    </Text>
                    <Text style={styles.reservationLine}>
                      {reservationRateSummary(
                        rate.hourPriceArs,
                        rate.fractionPriceArs,
                        rate.mediaEstadiaPriceArs,
                        rate.stayPriceArs,
                      )}
                    </Text>
                  </View>
                ))
              )}
              {!parking.resolvedVehicleCategory &&
                !!parking.reservationRates?.length && (
                  <Text style={styles.reservationWarning}>
                    Para reservar, elegí un vehículo con marca y modelo
                    clasificados por este estacionamiento.
                  </Text>
                )}
              {parking.reservationVehicleCategories.length > 0 ? (
                <Text style={styles.reservationLine}>
                  Reservas para:{' '}
                  {acceptedCategoriesLabel(
                    parking.reservationVehicleCategories,
                    vehicleCategories,
                  )}
                </Text>
              ) : null}
            </>
          ) : (
            <Text style={styles.reservationLine}>
              Este estacionamiento no está tomando reservas por ahora. Podés ir
              directo.
            </Text>
          )}
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Servicios</Text>
          <View style={styles.services}>
            {parking.services.map((service) => (
              <View key={service} style={styles.serviceChip}>
                <Text style={styles.serviceText}>{service}</Text>
              </View>
            ))}
          </View>
        </View>

        <View
          style={[styles.notice, { backgroundColor: availability.surface }]}
        >
          <Text style={[styles.noticeTitle, { color: availability.text }]}>
            {availabilityFresh
              ? availabilityLabel(availableSpots)
              : availableSpots === null
                ? 'Disponibilidad sin datos'
                : `Último dato: ${availableSpots} plazas disponibles`}
          </Text>
          <Text style={styles.noticeCopy}>
            La disponibilidad es informativa y no garantiza un lugar hasta
            confirmar una reserva.
          </Text>
        </View>

        <Pressable
          style={({ pressed }) => [
            styles.reserveButton,
            (!parking.acceptsReservations || detail.status !== 'success') &&
              styles.disabledButton,
            pressed && styles.pressed,
          ]}
          onPress={() => {
            setReservationParking(parking);
          }}
          disabled={!parking.acceptsReservations || detail.status !== 'success'}
          accessibilityRole="button"
          accessibilityState={{ disabled: !parking.acceptsReservations }}
        >
          <Text style={styles.reserveText}>
            {parking.acceptsReservations
              ? 'Reservar ahora'
              : 'Sin reserva anticipada'}
          </Text>
        </Pressable>
      </ScrollView>

      <LocationIssueModal
        issue={locationRequested ? device.issue : null}
        pending={device.pending}
        onClose={() => {
          setLocationRequested(false);
          device.clearIssue();
        }}
        onRetry={activateLocation}
      />
      {reservationParking ? (
        <ReservationModal
          parking={reservationParking}
          vehicles={vehicles}
          onQuote={quoteReservation}
          onCancel={() => {
            setReservationParking(null);
          }}
          onManageVehicles={() => {
            setReservationParking(null);
            navigation.getParent()?.navigate('Profile');
          }}
          onConfirm={async ({
            reservationId,
            parking: selected,
            vehicle,
            quote,
          }) => {
            try {
              const { booking } = await createReservation({
                id: reservationId,
                parking: selected,
                vehicle,
                entryAt: quote.entryAt,
                exitAt: quote.exitAt,
              });
              setReservationParking(null);
              // "Confirmá y pagá": el pago se hace en la pantalla de la reserva.
              rootNavigation.navigate('ReservationDetail', {
                reservationId: booking.id,
              });
            } catch (error) {
              showToast({
                message: translateApiError(error, {
                  endpoint: 'driver.reservations',
                }),
                kind: 'error',
              });
            }
          }}
        />
      ) : null}
    </FloatingLayerHost>
  );
}

function SummaryValue({
  label,
  value,
  hint,
}: {
  label: string;
  value: string;
  /** Unidad o aclaración chica debajo del valor ("1ª hora"). */
  hint?: string;
}) {
  return (
    <View style={styles.summaryValue}>
      <Text style={styles.summaryLabel}>{label}</Text>
      <Text style={styles.summaryText}>{value}</Text>
      {hint ? <Text style={styles.summaryHint}>{hint}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  page: {
    flex: 1,
    backgroundColor: driverColors.surface,
  },
  content: {
    flexGrow: 1,
    width: '100%',
    maxWidth: driverLayout.maxContentWidth,
    alignSelf: 'center',
    paddingHorizontal: driverSpacing.lg,
    gap: driverSpacing.lg,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: driverSpacing.sm,
  },
  backButton: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerCopy: { flex: 1, minWidth: 0, gap: 5 },
  eyebrow: {
    color: driverColors.textSecondary,
    fontSize: 11,
    fontWeight: '700',
  },
  title: {
    color: driverColors.text,
    fontSize: 24,
    fontWeight: '700',
    lineHeight: 30,
  },
  addressRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: driverSpacing.sm,
  },
  address: {
    flex: 1,
    color: driverColors.textSecondary,
    fontSize: 15,
    lineHeight: 21,
  },
  summary: {
    minHeight: 86,
    borderWidth: 1,
    borderColor: driverColors.border,
    borderRadius: driverRadius.card,
    flexDirection: 'row',
  },
  availabilityHeading: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: driverSpacing.xs,
  },
  reservationLine: {
    fontSize: 14,
    lineHeight: 20,
    color: driverColors.textSecondary,
  },
  reservationWarning: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '600',
    color: driverColors.warning,
  },
  summaryValue: {
    flex: 1,
    minWidth: 0,
    padding: driverSpacing.sm,
    justifyContent: 'center',
    gap: 4,
  },
  summaryLabel: { color: driverColors.textMuted, fontSize: 11 },
  summaryHint: { color: driverColors.textMuted, fontSize: 11 },
  summaryText: {
    color: driverColors.text,
    fontSize: 16,
    fontWeight: '700',
  },
  section: { gap: driverSpacing.sm },
  sectionTitle: {
    color: driverColors.text,
    fontSize: 16,
    fontWeight: '700',
  },
  openStatus: {
    color: driverColors.textSecondary,
    fontSize: 14,
    fontWeight: '700',
  },
  openStatusOpen: { color: driverColors.success },
  openStatusClosed: { color: driverColors.danger },
  scheduleList: { gap: 6 },
  scheduleRow: { flexDirection: 'row', justifyContent: 'space-between' },
  scheduleDay: { color: driverColors.textSecondary, fontSize: 13 },
  scheduleHours: { color: driverColors.text, fontSize: 13, fontWeight: '600' },
  scheduleHoursClosed: { color: driverColors.textMuted, fontWeight: '400' },
  retryButton: {
    minHeight: 40,
    alignSelf: 'flex-start',
    justifyContent: 'center',
  },
  retryText: { color: driverColors.brand, fontSize: 14, fontWeight: '700' },
  services: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: driverSpacing.xs,
  },
  serviceChip: {
    minHeight: 34,
    paddingHorizontal: driverSpacing.sm,
    borderRadius: driverRadius.chip,
    backgroundColor: driverColors.brandSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  serviceText: {
    color: driverColors.textSecondary,
    fontSize: 13,
    fontWeight: '600',
  },
  notice: {
    padding: driverSpacing.md,
    borderRadius: driverRadius.control,
    gap: 5,
  },
  noticeTitle: {
    fontSize: 14,
    fontWeight: '700',
  },
  noticeCopy: {
    color: driverColors.textSecondary,
    fontSize: 13,
    lineHeight: 19,
  },
  reserveButton: {
    minHeight: 50,
    marginTop: 'auto',
    borderRadius: driverRadius.control,
    backgroundColor: driverColors.brand,
    alignItems: 'center',
    justifyContent: 'center',
  },
  disabledButton: { backgroundColor: driverColors.disabled },
  reserveText: {
    color: driverColors.surface,
    fontSize: 15,
    fontWeight: '700',
  },
  pressed: { opacity: 0.75 },
});
