import {
  collection,
  deleteDoc,
  doc,
  documentId,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  startAfter,
  updateDoc,
  writeBatch,
  type DocumentData,
  type Unsubscribe,
} from "firebase/firestore";
import { firestore } from "@/lib/firebase";
import { requireSignedInUid } from "@/lib/e2eeBrowserVault";
import {
  BrowserImageEngineError,
  buildZipBlob,
  compressImageDataUrl,
  generateImageDirectBrowser,
  generateSceneTextBrowser,
  planStoryScenePromptsBrowser,
  uploadImageToCloudinaryDirect,
} from "@/lib/browserImageEngine";

export const MAX_STORY_IMAGES = 100;
export const STORY_PAGE_SIZE = 50;

export type StoryAspectRatio = "16:9" | "9:16" | "1:1";
export type StorySceneTextSource = "glm" | "template" | "edited";
export type StorySceneStartFailureCode =
  | "planning_failed"
  | "missing_key"
  | "rate_limited"
  | "bad_script"
  | "validation_failed"
  | "save_failed"
  | "service_unavailable";

export class StorySceneStartError extends Error {
  constructor(public readonly code: StorySceneStartFailureCode) {
    super(code);
    this.name = "StorySceneStartError";
  }
}

export type StoryVisualBible = {
  characterSheet: string;
  artStyle: string;
  colorPalette: string;
  negativeConstraints: string;
};

export type StoryRecord = {
  id: string;
  storyName: string;
  script: string;
  createdAt: unknown;
  imageCount: number;
  storageBytes: number;
  targetCount: number;
  aspectRatio: StoryAspectRatio;
  characterTraits: string[];
  keepOneProvider: boolean;
  lockedProvider?: string;
  providerSwitchPending: boolean;
  visualBible?: StoryVisualBible;
};

export type StoryImageRecord = {
  id: string;
  url: string;
  imageUrl?: string;
  prompt: string;
  scenePrompt?: string;
  createdAt: unknown;
  sizeBytes: number;
  storagePath: string;
  provider?: string;
  thumbnailUrl?: string;
  publicId?: string;
  folder?: string;
  sequence?: number;
  index?: number;
  status: "pending" | "generating" | "done" | "failed";
  error?: string;
  legacyGrid: boolean;
  batchId?: string;
  batchTotal?: number;
  motionPrompt: string;
  narration: string;
  negativeText: string;
  motionPromptSource?: StorySceneTextSource;
  narrationSource?: StorySceneTextSource;
  suggestedProvider?: string;
  aspectRatio?: StoryAspectRatio;
  cropped?: boolean;
};

export type SceneGenerationResponse = {
  batchId: string;
  sceneCount: number;
  skippedCount: number;
};

export type StoryZipDownloadToken = {
  downloadUrl: string;
  token: string;
  imageCount: number;
};

export type StoryZipProgress = {
  status: "ready" | "zipping" | "done" | "failed";
  completedCount: number;
  imageCount: number;
};

export class StoryLimitReachedError extends Error {
  constructor() {
    super("Story limit reached (100 images). Start a new story.");
    this.name = "StoryLimitReachedError";
  }
}

function requireFirestore() {
  if (!firestore) throw new Error("Firebase Firestore is not configured.");
  return firestore;
}

function userStoriesCollection(uid: string) {
  return collection(requireFirestore(), "users", uid, "stories");
}

function storyDocument(uid: string, storyId: string) {
  return doc(requireFirestore(), "users", uid, "stories", storyId);
}

function storyImagesCollection(uid: string, storyId: string) {
  return collection(requireFirestore(), "users", uid, "stories", storyId, "images");
}

