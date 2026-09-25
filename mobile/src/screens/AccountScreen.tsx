import React, { useCallback, useEffect, useState } from "react";
import {
  Alert,
  Image,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import * as ImagePicker from "expo-image-picker";
import { Feather } from "@expo/vector-icons";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useFocusEffect, useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAuth } from "../auth/AuthContext";
import { usePreferences } from "../preferences/PreferencesContext";
import { api, apiUpload, ApiError } from "../api/client";
import type {
  LinkedCoach,
  NotificationFrequency,
  NotificationPrefs,
  UnitPreference,
  User,
} from "../api/types";
import { Button, Card, Muted, Pill, Screen, TextField } from "../components/UI";
import { HealthConsentModal } from "../components/HealthConsentModal";
import { exportAndShareData } from "../lib/exportData";
import { isSoundEnabled, setSoundEnabled } from "../lib/soundPreference";
import { playPenScratch } from "../lib/sounds";
import { PRIVACY_POLICY_URL, SUPPORT_EMAIL } from "../legal";
import { colors, fonts, gradients, radius, shadows, spacing, type as typeScale } from "../theme";
import { VitalityCategory } from "../vitality/types";
import type { RootStackParamList } from "../navigation/types";

/** Connected devices shown as placeholders until the sync layer is live. */
const DEVICES: Array<{ label: string; icon: React.ComponentProps<typeof Feather>["name"] }> = [
  { label: "Apple Health", icon: "heart" },
  { label: "Garmin", icon: "watch" },
  { label: "Whoop", icon: "activity" },
];

