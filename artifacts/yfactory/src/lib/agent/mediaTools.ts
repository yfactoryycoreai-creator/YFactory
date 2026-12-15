/**
 * Unified Cross-Tool Agent Media Orchestrator (`Image` + `My Stories` -> `Code Video` & `Video Edit`).
 *
 * Strictly adheres to YFactory Direct-BYOK Zero-Server Architecture:
 * - Image generation invokes the existing browser-direct BYOK pipeline (`browserImageEngine.ts`).
 * - Stories read/write in-place on the existing Firestore `users/{uid}/stories` store (`stories.ts`).
 * - Strict Concurrency = 1 with checkpoint-per-scene persistence and AbortController stop support.
 * - Returns ONLY compact canonical asset refs (`asset:img:<id>`, `story:<id>:scene:<n>`, `story:<id>:cover`)
 *   — ZERO raw Base64 blobs in LLM context, chat messages, or localStorage.
 */

import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  updateDoc,
  writeBatch,
  type DocumentData,
} from "firebase/firestore";
import {
  compressImageDataUrl,
  editImageWithReferenceDirect,
  generateImageDirectBrowser,
  generateSceneTextBrowser,
  uploadImageToCloudinaryDirect,
} from "../browserImageEngine";
import type {
  CodeVideoAspectRatio,
  CodeVideoKenBurns,
  CodeVideoScene,
  CodeVideoSpec,
} from "../codeVideo/types";
import { requireSignedInUid } from "../e2eeBrowserVault";
import { firestore } from "../firebase";
import {
  saveStudioImage,
  type ImageStudioAspectRatio,
} from "../imageStudio/imageStore";
import {
  createStory,
  MAX_STORY_IMAGES,
  updateStoryScript,
  updateStorySettings,
  updateStoryTargetCount,
  type StoryAspectRatio,
  type StoryImageRecord,
  type StoryRecord,
  type StoryVisualBible,
} from "../stories";
import type {
  AiVideoEditPlan,
  VideoEditFilter,
} from "../videoEdit";
import {
  createAssetId,
  getMediaAssetRecord,
  makeImageAssetRef,
  makeStoryCoverRef,
  makeStorySceneRef,
  registerStoryAssetSnapshot,
  saveMediaAsset,
  setGlobalStorySnapshotFetcher,
  stripBase64DataUris,
  type StoryAssetSnapshot,
  type StorySceneAssetEntry,
} from "./assetBridge";

/* ==================== PROGRESS & RESULT TYPES ==================== */

export type MediaPipelineProgressEvent = {
  stage:
    | "creating_story"
    | "loading_story"
    | "generating_image"
    | "generating_scene"
    | "composing_video"
    | "done";
  current?: number;
  total?: number;
  detail?: string;
};

export type CompactImageAssetHandle = {
  ref: string;
  id: string;
  label: string;
  aspectRatio: StoryAspectRatio;
  provider?: string;
};

export type GenerateImagesBatchInput = {
  prompts: Array<{ prompt: string; label?: string }>;
  visualBible?: string | StoryVisualBible;
  aspectRatio?: StoryAspectRatio;
  /** Optional canonical asset ref (`asset:img:*`, `story:*`) used for visual consistency conditioning. */
  referenceAssetRef?: string;
  /** Also persist generated items to the Image Studio IndexedDB store (default true). */
  saveToImageHistory?: boolean;
  /** Optional chat source metadata when triggered by Chat Agent. */
  sourceChatId?: string;
  sourceChatTitle?: string;
  signal?: AbortSignal;
  onProgress?: (event: MediaPipelineProgressEvent) => void;
};

export type GenerateImagesBatchResult = {
  ok: boolean;
  assets: CompactImageAssetHandle[];
  failed: Array<{ index: number; label: string; error: string }>;
  aborted: boolean;
};

export type StorySummaryHandle = {
  storyId: string;
  storyName: string;
  aspectRatio: StoryAspectRatio;
  targetCount: number;
  imageCount: number;
  characterTraits: string[];
  coverRef: string;
  visualBible?: StoryVisualBible;
};

export type StorySceneHandle = {
  sceneNumber: number; // 1-based
  id: string;
  ref: string;
  status: StoryImageRecord["status"];
  prompt: string;
  narration: string;
  motionPrompt: string;
  error?: string;
};

export type StoryDetailHandle = StorySummaryHandle & {
  script: string;
  scenes: StorySceneHandle[];
};

export type CreateAndImportStoryInput = {
  title: string;
  language?: string;
  visualBible?: string | StoryVisualBible;
  aspectRatio?: StoryAspectRatio;
  characterTraits?: string[];
  scenes: Array<{
    prompt: string;
    narration?: string;
    motionPrompt?: string;
  }>;
  onProgress?: (event: MediaPipelineProgressEvent) => void;
};

export type CreateAndImportStoryResult = {
  ok: boolean;
  storyId: string;
  storyName: string;
  aspectRatio: StoryAspectRatio;
  coverRef: string;
  visualBible: StoryVisualBible;
  scenes: StorySceneHandle[];
};

export type GenerateStoryImagesMode =
  | "all"
  | "missing_only"
  | "specific_scenes"
  | "cover";

export type GenerateStoryImagesInput = {
  storyId: string;
  mode: GenerateStoryImagesMode;
  /** 1-based scene numbers (used when mode === "specific_scenes"). */
  sceneNumbers?: number[];
  /** Optional prompt override for targeted regeneration (e.g. "أعد المشهد الثالث"). */
  customPromptOverride?: string;
  aspectRatio?: StoryAspectRatio;
  visualBible?: string | StoryVisualBible;
  signal?: AbortSignal;
  onProgress?: (event: MediaPipelineProgressEvent) => void;
};

export type GenerateStoryImagesResult = {
  ok: boolean;
  storyId: string;
  storyName: string;
  aspectRatio: StoryAspectRatio;
  coverRef: string;
  visualBible: StoryVisualBible;
  scenes: StorySceneHandle[];
  generatedCount: number;
  failedSceneNumbers: number[];
  aborted: boolean;
};

/* ==================== DEPENDENCY INJECTION FOR TESTABILITY ==================== */