function normalizeStory(id: string, data: DocumentData): StoryRecord {
  const aspectRatio =
    data.aspectRatio === "16:9" || data.aspectRatio === "9:16"
      ? data.aspectRatio
      : "1:1";
  return {
    id,
    storyName: typeof data.storyName === "string" ? data.storyName : "",
    script: typeof data.script === "string" ? data.script : "",
    createdAt: data.createdAt ?? null,
    imageCount:
      typeof data.imageCount === "number"
        ? Math.min(MAX_STORY_IMAGES, Math.max(0, data.imageCount))
        : 0,
    storageBytes:
      typeof data.storageBytes === "number" ? Math.max(0, data.storageBytes) : 0,
    targetCount:
      Number.isInteger(data.targetCount) &&
      data.targetCount >= 1 &&
      data.targetCount <= MAX_STORY_IMAGES
        ? data.targetCount
        : 10,
    aspectRatio,
    characterTraits: Array.isArray(data.characterTraits)
      ? data.characterTraits
          .filter((trait: unknown): trait is string => typeof trait === "string")
          .slice(0, 3)
      : [],
    keepOneProvider: data.keepOneProvider === true,
    ...(typeof data.lockedProvider === "string"
      ? { lockedProvider: data.lockedProvider }
      : {}),
    providerSwitchPending: data.providerSwitchPending === true,
    ...(data.visualBible && typeof data.visualBible === "object"
      ? {
          visualBible: {
            characterSheet:
              typeof (data.visualBible as Record<string, unknown>).characterSheet === "string"
                ? ((data.visualBible as Record<string, unknown>).characterSheet as string)
                : "",
            artStyle:
              typeof (data.visualBible as Record<string, unknown>).artStyle === "string"
                ? ((data.visualBible as Record<string, unknown>).artStyle as string)
                : "",
            colorPalette:
              typeof (data.visualBible as Record<string, unknown>).colorPalette === "string"
                ? ((data.visualBible as Record<string, unknown>).colorPalette as string)
                : "",
            negativeConstraints:
              typeof (data.visualBible as Record<string, unknown>).negativeConstraints === "string"
                ? ((data.visualBible as Record<string, unknown>).negativeConstraints as string)
                : "",
          },
        }
      : {}),
  };
}

function normalizeImage(id: string, data: DocumentData): StoryImageRecord {
  const isLegacyGrid =
    typeof data.status !== "string" &&
    typeof data.scenePrompt !== "string" &&
    typeof data.index !== "number";
  const status: StoryImageRecord["status"] =
    data.status === "pending" ||
    data.status === "generating" ||
    data.status === "done" ||
    data.status === "failed"
      ? data.status
      : "done";
  const imageUrl =
    typeof data.imageUrl === "string"
      ? data.imageUrl
      : typeof data.url === "string"
        ? data.url
        : "";
  const scenePrompt =
    typeof data.scenePrompt === "string"
      ? data.scenePrompt
      : typeof data.prompt === "string"
        ? data.prompt
        : "";
  return {
    id,
    url: imageUrl,
    imageUrl,
    prompt: scenePrompt,
    scenePrompt,
    createdAt: data.createdAt ?? null,
    sizeBytes: typeof data.sizeBytes === "number" ? data.sizeBytes : 0,
    storagePath: typeof data.storagePath === "string" ? data.storagePath : "",
    provider: typeof data.provider === "string" ? data.provider : undefined,
    thumbnailUrl:
      typeof data.thumbnailUrl === "string" ? data.thumbnailUrl : undefined,
    publicId: typeof data.publicId === "string" ? data.publicId : undefined,
    folder: typeof data.folder === "string" ? data.folder : undefined,
    sequence: typeof data.sequence === "number" ? data.sequence : undefined,
    index: typeof data.index === "number" ? data.index : undefined,
    status,
    error: typeof data.error === "string" ? data.error : undefined,
    legacyGrid: isLegacyGrid,
    batchId: typeof data.batchId === "string" ? data.batchId : undefined,
    batchTotal: typeof data.batchTotal === "number" ? data.batchTotal : undefined,
    motionPrompt: typeof data.motionPrompt === "string" ? data.motionPrompt : "",
    narration: typeof data.narration === "string" ? data.narration : "",
    negativeText: typeof data.negativeText === "string" ? data.negativeText : "",
    motionPromptSource:
      data.motionPromptSource === "glm" ||
      data.motionPromptSource === "template" ||
      data.motionPromptSource === "edited"
        ? data.motionPromptSource
        : undefined,
    narrationSource:
      data.narrationSource === "glm" ||
      data.narrationSource === "template" ||
      data.narrationSource === "edited"
        ? data.narrationSource
        : undefined,
    suggestedProvider:
      typeof data.suggestedProvider === "string" ? data.suggestedProvider : undefined,
    aspectRatio:
      data.aspectRatio === "16:9" || data.aspectRatio === "9:16"
        ? data.aspectRatio
        : "1:1",
    cropped: data.cropped === true,
  };
}

