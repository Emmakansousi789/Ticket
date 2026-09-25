import React, { useEffect, useRef, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { Feather } from "@expo/vector-icons";
import { colors, fonts, gradients, radius, shadows, spacing, type as typeScale } from "../theme";

export type ChatMessage = {
  id: string;
  role: "user" | "ai";
  text: string;
};

/**
 * The Log tab's running journal. User input displayed cleanly; AI replies
 * shown with a subtle left accent.
 */
export function ChatList({ messages }: { messages: ChatMessage[] }) {
  const scroll = useRef<ScrollView>(null);
  return (
    <ScrollView
      ref={scroll}
      style={styles.list}
      contentContainerStyle={styles.listContent}
      onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: true })}
    >
      {messages.map((m) =>
        m.role === "user" ? (
          <View key={m.id} style={styles.userWrap}>
            <Text style={styles.userText}>{m.text}</Text>
          </View>
        ) : (
          <View key={m.id} style={styles.aiWrap}>
            <View style={styles.aiAccent} />
            <Text style={styles.aiText}>{m.text}</Text>
          </View>
        ),
      )}
    </ScrollView>
  );
}

export function QueryBar({
  onSubmit,
  loading,
  placeholder = "Ask about your training…",
}: {
  onSubmit: (text: string) => void;
  loading?: boolean;
  placeholder?: string;
}) {
  const [text, setText] = useState("");
  const submit = () => {
    const trimmed = text.trim();
    if (!trimmed) return;
    onSubmit(trimmed);
    setText("");
  };

  return (
    <View style={styles.query}>
      <Feather name="search" size={18} color={colors.muted} style={styles.queryIcon} />
      <TextInput
        style={styles.queryInput}
        value={text}
        onChangeText={setText}
        placeholder={placeholder}
        placeholderTextColor={colors.muted}
        onSubmitEditing={submit}
        returnKeyType="search"
        editable={!loading}
      />
      <Pressable
        style={({ pressed }) => [
          styles.askBtn,
          (!text.trim() || loading) && styles.sendDisabled,
          pressed && { opacity: 0.8 },
        ]}
        onPress={submit}
        disabled={!text.trim() || loading}
        accessibilityLabel="Ask"
      >
        <LinearGradient
          colors={gradients.primary}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={StyleSheet.absoluteFill}
        />
        <Text style={styles.askBtnText}>Ask</Text>
        <Feather name="arrow-up" size={16} color={colors.onAccent} />
      </Pressable>
    </View>
  );
}

export function InputBar({
  onSend,
  onMic,
  onPhoto,
  recording,
  disabled,
  draft,
  placeholder = "Log anything…",
  autoFocusSignal,
}: {
  onSend: (text: string) => void;
  onMic: () => void;
  onPhoto: (clarifyingText: string) => void;
  recording: boolean;
  disabled?: boolean;
  /** External prefill (e.g. a repeat chip) — applied when it changes. */
  draft?: string;
  /** Input hint; the Log screen prefills it with the last-used set. */
  placeholder?: string;
  /** Increment to refocus the input (e.g. after a set is logged). */
  autoFocusSignal?: number;
}) {
  const [text, setText] = useState("");
  const inputRef = useRef<TextInput>(null);

  // Apply an externally supplied draft (repeat-chip prefill) once.
  useEffect(() => {
    if (draft) setText(draft);
  }, [draft]);

  // Auto-focus the next input so logging the next set needs no extra tap.
  useEffect(() => {
    if (autoFocusSignal) inputRef.current?.focus();
  }, [autoFocusSignal]);

  const submit = () => {
    const trimmed = text.trim();
    if (!trimmed) return;
    onSend(trimmed);
    setText("");
  };

  return (
    <View style={styles.bar}>
      <Pressable
        style={({ pressed }) => [
          styles.iconBtn,
          recording && styles.iconBtnRecording,
          pressed && { opacity: 0.7 },
        ]}
        onPress={onMic}
        disabled={disabled && !recording}
        accessibilityLabel={recording ? "Stop recording" : "Record voice"}
      >
        <Feather
          name={recording ? "square" : "mic"}
          size={17}
          color={recording ? colors.text : colors.muted}
        />
      </Pressable>
      <Pressable
        style={({ pressed }) => [styles.iconBtn, pressed && { opacity: 0.7 }]}
        onPress={() => {
          onPhoto(text.trim());
          setText("");
        }}
        disabled={disabled}
        accessibilityLabel="Attach photo"
      >
        <Feather name="image" size={17} color={colors.muted} />
      </Pressable>
      <TextInput
        ref={inputRef}
        style={styles.input}
        value={text}
        onChangeText={setText}
        placeholder={placeholder}
        placeholderTextColor={colors.muted}
        multiline
        onSubmitEditing={submit}
        returnKeyType="send"
        editable={!disabled}
      />
      <Pressable
        style={({ pressed }) => [
          styles.sendWrap,
          (!text.trim() || disabled) && styles.sendDisabled,
          pressed && { opacity: 0.8 },
        ]}
        onPress={submit}
        disabled={!text.trim() || disabled}
        accessibilityLabel="Send"
      >
        <LinearGradient
          colors={gradients.primary}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={StyleSheet.absoluteFill}
        />
        <Feather name="arrow-up" size={18} color={colors.onAccent} style={styles.sendIcon} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  list: { flex: 1 },
  listContent: { paddingVertical: spacing.sm, gap: spacing.sm },
  // User message
  userWrap: {
    alignSelf: "flex-end",
    maxWidth: "85%",
    backgroundColor: colors.accentSoft,
    borderRadius: radius.lg,
    borderBottomRightRadius: radius.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  userText: {
    color: colors.text,
    fontSize: typeScale.body,
    lineHeight: 22,
  },
  // AI response
  aiWrap: {
    flexDirection: "row",
    alignSelf: "flex-start",
    maxWidth: "90%",
    backgroundColor: colors.surfaceAlt,
    borderRadius: radius.lg,
    borderBottomLeftRadius: radius.sm,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.sm,
    overflow: "hidden",
  },
  aiAccent: {
    display: "none",
  },
  aiText: {
    flex: 1,
    color: colors.text,
    fontSize: typeScale.body,
    lineHeight: 22,
  },
  // Input bar
  bar: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: spacing.sm,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.sm,
    marginTop: spacing.sm,
    ...shadows.floating,
  },
  iconBtn: {
    width: 38,
    height: 38,
    borderRadius: radius.md,
    alignItems: "center",
    justifyContent: "center",
  },
  iconBtnRecording: {
    backgroundColor: colors.accentSoft,
  },
  input: {
    flex: 1,
    minHeight: 40,
    maxHeight: 110,
    color: colors.text,
    paddingHorizontal: spacing.sm,
    paddingVertical: 8,
    fontSize: typeScale.body,
  },
  sendWrap: {
    width: 40,
    height: 40,
    borderRadius: radius.md,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
    ...shadows.floating,
  },
  sendDisabled: { opacity: 0.4 },
  sendIcon: { marginRight: 1 },
  // Query bar
  query: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radius.lg,
    padding: spacing.sm,
    ...shadows.floating,
  },
  queryIcon: { marginLeft: spacing.xs },
  queryInput: {
    flex: 1,
    minHeight: 40,
    color: colors.text,
    paddingHorizontal: spacing.xs,
    fontSize: typeScale.body,
  },
  askBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs + 2,
    height: 42,
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
    overflow: "hidden",
    ...shadows.floating,
  },
  askBtnText: { color: colors.onAccent, fontSize: typeScale.body, fontWeight: "600" },
});