export type StoryScenePersistPayload = {
  url: string;
  sizeBytes: number;
  storagePath: string;
  provider: string;
  thumbnailUrl?: string;
  publicId?: string;
  folder?: string;
  narration: string;
  motionPrompt: string;
  prompt?: string;
};

export type MediaToolsAdapter = {
  generateImage: (
    prompt: string,
    options: { aspectRatio: StoryAspectRatio; signal?: AbortSignal },
  ) => Promise<{ dataUrl: string; provider: string; sizeBytes: number }>;
  /** Whether the active image model natively supports reference-image conditioning. */
  supportsReferenceConditioning?: boolean;
  editImageWithReference?: (
    prompt: string,
    referenceDataUrl: string,
    signal?: AbortSignal,
  ) => Promise<{ imageData: string; provider: string }>;
  listStories?: () => Promise<StorySummaryHandle[]>;
  getStory?: (storyId: string) => Promise<{
    story: StoryDetailHandle;
    snapshot: StoryAssetSnapshot;
  } | null>;
  createStoryWithScenes?: (
    input: CreateAndImportStoryInput,
  ) => Promise<CreateAndImportStoryResult>;
  persistStoryVisualBible?: (
    storyId: string,
    visualBible: StoryVisualBible,
  ) => Promise<void>;
  markSceneStatus?: (
    storyId: string,
    sceneId: string,
    status: StoryImageRecord["status"],
    error?: string,
  ) => Promise<void>;
  checkpointSceneSuccess?: (
    storyId: string,
    sceneId: string,
    sceneNumber: number,
    payload: StoryScenePersistPayload,
  ) => Promise<void>;
  persistStoryImageBytes?: (
    storyId: string,
    dataUrl: string,
    sceneNumber: number,
    signal?: AbortSignal,
  ) => Promise<{
    url: string;
    sizeBytes: number;
    storagePath: string;
    thumbnailUrl?: string;
    publicId?: string;
    folder?: string;
  }>;
  generateSceneText?: (params: {
    scenePrompt: string;
    sceneNumber: number;
    totalScenes: number;
    storyName: string;
  }) => Promise<{ narration: string; motionPrompt: string }>;
  saveToImageStudio?: (params: {
    id: string;
    prompt: string;
    modelId: string;
    aspectRatio: ImageStudioAspectRatio;
    sourceChatId?: string;
    sourceChatTitle?: string;
    imageSource: string;
  }) => Promise<void>;
};

/* ==================== DEFAULT BROWSER / FIRESTORE ADAPTER ==================== */

function requireDb() {
  if (!firestore) throw new Error("Firebase Firestore is not configured.");
  return firestore;
}