export function AccountScreen() {
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { user, signOut, updateUser } = useAuth();
  const { vitalityPinned, vitalityHidden, toggleVitalityCategory } = usePreferences();
  const isCoach = user?.role === "coach";
  const initial = (user?.displayName?.trim()?.[0] ?? "F").toUpperCase();

  const [busy, setBusy] = useState(false);
  const [connectCode, setConnectCode] = useState("");
  const [connectMsg, setConnectMsg] = useState<string | null>(null);
  const [connectError, setConnectError] = useState<string | null>(null);
  const [linkedCoach, setLinkedCoach] = useState<LinkedCoach>({ coach: null, connectedAt: null });

  // Health consent + data privacy
  const [healthConsented, setHealthConsented] = useState(!!user?.healthConsentAgreedAt);
  const [consentVisible, setConsentVisible] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [exportMsg, setExportMsg] = useState<string | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deletePassword, setDeletePassword] = useState("");
  const [deleteBusy, setDeleteBusy] = useState(false);

  // Optional profile photo upload
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [avatarMsg, setAvatarMsg] = useState<string | null>(null);
  const [safetyBusy, setSafetyBusy] = useState(false);

  // Notification preferences — the single place proactive pings are controlled.
  const [notifPrefs, setNotifPrefs] = useState<NotificationPrefs>({
    inactivityNudges: true,
    weeklySummary: true,
    frequency: "weekly",
  });
  const [notifBusy, setNotifBusy] = useState(false);
  const [unitBusy, setUnitBusy] = useState(false);

  // Sound effects — opt-in, default off. Haptics are always on.
  const [soundOn, setSoundOn] = useState(false);
  useEffect(() => {
    void isSoundEnabled(AsyncStorage)
      .then(setSoundOn)
      .catch(() => {});
  }, []);
  const saveSound = useCallback(async (on: boolean) => {
    setSoundOn(on);
    await setSoundEnabled(AsyncStorage, on).catch(() => {});
    if (on) void playPenScratch(); // preview the sound
  }, []);

  const loadCoach = useCallback(async () => {
    try {
      const res = await api<LinkedCoach>("/coach/my-coach");
      setLinkedCoach(res);
    } catch {
      // keep last known
    }
  }, []);

  const loadNotifPrefs = useCallback(async () => {
    try {
      const res = await api<{ prefs: NotificationPrefs }>("/account/notification-prefs");
      if (res.prefs) setNotifPrefs(res.prefs);
    } catch {
      // keep defaults on failure
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void loadNotifPrefs();
      if (!isCoach) void loadCoach();
    }, [isCoach, loadNotifPrefs, loadCoach]),
  );

  const saveUnitPreference = async (unitPreference: UnitPreference) => {
    if (unitPreference === (user?.unitPreference ?? "imperial") || unitBusy) return;
    setUnitBusy(true);
    try {
      const res = await api<{ user: User }>("/auth/profile", {
        method: "PATCH",
        body: { unitPreference },
      });
      updateUser(res.user);
    } catch (err) {
      Alert.alert(
        "Could not update units",
        err instanceof ApiError ? err.message : "Please try again.",
      );
    } finally {
      setUnitBusy(false);
    }
  };

  const saveNotifPrefs = async (patch: Partial<NotificationPrefs>) => {
    const next = { ...notifPrefs, ...patch };
    setNotifPrefs(next); // optimistic
    setNotifBusy(true);
    try {
      const res = await api<{ prefs: NotificationPrefs }>("/account/notification-prefs", {
        method: "PATCH",
        body: patch,
      });
      if (res.prefs) setNotifPrefs(res.prefs);
    } catch {
      setNotifPrefs(notifPrefs); // revert on failure
    } finally {
      setNotifBusy(false);
    }
  };

  const redeemCode = async () => {
    setConnectError(null);
    setConnectMsg(null);
    setBusy(true);
    try {
      const res = await api<{ status: string; coachName: string }>("/coach/connect", {
        method: "POST",
        body: { code: connectCode },
      });
      if (res.status === "already_connected") {
        setConnectMsg(`You're already connected to ${res.coachName}.`);
      } else {
        Alert.alert("Coach connected", `${res.coachName} is now your coach and can see your data.`);
        setConnectMsg(`Connected to ${res.coachName}!`);
      }
      setConnectCode("");
      await loadCoach();
    } catch (err) {
      setConnectError(err instanceof ApiError ? err.message : "Could not connect");
    } finally {
      setBusy(false);
    }
  };

  const pickAndUploadAvatar = async () => {
    setAvatarMsg(null);
    setAvatarBusy(true);
    try {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        setAvatarMsg("Photo library permission is required.");
        return;
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.8,
      });
      if (result.canceled || !result.assets?.length) return;

      const asset = result.assets[0]!;
      const form = new FormData();
      form.append("avatar", {
        uri: asset.uri,
        name: asset.fileName ?? "avatar.jpg",
        type: asset.mimeType ?? "image/jpeg",
      } as unknown as Blob);

      const res = await apiUpload<{ user: User }>("/auth/avatar", form);
      updateUser(res.user);
      setAvatarMsg("Profile photo updated.");
    } catch (err) {
      setAvatarMsg(err instanceof ApiError ? err.message : "Could not upload photo");
    } finally {
      setAvatarBusy(false);
    }
  };

  const removeAvatar = async () => {
    setAvatarMsg(null);
    setAvatarBusy(true);
    try {
      const res = await api<{ user: User }>("/auth/profile", {
        method: "PATCH",
        body: { avatarUrl: null },
      });
      updateUser(res.user);
      setAvatarMsg("Profile photo removed.");
    } catch (err) {
      setAvatarMsg(err instanceof ApiError ? err.message : "Could not remove photo");
    } finally {
      setAvatarBusy(false);
    }
  };

  const reportCoach = async () => {
    const coachId = linkedCoach.coach?.id;
    if (!coachId || safetyBusy) return;
    setSafetyBusy(true);
    try {
      await api<{ reportId: string; status: string }>("/moderation/reports", {
        method: "POST",
        body: {
          targetUserId: coachId,
          contentType: "profile",
          reason: "other",
          details: "Reported from the linked coach profile",
        },
      });
      Alert.alert("Report received", "Thanks. The Ticket team will review this report.");
    } catch (err) {
      Alert.alert("Could not report", err instanceof ApiError ? err.message : "Please try again.");
    } finally {
      setSafetyBusy(false);
    }
  };

  const blockCoach = async () => {
    const coachId = linkedCoach.coach?.id;
    if (!coachId || safetyBusy) return;
    setSafetyBusy(true);
    try {
      await api<{ ok: boolean }>(`/moderation/blocks/${coachId}`, { method: "POST" });
      setLinkedCoach({ coach: null, connectedAt: null });
      Alert.alert("Coach blocked", "The coaching connection has been closed.");
    } catch (err) {
      Alert.alert("Could not block", err instanceof ApiError ? err.message : "Please try again.");
    } finally {
      setSafetyBusy(false);
    }
  };

  const disconnectCoach = async () => {
    setConnectError(null);
    setBusy(true);
    try {
      await api<{ ok: boolean }>("/coach/my-coach", { method: "DELETE" });
      setLinkedCoach({ coach: null, connectedAt: null });
    } catch (err) {
      setConnectError(err instanceof ApiError ? err.message : "Could not disconnect");
    } finally {
      setBusy(false);
    }
  };

  const doSignOut = async () => {
    setBusy(true);
    try {
      await signOut();
    } finally {
      setBusy(false);
    }
  };

  const agreeHealthConsent = async () => {
    setConsentVisible(false);
    try {
      await api<{ ok: boolean }>("/account/health-consent", { method: "PATCH" });
      setHealthConsented(true);
    } catch {
      // recording consent is best-effort
    }
  };

  const doExport = async () => {
    setExporting(true);
    setExportMsg(null);
    try {
      await exportAndShareData();
      setExportMsg("Export ready — check the share sheet.");
    } catch (err) {
      setExportMsg(err instanceof ApiError ? err.message : "Could not export your data.");
    } finally {
      setExporting(false);
    }
  };

  const confirmDelete = async () => {
    if (!deletePassword) return;
    setDeleteBusy(true);
    try {
      await api<{ ok: boolean }>("/account", {
        method: "DELETE",
        body: { password: deletePassword },
      });
      await signOut();
    } catch (err) {
      Alert.alert(
        "Could not delete account",
        err instanceof ApiError ? err.message : "Please check your password and try again.",
      );
      setDeleteBusy(false);
    }
  };

  const promptDelete = () => {
    Alert.alert(
      "Delete your account?",
      "This permanently erases your account and all training logs, macros, PRs, goals, and personal data. This cannot be undone.",
      [
        { text: "Cancel", style: "cancel" },
        { text: "Continue", style: "destructive", onPress: () => setDeleteOpen(true) },
      ],
    );
  };

  return (
    <Screen>
      <View style={[styles.header, { paddingTop: insets.top + spacing.sm }]}>
        <Text style={styles.title}>Account Settings</Text>
        <Pressable
          onPress={() => navigation.goBack()}
          hitSlop={8}
          accessibilityLabel="Close"
          style={styles.closeBtn}
        >
          <Feather name="x" size={20} color={colors.text} />
        </Pressable>
      </View>

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scroll}>
        <View style={styles.profile}>
          <View style={styles.avatar}>
            {user?.avatarUrl ? (
              <Image source={{ uri: user.avatarUrl }} style={StyleSheet.absoluteFill} />
            ) : (
              <>
                <LinearGradient colors={gradients.avatar} style={StyleSheet.absoluteFill} />
                <Text style={styles.avatarText}>{initial}</Text>
              </>
            )}
          </View>
          <Text style={styles.name}>{user?.displayName ?? "Athlete"}</Text>
          <Muted>{user?.email}</Muted>
          <Pill label={isCoach ? "Coach account" : "Personal account"} tone="accent" />
        </View>

        <Card>
          <Text style={styles.sectionTitle}>Profile photo</Text>
          <Muted>Choose a photo from your library — it's stored securely.</Muted>
          <View style={styles.avatarActions}>
            <Button
              label={user?.avatarUrl ? "Change photo" : "Upload photo"}
              onPress={pickAndUploadAvatar}
              loading={avatarBusy}
              icon="camera"
            />
            {user?.avatarUrl ? (
              <Button
                label="Remove"
                variant="secondary"
                onPress={removeAvatar}
                loading={avatarBusy}
                icon="x-circle"
              />
            ) : null}
          </View>
          {avatarMsg ? <Text style={styles.okMsg}>{avatarMsg}</Text> : null}
        </Card>

        <Card>
          <Text style={styles.sectionTitle}>Connected Devices</Text>
          <Muted>Health data stays in your account and is never sold.</Muted>
          <Muted>Tap a device to review consent and manage its connection.</Muted>
          {DEVICES.map((d) => (
            <Pressable
              key={d.label}
              onPress={() => {
                if (!healthConsented) {
                  setConsentVisible(true);
                  return;
                }
                navigation.navigate("Wearables");
              }}
              accessibilityRole="button"
              accessibilityLabel={`Connect ${d.label}`}
              style={({ pressed }) => [styles.deviceRow, pressed && { opacity: 0.7 }]}
            >
              <View style={styles.deviceLeft}>
                <View style={styles.deviceIcon}>
                  <Feather name={d.icon} size={16} color={colors.accent} />
                </View>
                <Text style={styles.deviceLabel}>{d.label}</Text>
              </View>
              <Pill label={healthConsented ? "Manage" : "Review consent"} />
            </Pressable>
          ))}
        </Card>

        {!isCoach && linkedCoach.coach ? (
          <Card>
            <Text style={styles.sectionTitle}>Your coach</Text>
            <View style={styles.linkRow}>
              <View style={styles.linkInfo}>
                <Text style={styles.deviceLabel}>{linkedCoach.coach.displayName}</Text>
                <Muted>{linkedCoach.coach.email}</Muted>
              </View>
              <View style={styles.coachSafetyActions}>
                <Button
                  label="Disconnect"
                  variant="secondary"
                  onPress={disconnectCoach}
                  loading={busy}
                  icon="x-circle"
                />
                <Pressable
                  onPress={() =>
                    Alert.alert("Coach safety", "Choose an action.", [
                      { text: "Cancel", style: "cancel" },
                      { text: "Report coach", onPress: () => void reportCoach() },
                      {
                        text: "Block coach",
                        style: "destructive",
                        onPress: () => void blockCoach(),
                      },
                    ])
                  }
                  disabled={safetyBusy}
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel="Coach safety actions"
                  style={styles.safetyIconButton}
                >
                  <Feather name="shield" size={16} color={colors.muted} />
                </Pressable>
              </View>
            </View>
          </Card>
        ) : (
          <Card>
            <Text style={styles.sectionTitle}>Link a coach</Text>
            <Muted>Enter the code your coach shared with you.</Muted>
            <Text style={styles.sharingDisclosure}>
              Before connecting: your coach can see your workout logs, PRs, goals, macros, recovery
              metrics, and shared notes. Your password, AI key, and private account settings stay
              private. You can disconnect at any time.
            </Text>
            <View style={styles.coachRow}>
              <View style={styles.coachInput}>
                <TextField
                  value={connectCode}
                  onChangeText={(v) => setConnectCode(v.toUpperCase())}
                  placeholder="ABC123"
                  autoCapitalize="characters"
                  autoCorrect={false}
                />
              </View>
              <Button label="Connect" onPress={redeemCode} loading={busy} icon="link" />
            </View>
            {connectMsg ? <Text style={styles.okMsg}>{connectMsg}</Text> : null}
          </Card>
        )}

        {connectError ? <Text style={styles.errMsg}>{connectError}</Text> : null}

        <Card>
          <Text style={styles.sectionTitle}>Weight units</Text>
          <Muted>Choose how weights are shown and how unit-less logs are interpreted.</Muted>
          <View style={styles.prefRow}>
            <View style={styles.linkInfo}>
              <Text style={styles.deviceLabel}>Use pounds (lb)</Text>
              <Text style={styles.prefHint}>
                Existing logs convert automatically; no data is changed.
              </Text>
            </View>
            <Switch
              value={(user?.unitPreference ?? "imperial") === "imperial"}
              onValueChange={(v) => void saveUnitPreference(v ? "imperial" : "metric")}
              disabled={unitBusy}
              trackColor={{ false: colors.border, true: colors.accent }}
              thumbColor={colors.onAccent}
              accessibilityLabel="Use pounds for weights"
            />
          </View>
        </Card>

        <Card>
          <Text style={styles.sectionTitle}>Notifications</Text>
          <Muted>Choose what Ticket pings you about — and how often.</Muted>
          <View style={styles.prefRow}>
            <View style={styles.linkInfo}>
              <Text style={styles.deviceLabel}>Client check-in nudges</Text>
              <Text style={styles.prefHint}>
                A nudge when a client hasn't logged in a few days.
              </Text>
            </View>
            <Switch
              value={notifPrefs.inactivityNudges}
              onValueChange={(v) => void saveNotifPrefs({ inactivityNudges: v })}
              disabled={notifBusy}
              trackColor={{ false: colors.border, true: colors.accent }}
              thumbColor={colors.onAccent}
              accessibilityLabel="Toggle client check-in nudges"
            />
          </View>
          <View style={styles.prefRow}>
            <View style={styles.linkInfo}>
              <Text style={styles.deviceLabel}>Weekly summary</Text>
              <Text style={styles.prefHint}>A Sunday-morning recap of the week's training.</Text>
            </View>
            <Switch
              value={notifPrefs.weeklySummary}
              onValueChange={(v) => void saveNotifPrefs({ weeklySummary: v })}
              disabled={notifBusy}
              trackColor={{ false: colors.border, true: colors.accent }}
              thumbColor={colors.onAccent}
              accessibilityLabel="Toggle weekly summary"
            />
          </View>
          <View style={styles.frequencyRow}>
            <Text style={styles.deviceLabel}>Frequency</Text>
            <View style={styles.frequencyPills}>
              {(["off", "weekly", "daily"] as NotificationFrequency[]).map((f) => (
                <Pressable
                  key={f}
                  onPress={() => void saveNotifPrefs({ frequency: f })}
                  hitSlop={6}
                  style={({ pressed }) => [
                    styles.frequencyPill,
                    notifPrefs.frequency === f && styles.frequencyPillActive,
                    pressed && { opacity: 0.7 },
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel={`Set notification frequency to ${f}`}
                >
                  <Text
                    style={[
                      styles.frequencyPillText,
                      notifPrefs.frequency === f && styles.frequencyPillTextActive,
                    ]}
                  >
                    {f.charAt(0).toUpperCase() + f.slice(1)}
                  </Text>
                </Pressable>
              ))}
            </View>
          </View>
        </Card>

        <Card>
          <Text style={styles.sectionTitle}>Sound &amp; haptics</Text>
          <View style={styles.prefRow}>
            <View style={styles.linkInfo}>
              <Text style={styles.deviceLabel}>Pen scratch on save</Text>
              <Text style={styles.prefHint}>
                A soft pen-scratch when a log is saved. Off by default; haptics are always on.
              </Text>
            </View>
            <Switch
              value={soundOn}
              onValueChange={(v) => void saveSound(v)}
              trackColor={{ false: colors.border, true: colors.accent }}
              thumbColor={colors.onAccent}
              accessibilityLabel="Toggle save sounds"
            />
          </View>
        </Card>

        <Card>
          <Text style={styles.sectionTitle}>Vitality Dashboard</Text>
          <Muted>Pin or hide health metrics on the Stats tab.</Muted>
          {(["sleep", "hrv", "macros", "mood"] as VitalityCategory[]).map((cat) => {
            const isActive = vitalityPinned.includes(cat) && !vitalityHidden.includes(cat);
            return (
              <View key={cat} style={styles.prefRow}>
                <View style={styles.linkInfo}>
                  <Text style={styles.deviceLabel}>
                    {cat.charAt(0).toUpperCase() + cat.slice(1)}
                  </Text>
                </View>
                <Switch
                  value={isActive}
                  onValueChange={() => toggleVitalityCategory(cat)}
                  trackColor={{ false: colors.border, true: colors.accent }}
                  thumbColor={colors.onAccent}
                  accessibilityLabel={`Toggle ${cat} on Stats tab`}
                />
              </View>
            );
          })}
        </Card>

        <Card>
          <Text style={styles.sectionTitle}>Data &amp; Privacy</Text>
          <Button
            label="Download my data"
            onPress={doExport}
            loading={exporting}
            variant="secondary"
            icon="download"
          />
          <Muted>Export a complete JSON copy of your logs, PRs, macros, and notes.</Muted>
          {exportMsg ? <Text style={styles.okMsg}>{exportMsg}</Text> : null}
          <Pressable
            onPress={() => navigation.navigate("Legal", { document: "privacy" })}
            hitSlop={8}
            accessibilityRole="link"
            accessibilityLabel="Open privacy policy"
            style={styles.privacyRow}
          >
            <Feather name="shield" size={15} color={colors.accent} />
            <Text style={styles.privacyText}>Privacy Policy</Text>
            <Feather name="chevron-right" size={14} color={colors.muted} />
          </Pressable>
          <Pressable
            onPress={() => navigation.navigate("Legal", { document: "terms" })}
            hitSlop={8}
            accessibilityRole="link"
            accessibilityLabel="Open terms of use"
            style={styles.privacyRow}
          >
            <Feather name="file-text" size={15} color={colors.accent} />
            <Text style={styles.privacyText}>Terms of Use</Text>
            <Feather name="chevron-right" size={14} color={colors.muted} />
          </Pressable>
          <Pressable
            onPress={() => void Linking.openURL(`mailto:${SUPPORT_EMAIL}`)}
            hitSlop={8}
            accessibilityRole="link"
            accessibilityLabel="Contact Ticket support"
            style={styles.privacyRow}
          >
            <Feather name="mail" size={15} color={colors.accent} />
            <Text style={styles.privacyText}>Contact support</Text>
            <Text style={styles.supportText}>{SUPPORT_EMAIL}</Text>
          </Pressable>
        </Card>

        <Card>
          <Text style={styles.sectionTitle}>Session</Text>
          <Muted>
            You're signed in securely. Tokens rotate automatically and refresh in the background.
          </Muted>
        </Card>

        <Card style={styles.dangerCard}>
          <Text style={styles.dangerTitle}>Danger Zone</Text>
          <Muted>Deleting your account is permanent and erases all of your data.</Muted>

          {!deleteOpen ? (
            <Button label="Delete Account" onPress={promptDelete} variant="danger" icon="trash-2" />
          ) : (
            <View style={styles.deleteConfirm}>
              <Text style={styles.deleteHint}>Enter your password to confirm.</Text>
              <TextInput
                style={styles.deleteInput}
                value={deletePassword}
                onChangeText={setDeletePassword}
                placeholder="Password"
                placeholderTextColor={colors.muted}
                secureTextEntry
                autoCapitalize="none"
              />
              <View style={styles.deleteActions}>
                <Button
                  label="Cancel"
                  variant="secondary"
                  onPress={() => {
                    setDeleteOpen(false);
                    setDeletePassword("");
                  }}
                  disabled={deleteBusy}
                />
                <Button
                  label="Delete permanently"
                  variant="danger"
                  onPress={confirmDelete}
                  loading={deleteBusy}
                  disabled={!deletePassword}
                  icon="trash-2"
                />
              </View>
            </View>
          )}
        </Card>

        <Button
          label="Sign out"
          onPress={doSignOut}
          loading={busy}
          variant="secondary"
          icon="log-out"
        />
      </ScrollView>

      <HealthConsentModal
        visible={consentVisible}
        onClose={() => setConsentVisible(false)}
        onAgree={() => void agreeHealthConsent()}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingBottom: spacing.md,
  },
  title: {
    color: colors.text,
    fontSize: typeScale.title,
    fontFamily: fonts.sans,
    fontWeight: "700",
    letterSpacing: -0.3,
  },
  closeBtn: {
    width: 36,
    height: 36,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceGlass,
    borderColor: colors.hairline,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  scroll: { paddingBottom: spacing.xl },
  profile: { alignItems: "center", marginBottom: spacing.lg, gap: spacing.xs },
  avatar: {
    width: 72,
    height: 72,
    borderRadius: radius.pill,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
    marginBottom: spacing.sm,
    ...shadows.button,
  },
  avatarText: { color: colors.onAccent, fontSize: 30, fontWeight: "800" },
  name: { color: colors.text, fontSize: typeScale.heading, fontWeight: "700" },
  sectionTitle: {
    color: colors.text,
    fontSize: typeScale.body,
    fontFamily: fonts.sans,
    fontWeight: "700",
    marginBottom: spacing.sm,
  },
  deviceRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: spacing.sm,
    borderBottomColor: colors.hairline,
    borderBottomWidth: 1,
  },
  deviceLeft: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  deviceIcon: {
    width: 30,
    height: 30,
    borderRadius: radius.sm,
    backgroundColor: colors.accentSoft,
    borderColor: colors.borderSubtle,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  deviceLabel: { color: colors.text, fontSize: typeScale.body, fontWeight: "600" },
  linkRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.md,
    paddingVertical: spacing.sm,
  },
  linkInfo: { flexShrink: 1, gap: 2 },
  coachSafetyActions: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  safetyIconButton: {
    width: 38,
    height: 38,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.hairline,
    alignItems: "center",
    justifyContent: "center",
  },
  removeBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.sm,
  },
  removeText: { color: colors.danger, fontSize: typeScale.small, fontWeight: "700" },
  coachRow: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: spacing.sm,
    marginTop: spacing.sm,
  },
  coachInput: { flex: 1 },
  avatarActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    marginTop: spacing.sm,
  },
  okMsg: { color: colors.ok, fontSize: typeScale.small, marginTop: spacing.sm },
  sharingDisclosure: {
    color: colors.textSoft,
    fontSize: typeScale.small,
    lineHeight: 19,
    marginTop: spacing.sm,
    marginBottom: spacing.xs,
  },
  errMsg: {
    color: colors.danger,
    fontSize: typeScale.small,
    marginTop: spacing.sm,
    marginBottom: spacing.md,
  },
  prefRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.md,
    paddingVertical: spacing.sm,
  },
  prefHint: {
    color: colors.muted,
    fontSize: typeScale.tiny,
    lineHeight: 16,
  },
  frequencyRow: {
    gap: spacing.xs,
    paddingVertical: spacing.sm,
  },
  frequencyPills: { flexDirection: "row", gap: spacing.sm },
  frequencyPill: {
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceGlass,
    borderWidth: 1,
    borderColor: colors.hairline,
  },
  frequencyPillActive: {
    backgroundColor: colors.accent,
    borderColor: colors.accent,
  },
  frequencyPillText: {
    color: colors.muted,
    fontSize: typeScale.small,
    fontWeight: "700",
  },
  frequencyPillTextActive: { color: colors.onAccent },
  privacyRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    paddingVertical: spacing.md,
    marginTop: spacing.sm,
  },
  privacyText: { color: colors.accent, fontSize: typeScale.body, fontWeight: "700", flex: 1 },
  supportText: { color: colors.muted, fontSize: typeScale.tiny },
  dangerCard: { borderColor: colors.accentBorder },
  dangerTitle: {
    color: colors.danger,
    fontSize: typeScale.body,
    fontFamily: fonts.sans,
    fontWeight: "700",
    marginBottom: spacing.sm,
  },
  deleteConfirm: { marginTop: spacing.md, gap: spacing.sm },
  deleteHint: { color: colors.muted, fontSize: typeScale.small },
  deleteInput: {
    backgroundColor: colors.surfaceGlass,
    borderColor: colors.hairline,
    borderWidth: 1,
    borderRadius: radius.md,
    color: colors.text,
    paddingHorizontal: spacing.md,
    paddingVertical: 12,
    fontSize: typeScale.body,
  },
  deleteActions: { flexDirection: "row", gap: spacing.sm },
});
