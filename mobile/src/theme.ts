import { Platform } from "react-native";

/**
 * Ticket design tokens — Apple Journal-inspired minimal aesthetic.
 *
 * Clean warm white surfaces, soft shadows, generous spacing.
 * No notebook lines, no dashed borders, no typewriter fonts.
 */
export const palette = {
  white: "#FFFFFF",
  warmWhite: "#FAFAF8",
  offWhite: "#F5F5F3",
  gray50: "#F9F9F7",
  gray100: "#F0EFEC",
  gray200: "#E5E4E0",
  gray300: "#D1D0CC",
  gray400: "#A8A7A0",
  gray500: "#7A7972",
  gray600: "#5C5B55",
  gray700: "#3D3C37",
  gray800: "#2C2B27",
  gray900: "#1A1916",
  // Soft terracotta — muted, warm, used sparingly (Journal-style restraint)
  rust: "#BC6B4F",
  rustLight: "#CE8A70",
  rustDeep: "#99543C",
  navy: "#3D5A80",
  navyLight: "#5E7BA3",
  gold: "#C99B3F",
  goldDeep: "#A87E24",
  ok: "#3E7A55",
  okLight: "#5A9E6F",
  danger: "#BC6B4F",
} as const;

export const colors = {
  bg: palette.warmWhite,
  bgDeep: palette.offWhite,
  surface: palette.white,
  surfaceAlt: palette.gray50,
  surfaceGlass: "rgba(255, 255, 255, 0.92)",
  surfaceGlow: "rgba(0, 0, 0, 0.02)",
  border: palette.gray200,
  hairline: palette.gray200,
  text: palette.gray900,
  textSoft: palette.gray600,
  muted: palette.gray400,
  accent: palette.rust,
  accentAlt: palette.navy,
  accentDeep: palette.rustDeep,
  accentSoft: "rgba(188, 107, 79, 0.10)",
  gold: palette.gold,
  goldDeep: palette.goldDeep,
  ok: palette.ok,
  danger: palette.danger,
  onAccent: palette.white,
  borderSubtle: "rgba(0, 0, 0, 0.08)",
  accentBorder: "rgba(188, 107, 79, 0.22)",
  // "Inactive client" marker — muted gray, not a second accent color.
  inactive: palette.gray500,
  inactiveSoft: "rgba(0, 0, 0, 0.05)",
  okSoft: "rgba(62, 122, 85, 0.10)",
  okBorder: "rgba(62, 122, 85, 0.3)",
  overlay: "rgba(0, 0, 0, 0.4)",
  shadow: palette.gray900,
  // Aliases for backward compatibility
  paper: palette.warmWhite,
  sheet: palette.white,
  tab: palette.gray100,
  rust: palette.rust,
  rustDeep: palette.rustDeep,
  navy: palette.navy,
  navyDeep: palette.navy,
} as const;

export const gradients = {
  screen: [palette.warmWhite, palette.offWhite] as const,
  primary: ["#BC6B4F", "#99543C"] as const,
  primaryDeep: ["#99543C", "#7E4530"] as const,
  surface: ["#FFFFFF", "#FAFAF8"] as const,
  avatar: ["#3D3C37", "#2C2B27"] as const,
  bar: ["#BC6B4F", "#99543C"] as const,
} as const;

export const shadows = {
  card: {
    shadowColor: colors.shadow,
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.04,
    shadowRadius: 8,
    elevation: 1,
  },
  button: {
    shadowColor: colors.shadow,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 8,
    elevation: 2,
  },
  floating: {
    shadowColor: colors.shadow,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 12,
    elevation: 3,
  },
} as const;

export const spacing = {
  xs: 4,
  sm: 8,
  md: 16,
  lg: 24,
  xl: 32,
  xxl: 48,
} as const;

export const radius = {
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  pill: 999,
} as const;

export const type = {
  title: 26,
  heading: 20,
  subheading: 16,
  body: 15,
  small: 13,
  tiny: 11,
} as const;

/**
 * Font families — all system sans-serif. No decorative or typewriter faces.
 */
export const fonts = {
  sans: Platform.select({ ios: "System", android: "sans-serif", default: "sans-serif" }),
  sansMedium: Platform.select({
    ios: "System",
    android: "sans-serif-medium",
    default: "sans-serif",
  }),
  // Legacy aliases — now identical to sans (kept so existing references don't break)
  typewriter: Platform.select({ ios: "System", android: "sans-serif", default: "sans-serif" }),
  mono: Platform.select({ ios: "Courier New", android: "monospace", default: "monospace" }),
} as const;

// The handwriting face for illustrated empty states is deliberately not a token
// here: it may fail to load, so callers resolve it at render time through
// `caveatFontFamily()` in src/lib/fontGate.ts (which falls back to `sans`).