export function subscribeToStories(
  uid: string,
  onStories: (stories: StoryRecord[]) => void,
  onHasMore: (hasMore: boolean) => void,
  onError: (error: Error) => void,
): Unsubscribe {
  const storiesQuery = query(
    userStoriesCollection(uid),
    orderBy("createdAt", "desc"),
    orderBy(documentId(), "desc"),
    limit(STORY_PAGE_SIZE + 1),
  );
  return onSnapshot(
    storiesQuery,
    (snapshot) => {
      onStories(
        snapshot.docs
          .slice(0, STORY_PAGE_SIZE)
          .map((item) => normalizeStory(item.id, item.data())),
      );
      onHasMore(snapshot.docs.length > STORY_PAGE_SIZE);
    },
    onError,
  );
}

export async function fetchOlderStories(
  uid: string,
  cursor: StoryRecord,
): Promise<{ stories: StoryRecord[]; hasMore: boolean }> {
  const nextPageQuery = query(
    userStoriesCollection(uid),
    orderBy("createdAt", "desc"),
    orderBy(documentId(), "desc"),
    startAfter(cursor.createdAt, cursor.id),
    limit(STORY_PAGE_SIZE + 1),
  );
  const snapshot = await getDocs(nextPageQuery);
  return {
    stories: snapshot.docs
      .slice(0, STORY_PAGE_SIZE)
      .map((item) => normalizeStory(item.id, item.data())),
    hasMore: snapshot.docs.length > STORY_PAGE_SIZE,
  };
}

export function subscribeToStoryImages(
  uid: string,
  storyId: string,
  onImages: (images: StoryImageRecord[]) => void,
  onError: (error: Error) => void,
): Unsubscribe {
  const imagesCollection = storyImagesCollection(uid, storyId);
  const indexedQuery = query(
    imagesCollection,
    orderBy("index", "asc"),
    limit(MAX_STORY_IMAGES),
  );
  const legacyQuery = query(imagesCollection, limit(MAX_STORY_IMAGES));
  let indexedImages: StoryImageRecord[] = [];
  let legacyImages: StoryImageRecord[] = [];

  const publishImages = () => {
    onImages(
      [...indexedImages, ...legacyImages].sort((left, right) => {
        const leftIndex = left.index ?? left.sequence;
        const rightIndex = right.index ?? right.sequence;
        if (left.legacyGrid !== right.legacyGrid) {
          return left.legacyGrid ? 1 : -1;
        }
        if (leftIndex !== undefined && rightIndex !== undefined) {
          return leftIndex - rightIndex;
        }
        if (leftIndex !== undefined) return -1;
        if (rightIndex !== undefined) return 1;
        return 0;
      }),
    );
  };

  const unsubscribeIndexed = onSnapshot(
    indexedQuery,
    (snapshot) => {
      indexedImages = snapshot.docs.map((item) =>
        normalizeImage(item.id, item.data()),
      );
      publishImages();
    },
    onError,
  );
  const unsubscribeLegacy = onSnapshot(
    legacyQuery,
    (snapshot) => {
      legacyImages = snapshot.docs
        .map((item) => normalizeImage(item.id, item.data()))
        .filter((image) => image.legacyGrid);
      publishImages();
    },
    onError,
  );
  return () => {
    unsubscribeIndexed();
    unsubscribeLegacy();
  };
}

export async function createStory(uid: string, storyName: string): Promise<string> {
  const storyRef = doc(userStoriesCollection(uid));
  await setDoc(storyRef, {
    storyName: storyName.trim(),
    script: "",
    createdAt: serverTimestamp(),
    imageCount: 0,
    storageBytes: 0,
    targetCount: 10,
    aspectRatio: "1:1",
    characterTraits: [],
    keepOneProvider: false,
    providerSwitchPending: false,
  });
  return storyRef.id;
}

