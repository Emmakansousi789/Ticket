import React, { useCallback, useMemo, useState } from "react";
import {
  Alert,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { Feather } from "@expo/vector-icons";
import { useFocusEffect, useNavigation } from "@react-navigation/native";
import type { CompositeNavigationProp } from "@react-navigation/native";
import type { BottomTabNavigationProp } from "@react-navigation/bottom-tabs";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { useAuth } from "../auth/AuthContext";
import { api, ApiError } from "../api/client";
import type { CoachClient } from "../api/types";
import { AppHeader } from "../components/AppHeader";
import { SwipeableRow } from "../components/SwipeableRow";
import { EmptyState, ErrorBanner, Muted, Screen } from "../components/ui";
import { CoachSkeleton } from "../components/Skeleton";
import { KettlebellIndicator } from "../components/KettlebellRefresh";
import { scheduleCoachNudges } from "../notifications/service";
import { RequireBiometrics } from "../security/BiometricGate";
import { colors, radius, shadows, spacing, type as typeScale } from "../theme";
import type { RootStackParamList, TabParamList } from "../navigation/types";

type CoachNav = CompositeNavigationProp<
  BottomTabNavigationProp<TabParamList, "Coach">,
  NativeStackNavigationProp<RootStackParamList>
>;

const INACTIVE = colors.inactive;

const STATUS_OPTIONS: Array<{
  value: string;
  label: string;
  icon: React.ComponentProps<typeof Feather>["name"];
}> = [
  { value: "active", label: "Active", icon: "check-circle" },
  { value: "paused", label: "Pause", icon: "pause-circle" },
  { value: "archived", label: "Archive", icon: "archive" },
];

function relativeTime(iso: string | null): string {
  if (!iso) return "No logs yet";
  const mins = Math.floor((Date.now() - new Date(iso).getTime()) / 60_000);
  if (mins < 1) return "Logged just now";
  if (mins < 60) return `Logged ${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `Logged ${hours}h ago`;
  const days = Math.floor(hours / 24);
  return days === 1 ? "Logged yesterday" : `Logged ${days}d ago`;
}

export function CoachScreen() {
  const { user } = useAuth();
  const navigation = useNavigation<CoachNav>();
  const isCoach = user?.role === "coach";

  const [clients, setClients] = useState<CoachClient[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadClients = useCallback(async () => {
    if (!isCoach) return;
    setLoading(true);
    setError(null);
    try {
      const res = await api<{ clients: CoachClient[] }>("/coach/clients");
      setClients(res.clients);
      // Schedule local check-in nudges for clients who have gone quiet.
      void scheduleCoachNudges(
        res.clients.map((c) => ({
          id: c.id,
          name: c.displayName,
          lastLoggedAt: c.lastLoggedAt,
        })),
      );
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not load your client roster");
    } finally {
      setLoading(false);
    }
  }, [isCoach]);

  useFocusEffect(
    useCallback(() => {
      void loadClients();
    }, [loadClients]),
  );

  // Split into active vs. paused/archived (paused + archived live together in the lower section)
  const activeClients = useMemo(
    () => clients.filter((c) => c.clientStatus === "active"),
    [clients],
  );
  const archivedClients = useMemo(
    () => clients.filter((c) => c.clientStatus === "paused" || c.clientStatus === "archived"),
    [clients],
  );

  // Search filter
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return activeClients;
    return activeClients.filter(
      (c) => c.displayName.toLowerCase().includes(q) || c.email.toLowerCase().includes(q),
    );
  }, [activeClients, search]);

  // Recent clients (last 3 active, when search is empty)
  const recentClients = useMemo(() => {
    if (search.trim()) return [];
    return [...activeClients]
      .sort((a, b) => {
        const ta = a.lastLoggedAt ? new Date(a.lastLoggedAt).getTime() : 0;
        const tb = b.lastLoggedAt ? new Date(b.lastLoggedAt).getTime() : 0;
        return tb - ta;
      })
      .slice(0, 3);
  }, [activeClients, search]);

  const changeStatus = async (clientId: string, status: string) => {
    setError(null);
    setBusyId(clientId);
    try {
      await api<{ ok: boolean }>(`/coach/clients/${clientId}`, {
        method: "PATCH",
        body: { clientStatus: status },
      });
      setClients((cs) => cs.map((c) => (c.id === clientId ? { ...c, clientStatus: status } : c)));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not update status");
    } finally {
      setBusyId(null);
    }
  };

  const removeClient = async (clientId: string) => {
    setError(null);
    setBusyId(clientId);
    try {
      await api<{ ok: boolean }>(`/coach/clients/${clientId}`, { method: "DELETE" });
      setClients((cs) => cs.filter((c) => c.id !== clientId));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not remove client");
    } finally {
      setBusyId(null);
    }
  };

  const confirmRemove = useCallback((c: CoachClient) => {
    Alert.alert(
      "Remove client permanently?",
      `This severs your coaching link with ${c.displayName}. The client keeps their own account and you will lose access to their data. This can't be undone.`,
      [
        { text: "Cancel", style: "cancel" },
        { text: "Remove", style: "destructive", onPress: () => void removeClient(c.id) },
      ],
    );
  }, []);

  if (!isCoach) {
    return (
      <Screen>
        <AppHeader title="Coach" />
        <EmptyState title="Coach access" hint="Client management is available on Coach accounts." />
      </Screen>
    );
  }

  return (
    <RequireBiometrics>
      <Screen>
        <AppHeader title="Coach" />
        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.scroll}
          refreshControl={
            <RefreshControl refreshing={loading} onRefresh={loadClients} tintColor="transparent" />
          }
        >
          {error ? <ErrorBanner message={error} onRetry={loadClients} /> : null}
          {loading ? <CoachSkeleton /> : null}

          {/* Search bar */}
          <View style={styles.searchWrap}>
            <Feather name="search" size={16} color={colors.muted} style={styles.searchIcon} />
            <TextInput
              style={styles.searchInput}
              value={search}
              onChangeText={setSearch}
              placeholder="Search clients…"
              placeholderTextColor={colors.muted}
              autoCapitalize="none"
              autoCorrect={false}
            />
            {search.length > 0 ? (
              <Pressable onPress={() => setSearch("")} hitSlop={8} style={styles.clearBtn}>
                <Feather name="x" size={14} color={colors.muted} />
              </Pressable>
            ) : null}
          </View>

          {/* Recent pills (only when search is empty) */}
          {recentClients.length > 0 && !search.trim() ? (
            <View style={styles.recentRow}>
              <Muted>Recent</Muted>
              <View style={styles.recentPills}>
                {recentClients.map((c) => (
                  <Pressable
                    key={c.id}
                    onPress={() => navigation.navigate("ClientDetail", { clientId: c.id })}
                    hitSlop={8}
                    style={({ pressed }) => [styles.recentPill, pressed && styles.pressed]}
                  >
                    <Text style={styles.recentPillText}>{c.displayName.split(" ")[0]}</Text>
                  </Pressable>
                ))}
              </View>
            </View>
          ) : null}

          {/* Active clients */}
          {!loading && filtered.length === 0 && !search.trim() ? (
            <EmptyState
              title="No clients yet"
              hint="Share your invite code from Account Settings to get started."
            />
          ) : !loading && filtered.length === 0 ? (
            <EmptyState title="No matches" hint="Try a different search term." />
          ) : (
            filtered.map((c) => (
              <SwipeableRow
                key={c.id}
                onPress={() => navigation.navigate("ClientDetail", { clientId: c.id })}
                accessibilityLabel={`View ${c.displayName}'s profile`}
                containerStyle={styles.swipeWrap}
                style={[styles.clientCard, c.inactive && styles.inactiveCard]}
                actions={[
                  {
                    key: "pause",
                    label: "Pause",
                    icon: "pause-circle",
                    color: colors.inactive,
                    onPress: () => void changeStatus(c.id, "paused"),
                  },
                  {
                    key: "archive",
                    label: "Archive",
                    icon: "archive",
                    color: colors.muted,
                    onPress: () => void changeStatus(c.id, "archived"),
                  },
                  {
                    key: "remove",
                    label: "Remove",
                    icon: "trash-2",
                    color: colors.danger,
                    onPress: () => confirmRemove(c),
                  },
                ]}
              >
                <View style={styles.clientRow}>
                  <View style={styles.clientInfo}>
                    <Text style={styles.clientName}>{c.displayName}</Text>
                    <Text style={[styles.activity, c.inactive && styles.activityInactive]}>
                      {relativeTime(c.lastLoggedAt)}
                      {c.inactive ? " · inactive" : ""}
                    </Text>
                  </View>
                  <Feather name="chevron-right" size={18} color={colors.muted} />
                </View>
                <View style={styles.statsRow}>
                  <View style={styles.chip}>
                    <Feather name="award" size={12} color={colors.accent} />
                    <Text style={styles.chipText}>{c.prCount30} PRs</Text>
                  </View>
                  <View style={styles.chip}>
                    <Feather name="target" size={12} color={colors.accent} />
                    <Text style={styles.chipText}>{c.activeGoals} goals</Text>
                  </View>
                </View>
              </SwipeableRow>
            ))
          )}

          {/* Archived / Paused clients */}
          {archivedClients.length > 0 ? (
            <ArchivedSection
              clients={archivedClients}
              onOpen={(id) => navigation.navigate("ClientDetail", { clientId: id })}
            />
          ) : null}

          {/* Advanced management (danger zone) */}
          <AdvancedClientManagement
            clients={clients}
            busyId={busyId}
            onChangeStatus={changeStatus}
            onRemove={removeClient}
          />
        </ScrollView>
        <KettlebellIndicator active={loading} top={8} />
      </Screen>
    </RequireBiometrics>
  );
}

