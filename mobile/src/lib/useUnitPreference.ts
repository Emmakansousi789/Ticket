import { useAuth } from "../auth/AuthContext";
import type { UnitPreference } from "./units";

/** The signed-in user's weight preference, defaulting to imperial (lb). */
export function useUnitPreference(): UnitPreference {
  const { user } = useAuth();
  return user?.unitPreference ?? "imperial";
}