export async function updateStoryScript(
  uid: string,
  storyId: string,
  script: string,
): Promise<void> {
  await updateDoc(storyDocument(uid, storyId), { script });
}

export async function renameStory(
  storyId: string,
  storyName: string,
  _idToken: string,
  _signal?: AbortSignal,
): Promise<string> {
  const uid = requireSignedInUid();
  const clean = storyName.trim().slice(0, 120);
  if (!clean) throw new Error("story_rename_failed");
  await updateDoc(storyDocument(uid, storyId), { storyName: clean });
  return clean;
}

export async function deleteStory(
  storyId: string,
  _idToken: string,
  _signal?: AbortSignal,
): Promise<{ cleanupPending: number }> {
  const uid = requireSignedInUid();
  const db = requireFirestore();
  const imagesSnap = await getDocs(storyImagesCollection(uid, storyId));

  for (let i = 0; i < imagesSnap.docs.length; i += 400) {
    const batch = writeBatch(db);
    for (const d of imagesSnap.docs.slice(i, i + 400)) {
      batch.delete(d.ref);
    }
    await batch.commit();
  }
  await deleteDoc(storyDocument(uid, storyId));
  return { cleanupPending: 0 };
}

export async function updateStorySettings(
  storyId: string,
  settings: {
    aspectRatio: StoryAspectRatio;
    characterTraits: string[];
    keepOneProvider: boolean;
  },
  _idToken: string,
  _signal?: AbortSignal,
): Promise<void> {
  const uid = requireSignedInUid();
  const cleanTraits = settings.characterTraits
    .map((t) => t.trim().slice(0, 140))
    .filter(Boolean)
    .slice(0, 3);
  await updateDoc(storyDocument(uid, storyId), {
    aspectRatio: settings.aspectRatio,
    characterTraits: cleanTraits,
    keepOneProvider: settings.keepOneProvider === true,
  });
}

export async function updateStorySceneText(
  storyId: string,
  imageId: string,
  text: { motionPrompt: string; narration: string; negativeText: string },
  _idToken: string,
  _signal?: AbortSignal,
): Promise<{ motionPrompt: string; narration: string; negativeText: string }> {
  const uid = requireSignedInUid();
  const motionPrompt = text.motionPrompt.trim().slice(0, 1200);
  const narration = text.narration.trim().slice(0, 1200);
  const negativeText = text.negativeText.trim().slice(0, 600);
  await updateDoc(doc(storyImagesCollection(uid, storyId), imageId), {
    motionPrompt,
    narration,
    negativeText,
    motionPromptSource: "edited",
    narrationSource: "edited",
  });
  return { motionPrompt, narration, negativeText };
}

export async function regenerateStorySceneText(
  storyId: string,
  imageId: string,
  _idToken: string,
  _signal?: AbortSignal,
): Promise<
  Pick<
    StoryImageRecord,
    "motionPrompt" | "narration" | "motionPromptSource" | "narrationSource"
  >
> {
  const uid = requireSignedInUid();
  const [storySnap, imgSnap] = await Promise.all([
    getDoc(storyDocument(uid, storyId)),
    getDoc(doc(storyImagesCollection(uid, storyId), imageId)),
  ]);
  if (!imgSnap.exists()) throw new Error("Scene not found.");
  const storyData = storySnap.exists() ? normalizeStory(storySnap.id, storySnap.data()) : null;
  const imgData = normalizeImage(imgSnap.id, imgSnap.data());

  const generated = await generateSceneTextBrowser({
    scenePrompt: imgData.scenePrompt || imgData.prompt,
    sceneNumber: imgData.index ?? imgData.sequence ?? 1,
    totalScenes: storyData?.targetCount ?? 10,
    storyName: storyData?.storyName || "Story",
  });

  await updateDoc(imgSnap.ref, {
    motionPrompt: generated.motionPrompt,
    narration: generated.narration,
    motionPromptSource: generated.motionPromptSource,
    narrationSource: generated.narrationSource,
  });

  return generated;
}

export async function confirmStoryProviderSwitch(
  storyId: string,
  imageId: string,
  _idToken: string,
  _signal?: AbortSignal,
): Promise<void> {
  const uid = requireSignedInUid();
  await updateDoc(storyDocument(uid, storyId), {
    providerSwitchPending: false,
    lockedProvider: "",
  });
  await retryStoryScene(storyId, imageId, "");
}

