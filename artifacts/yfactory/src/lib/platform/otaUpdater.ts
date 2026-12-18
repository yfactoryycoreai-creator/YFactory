import { registerPlugin } from '@capacitor/core';

export interface ActiveOtaInfo {
  isOtaActive: boolean;
  activeBuild: number;
  activeCommitSha: string;
  pendingBuild: number;
  apkVersionCode: number;
  otaStorageBytes: number;
}

export interface OtaUpdaterPlugin {
  applyUpdate(options: {
    url: string;
    buildNumber: number;
    commitSha?: string;
  }): Promise<{ applied: boolean; buildNumber: number; commitSha: string }>;
  notifyAppReady(): Promise<{ ok: boolean; activeBuild: number; isOtaActive: boolean }>;
  getActiveOtaInfo(): Promise<ActiveOtaInfo>;
  resetToBundled(): Promise<{ ok: boolean }>;
}

/** Proxy to the local Android plugin; rejects as "not implemented" on web. */
export const OtaUpdater = registerPlugin<OtaUpdaterPlugin>('OtaUpdater');
