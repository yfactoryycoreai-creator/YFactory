import { Capacitor } from "@capacitor/core";

/**
 * Safe wrapper around Capacitor.isNativePlatform(). Always returns false in
 * regular browsers (Cloudflare Pages / Render) and never throws.
 */
export function isNativePlatform(): boolean {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}