async function persistImageBytesForStory(
  uid: string,
  storyId: string,
  imageDataOrUrl: string,
  sequence: number,
  signal?: AbortSignal,
): Promise<{
  url: string;
  thumbnailUrl?: string;
  sizeBytes: number;
  storagePath: string;
  publicId?: string;
  folder?: string;
}> {
  const folder = `yfactory/${uid}/${storyId}`;
  const publicId = `scene_${String(sequence).padStart(3, "0")}_${Date.now()}`;

  const uploaded = await uploadImageToCloudinaryDirect(
    imageDataOrUrl,
    folder,
    publicId,
    signal,
  );
  if (uploaded) {
    return {
      url: uploaded.secureUrl,
      thumbnailUrl: uploaded.thumbnailUrl,
      sizeBytes: uploaded.bytes,
      storagePath: uploaded.publicId,
      publicId: uploaded.publicId,
      folder: uploaded.folder,
    };
  }

  // Fallback when Cloudinary is not configured yet: compress tightly or keep HTTPS URL
  if (imageDataOrUrl.startsWith("https://")) {
    return {
      url: imageDataOrUrl,
      sizeBytes: 0,
      storagePath: "",
    };
  }
  const compressed = await compressImageDataUrl(imageDataOrUrl, 768, 0.72);
  if (compressed.dataUrl.length > 820_000) {
    const smaller = await compressImageDataUrl(imageDataOrUrl, 512, 0.62);
    return {
      url: smaller.dataUrl,
      sizeBytes: smaller.sizeBytes,
      storagePath: "",
    };
  }
  return {
    url: compressed.dataUrl,
    sizeBytes: compressed.sizeBytes,
    storagePath: "",
  };
}

export async function saveImageToStory(
  uid: string,
  storyId: string,
  imageData: string,
  prompt: string,
  _idToken: string,
  provider?: string,
  signal?: AbortSignal,
): Promise<StoryImageRecord> {
  const db = requireFirestore();
  const storyRef = storyDocument(uid, storyId);
  const storySnap = await getDoc(storyRef);
  if (!storySnap.exists()) throw new Error("Story not found.");
  const story = normalizeStory(storySnap.id, storySnap.data());
  if (story.imageCount >= MAX_STORY_IMAGES) {
    throw new StoryLimitReachedError();
  }

  const nextSeq = story.imageCount + 1;
  const stored = await persistImageBytesForStory(uid, storyId, imageData, nextSeq, signal);
  const imgRef = doc(storyImagesCollection(uid, storyId));

  await runTransaction(db, async (tx) => {
    const currentSnap = await tx.get(storyRef);
    if (!currentSnap.exists()) throw new Error("Story not found.");
    const current = normalizeStory(currentSnap.id, currentSnap.data());
    if (current.imageCount >= MAX_STORY_IMAGES) {
      throw new StoryLimitReachedError();
    }
    const seq = current.imageCount + 1;
    tx.set(imgRef, {
      url: stored.url,
      imageUrl: stored.url,
      prompt: prompt.trim(),
      scenePrompt: prompt.trim(),
      createdAt: serverTimestamp(),
      sizeBytes: stored.sizeBytes,
      storagePath: stored.storagePath,
      provider: provider ?? "direct",
      ...(stored.thumbnailUrl ? { thumbnailUrl: stored.thumbnailUrl } : {}),
      ...(stored.publicId ? { publicId: stored.publicId } : {}),
      ...(stored.folder ? { folder: stored.folder } : {}),
      sequence: seq,
      index: seq,
      status: "done",
      motionPrompt: "",
      narration: "",
      negativeText: "",
      aspectRatio: current.aspectRatio,
    });
    tx.update(storyRef, {
      imageCount: seq,
      storageBytes: current.storageBytes + stored.sizeBytes,
    });
  });

  return {
    id: imgRef.id,
    url: stored.url,
    imageUrl: stored.url,
    prompt: prompt.trim(),
    scenePrompt: prompt.trim(),
    createdAt: new Date(),
    sizeBytes: stored.sizeBytes,
    storagePath: stored.storagePath,
    provider: provider ?? "direct",
    thumbnailUrl: stored.thumbnailUrl,
    publicId: stored.publicId,
    folder: stored.folder,
    sequence: nextSeq,
    index: nextSeq,
    status: "done",
    legacyGrid: false,
    motionPrompt: "",
    narration: "",
    negativeText: "",
    aspectRatio: story.aspectRatio,
  };
}

