import { registerPlugin, type PluginListenerHandle } from "@capacitor/core";

export interface NativeMotionPlugin {
  setBackInterceptionEnabled(options: { enabled: boolean }): Promise<void>;
  addListener(
    eventName: "backStarted" | "backCommitted" | "backCancelled",
    listener: () => void,
  ): Promise<PluginListenerHandle>;
}

/** Proxy to the local Android plugin; rejects as "not implemented" on web. */
export const NativeMotion = registerPlugin<NativeMotionPlugin>("NativeMotion");