function ArchivedSection({
  clients,
  onOpen,
}: {
  clients: CoachClient[];
  onOpen: (id: string) => void;
}) {
  const [expanded, setExpanded] = useState(false);

  return (
    <View style={styles.archivedWrap}>
      <Pressable
        onPress={() => setExpanded((s) => !s)}
        hitSlop={8}
        style={({ pressed }) => [styles.archivedHeader, pressed && { opacity: 0.7 }]}
        accessibilityLabel="Toggle archived clients"
      >
        <Feather name="archive" size={14} color={colors.muted} />
        <Text style={styles.archivedTitle}>Archived / Paused ({clients.length})</Text>
        <Feather name={expanded ? "chevron-up" : "chevron-down"} size={14} color={colors.muted} />
      </Pressable>

      {expanded
        ? clients.map((c) => (
            <Pressable
              key={c.id}
              onPress={() => onOpen(c.id)}
              hitSlop={8}
              style={({ pressed }) => [styles.archivedItem, pressed && styles.pressed]}
            >
              <View style={styles.clientInfo}>
                <Text style={styles.clientName}>{c.displayName}</Text>
                <Text style={styles.activity}>
                  {c.clientStatus === "paused" ? "Paused" : "Archived"}
                </Text>
              </View>
              <Feather name="chevron-right" size={16} color={colors.muted} />
            </Pressable>
          ))
        : null}
    </View>
  );
}

