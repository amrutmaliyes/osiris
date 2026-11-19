// The institution's logo, picked in Settings → Profile and shown in the app bar. Kept only on
// this device (no upload), so it works fully offline. Mobile copies the file into app storage;
// desktop keeps a downscaled data URL in the app-private store.
import { invoke } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";
import * as SecureStore from "@/platform/secureStore";

const KEY = "institution_logo";
const MAX_SIDE = 256;

/** The saved logo as an image URL, or null if none has been picked. */
export const getInstitutionLogo = () => SecureStore.getItemAsync(KEY);

/** Deletes the saved logo, if any. */
export const removeInstitutionLogo = () => SecureStore.deleteItemAsync(KEY);

/** The new logo's URL; null if cancelled. */
export const pickInstitutionLogo = async (): Promise<string | null> => {
  const picked = await open({ multiple: false, filters: [{ name: "Image", extensions: ["png", "jpg", "jpeg", "webp"] }] });
  if (typeof picked !== "string") return null;
  const ext = picked.split(".").pop()?.toLowerCase();
  const mime = ext === "png" ? "image/png" : ext === "webp" ? "image/webp" : "image/jpeg";
  const img = new Image();
  img.src = `data:${mime};base64,${await invoke<string>("read_as_base64", { source: picked })}`;
  await img.decode();
  // Center 1:1 crop (mobile: allowsEditing, aspect [1, 1]), downscaled so the store stays small;
  // PNG keeps transparent logos transparent.
  // ponytail: fixed center crop; mobile lets the user drag the crop box. Add a crop step in
  // Settings (pass sx/sy in) if off-center logos get cut badly.
  const side = Math.min(img.width, img.height);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = Math.min(side, MAX_SIDE);
  canvas.getContext("2d")!.drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, canvas.width, canvas.height);
  const url = canvas.toDataURL("image/png");
  await SecureStore.setItemAsync(KEY, url);
  return url;
};