export async function updateStoryTargetCount(
  storyId: string,
  targetCount: number,
  _idToken: string,
  _signal?: AbortSignal,
): Promise<void> {
  const uid = requireSignedInUid();
  const safeTarget = Math.min(MAX_STORY_IMAGES, Math.max(1, Math.floor(targetCount)));
  await updateDoc(storyDocument(uid, storyId), { targetCount: safeTarget });
}

/* ==================== BACKGROUND BROWSER SCENE RUNNER ==================== */

const activeStoryRunners = new Set<string>();

async function processSingleStoryScene(
  uid: string,
  storyId: string,
  imageId: string,
  story: StoryRecord,
): Promise<void> {
  const db = requireFirestore();
  const imgRef = doc(storyImagesCollection(uid, storyId), imageId);
  const snap = await getDoc(imgRef);
  if (!snap.exists()) return;
  const img = normalizeImage(snap.id, snap.data());
  if (img.status === "done") return;

  await updateDoc(imgRef, { status: "generating", error: "" });

  try {
    const asset = await generateImageDirectBrowser(img.scenePrompt || img.prompt, {
      aspectRatio: img.aspectRatio ?? story.aspectRatio,
    });
    const stored = await persistImageBytesForStory(
      uid,
      storyId,
      asset.dataUrl,
      img.index ?? img.sequence ?? 1,
    );
    const sceneText = await generateSceneTextBrowser({
      scenePrompt: img.scenePrompt || img.prompt,
      sceneNumber: img.index ?? img.sequence ?? 1,
      totalScenes: img.batchTotal ?? story.targetCount,
      storyName: story.storyName,
    });

    await runTransaction(db, async (tx) => {
      const storyRef = storyDocument(uid, storyId);
      const storySnap = await tx.get(storyRef);
      const currentStorage = storySnap.exists()
        ? Number((storySnap.data() as { storageBytes?: unknown }).storageBytes) || 0
        : 0;
      const currentCount = storySnap.exists()
        ? Number((storySnap.data() as { imageCount?: unknown }).imageCount) || 0
        : 0;

      tx.update(imgRef, {
        status: "done",
        error: "",
        url: stored.url,
        imageUrl: stored.url,
        sizeBytes: stored.sizeBytes,
        storagePath: stored.storagePath,
        provider: asset.provider,
        ...(stored.thumbnailUrl ? { thumbnailUrl: stored.thumbnailUrl } : {}),
        ...(stored.publicId ? { publicId: stored.publicId } : {}),
        ...(stored.folder ? { folder: stored.folder } : {}),
        motionPrompt: sceneText.motionPrompt,
        narration: sceneText.narration,
        motionPromptSource: sceneText.motionPromptSource,
        narrationSource: sceneText.narrationSource,
      });

      tx.update(storyRef, {
        imageCount: Math.min(MAX_STORY_IMAGES, currentCount + 1),
        storageBytes: currentStorage + stored.sizeBytes,
      });
    });
  } catch (err) {
    const message =
      err instanceof BrowserImageEngineError
        ? err.message
        : err instanceof Error
          ? err.message
          : "Scene generation failed.";
    await updateDoc(imgRef, { status: "failed", error: message.slice(0, 240) }).catch(
      () => undefined,
    );
  }
}

async function runPendingScenesLoop(uid: string, storyId: string): Promise<void> {
  const runnerKey = `${uid}:${storyId}`;
  if (activeStoryRunners.has(runnerKey)) return;
  activeStoryRunners.add(runnerKey);
  try {
    const storySnap = await getDoc(storyDocument(uid, storyId));
    if (!storySnap.exists()) return;
    const story = normalizeStory(storySnap.id, storySnap.data());

    const imagesSnap = await getDocs(
      query(storyImagesCollection(uid, storyId), orderBy("index", "asc")),
    );
    const pending = imagesSnap.docs
      .map((d) => normalizeImage(d.id, d.data()))
      .filter((img) => img.status === "pending" || img.status === "generating");

    for (const scene of pending) {
      await processSingleStoryScene(uid, storyId, scene.id, story);
    }
  } finally {
    activeStoryRunners.delete(runnerKey);
  }
}