function AdvancedClientManagement({
  clients,
  busyId,
  onChangeStatus,
  onRemove,
}: {
  clients: CoachClient[];
  busyId: string | null;
  onChangeStatus: (id: string, status: string) => void;
  onRemove: (id: string) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const selected = clients.find((c) => c.id === selectedId) ?? null;
  const busy = selectedId ? busyId === selectedId : false;

  const confirmRemove = () => {
    if (!selected) return;
    Alert.alert(
      "Remove client permanently?",
      `This severs your coaching link with ${selected.displayName}. The client keeps their own account and you will lose access to their data. This can't be undone.`,
      [
        { text: "Cancel", style: "cancel" },
        { text: "Remove", style: "destructive", onPress: () => onRemove(selected.id) },
      ],
    );
  };

  return (
    <View style={styles.dangerWrap}>
      <Pressable
        onPress={() => setExpanded((s) => !s)}
        hitSlop={8}
        style={({ pressed }) => [styles.dangerHeader, pressed && { opacity: 0.7 }]}
        accessibilityLabel="Toggle advanced client management"
      >
        <Feather name="alert-triangle" size={14} color={colors.danger} />
        <Text style={styles.dangerTitle}>Advanced Client Management (Danger Zone)</Text>
        <Feather name={expanded ? "chevron-up" : "chevron-down"} size={14} color={colors.danger} />
      </Pressable>

      {expanded ? (
        <View style={styles.dangerBody}>
          {/* Client picker */}
          <Pressable
            onPress={() => setPickerOpen((o) => !o)}
            hitSlop={8}
            style={({ pressed }) => [styles.picker, pressed && styles.pressed]}
            accessibilityLabel="Select client to manage"
          >
            <Text style={selected ? styles.pickerText : styles.pickerPlaceholder}>
              {selected ? selected.displayName : "Select client to manage…"}
            </Text>
            <Feather
              name={pickerOpen ? "chevron-up" : "chevron-down"}
              size={16}
              color={colors.muted}
            />
          </Pressable>

          {pickerOpen ? (
            <View style={styles.pickerList}>
              {clients.map((c) => {
                const isSelected = c.id === selectedId;
                return (
                  <Pressable
                    key={c.id}
                    onPress={() => {
                      setSelectedId(c.id);
                      setPickerOpen(false);
                    }}
                    hitSlop={8}
                    style={({ pressed }) => [
                      styles.pickerItem,
                      isSelected && styles.pickerItemSelected,
                      pressed && styles.pressed,
                    ]}
                  >
                    <View style={styles.pickerItemLeft}>
                      <Text style={styles.pickerItemName}>{c.displayName}</Text>
                      <Text style={styles.pickerItemMeta}>{c.clientStatus}</Text>
                    </View>
                    {isSelected ? <Feather name="check" size={14} color={colors.accent} /> : null}
                  </Pressable>
                );
              })}
            </View>
          ) : null}

          {/* Actions for selected client */}
          {selected ? (
            <View style={styles.dangerActions}>
              <View style={styles.statusRow}>
                {STATUS_OPTIONS.map((opt) => {
                  const isActive = selected.clientStatus === opt.value;
                  return (
                    <Pressable
                      key={opt.value}
                      onPress={() => onChangeStatus(selected.id, opt.value)}
                      disabled={busy || isActive}
                      style={({ pressed }) => [
                        styles.statusPill,
                        isActive && styles.statusPillActive,
                        pressed && styles.pressed,
                      ]}
                    >
                      <Feather
                        name={opt.icon}
                        size={14}
                        color={isActive ? colors.onAccent : colors.muted}
                      />
                      <Text style={[styles.statusLabel, isActive && styles.statusLabelActive]}>
                        {opt.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <Pressable
                onPress={confirmRemove}
                disabled={busy}
                style={({ pressed }) => [styles.removeRow, pressed && styles.pressed]}
              >
                <Feather name={busy ? "loader" : "trash-2"} size={15} color={colors.danger} />
                <Text style={styles.removeRowText}>Remove client permanently</Text>
              </Pressable>
            </View>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  scroll: { paddingBottom: spacing.xl },
  /* Shared press feedback */
  pressed: { opacity: 0.7 },
  /* Search */
  searchWrap: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: colors.surfaceGlass,
    borderColor: colors.hairline,
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: spacing.sm,
    marginBottom: spacing.md,
  },
  searchIcon: { marginRight: spacing.xs },
  searchInput: {
    flex: 1,
    color: colors.text,
    paddingVertical: 11,
    fontSize: typeScale.body,
  },
  clearBtn: { padding: spacing.xs },
  /* Recent pills */
  recentRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    marginBottom: spacing.md,
  },
  recentPills: { flexDirection: "row", gap: spacing.xs },
  recentPill: {
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: 4,
    borderRadius: radius.pill,
    backgroundColor: colors.accentSoft,
    borderColor: colors.accentBorder,
    borderWidth: 1,
    minHeight: 32,
  },
  recentPillText: { color: colors.accent, fontSize: typeScale.tiny, fontWeight: "700" },
  /* Client card — the SwipeableRow owns the tap; this is the sliding surface */
  swipeWrap: { marginBottom: spacing.md },
  clientCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.md,
    minHeight: 44,
  },
  /* Applied via SwipeableRow surface; declared here for the card body */
  inactiveCard: { backgroundColor: colors.surfaceAlt },
  clientRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  clientInfo: { flexShrink: 1 },
  clientName: { color: colors.text, fontSize: typeScale.body, fontWeight: "600" },
  activity: { color: colors.muted, fontSize: typeScale.tiny, marginTop: 2 },
  activityInactive: { color: INACTIVE, fontWeight: "700" },
  statsRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm, marginTop: spacing.sm },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
    backgroundColor: colors.accentSoft,
    borderColor: colors.borderSubtle,
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: 4,
  },
  chipText: { color: colors.accent, fontSize: typeScale.tiny, fontWeight: "700" },
  /* Archived section */
  archivedWrap: { marginTop: spacing.lg },
  archivedHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    paddingVertical: spacing.sm,
    minHeight: 44,
  },
  archivedTitle: {
    color: colors.muted,
    fontSize: typeScale.small,
    fontWeight: "700",
    flex: 1,
  },
  archivedItem: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.sm,
    marginLeft: spacing.lg,
    borderBottomColor: colors.hairline,
    borderBottomWidth: 1,
    minHeight: 44,
  },
  /* Danger zone accordion */
  dangerWrap: {
    marginTop: spacing.xl,
    borderTopColor: "rgba(153, 84, 60, 0.3)",
    borderTopWidth: 1,
    paddingTop: spacing.sm,
  },
  dangerHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    paddingVertical: spacing.sm + 2,
    paddingHorizontal: spacing.sm,
    minHeight: 44,
    backgroundColor: "rgba(188, 107, 79, 0.04)",
    borderRadius: radius.md,
  },
  dangerTitle: {
    color: colors.danger,
    fontSize: typeScale.small,
    fontWeight: "700",
    flex: 1,
  },
  dangerBody: {
    backgroundColor: colors.surface,
    borderColor: "rgba(153, 84, 60, 0.3)",
    borderWidth: 1,
    borderRadius: radius.md,
    padding: spacing.md,
    gap: spacing.md,
  },
  picker: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: colors.surfaceGlass,
    borderColor: colors.hairline,
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: 12,
    minHeight: 44,
  },
  pickerText: { color: colors.text, fontSize: typeScale.body, fontWeight: "600" },
  pickerPlaceholder: { color: colors.muted, fontSize: typeScale.body },
  pickerList: {
    borderColor: colors.hairline,
    borderWidth: 1,
    borderRadius: radius.md,
    overflow: "hidden",
  },
  pickerItem: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 2,
    borderBottomColor: colors.hairline,
    borderBottomWidth: 1,
    minHeight: 44,
  },
  pickerItemSelected: { backgroundColor: colors.accentSoft },
  pickerItemLeft: { flexShrink: 1 },
  pickerItemName: { color: colors.text, fontSize: typeScale.body, fontWeight: "600" },
  pickerItemMeta: { color: colors.muted, fontSize: typeScale.tiny, marginTop: 1 },
  dangerActions: { gap: spacing.md },
  statusRow: { flexDirection: "row", gap: spacing.sm, flexWrap: "wrap" },
  statusPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceGlass,
    borderColor: colors.hairline,
    borderWidth: 1,
  },
  statusPillActive: { backgroundColor: colors.accent, borderColor: colors.accent },
  statusLabel: { color: colors.muted, fontSize: typeScale.small, fontWeight: "700" },
  statusLabelActive: { color: colors.onAccent },
  removeRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    paddingVertical: spacing.sm,
    minHeight: 44,
  },
  removeRowText: { color: colors.danger, fontSize: typeScale.small, fontWeight: "700" },
});
