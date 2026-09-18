export type WearableProviderName = "whoop" | "garmin" | "apple_health" | "google_health_connect";

export type WearableEntryType = "sleep" | "recovery" | "strain" | "stress" | "activity";

export type OAuthToken = {
  accessToken: string;
  refreshToken?: string;
  expiresAt?: Date;
  scopes?: string[];
  externalUserId?: string;
};

export type WearableEntry = {
  entryType: WearableEntryType;
  entryDate: string; // YYYY-MM-DD
  externalId: string;
  data: Record<string, unknown>;
};

export type WearableBatch = {
  entries: WearableEntry[];
  cursor?: string;
};

/**
 * Every OAuth provider implements this. Apple Health is handled separately
 * because it is device-side HealthKit (no OAuth token to store).
 */
export interface OAuthWearableProvider {
  readonly name: "whoop" | "garmin";
  /** Start the OAuth dance; returns the provider URL to redirect the user to. */
  beginAuth(userId: string): Promise<string>;
  /** Handle the provider callback and return the token plus the owning user. */
  handleCallback(query: Record<string, string>): Promise<{ token: OAuthToken; userId: string }>;
  refresh(refreshToken: string): Promise<OAuthToken>;
  fetchSince(token: OAuthToken, since?: Date, cursor?: string): Promise<WearableBatch>;
}