export async function startStorySceneGeneration(
  storyId: string,
  prompt: string,
  count: number,
  _idToken: string,
  _signal?: AbortSignal,
): Promise<SceneGenerationResponse> {
  const uid = requireSignedInUid();
  const db = requireFirestore();
  const cleanPrompt = prompt.trim();
  if (!cleanPrompt) throw new StorySceneStartError("bad_script");

  const storySnap = await getDoc(storyDocument(uid, storyId));
  if (!storySnap.exists()) throw new StorySceneStartError("validation_failed");
  const story = normalizeStory(storySnap.id, storySnap.data());

  const existingSnap = await getDocs(storyImagesCollection(uid, storyId));
  const currentTotal = existingSnap.size;
  const remainingSlots = MAX_STORY_IMAGES - currentTotal;
  if (remainingSlots <= 0) throw new StoryLimitReachedError();

  const requested = Math.min(MAX_STORY_IMAGES, Math.max(1, Math.floor(count)));
  const sceneCount = Math.min(requested, remainingSlots);
  const skippedCount = requested - sceneCount;

  let plannedPrompts: string[];
  try {
    plannedPrompts = planStoryScenePromptsBrowser({
      scenario: cleanPrompt,
      count: sceneCount,
      characterTraits: story.characterTraits,
    });
  } catch {
    throw new StorySceneStartError("planning_failed");
  }

  const batchId = `batch_${Date.now()}`;
  const batch = writeBatch(db);
  for (let i = 0; i < plannedPrompts.length; i += 1) {
    const seq = currentTotal + i + 1;
    const ref = doc(storyImagesCollection(uid, storyId));
    batch.set(ref, {
      url: "",
      imageUrl: "",
      prompt: plannedPrompts[i]!,
      scenePrompt: plannedPrompts[i]!,
      createdAt: serverTimestamp(),
      sizeBytes: 0,
      storagePath: "",
      sequence: seq,
      index: seq,
      status: "pending",
      batchId,
      batchTotal: sceneCount,
      motionPrompt: "",
      narration: "",
      negativeText: "",
      aspectRatio: story.aspectRatio,
    });
  }
  await batch.commit();

  // Start direct browser generation in background so live Firestore UI updates each scene
  void runPendingScenesLoop(uid, storyId);

  return { batchId, sceneCount, skippedCount };
}

export async function resumeStorySceneGeneration(
  storyId: string,
  _idToken: string,
  _signal?: AbortSignal,
): Promise<number> {
  const uid = requireSignedInUid();
  const imagesSnap = await getDocs(storyImagesCollection(uid, storyId));
  const pendingCount = imagesSnap.docs.filter((d) => {
    const st = (d.data() as { status?: unknown }).status;
    return st === "pending" || st === "generating";
  }).length;
  if (pendingCount > 0) {
    void runPendingScenesLoop(uid, storyId);
  }
  return pendingCount;
}

export async function retryStoryScene(
  storyId: string,
  imageId: string,
  _idToken: string,
  _signal?: AbortSignal,
): Promise<void> {
  const uid = requireSignedInUid();
  const storySnap = await getDoc(storyDocument(uid, storyId));
  if (!storySnap.exists()) throw new Error("Story not found.");
  const story = normalizeStory(storySnap.id, storySnap.data());
  await updateDoc(doc(storyImagesCollection(uid, storyId), imageId), {
    status: "pending",
    error: "",
  });
  void processSingleStoryScene(uid, storyId, imageId, story);
}

/* ==================== LOCAL BROWSER STORY ZIP DOWNLOAD ==================== */

const localZipProgress = new Map<string, StoryZipProgress>();

