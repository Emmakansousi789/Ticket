import { Share } from "react-native";
import * as FileSystem from "expo-file-system";
import { api } from "../api/client";
import { isoDayKey } from "./dates";

/**
 * Download a complete JSON copy of the signed-in user's data (logs, PRs,
 * goals, macros, workouts, wearable connections) and open the system share
 * sheet so they can save or send it. Returns the local file URI.
 */
export async function exportAndShareData(): Promise<string> {
  const data = await api<unknown>("/account/export");
  const date = isoDayKey(new Date());
  const filename = `ticket-export-${date}.json`;
  const uri = `${FileSystem.documentDirectory}${filename}`;
  await FileSystem.writeAsStringAsync(uri, JSON.stringify(data, null, 2));
  try {
    await Share.share({
      title: "Ticket data export",
      message: "Your Ticket data export",
      url: uri,
    });
  } catch {
    // Sharing is best-effort; the file is still written to the document dir.
  }
  return uri;
}
