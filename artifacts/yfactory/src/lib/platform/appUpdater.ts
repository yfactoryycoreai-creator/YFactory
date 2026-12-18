import { useCallback, useEffect, useState } from 'react';
import { Capacitor, CapacitorHttp } from '@capacitor/core';
import { OtaUpdater, type ActiveOtaInfo } from '@/lib/platform/otaUpdater';

export interface AppReleaseInfo {
  buildNumber: number;
  commitSha: string;
  versionName: string;
  nativeHash: string;
  webBundleUrl: string;
  apkUrl: string;
  publishedAt: string;
}

const DEFAULT_VERSION_JSON_URL =
  'https://github.com/yfactoryycoreai-creator/YFactory/releases/download/android-latest/version.json';
const DEFAULT_APK_URL =
  'https://github.com/yfactoryycoreai-creator/YFactory/releases/download/android-latest/YFactory-latest.apk';
const DISMISS_STORAGE_KEY = 'yfactory.updater.dismissedKey';
const REQUEST_TIMEOUT_MS = 5000;

export function getInstalledBuildNumber(): number {
  const raw = String(import.meta.env.VITE_APP_BUILD_NUMBER ?? '').trim();
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

export function getInstalledCommitSha(): string {
  return String(import.meta.env.VITE_APP_COMMIT_SHA ?? '').trim().slice(0, 7);
}

export function getInstalledNativeHash(): string {
  return String(import.meta.env.VITE_APP_NATIVE_HASH ?? '').trim();
}

export function getInstalledVersionLabel(activeOta?: ActiveOtaInfo | null): string {
  const build =
    activeOta?.isOtaActive && activeOta.activeBuild > 0
      ? activeOta.activeBuild
      : getInstalledBuildNumber();
  const sha =
    activeOta?.isOtaActive && activeOta.activeCommitSha
      ? activeOta.activeCommitSha.slice(0, 7)
      : getInstalledCommitSha();
  const sourceTag = isNativeAndroid()
    ? activeOta?.isOtaActive
      ? ' · OTA'
      : ' · APK'
    : '';
  if (build > 0 && sha) return `Build #${build} · ${sha}${sourceTag}`;
  if (build > 0) return `Build #${build}${sourceTag}`;
  if (sha) return `Commit ${sha}${sourceTag}`;
  return `Dev build${sourceTag}`;
}

export function isNativeAndroid(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
}

export function isGithubUpdaterEnabled(): boolean {
  return (
    isNativeAndroid() &&
    String(import.meta.env.VITE_ENABLE_GITHUB_UPDATER ?? '').trim() === 'true'
  );
}

export async function notifyOtaAppReady(): Promise<void> {
  if (!isNativeAndroid()) return;
  try {
    await OtaUpdater.notifyAppReady();
  } catch {
    // Non-fatal: plugin may not be registered on non-native environments.
  }
}

export async function fetchActiveOtaInfo(): Promise<ActiveOtaInfo | null> {
  if (!isNativeAndroid()) return null;
  try {
    return await OtaUpdater.getActiveOtaInfo();
  } catch {
    return null;
  }
}

export function isOtaCompatibleRelease(latest: AppReleaseInfo): boolean {
  if (!isNativeAndroid()) return false;
  if (!latest.webBundleUrl || !latest.webBundleUrl.startsWith('https://')) {
    return false;
  }
  const currentNativeHash = getInstalledNativeHash();
  return Boolean(
    currentNativeHash && latest.nativeHash && latest.nativeHash === currentNativeHash,
  );
}

export function formatOtaBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function getReleaseKey(info: AppReleaseInfo): string {
  return `${info.buildNumber}:${info.commitSha}`;
}

function readDismissedKey(): string {
  try {
    return window.localStorage.getItem(DISMISS_STORAGE_KEY) ?? '';
  } catch {
    return '';
  }
}

function writeDismissedKey(key: string): void {
  try {
    window.localStorage.setItem(DISMISS_STORAGE_KEY, key);
  } catch {
    // Ignore storage failures.
  }
}

function isNewerRelease(latest: AppReleaseInfo, activeOta?: ActiveOtaInfo | null): boolean {
  const currentBuild =
    activeOta?.isOtaActive && activeOta.activeBuild > 0
      ? activeOta.activeBuild
      : getInstalledBuildNumber();
  const currentSha =
    activeOta?.isOtaActive && activeOta.activeCommitSha
      ? activeOta.activeCommitSha.slice(0, 7)
      : getInstalledCommitSha();

  if (currentBuild > 0 && latest.buildNumber > 0) {
    if (latest.buildNumber !== currentBuild) {
      return latest.buildNumber > currentBuild;
    }
    if (currentSha && latest.commitSha) {
      return latest.commitSha.slice(0, 7) !== currentSha;
    }
    return false;
  }

  if (currentSha && latest.commitSha) {
    return latest.commitSha.slice(0, 7) !== currentSha;
  }

  return latest.buildNumber > 0;
}

function normalizeReleaseInfo(raw: unknown): AppReleaseInfo | null {
  if (!raw || typeof raw !== 'object') return null;
  const data = raw as Record<string, unknown>;
  const buildNumber = Number(data.buildNumber ?? 0);
  const commitSha = String(data.commitSha ?? '').trim().slice(0, 7);
  const versionName = String(
    data.versionName ?? (buildNumber > 0 ? `1.0.${buildNumber}` : ''),
  ).trim();
  const nativeHash = String(data.nativeHash ?? '').trim();
  const webBundleUrl = String(data.webBundleUrl ?? '').trim();
  const apkUrl = String(data.apkUrl ?? DEFAULT_APK_URL).trim() || DEFAULT_APK_URL;
  const publishedAt = String(data.publishedAt ?? '').trim();
  if (!Number.isFinite(buildNumber) || (buildNumber <= 0 && !commitSha)) {
    return null;
  }
  return {
    buildNumber: Number.isFinite(buildNumber) ? Math.max(0, Math.floor(buildNumber)) : 0,
    commitSha,
    versionName,
    nativeHash,
    webBundleUrl,
    apkUrl,
    publishedAt,
  };
}

export async function fetchLatestAndroidRelease(): Promise<AppReleaseInfo | null> {
  if (!isGithubUpdaterEnabled()) return null;
  try {
    const response = await CapacitorHttp.get({
      url: DEFAULT_VERSION_JSON_URL,
      connectTimeout: REQUEST_TIMEOUT_MS,
      readTimeout: REQUEST_TIMEOUT_MS,
      headers: {
        Accept: 'application/json',
        'Cache-Control': 'no-cache',
      },
    });
    if (response.status < 200 || response.status >= 300) return null;
    const payload =
      typeof response.data === 'string' ? JSON.parse(response.data) : response.data;
    return normalizeReleaseInfo(payload);
  } catch {
    // Silent fail when offline or release metadata is unavailable.
    return null;
  }
}

export async function openApkDownloadUrl(url?: string): Promise<void> {
  const target = (url || DEFAULT_APK_URL).trim();
  if (!target.startsWith('https://')) return;
  try {
    const { Browser } = await import('@capacitor/browser');
    await Browser.open({ url: target });
  } catch {
    window.open(target, '_blank', 'noopener,noreferrer');
  }
}

export interface AppUpdaterState {
  isUpdaterEnabled: boolean;
  isChecking: boolean;
  isApplyingOta: boolean;
  otaError: string;
  updateAvailable: boolean;
  isOtaUpdate: boolean;
  latestInfo: AppReleaseInfo | null;
  installedBuildNumber: number;
  installedCommitSha: string;
  installedVersionLabel: string;
  isOtaActive: boolean;
  otaStorageBytes: number;
  lastCheckedAt: number | null;
  checkForUpdates: (options?: { ignoreDismissed?: boolean }) => Promise<AppReleaseInfo | null>;
  applyOtaUpdate: (target?: AppReleaseInfo | null) => Promise<boolean>;
  resetToBundled: () => Promise<void>;
  dismissUpdate: () => void;
  openUpdateUrl: () => void;
}

export function useAppUpdater(autoCheck = false): AppUpdaterState {
  const isUpdaterEnabled = isGithubUpdaterEnabled();
  const [isChecking, setIsChecking] = useState(false);
  const [isApplyingOta, setIsApplyingOta] = useState(false);
  const [otaError, setOtaError] = useState('');
  const [latestInfo, setLatestInfo] = useState<AppReleaseInfo | null>(null);
  const [updateAvailable, setUpdateAvailable] = useState(false);
  const [lastCheckedAt, setLastCheckedAt] = useState<number | null>(null);
  const [activeOta, setActiveOta] = useState<ActiveOtaInfo | null>(null);

  const refreshActiveOta = useCallback(async (): Promise<ActiveOtaInfo | null> => {
    const info = await fetchActiveOtaInfo();
    setActiveOta(info);
    return info;
  }, []);

  useEffect(() => {
    if (!isNativeAndroid()) return;
    void refreshActiveOta();
  }, [refreshActiveOta]);

  const applyOtaUpdate = useCallback(
    async (target?: AppReleaseInfo | null): Promise<boolean> => {
      const release = target ?? latestInfo;
      if (!release || !isOtaCompatibleRelease(release)) return false;
      setIsApplyingOta(true);
      setOtaError('');
      try {
        await OtaUpdater.applyUpdate({
          url: release.webBundleUrl,
          buildNumber: release.buildNumber,
          commitSha: release.commitSha,
        });
        return true;
      } catch (err) {
        const message = err instanceof Error ? err.message : 'OTA update failed';
        setOtaError(message);
        return false;
      } finally {
        setIsApplyingOta(false);
      }
    },
    [latestInfo],
  );

  const checkForUpdates = useCallback(
    async (options?: { ignoreDismissed?: boolean }): Promise<AppReleaseInfo | null> => {
      if (!isUpdaterEnabled) return null;
      setIsChecking(true);
      setOtaError('');
      try {
        const [otaSnapshot, info] = await Promise.all([
          refreshActiveOta(),
          fetchLatestAndroidRelease(),
        ]);
        setLastCheckedAt(Date.now());
        if (!info) {
          setLatestInfo(null);
          setUpdateAvailable(false);
          return null;
        }
        setLatestInfo(info);
        const newer = isNewerRelease(info, otaSnapshot);
        const dismissed =
          !options?.ignoreDismissed && readDismissedKey() === getReleaseKey(info);
        setUpdateAvailable(newer && !dismissed);
        return info;
      } finally {
        setIsChecking(false);
      }
    },
    [isUpdaterEnabled, refreshActiveOta],
  );

  const resetToBundled = useCallback(async () => {
    if (!isNativeAndroid()) return;
    setOtaError('');
    try {
      await OtaUpdater.resetToBundled();
    } catch (err) {
      setOtaError(err instanceof Error ? err.message : 'Reset failed');
    }
  }, []);

  const dismissUpdate = useCallback(() => {
    if (latestInfo) {
      writeDismissedKey(getReleaseKey(latestInfo));
    }
    setUpdateAvailable(false);
  }, [latestInfo]);

  const isOtaUpdate = Boolean(latestInfo && isOtaCompatibleRelease(latestInfo));

  const openUpdateUrl = useCallback(() => {
    if (latestInfo && isOtaCompatibleRelease(latestInfo)) {
      void applyOtaUpdate(latestInfo);
      return;
    }
    void openApkDownloadUrl(latestInfo?.apkUrl);
  }, [applyOtaUpdate, latestInfo]);

  useEffect(() => {
    if (!autoCheck || !isUpdaterEnabled) return;
    const timer = window.setTimeout(() => {
      void checkForUpdates();
    }, 2000);
    return () => window.clearTimeout(timer);
  }, [autoCheck, isUpdaterEnabled, checkForUpdates]);

  const installedBuildNumber =
    activeOta?.isOtaActive && activeOta.activeBuild > 0
      ? activeOta.activeBuild
      : getInstalledBuildNumber();
  const installedCommitSha =
    activeOta?.isOtaActive && activeOta.activeCommitSha
      ? activeOta.activeCommitSha.slice(0, 7)
      : getInstalledCommitSha();

  return {
    isUpdaterEnabled,
    isChecking,
    isApplyingOta,
    otaError,
    updateAvailable,
    isOtaUpdate,
    latestInfo,
    installedBuildNumber,
    installedCommitSha,
    installedVersionLabel: getInstalledVersionLabel(activeOta),
    isOtaActive: Boolean(activeOta?.isOtaActive),
    otaStorageBytes: activeOta?.otaStorageBytes ?? 0,
    lastCheckedAt,
    checkForUpdates,
    applyOtaUpdate,
    resetToBundled,
    dismissUpdate,
    openUpdateUrl,
  };
}