export async function createStoryZipDownloadToken(
  storyId: string,
  _idToken: string,
  signal?: AbortSignal,
): Promise<StoryZipDownloadToken> {
  const uid = requireSignedInUid();
  const [storySnap, imagesSnap] = await Promise.all([
    getDoc(storyDocument(uid, storyId)),
    getDocs(query(storyImagesCollection(uid, storyId), orderBy("index", "asc"))),
  ]);
  const storyName = storySnap.exists()
    ? normalizeStory(storySnap.id, storySnap.data()).storyName || "story"
    : "story";
  const doneImages = imagesSnap.docs
    .map((d) => normalizeImage(d.id, d.data()))
    .filter((img) => img.status === "done" && Boolean(img.url));

  if (doneImages.length === 0) {
    throw new Error("No completed story images to export.");
  }

  const token = `localzip_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  localZipProgress.set(token, {
    status: "zipping",
    completedCount: 0,
    imageCount: doneImages.length,
  });

  const zipEntries: Array<{ name: string; bytes: Uint8Array }> = [];
  const manifestLines: string[] = [`# ${storyName}`, ""];

  for (let i = 0; i < doneImages.length; i += 1) {
    if (signal?.aborted) {
      localZipProgress.set(token, {
        status: "failed",
        completedCount: i,
        imageCount: doneImages.length,
      });
      throw new Error("ZIP cancelled.");
    }
    const img = doneImages[i]!;
    const seq = String(img.index ?? img.sequence ?? i + 1).padStart(3, "0");
    try {
      const resp = await fetch(img.url, { signal });
      if (resp.ok) {
        const buf = new Uint8Array(await resp.arrayBuffer());
        const ct = (resp.headers.get("content-type") ?? "").toLowerCase();
        const ext = ct.includes("webp")
          ? "webp"
          : ct.includes("jpeg") || ct.includes("jpg")
            ? "jpg"
            : "png";
        zipEntries.push({ name: `scene_${seq}.${ext}`, bytes: buf });
      }
    } catch {
      // Skip unreachable image
    }

    manifestLines.push(
      `## Scene ${seq}`,
      `Prompt: ${img.scenePrompt || img.prompt}`,
      img.motionPrompt ? `Motion Prompt: ${img.motionPrompt}` : "",
      img.narration ? `Narration: ${img.narration}` : "",
      "",
    );
    localZipProgress.set(token, {
      status: "zipping",
      completedCount: i + 1,
      imageCount: doneImages.length,
    });
  }

  zipEntries.push({
    name: "story_scenes.txt",
    bytes: new TextEncoder().encode(manifestLines.filter(Boolean).join("\n")),
  });

  const zipBlob = buildZipBlob(zipEntries);
  const downloadUrl = URL.createObjectURL(zipBlob);
  localZipProgress.set(token, {
    status: "done",
    completedCount: doneImages.length,
    imageCount: doneImages.length,
  });

  return {
    downloadUrl,
    token,
    imageCount: doneImages.length,
  };
}

export async function getStoryZipDownloadProgress(
  _storyId: string,
  token: string,
  _idToken: string,
  _signal?: AbortSignal,
): Promise<StoryZipProgress> {
  return (
    localZipProgress.get(token) ?? {
      status: "done",
      completedCount: 1,
      imageCount: 1,
    }
  );
}

export async function deleteStoryImage(
  uid: string,
  storyId: string,
  image: StoryImageRecord,
  _idToken: string,
  _signal?: AbortSignal,
): Promise<void> {
  const db = requireFirestore();
  const storyRef = storyDocument(uid, storyId);
  const imgRef = doc(storyImagesCollection(uid, storyId), image.id);

  await runTransaction(db, async (tx) => {
    const [storySnap, imgSnap] = await Promise.all([
      tx.get(storyRef),
      tx.get(imgRef),
    ]);
    if (!imgSnap.exists()) return;
    const sizeBytes = Number((imgSnap.data() as { sizeBytes?: unknown }).sizeBytes) || 0;
    tx.delete(imgRef);
    if (storySnap.exists()) {
      const current = normalizeStory(storySnap.id, storySnap.data());
      tx.update(storyRef, {
        imageCount: Math.max(0, current.imageCount - 1),
        storageBytes: Math.max(0, current.storageBytes - sizeBytes),
      });
    }
  });
}