function normalizeStoryDoc(id: string, data: DocumentData): StoryRecord {
  const aspectRatio: StoryAspectRatio =
    data.aspectRatio === "16:9" || data.aspectRatio === "9:16"
      ? data.aspectRatio
      : "1:1";
  return {
    id,
    storyName: typeof data.storyName === "string" ? data.storyName : "",
    script: typeof data.script === "string" ? data.script : "",
    createdAt: data.createdAt ?? null,
    imageCount: typeof data.imageCount === "number" ? Math.max(0, data.imageCount) : 0,
    storageBytes: typeof data.storageBytes === "number" ? Math.max(0, data.storageBytes) : 0,
    targetCount:
      typeof data.targetCount === "number" && data.targetCount >= 1
        ? Math.min(MAX_STORY_IMAGES, Math.floor(data.targetCount))
        : 10,
    aspectRatio,
    characterTraits: Array.isArray(data.characterTraits)
      ? data.characterTraits.filter((t: unknown): t is string => typeof t === "string").slice(0, 3)
      : [],
    keepOneProvider: data.keepOneProvider === true,
    ...(typeof data.lockedProvider === "string" ? { lockedProvider: data.lockedProvider } : {}),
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

const DEFAULT_ART_STYLE =
  "cinematic storybook illustration, consistent character proportions, crisp linework, soft volumetric lighting, film-grade framing";
const DEFAULT_COLOR_PALETTE =
  "warm amber gold highlights, deep matte twilight shadows, harmonious natural tones";
const DEFAULT_NEGATIVE_CONSTRAINTS =
  "no text overlay, no watermark, no collage, no split panels, no character redesign, no outfit drift";

/**
 * Builds or normalizes a concrete English `StoryVisualBible` (`characterSheet`,
 * `artStyle`, `colorPalette`, `negativeConstraints`) so EVERY story — including
 * legacy stories with no `visualBible` — locks character & style consistency before Scene 1.
 */
export function buildStoryVisualBible(params: {
  storyName: string;
  script?: string;
  characterTraits?: string[];
  existing?: StoryVisualBible;
  override?: string | StoryVisualBible;
}): StoryVisualBible {
  const fromExisting = params.existing;
  const fromOverrideObj =
    params.override && typeof params.override === "object" ? params.override : undefined;
  const fromOverrideStr =
    typeof params.override === "string" ? stripBase64DataUris(params.override).trim() : "";

  const traitsJoined = (params.characterTraits ?? [])
    .map((t) => t.trim())
    .filter(Boolean)
    .join(", ");

  const cleanTitle = stripBase64DataUris(params.storyName || "").trim();
  const scriptExcerpt = stripBase64DataUris(params.script || "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 160);

  const fallbackCharacterSheet = traitsJoined
    ? `Consistent lead character(s) for "${cleanTitle}": ${traitsJoined}; identical face, hair, clothing, and silhouette across every scene`
    : scriptExcerpt
      ? `Consistent recurring protagonist from "${cleanTitle}" (${scriptExcerpt}); identical face, proportions, outfit, and accessories across every scene`
      : `Consistent recurring protagonist from "${cleanTitle || "YFactory Story"}"; identical face, proportions, outfit, and accessories across every scene`;

  const characterSheet = (
    fromOverrideObj?.characterSheet?.trim() ||
    fromExisting?.characterSheet?.trim() ||
    (fromOverrideStr ? fromOverrideStr : "") ||
    fallbackCharacterSheet
  ).slice(0, 420);

  const artStyle = (
    fromOverrideObj?.artStyle?.trim() ||
    fromExisting?.artStyle?.trim() ||
    DEFAULT_ART_STYLE
  ).slice(0, 260);

  const colorPalette = (
    fromOverrideObj?.colorPalette?.trim() ||
    fromExisting?.colorPalette?.trim() ||
    DEFAULT_COLOR_PALETTE
  ).slice(0, 220);

  const negativeConstraints = (
    fromOverrideObj?.negativeConstraints?.trim() ||
    fromExisting?.negativeConstraints?.trim() ||
    DEFAULT_NEGATIVE_CONSTRAINTS
  ).slice(0, 240);

  return {
    characterSheet,
    artStyle,
    colorPalette,
    negativeConstraints,
  };
}

/**
 * Programmatically PREPENDS the verbatim `visualBible.characterSheet` and
 * `visualBible.artStyle` (plus palette & negative constraints) to EVERY scene prompt.
 */
export function prependVisualBibleToPrompt(
  scenePrompt: string,
  visualBible: StoryVisualBible,
): string {
  const cleanPrompt = stripBase64DataUris(scenePrompt).trim();
  const prefix = `[CHARACTER SHEET: ${visualBible.characterSheet}] [ART STYLE: ${visualBible.artStyle}] [PALETTE: ${visualBible.colorPalette}] [AVOID: ${visualBible.negativeConstraints}]`;
  if (cleanPrompt.startsWith("[CHARACTER SHEET:")) {
    return cleanPrompt;
  }
  return `${prefix} Scene: ${cleanPrompt}`;
}

function normalizeSceneDoc(
  id: string,
  data: DocumentData,
  fallbackNum: number,
): StorySceneHandle & { url: string } {
  const status: StoryImageRecord["status"] =
    data.status === "pending" ||
    data.status === "generating" ||
    data.status === "done" ||
    data.status === "failed"
      ? data.status
      : "done";
  const sceneNumber =
    typeof data.sequence === "number" && data.sequence >= 1
      ? Math.floor(data.sequence)
      : typeof data.index === "number" && data.index >= 1
        ? Math.floor(data.index)
        : fallbackNum;
  const url =
    typeof data.imageUrl === "string" && data.imageUrl
      ? data.imageUrl
      : typeof data.url === "string"
        ? data.url
        : "";
  const prompt =
    typeof data.scenePrompt === "string" && data.scenePrompt
      ? data.scenePrompt
      : typeof data.prompt === "string"
        ? data.prompt
        : "";
  return {
    sceneNumber,
    id,
    ref: "",
    status,
    prompt,
    narration: typeof data.narration === "string" ? data.narration : "",
    motionPrompt: typeof data.motionPrompt === "string" ? data.motionPrompt : "",
    error: typeof data.error === "string" && data.error ? data.error : undefined,
    url,
  };
}

async function defaultPersistStoryImageBytes(
  storyId: string,
  dataUrl: string,
  sceneNumber: number,
  signal?: AbortSignal,
) {
  const uid = requireSignedInUid();
  if (dataUrl.startsWith("https://")) {
    return {
      url: dataUrl,
      sizeBytes: 0,
      storagePath: `external/${uid}/${storyId}/scene-${sceneNumber}`,
    };
  }
  const folder = `yfactory/${uid}/${storyId}`;
  const uploaded = await uploadImageToCloudinaryDirect(
    dataUrl,
    folder,
    `scene-${sceneNumber}-${Date.now()}`,
    signal,
  );
  if (uploaded) {
    return {
      url: uploaded.secureUrl,
      sizeBytes: uploaded.bytes,
      storagePath: `cloudinary/${uploaded.publicId}`,
      thumbnailUrl: uploaded.thumbnailUrl,
      publicId: uploaded.publicId,
      folder: uploaded.folder,
    };
  }
  const compressed = await compressImageDataUrl(dataUrl, 960, 0.78).catch(() => null);
  const finalUrl = compressed?.dataUrl ?? dataUrl;
  return {
    url: finalUrl,
    sizeBytes: compressed?.sizeBytes ?? finalUrl.length,
    storagePath: `inline/${uid}/${storyId}/scene-${sceneNumber}`,
  };
}

async function defaultSaveToImageStudio(params: {
  id: string;
  prompt: string;
  modelId: string;
  aspectRatio: ImageStudioAspectRatio;
  sourceChatId?: string;
  sourceChatTitle?: string;
  imageSource: string;
}): Promise<void> {
  try {
    await saveStudioImage({
      id: params.id,
      prompt: params.prompt,
      modelId: params.modelId,
      aspectRatio: params.aspectRatio,
      mode: "create",
      source: "chat-agent",
      sourceChatId: params.sourceChatId,
      sourceChatTitle: params.sourceChatTitle,
      savedToFactory: false,
      imageSource: params.imageSource,
    });
  } catch {
    // Do not fail pipeline if IndexedDB is temporarily unavailable
  }
}

async function defaultPersistStoryVisualBible(
  storyId: string,
  visualBible: StoryVisualBible,
): Promise<void> {
  try {
    const uid = requireSignedInUid();
    const db = requireDb();
    await updateDoc(doc(db, "users", uid, "stories", storyId), {
      visualBible,
    });
  } catch {
    // Non-fatal in offline/test adapters
  }
}

async function defaultListStories(): Promise<StorySummaryHandle[]> {
  const uid = requireSignedInUid();
  const db = requireDb();
  const snap = await getDocs(
    query(collection(db, "users", uid, "stories"), orderBy("createdAt", "desc"), limit(30)),
  );
  return snap.docs.map((d) => {
    const s = normalizeStoryDoc(d.id, d.data());
    return {
      storyId: s.id,
      storyName: s.storyName,
      aspectRatio: s.aspectRatio,
      targetCount: s.targetCount,
      imageCount: s.imageCount,
      characterTraits: s.characterTraits,
      coverRef: makeStoryCoverRef(s.id),
      ...(s.visualBible ? { visualBible: s.visualBible } : {}),
    };
  });
}

async function defaultGetStory(storyId: string): Promise<{
  story: StoryDetailHandle;
  snapshot: StoryAssetSnapshot;
} | null> {
  const uid = requireSignedInUid();
  const db = requireDb();
  const storySnap = await getDoc(doc(db, "users", uid, "stories", storyId));
  if (!storySnap.exists()) return null;
  const s = normalizeStoryDoc(storySnap.id, storySnap.data());

  const imagesSnap = await getDocs(
    collection(db, "users", uid, "stories", storyId, "images"),
  );
  const rawScenes = imagesSnap.docs
    .map((d, idx) => normalizeSceneDoc(d.id, d.data(), idx + 1))
    .sort((a, b) => a.sceneNumber - b.sceneNumber);

  const scenes: StorySceneHandle[] = rawScenes.map((sc) => ({
    sceneNumber: sc.sceneNumber,
    id: sc.id,
    ref: makeStorySceneRef(storyId, sc.sceneNumber),
    status: sc.status,
    prompt: sc.prompt,
    narration: sc.narration,
    motionPrompt: sc.motionPrompt,
    ...(sc.error ? { error: sc.error } : {}),
  }));

  const snapshotEntries: StorySceneAssetEntry[] = rawScenes.map((sc) => ({
    sceneNumber: sc.sceneNumber,
    url: sc.url || undefined,
    status: sc.status,
    narration: sc.narration,
    motionPrompt: sc.motionPrompt,
    prompt: sc.prompt,
  }));
  const firstDone = snapshotEntries.find((e) => e.url && e.status !== "failed");
  const snapshot: StoryAssetSnapshot = {
    storyId: s.id,
    storyName: s.storyName,
    coverUrl: firstDone?.url,
    scenes: snapshotEntries,
  };

  registerStoryAssetSnapshot(snapshot);

  return {
    story: {
      storyId: s.id,
      storyName: s.storyName,
      script: s.script,
      aspectRatio: s.aspectRatio,
      targetCount: s.targetCount,
      imageCount: s.imageCount,
      characterTraits: s.characterTraits,
      coverRef: makeStoryCoverRef(s.id),
      ...(s.visualBible ? { visualBible: s.visualBible } : {}),
      scenes,
    },
    snapshot,
  };
}

async function defaultCreateStoryWithScenes(
  input: CreateAndImportStoryInput,
): Promise<CreateAndImportStoryResult> {
  const uid = requireSignedInUid();
  const db = requireDb();
  const title = input.title.trim().slice(0, 120) || "Untitled Story";
  const aspectRatio: StoryAspectRatio = input.aspectRatio ?? "9:16";
  const clampedScenes = input.scenes.slice(0, MAX_STORY_IMAGES);

  const storyId = await createStory(uid, title);
  const combinedScript = clampedScenes
    .map((sc, i) => `Scene ${i + 1}: ${sc.narration?.trim() || sc.prompt.trim()}`)
    .join("\n\n");

  const visualBible = buildStoryVisualBible({
    storyName: title,
    script: combinedScript,
    characterTraits: input.characterTraits,
    override: input.visualBible,
  });

  const traits = (input.characterTraits ?? [])
    .map((t) => t.trim().slice(0, 80))
    .filter(Boolean)
    .slice(0, 3);
  if (traits.length === 0) {
    traits.push(visualBible.characterSheet.slice(0, 80));
  }

  await updateStorySettings(
    storyId,
    {
      aspectRatio,
      characterTraits: traits,
      keepOneProvider: true,
    },
    "",
  );
  await defaultPersistStoryVisualBible(storyId, visualBible);
  await updateStoryTargetCount(storyId, Math.max(1, clampedScenes.length), "");
  await updateStoryScript(uid, storyId, combinedScript.slice(0, 20_000));

  const batchId = `agent_${Date.now()}`;
  const batch = writeBatch(db);
  const imagesCol = collection(db, "users", uid, "stories", storyId, "images");
  const createdScenes: StorySceneHandle[] = [];

  clampedScenes.forEach((sc, idx) => {
    const sceneNumber = idx + 1;
    const imgRef = doc(imagesCol);
    const fullPrompt = prependVisualBibleToPrompt(sc.prompt, visualBible);

    batch.set(imgRef, {
      url: "",
      imageUrl: "",
      prompt: fullPrompt,
      scenePrompt: fullPrompt,
      createdAt: serverTimestamp(),
      sizeBytes: 0,
      storagePath: "",
      sequence: sceneNumber,
      index: sceneNumber,
      status: "pending",
      error: "",
      batchId,
      batchTotal: clampedScenes.length,
      motionPrompt: sc.motionPrompt?.trim() ?? "",
      narration: sc.narration?.trim() ?? "",
      negativeText: visualBible.negativeConstraints,
      aspectRatio,
    });

    createdScenes.push({
      sceneNumber,
      id: imgRef.id,
      ref: makeStorySceneRef(storyId, sceneNumber),
      status: "pending",
      prompt: fullPrompt,
      narration: sc.narration?.trim() ?? "",
      motionPrompt: sc.motionPrompt?.trim() ?? "",
    });
  });

  await batch.commit();

  registerStoryAssetSnapshot({
    storyId,
    storyName: title,
    scenes: createdScenes.map((sc) => ({
      sceneNumber: sc.sceneNumber,
      status: sc.status,
      narration: sc.narration,
      motionPrompt: sc.motionPrompt,
      prompt: sc.prompt,
    })),
  });

  return {
    ok: true,
    storyId,
    storyName: title,
    aspectRatio,
    coverRef: makeStoryCoverRef(storyId),
    visualBible,
    scenes: createdScenes,
  };
}

async function defaultMarkSceneStatus(
  storyId: string,
  sceneId: string,
  status: StoryImageRecord["status"],
  error = "",
): Promise<void> {
  const uid = requireSignedInUid();
  const db = requireDb();
  const imgRef = doc(db, "users", uid, "stories", storyId, "images", sceneId);
  await updateDoc(imgRef, { status, error: error.slice(0, 240) }).catch(() => undefined);
}

async function defaultCheckpointSceneSuccess(
  storyId: string,
  sceneId: string,
  _sceneNumber: number,
  payload: StoryScenePersistPayload,
): Promise<void> {
  const uid = requireSignedInUid();
  const db = requireDb();
  const storyRef = doc(db, "users", uid, "stories", storyId);
  const imgRef = doc(db, "users", uid, "stories", storyId, "images", sceneId);

  await runTransaction(db, async (tx) => {
    const [storySnap, imgSnap] = await Promise.all([tx.get(storyRef), tx.get(imgRef)]);
    const wasAlreadyDone = imgSnap.exists() && imgSnap.data()?.status === "done";
    const currentCount = storySnap.exists()
      ? Number((storySnap.data() as { imageCount?: unknown }).imageCount) || 0
      : 0;
    const currentBytes = storySnap.exists()
      ? Number((storySnap.data() as { storageBytes?: unknown }).storageBytes) || 0
      : 0;

    tx.update(imgRef, {
      status: "done",
      error: "",
      url: payload.url,
      imageUrl: payload.url,
      sizeBytes: payload.sizeBytes,
      storagePath: payload.storagePath,
      provider: payload.provider,
      ...(payload.thumbnailUrl ? { thumbnailUrl: payload.thumbnailUrl } : {}),
      ...(payload.publicId ? { publicId: payload.publicId } : {}),
      ...(payload.folder ? { folder: payload.folder } : {}),
      ...(payload.prompt ? { prompt: payload.prompt, scenePrompt: payload.prompt } : {}),
      narration: payload.narration,
      motionPrompt: payload.motionPrompt,
    });

    if (storySnap.exists()) {
      tx.update(storyRef, {
        imageCount: wasAlreadyDone
          ? currentCount
          : Math.min(MAX_STORY_IMAGES, currentCount + 1),
        storageBytes: currentBytes + payload.sizeBytes,
      });
    }
  });
}

function getDefaultAdapter(): MediaToolsAdapter {
  return {
    generateImage: (prompt, options) =>
      generateImageDirectBrowser(prompt, {
        aspectRatio: options.aspectRatio,
        signal: options.signal,
      }),
    supportsReferenceConditioning: false,
    editImageWithReference: (prompt, referenceDataUrl, signal) =>
      editImageWithReferenceDirect(prompt, referenceDataUrl, signal),
    listStories: defaultListStories,
    getStory: defaultGetStory,
    createStoryWithScenes: defaultCreateStoryWithScenes,
    persistStoryVisualBible: defaultPersistStoryVisualBible,
    markSceneStatus: defaultMarkSceneStatus,
    checkpointSceneSuccess: defaultCheckpointSceneSuccess,
    persistStoryImageBytes: defaultPersistStoryImageBytes,
    generateSceneText: async (params) => {
      const res = await generateSceneTextBrowser(params);
      return { narration: res.narration, motionPrompt: res.motionPrompt };
    },
    saveToImageStudio: defaultSaveToImageStudio,
  };
}

/**
 * Registers the Firestore-backed lazy story fetcher on `assetBridge` so
 * reopened conversations referencing `story:<id>:scene:<n>` resolve seamlessly.
 */
export function initFirestoreStoryAssetBridge(): void {
  setGlobalStorySnapshotFetcher(async (storyId) => {
    const res = await defaultGetStory(storyId).catch(() => null);
    return res?.snapshot ?? null;
  });
}

/* ==================== TOOL 1: SEQUENTIAL BACKGROUND IMAGE GENERATION ==================== */

function mergeVisualBible(prompt: string, visualBible?: string | StoryVisualBible): string {
  const cleanPrompt = stripBase64DataUris(prompt).trim();
  if (!visualBible) return cleanPrompt;
  if (typeof visualBible === "object") {
    return prependVisualBibleToPrompt(cleanPrompt, visualBible);
  }
  const cleanBible = stripBase64DataUris(visualBible).trim();
  if (!cleanBible) return cleanPrompt;
  if (cleanPrompt.toLowerCase().includes(cleanBible.slice(0, 24).toLowerCase())) {
    return cleanPrompt;
  }
  return `[VISUAL BIBLE: ${cleanBible}] ${cleanPrompt}`;
}

async function resolveReferenceDataUrl(ref?: string): Promise<string | null> {
  if (!ref?.trim()) return null;
  const rec = await getMediaAssetRecord(ref);
  if (!rec) return null;
  if (rec.dataUrl && rec.dataUrl.startsWith("data:image/")) return rec.dataUrl;
  if (rec.blob && typeof FileReader !== "undefined") {
    return await new Promise<string | null>((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(rec.blob!);
    });
  }
  return null;
}

/**
 * Generates 1 or a sequence of scene images strictly sequentially (`Concurrency = 1`)
 * via the existing browser-direct BYOK Image pipeline, persists outputs to IndexedDB
 * (`asset:img:<id>` + `imageStore.ts` with `source: "chat-agent"`), and returns ONLY compact refs.
 */
export async function generateImagesBatch(
  input: GenerateImagesBatchInput,
  adapterOverride?: Partial<MediaToolsAdapter>,
): Promise<GenerateImagesBatchResult> {
  const adapter: MediaToolsAdapter = { ...getDefaultAdapter(), ...adapterOverride };
  const aspectRatio: StoryAspectRatio = input.aspectRatio ?? "9:16";
  const prompts = input.prompts
    .map((p, i) => ({
      prompt: stripBase64DataUris(p.prompt).trim(),
      label: (p.label?.trim() || `Visual ${i + 1}`).slice(0, 80),
    }))
    .filter((p) => p.prompt.length > 0)
    .slice(0, 12);

  const assets: CompactImageAssetHandle[] = [];
  const failed: Array<{ index: number; label: string; error: string }> = [];
  let aborted = false;

  let referenceDataUrl = await resolveReferenceDataUrl(input.referenceAssetRef);

  for (let i = 0; i < prompts.length; i += 1) {
    if (input.signal?.aborted) {
      aborted = true;
      break;
    }

    const item = prompts[i]!;
    input.onProgress?.({
      stage: "generating_image",
      current: i + 1,
      total: prompts.length,
      detail: item.label,
    });

    const enrichedPrompt = mergeVisualBible(item.prompt, input.visualBible);

    try {
      let generatedDataUrl = "";
      let provider = "direct";

      // Optional reference-image conditioning ONLY when active model supports it
      if (
        referenceDataUrl &&
        adapter.supportsReferenceConditioning &&
        adapter.editImageWithReference &&
        i > 0
      ) {
        try {
          const edited = await adapter.editImageWithReference(
            enrichedPrompt,
            referenceDataUrl,
            input.signal,
          );
          generatedDataUrl = edited.imageData;
          provider = edited.provider;
        } catch {
          // Gracefully fall back to standard direct generation if reference editing isn't supported
        }
      }

      if (!generatedDataUrl) {
        const res = await adapter.generateImage(enrichedPrompt, {
          aspectRatio,
          signal: input.signal,
        });
        generatedDataUrl = res.dataUrl;
        provider = res.provider;
      }

      const id = createAssetId("img");
      const saved = await saveMediaAsset({
        id,
        label: item.label,
        aspectRatio,
        provider,
        prompt: enrichedPrompt,
        source: generatedDataUrl,
      });

      // Keep the first generated image as optional conditioning reference if requested
      if (!referenceDataUrl && input.referenceAssetRef === "self:first" && generatedDataUrl.startsWith("data:image/")) {
        referenceDataUrl = generatedDataUrl;
      }

      // Persist permanently to IndexedDB Image Studio store (never raw Base64 in localStorage)
      if (input.saveToImageHistory !== false && adapter.saveToImageStudio) {
        const studioSource = saved.remoteUrl || generatedDataUrl;
        if (studioSource.startsWith("https://") || studioSource.startsWith("data:image/")) {
          await adapter.saveToImageStudio({
            id: saved.id,
            prompt: item.prompt.slice(0, 400),
            modelId: provider,
            aspectRatio,
            sourceChatId: input.sourceChatId,
            sourceChatTitle: input.sourceChatTitle,
            imageSource: studioSource,
          });
        }
      }

      assets.push({
        ref: makeImageAssetRef(saved.id),
        id: saved.id,
        label: saved.label,
        aspectRatio,
        provider,
      });
    } catch (err) {
      if (input.signal?.aborted) {
        aborted = true;
        break;
      }
      const message = err instanceof Error ? err.message : "Image generation failed.";
      failed.push({
        index: i,
        label: item.label,
        error: stripBase64DataUris(message).slice(0, 200),
      });
    }
  }

  return {
    ok: assets.length > 0 && !aborted,
    assets,
    failed,
    aborted,
  };
}

/** Alias matching prompt specification (`invoke_image_generation`). */
export const invokeImageGeneration = generateImagesBatch;

/* ==================== TOOL 2: MY STORIES PROGRAMMATIC TOOLS ==================== */

export async function listStories(
  adapterOverride?: Partial<MediaToolsAdapter>,
): Promise<StorySummaryHandle[]> {
  const adapter = { ...getDefaultAdapter(), ...adapterOverride };
  if (!adapter.listStories) return [];
  return adapter.listStories();
}

export async function getStory(
  input: { storyId: string },
  adapterOverride?: Partial<MediaToolsAdapter>,
): Promise<StoryDetailHandle | null> {
  const adapter = { ...getDefaultAdapter(), ...adapterOverride };
  if (!adapter.getStory) return null;
  const res = await adapter.getStory(input.storyId);
  return res?.story ?? null;
}

export async function createAndImportStory(
  input: CreateAndImportStoryInput,
  adapterOverride?: Partial<MediaToolsAdapter>,
): Promise<CreateAndImportStoryResult> {
  const adapter = { ...getDefaultAdapter(), ...adapterOverride };
  input.onProgress?.({ stage: "creating_story", detail: input.title });
  if (!adapter.createStoryWithScenes) {
    throw new Error("Story creation adapter is unavailable.");
  }
  return adapter.createStoryWithScenes(input);
}

/**
 * Generates or regenerates My Stories scene images strictly sequentially (`Concurrency = 1`)
 * with locked verbatim `visualBible` prepended to every scene prompt, checkpoint-per-scene
 * persistence into My Stories (NEVER into Image Studio), and AbortController stop support.
 */
export async function generateStoryImages(
  input: GenerateStoryImagesInput,
  adapterOverride?: Partial<MediaToolsAdapter>,
): Promise<GenerateStoryImagesResult> {
  const adapter: MediaToolsAdapter = { ...getDefaultAdapter(), ...adapterOverride };
  if (!adapter.getStory) {
    throw new Error("Story reader adapter is unavailable.");
  }

  input.onProgress?.({ stage: "loading_story", detail: input.storyId });
  const loaded = await adapter.getStory(input.storyId);
  if (!loaded) {
    throw new Error(`Story "${input.storyId}" not found.`);
  }

  const { story, snapshot } = loaded;
  const aspectRatio: StoryAspectRatio = input.aspectRatio ?? story.aspectRatio ?? "9:16";

  // Lock & persist concrete English Visual Bible BEFORE generating Scene 1 (including legacy stories)
  const lockedVisualBible = buildStoryVisualBible({
    storyName: story.storyName,
    script: story.script,
    characterTraits: story.characterTraits,
    existing: story.visualBible,
    override: input.visualBible,
  });
  if (!story.visualBible || input.visualBible) {
    await adapter.persistStoryVisualBible?.(story.storyId, lockedVisualBible);
  }

  const snapshotMap = new Map<number, StorySceneAssetEntry>();
  for (const entry of snapshot.scenes) {
    snapshotMap.set(entry.sceneNumber, { ...entry });
  }

  const targetSceneNumbers = new Set<number>();
  if (input.mode === "cover") {
    const firstNum = story.scenes[0]?.sceneNumber ?? 1;
    targetSceneNumbers.add(firstNum);
  } else if (input.mode === "specific_scenes") {
    for (const n of input.sceneNumbers ?? []) {
      const safe = Math.floor(n);
      if (safe >= 1) targetSceneNumbers.add(safe);
    }
  } else if (input.mode === "missing_only") {
    for (const sc of story.scenes) {
      const snap = snapshotMap.get(sc.sceneNumber);
      if (sc.status !== "done" || (!snap?.url && !snap?.blob)) {
        targetSceneNumbers.add(sc.sceneNumber);
      }
    }
  } else {
    // "all"
    for (const sc of story.scenes) {
      targetSceneNumbers.add(sc.sceneNumber);
    }
  }

  const scenesToRun = story.scenes.filter((sc) => targetSceneNumbers.has(sc.sceneNumber));
  const updatedScenes = story.scenes.map((sc) => ({ ...sc }));
  const failedSceneNumbers: number[] = [];
  let generatedCount = 0;
  let aborted = false;

  // Optional Scene 1 / cover reference conditioning ONLY when active model supports it
  let sceneOneReferenceDataUrl: string | null =
    snapshot.coverUrl && snapshot.coverUrl.startsWith("data:image/")
      ? snapshot.coverUrl
      : null;

  for (let i = 0; i < scenesToRun.length; i += 1) {
    if (input.signal?.aborted) {
      aborted = true;
      break;
    }

    const scene = scenesToRun[i]!;
    input.onProgress?.({
      stage: "generating_scene",
      current: i + 1,
      total: scenesToRun.length,
      detail: `Scene ${scene.sceneNumber}`,
    });

    await adapter.markSceneStatus?.(story.storyId, scene.id, "generating", "");

    const basePrompt =
      input.customPromptOverride?.trim() &&
      (input.mode === "specific_scenes" || input.mode === "cover")
        ? input.customPromptOverride.trim()
        : scene.prompt;
    const finalPrompt = prependVisualBibleToPrompt(basePrompt, lockedVisualBible);

    try {
      let generatedDataUrl = "";
      let provider = "direct";
      let sizeBytes = 0;

      if (
        sceneOneReferenceDataUrl &&
        scene.sceneNumber > 1 &&
        adapter.supportsReferenceConditioning &&
        adapter.editImageWithReference
      ) {
        try {
          const edited = await adapter.editImageWithReference(
            finalPrompt,
            sceneOneReferenceDataUrl,
            input.signal,
          );
          generatedDataUrl = edited.imageData;
          provider = edited.provider;
          sizeBytes = generatedDataUrl.length;
        } catch {
          // Clean fallback to text-only verbatim visualBible
        }
      }

      if (!generatedDataUrl) {
        const asset = await adapter.generateImage(finalPrompt, {
          aspectRatio,
          signal: input.signal,
        });
        generatedDataUrl = asset.dataUrl;
        provider = asset.provider;
        sizeBytes = asset.sizeBytes;
      }

      if (scene.sceneNumber === 1 && generatedDataUrl.startsWith("data:image/")) {
        sceneOneReferenceDataUrl = generatedDataUrl;
      }

      // Persist binary locally in assetBridge IndexedDB (for instant offline/video playback),
      // strictly separate from Image Studio's Recent Generations store.
      const localAsset = await saveMediaAsset({
        id: `story_${story.storyId}_s${scene.sceneNumber}`,
        label: `${story.storyName} — Scene ${scene.sceneNumber}`,
        aspectRatio,
        provider,
        prompt: finalPrompt,
        source: generatedDataUrl,
      }).catch(() => null);

      const persisted = adapter.persistStoryImageBytes
        ? await adapter.persistStoryImageBytes(
            story.storyId,
            generatedDataUrl,
            scene.sceneNumber,
            input.signal,
          )
        : {
            url: generatedDataUrl,
            sizeBytes,
            storagePath: `memory/${story.storyId}/scene-${scene.sceneNumber}`,
          };

      let narration = scene.narration;
      let motionPrompt = scene.motionPrompt;
      if ((!narration || !motionPrompt) && adapter.generateSceneText) {
        const textRes = await adapter
          .generateSceneText({
            scenePrompt: finalPrompt,
            sceneNumber: scene.sceneNumber,
            totalScenes: story.scenes.length,
            storyName: story.storyName,
          })
          .catch(() => null);
        if (textRes) {
          narration = narration || textRes.narration;
          motionPrompt = motionPrompt || textRes.motionPrompt;
        }
      }

      // Checkpoint immediately to My Stories store (so scenes 1..K survive if scene K+1 fails)
      await adapter.checkpointSceneSuccess?.(
        story.storyId,
        scene.id,
        scene.sceneNumber,
        {
          url: persisted.url,
          sizeBytes: persisted.sizeBytes,
          storagePath: persisted.storagePath,
          provider,
          thumbnailUrl: persisted.thumbnailUrl,
          publicId: persisted.publicId,
          folder: persisted.folder,
          narration,
          motionPrompt,
          prompt: finalPrompt,
        },
      );

      // Cache into assetBridge snapshot so Code Video / Video Edit resolves immediately
      snapshotMap.set(scene.sceneNumber, {
        sceneNumber: scene.sceneNumber,
        url: persisted.url,
        blob: localAsset?.blob,
        status: "done",
        narration,
        motionPrompt,
        prompt: finalPrompt,
      });

      const idxInList = updatedScenes.findIndex((s) => s.id === scene.id);
      if (idxInList >= 0) {
        updatedScenes[idxInList] = {
          ...updatedScenes[idxInList]!,
          status: "done",
          prompt: finalPrompt,
          narration,
          motionPrompt,
          error: undefined,
        };
      }

      generatedCount += 1;

      // Update live snapshot after every scene checkpoint
      const orderedEntries = Array.from(snapshotMap.values()).sort(
        (a, b) => a.sceneNumber - b.sceneNumber,
      );
      const coverEntry = orderedEntries.find((e) => (e.url || e.blob) && e.status !== "failed");
      registerStoryAssetSnapshot({
        storyId: story.storyId,
        storyName: story.storyName,
        coverUrl: coverEntry?.url,
        coverBlob: coverEntry?.blob,
        scenes: orderedEntries,
      });
    } catch (err) {
      if (input.signal?.aborted) {
        aborted = true;
        await adapter.markSceneStatus?.(story.storyId, scene.id, "pending", "");
        break;
      }
      const message = err instanceof Error ? err.message : "Scene generation failed.";
      await adapter.markSceneStatus?.(story.storyId, scene.id, "failed", message);
      failedSceneNumbers.push(scene.sceneNumber);

      const idxInList = updatedScenes.findIndex((s) => s.id === scene.id);
      if (idxInList >= 0) {
        updatedScenes[idxInList] = {
          ...updatedScenes[idxInList]!,
          status: "failed",
          error: stripBase64DataUris(message).slice(0, 200),
        };
      }
    }
  }

  return {
    ok: failedSceneNumbers.length === 0 && !aborted,
    storyId: story.storyId,
    storyName: story.storyName,
    aspectRatio,
    coverRef: makeStoryCoverRef(story.storyId),
    visualBible: lockedVisualBible,
    scenes: updatedScenes,
    generatedCount,
    failedSceneNumbers,
    aborted,
  };
}

/* ==================== TOOL 3: CROSS-TOOL VIDEO COMPOSITION ==================== */

export type VideoSceneAssetInput = {
  ref: string;
  headline?: string;
  subtitle?: string;
  durationSec?: number;
  kenBurns?: CodeVideoKenBurns;
};

const KEN_BURNS_CYCLE: readonly CodeVideoKenBurns[] = [
  "zoom-in",
  "pan-right",
  "zoom-out",
  "pan-left",
];

/**
 * Builds a complete, playable `CodeVideoSpec` referencing canonical lightweight
 * asset handles (`asset:img:<id>`, `story:<storyId>:scene:<n>`) with smooth Ken Burns
 * motion, subtle vignette/darkening gradient for Arabic/English text readability,
 * and ZERO raw Base64 blobs.
 */
export function buildCodeVideoSpecFromAssets(params: {
  title: string;
  aspectRatio?: CodeVideoAspectRatio;
  items: VideoSceneAssetInput[];
  fps?: number;
}): CodeVideoSpec {
  const aspectRatio: CodeVideoAspectRatio = params.aspectRatio ?? "9:16";
  const fps = params.fps ?? 30;
  const safeTitle = params.title.trim().slice(0, 90) || "YFactory Video";
  const transitions: Array<CodeVideoScene["transitionIn"]> = [
    "fade",
    "slide-up",
    "zoom",
    "slide-left",
  ];

  const scenes: CodeVideoScene[] = params.items.slice(0, 12).map((item, idx) => {
    const durationSec = Math.max(2.5, Math.min(8, item.durationSec ?? 4));
    const kenBurns = item.kenBurns ?? KEN_BURNS_CYCLE[idx % KEN_BURNS_CYCLE.length]!;
    const layers: CodeVideoScene["layers"] = [];

    if (idx === 0) {
      layers.push({
        type: "badge",
        text: safeTitle.slice(0, 36),
        x: 0.5,
        y: 0.12,
        animation: "scale-pop",
        delaySec: 0.1,
      });
    }

    if (item.headline?.trim()) {
      layers.push({
        type: "text",
        text: item.headline.trim().slice(0, 110),
        x: 0.5,
        y: aspectRatio === "16:9" ? 0.72 : 0.76,
        maxWidth: 0.86,
        fontSize: aspectRatio === "16:9" ? 42 : 44,
        fontWeight: 800,
        color: "#f4f4f5",
        align: "center",
        animation: idx % 2 === 0 ? "fade-up" : "scale-pop",
        delaySec: 0.25,
      });
    }

    if (item.subtitle?.trim()) {
      layers.push({
        type: "subtitle",
        text: item.subtitle.trim().slice(0, 160),
        startSec: 0.35,
        endSec: durationSec,
        y: aspectRatio === "16:9" ? 0.87 : 0.88,
      });
    }

    layers.push({
      type: "progress-bar",
      value: "video",
      y: 0.96,
      width: 0.86,
      height: 0.008,
    });

    return {
      id: `scene-${idx + 1}`,
      durationSec,
      transitionIn: idx === 0 ? "fade" : transitions[idx % transitions.length]!,
      backgroundOverride: {
        type: "image",
        src: item.ref,
        assetRef: item.ref,
        dim: 0.36,
        vignette: true,
        kenBurns,
      },
      layers,
    };
  });

  return {
    version: 1,
    title: safeTitle,
    aspectRatio,
    fps,
    palette: {
      primary: "#f0b24a",
      accent: "#ffd584",
      text: "#f4f4f5",
      mutedText: "#a1a1aa",
      surface: "#202024",
      background: "#141416",
    },
    background: {
      type: "gradient",
      colors: ["#141416", "#1d1c24"],
      angle: 145,
      animate: true,
    },
    scenes,
  };
}

/**
 * Builds an AI-First `VideoEdit` plan (`yfactory-edit`) directly from canonical
 * `asset:img:<id>` or `story:<storyId>:scene:<n>` handles with filters, pacing,
 * and timed Arabic/English captions.
 */
export function buildVideoEditPlanFromAssets(params: {
  title: string;
  summary?: string;
  aspectRatio?: CodeVideoAspectRatio;
  filter?: VideoEditFilter;
  items: VideoSceneAssetInput[];
}): AiVideoEditPlan {
  const aspectRatio: CodeVideoAspectRatio = params.aspectRatio ?? "9:16";
  const filter: VideoEditFilter = params.filter ?? "cinematic";
  const safeTitle = params.title.trim().slice(0, 80) || "YFactory Video Edit";

  const clips: AiVideoEditPlan["clips"] = [];
  const textOverlays: AiVideoEditPlan["textOverlays"] = [];
  let cursor = 0;

  params.items.slice(0, 16).forEach((item, idx) => {
    const dur = Math.max(2, Math.min(8, item.durationSec ?? 3.5));
    clips.push({
      source: item.ref,
      name: item.headline?.trim() || `Scene ${idx + 1}`,
      durationSec: dur,
      fitMode: "cover",
      filter,
      speed: 1,
    });

    const caption = item.subtitle?.trim() || item.headline?.trim();
    if (caption) {
      textOverlays.push({
        text: caption.slice(0, 160),
        startSec: Number((cursor + 0.25).toFixed(2)),
        durationSec: Number(Math.max(1.2, dur - 0.5).toFixed(2)),
        x: 0.5,
        y: 0.82,
        fontSize: 42,
        color: "#f4f4f5",
        bgStyle: "pill",
        animation: idx % 2 === 0 ? "slide-up" : "fade",
      });
    }
    cursor += dur;
  });

  return {
    title: safeTitle,
    summary: params.summary?.trim() || `${clips.length} scenes assembled`,
    aspectRatio,
    globalFilter: filter,
    globalSpeed: 1,
    clips,
    textOverlays,
  };
}
