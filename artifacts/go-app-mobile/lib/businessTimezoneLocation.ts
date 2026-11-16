import { Platform } from "react-native";
import * as Location from "expo-location";
import { resolveBusinessLocationTimezone, type BusinessCoordinates } from "@/data/businessTimezone";

export async function lookupBusinessTimezone(point: BusinessCoordinates) {
  // CLGeocoder exposes the placemark's IANA identifier on iOS, independently of
  // Core Location permission. Expo's Android/web geocoder has no timezone field.
  // Do not request GPS permission or substitute the device/country on those platforms.
  if (Platform.OS !== "ios") throw new Error("No se pudo determinar automáticamente la zona de esta ubicación. Puedes continuar y usar el ajuste avanzado.");
  return resolveBusinessLocationTimezone(point, coordinates => Location.reverseGeocodeAsync(coordinates));
}
