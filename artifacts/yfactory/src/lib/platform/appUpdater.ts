import { useCallback, useEffect, useState } from 'react';
import { Capacitor, CapacitorHttp } from '@capacitor/core';

export interface AppReleaseInfo {
  buildNumber: number;
  commitSha: string;
  versionName: string;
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

export function getInstalledVersionLabel(): string {
  const build = getInstalledBuildNumber();
  const sha = getInstalledCommitSha();
  if (build > 0 && sha) return `Build #${build} · ${sha}`;
  if (build > 0) return `Build #${build}`;
  if (sha) return `Commit ${sha}`;
  return 'Dev build';
}

export function isGithubUpdaterEnabled(): boolean {
  return (
    Capacitor.isNativePlatform() &&
    Capacitor.getPlatform() === 'android' &&
    String(import.meta.env.VITE_ENABLE_GITHUB_UPDATER ?? '').trim() === 'true'
  );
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

function isNewerRelease(latest: AppReleaseInfo): boolean {
  const currentBuild = getInstalledBuildNumber();
  const currentSha = getInstalledCommitSha();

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
  const versionName = String(data.versionName ?? (buildNumber > 0 ? `1.0.${buildNumber}` : '')).trim();
  const apkUrl = String(data.apkUrl ?? DEFAULT_APK_URL).trim() || DEFAULT_APK_URL;
  const publishedAt = String(data.publishedAt ?? '').trim();
  if (!Number.isFinite(buildNumber) || (buildNumber <= 0 && !commitSha)) {
    return null;
  }
  return {
    buildNumber: Number.isFinite(buildNumber) ? Math.max(0, Math.floor(buildNumber)) : 0,
    commitSha,
    versionName,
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
  updateAvailable: boolean;
  latestInfo: AppReleaseInfo | null;
  installedBuildNumber: number;
  installedCommitSha: string;
  installedVersionLabel: string;
  lastCheckedAt: number | null;
  checkForUpdates: (options?: { ignoreDismissed?: boolean }) => Promise<AppReleaseInfo | null>;
  dismissUpdate: () => void;
  openUpdateUrl: () => void;
}

export function useAppUpdater(autoCheck = false): AppUpdaterState {
  const isUpdaterEnabled = isGithubUpdaterEnabled();
  const [isChecking, setIsChecking] = useState(false);
  const [latestInfo, setLatestInfo] = useState<AppReleaseInfo | null>(null);
  const [updateAvailable, setUpdateAvailable] = useState(false);
  const [lastCheckedAt, setLastCheckedAt] = useState<number | null>(null);

  const checkForUpdates = useCallback(
    async (options?: { ignoreDismissed?: boolean }): Promise<AppReleaseInfo | null> => {
      if (!isUpdaterEnabled) return null;
      setIsChecking(true);
      try {
        const info = await fetchLatestAndroidRelease();
        setLastCheckedAt(Date.now());
        if (!info) {
          setLatestInfo(null);
          setUpdateAvailable(false);
          return null;
        }
        setLatestInfo(info);
        const newer = isNewerRelease(info);
        const dismissed = !options?.ignoreDismissed && readDismissedKey() === getReleaseKey(info);
        setUpdateAvailable(newer && !dismissed);
        return info;
      } finally {
        setIsChecking(false);
      }
    },
    [isUpdaterEnabled],
  );

  const dismissUpdate = useCallback(() => {
    if (latestInfo) {
      writeDismissedKey(getReleaseKey(latestInfo));
    }
    setUpdateAvailable(false);
  }, [latestInfo]);

  const openUpdateUrl = useCallback(() => {
    void openApkDownloadUrl(latestInfo?.apkUrl);
  }, [latestInfo?.apkUrl]);

  useEffect(() => {
    if (!autoCheck || !isUpdaterEnabled) return;
    const timer = window.setTimeout(() => {
      void checkForUpdates();
    }, 2000);
    return () => window.clearTimeout(timer);
  }, [autoCheck, isUpdaterEnabled, checkForUpdates]);

  return {
    isUpdaterEnabled,
    isChecking,
    updateAvailable,
    latestInfo,
    installedBuildNumber: getInstalledBuildNumber(),
    installedCommitSha: getInstalledCommitSha(),
    installedVersionLabel: getInstalledVersionLabel(),
    lastCheckedAt,
    checkForUpdates,
    dismissUpdate,
    openUpdateUrl,
  };
}
