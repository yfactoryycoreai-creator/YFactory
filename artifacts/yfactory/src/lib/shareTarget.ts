export const SHARE_TARGET_CACHE_NAME = "yfactory-share-target-v1";
const SHARE_TARGET_META_PATH = "/__yfactory_shared__/meta.json";

export type SharedTargetPayload = {
  title: string;
  text: string;
  url: string;
  files: File[];
};

type StoredShareMeta = {
  title?: string;
  text?: string;
  url?: string;
  files?: Array<{
    cachePath: string;
    name: string;
    type: string;
    size?: number;
  }>;
  receivedAt?: number;
};

export function hasShareTargetQueryParam(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return new URLSearchParams(window.location.search).get("share_target") === "1";
  } catch {
    return false;
  }
}

function clearShareTargetQueryParam(): void {
  if (typeof window === "undefined") return;
  try {
    const url = new URL(window.location.href);
    if (!url.searchParams.has("share_target")) return;
    url.searchParams.delete("share_target");
    const next = `${url.pathname}${url.search}${url.hash}`;
    window.history.replaceState(window.history.state, "", next || "/");
  } catch {
    // ignore
  }
}

export async function consumeSharedTargetPayload(): Promise<SharedTargetPayload | null> {
  if (typeof window === "undefined" || !("caches" in window)) {
    clearShareTargetQueryParam();
    return null;
  }

  try {
    const hasCache = await window.caches.has(SHARE_TARGET_CACHE_NAME);
    if (!hasCache) {
      clearShareTargetQueryParam();
      return null;
    }

    const cache = await window.caches.open(SHARE_TARGET_CACHE_NAME);
    const metaResp = await cache.match(SHARE_TARGET_META_PATH);
    if (!metaResp) {
      await window.caches.delete(SHARE_TARGET_CACHE_NAME);
      clearShareTargetQueryParam();
      return null;
    }

    const meta = (await metaResp.json()) as StoredShareMeta;
    const files: File[] = [];
    for (const item of meta.files ?? []) {
      const fileResp = await cache.match(item.cachePath);
      if (!fileResp) continue;
      const blob = await fileResp.blob();
      const file = new File([blob], item.name || "shared-image.png", {
        type: item.type || blob.type || "application/octet-stream",
        lastModified: Date.now(),
      });
      files.push(file);
    }

    await window.caches.delete(SHARE_TARGET_CACHE_NAME);
    clearShareTargetQueryParam();

    const title = typeof meta.title === "string" ? meta.title.trim() : "";
    const text = typeof meta.text === "string" ? meta.text.trim() : "";
    const url = typeof meta.url === "string" ? meta.url.trim() : "";

    if (files.length === 0 && !title && !text && !url) {
      return null;
    }
    return { title, text, url, files };
  } catch {
    clearShareTargetQueryParam();
    return null;
  }
}
