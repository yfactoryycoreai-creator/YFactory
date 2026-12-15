import test from "node:test";
import assert from "node:assert/strict";
import {
  clearAssetDrawableCache,
  configureAssetBridge,
  createAssetUrlScope,
  getAssetBridgeStats,
  isCanonicalAssetRef,
  parseAssetRef,
  registerStoryAssetSnapshot,
  resolveAssetToDrawable,
  saveMediaAsset,
  stripBase64DataUris,
} from "./assetBridge";
import {
  buildCodeVideoSpecFromAssets,
  buildVideoEditPlanFromAssets,
  createAndImportStory,
  generateImagesBatch,
  generateStoryImages,
  type MediaToolsAdapter,
  type StoryDetailHandle,
} from "./mediaTools";
import { preloadCodeVideoMedia, parseCodeVideoSpec } from "../codeVideo";
import {
  buildProjectFromAiEditPlan,
  createVideoEditMediaCache,
  disposeVideoEditMediaCache,
  preloadVideoEditProjectMedia,
} from "../videoEdit";

const TINY_PNG_DATA_URL =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

function makeFakeDrawable(id: string, onClose?: () => void) {
  return {
    id,
    width: 720,
    height: 1280,
    naturalWidth: 720,
    naturalHeight: 1280,
    complete: true,
    close() {
      onClose?.();
    },
  } as unknown as ImageBitmap;
}

test("assetBridge resolves asset:img:*, story:*:scene:*, story:*:cover, chat:attachment:* and enforces LRU + URL cleanup", async () => {
  const revokedUrls: string[] = [];
  const closedDrawables: string[] = [];
  let urlSeq = 0;

  configureAssetBridge({
    maxLruEntries: 3,
    resetStores: true,
    hooks: {
      createObjectURL: () => `blob:test-url-${++urlSeq}`,
      revokeObjectURL: (u) => revokedUrls.push(u),
      decodeSource: async ({ ref }) => ({
        drawable: makeFakeDrawable(ref, () => closedDrawables.push(ref)),
        width: 720,
        height: 1280,
      }),
    },
  });

  // 1. Canonical ref parsing & validation
  assert.deepEqual(parseAssetRef("asset:img:hero_1"), {
    kind: "image",
    id: "hero_1",
    canonical: "asset:img:hero_1",
  });
  assert.deepEqual(parseAssetRef("asset:img_legacy1"), {
    kind: "image",
    id: "legacy1",
    canonical: "asset:img:legacy1",
  });
  assert.deepEqual(parseAssetRef("story:st_99:cover"), {
    kind: "story-cover",
    storyId: "st_99",
    canonical: "story:st_99:cover",
  });
  assert.deepEqual(parseAssetRef("story:st_99:scene:3"), {
    kind: "story-scene",
    storyId: "st_99",
    sceneNumber: 3,
    canonical: "story:st_99:scene:3",
  });
  assert.equal(parseAssetRef("story:st_99:scene:0"), null, "scene index must be 1-based");
  assert.equal(isCanonicalAssetRef("chat:attachment:0"), true);

  // 2. Store image asset as Blob & resolve
  const rec = await saveMediaAsset({
    id: "hero_1",
    label: "Hero",
    aspectRatio: "9:16",
    source: TINY_PNG_DATA_URL,
  });
  assert.equal(rec.ref, "asset:img:hero_1");

  const resolvedImg = await resolveAssetToDrawable("asset:img:hero_1");
  assert.ok(resolvedImg);
  assert.equal(resolvedImg.ref, "asset:img:hero_1");

  // 3. Register story snapshot & resolve cover + scene:2
  registerStoryAssetSnapshot({
    storyId: "st_99",
    storyName: "Desert Star",
    coverUrl: "https://cdn.example.com/cover.webp",
    scenes: [
      { sceneNumber: 1, url: "https://cdn.example.com/s1.webp", status: "done" },
      { sceneNumber: 2, url: "https://cdn.example.com/s2.webp", status: "done" },
    ],
  });

  const resolvedCover = await resolveAssetToDrawable("story:st_99:cover");
  assert.ok(resolvedCover);
  assert.equal(resolvedCover.ref, "story:st_99:cover");

  const resolvedScene2 = await resolveAssetToDrawable("story:st_99:scene:2");
  assert.ok(resolvedScene2);
  assert.equal(resolvedScene2.ref, "story:st_99:scene:2");

  // 4. Resolve chat:attachment:0 — exceeds maxLruEntries (3), evicting oldest (asset:img:hero_1)
  const resolvedChat = await resolveAssetToDrawable("chat:attachment:0", {
    context: {
      chatAttachments: [{ url: "https://cdn.example.com/att0.jpg" }],
    },
  });
  assert.ok(resolvedChat);
  assert.equal(resolvedChat.ref, "chat:attachment:0");

  assert.equal(getAssetBridgeStats().lruSize, 3);
  assert.ok(
    closedDrawables.includes("asset:img:hero_1"),
    "oldest LRU entry must be closed on eviction",
  );
  assert.ok(
    revokedUrls.length >= 1,
    "evicted Blob object URL must be revoked cleanly",
  );

  // 5. AssetUrlScope revokes all temporary URLs on dispose
  const scope = createAssetUrlScope();
  const scopedUrl = scope.createUrl(new Blob(["abc"], { type: "image/png" }));
  assert.equal(scope.size(), 1);
  scope.dispose();
  assert.equal(scope.size(), 0);
  assert.ok(revokedUrls.includes(scopedUrl));

  clearAssetDrawableCache();
  assert.equal(getAssetBridgeStats().lruSize, 0);
  assert.equal(getAssetBridgeStats().activeObjectUrlCount, 0);
});

test("Chained workflow: sequential Image generation (Concurrency=1, zero Base64) -> CodeVideoSpec resolution", async () => {
  configureAssetBridge({
    maxLruEntries: 12,
    resetStores: true,
    hooks: {
      createObjectURL: () => "blob:chained-img",
      revokeObjectURL: () => undefined,
      decodeSource: async ({ ref }) => ({
        drawable: makeFakeDrawable(ref),
        width: 720,
        height: 1280,
      }),
    },
  });

  let inFlight = 0;
  let maxConcurrency = 0;
  const receivedPrompts: string[] = [];

  const mockAdapter: Partial<MediaToolsAdapter> = {
    generateImage: async (prompt) => {
      inFlight += 1;
      maxConcurrency = Math.max(maxConcurrency, inFlight);
      receivedPrompts.push(prompt);
      await new Promise((r) => setTimeout(r, 5));
      inFlight -= 1;
      return {
        dataUrl: TINY_PNG_DATA_URL,
        provider: "gemini",
        sizeBytes: 128,
      };
    },
    mirrorToImageHistory: () => undefined,
  };

  const batch = await generateImagesBatch(
    {
      visualBible: "warm amber matte lighting, desert architecture",
      aspectRatio: "9:16",
      prompts: [
        { prompt: "Sunrise over dunes", label: "Intro" },
        { prompt: "Craftsman pouring Arabic coffee", label: "Craft" },
        { prompt: "Lanterns glowing at dusk", label: "Outro" },
      ],
    },
    mockAdapter,
  );

  assert.equal(batch.ok, true);
  assert.equal(maxConcurrency, 1, "Image batch must run strictly sequentially (Concurrency = 1)");
  assert.equal(batch.assets.length, 3);
  assert.ok(
    receivedPrompts.every((p) => p.includes("warm amber matte lighting")),
    "visualBible must be merged into every prompt",
  );

  // Ensure ZERO raw Base64 exists in returned handles or generated CodeVideoSpec JSON
  const batchJson = JSON.stringify(batch);
  assert.equal(batchJson.includes("data:image/"), false);
  assert.equal(stripBase64DataUris(TINY_PNG_DATA_URL), "[media-asset-omitted]");

  // Compose CodeVideoSpec from compact handles & preload via assetBridge
  const spec = buildCodeVideoSpecFromAssets({
    title: "إعلان القهوة العربية",
    aspectRatio: "9:16",
    items: batch.assets.map((a, idx) => ({
      ref: a.ref,
      headline: `مشهد ${idx + 1}`,
      subtitle: a.label,
      durationSec: 3.5,
    })),
  });

  const specJson = JSON.stringify(spec);
  assert.equal(specJson.includes("data:image/"), false, "CodeVideoSpec must contain zero Base64");

  const parsed = parseCodeVideoSpec(specJson);
  assert.equal(parsed.ok, true);
  if (!parsed.ok) return;

  const mediaMap = await preloadCodeVideoMedia(parsed.spec, []);
  assert.equal(mediaMap.size, 3);
  for (const asset of batch.assets) {
    assert.ok(mediaMap.has(asset.ref), `CodeVideo preloader should resolve ${asset.ref}`);
  }
});

test("Chained workflow: My Stories checkpoint-per-scene on scene 4 failure, missing_only recovery, and Video Edit assembly", async () => {
  const revokedUrls: string[] = [];
  let urlSeq = 0;

  configureAssetBridge({
    maxLruEntries: 12,
    resetStores: true,
    hooks: {
      createObjectURL: () => `blob:story-url-${++urlSeq}`,
      revokeObjectURL: (u) => revokedUrls.push(u),
      decodeSource: async ({ ref }) => ({
        drawable: makeFakeDrawable(ref),
        width: 1280,
        height: 720,
      }),
    },
  });

  // In-memory mock My Stories store to verify checkpoint-per-scene persistence
  const storeScenes = new Map<
    string,
    {
      sceneNumber: number;
      id: string;
      status: "pending" | "generating" | "done" | "failed";
      prompt: string;
      narration: string;
      motionPrompt: string;
      url: string;
      error?: string;
    }
  >();
  let storyTitle = "";
  let failScene4Once = true;

  const mockStoryAdapter: Partial<MediaToolsAdapter> = {
    createStoryWithScenes: async (input) => {
      storyTitle = input.title;
      const scenes = input.scenes.map((sc, i) => {
        const sceneNumber = i + 1;
        const id = `sc_${sceneNumber}`;
        storeScenes.set(id, {
          sceneNumber,
          id,
          status: "pending",
          prompt: sc.prompt,
          narration: sc.narration ?? "",
          motionPrompt: sc.motionPrompt ?? "",
          url: "",
        });
        return {
          sceneNumber,
          id,
          ref: `story:story_desert:scene:${sceneNumber}`,
          status: "pending" as const,
          prompt: sc.prompt,
          narration: sc.narration ?? "",
          motionPrompt: sc.motionPrompt ?? "",
        };
      });
      return {
        ok: true,
        storyId: "story_desert",
        storyName: storyTitle,
        aspectRatio: input.aspectRatio ?? "16:9",
        coverRef: "story:story_desert:cover",
        scenes,
      };
    },
    getStory: async (storyId) => {
      const ordered = Array.from(storeScenes.values()).sort(
        (a, b) => a.sceneNumber - b.sceneNumber,
      );
      const story: StoryDetailHandle = {
        storyId,
        storyName: storyTitle,
        script: "",
        aspectRatio: "16:9",
        targetCount: ordered.length,
        imageCount: ordered.filter((s) => s.status === "done").length,
        characterTraits: [],
        coverRef: `story:${storyId}:cover`,
        scenes: ordered.map((s) => ({
          sceneNumber: s.sceneNumber,
          id: s.id,
          ref: `story:${storyId}:scene:${s.sceneNumber}`,
          status: s.status,
          prompt: s.prompt,
          narration: s.narration,
          motionPrompt: s.motionPrompt,
          error: s.error,
        })),
      };
      return {
        story,
        snapshot: {
          storyId,
          storyName: storyTitle,
          coverUrl: ordered.find((s) => s.url)?.url,
          scenes: ordered.map((s) => ({
            sceneNumber: s.sceneNumber,
            url: s.url || undefined,
            status: s.status,
            narration: s.narration,
            motionPrompt: s.motionPrompt,
            prompt: s.prompt,
          })),
        },
      };
    },
    markSceneStatus: async (_storyId, sceneId, status, error) => {
      const rec = storeScenes.get(sceneId);
      if (rec) {
        rec.status = status;
        rec.error = error;
      }
    },
    generateImage: async (prompt) => {
      if (prompt.includes("Scene 4") && failScene4Once) {
        failScene4Once = false;
        throw new Error("Simulated provider timeout on scene 4");
      }
      return {
        dataUrl: TINY_PNG_DATA_URL,
        provider: "gemini",
        sizeBytes: 256,
      };
    },
    persistStoryImageBytes: async (storyId, _dataUrl, sceneNumber) => ({
      url: `https://cdn.example.com/${storyId}/scene-${sceneNumber}.webp`,
      sizeBytes: 256,
      storagePath: `cloudinary/${storyId}/scene-${sceneNumber}`,
    }),
    checkpointSceneSuccess: async (_storyId, sceneId, _sceneNumber, payload) => {
      const rec = storeScenes.get(sceneId);
      if (rec) {
        rec.status = "done";
        rec.url = payload.url;
        rec.narration = payload.narration;
        rec.motionPrompt = payload.motionPrompt;
        rec.error = undefined;
      }
    },
    generateSceneText: async ({ sceneNumber }) => ({
      narration: `Narration ${sceneNumber}`,
      motionPrompt: "gentle zoom",
    }),
  };

  // Step A: Create 4-scene story in My Stories
  const created = await createAndImportStory(
    {
      title: "رحلة النجوم",
      language: "ar",
      aspectRatio: "16:9",
      scenes: [
        { prompt: "Scene 1 desert night", narration: "في ليلة هادئة" },
        { prompt: "Scene 2 camel caravan", narration: "بدأت القافلة المسير" },
        { prompt: "Scene 3 oasis reflection", narration: "وظهرت الواحة" },
        { prompt: "Scene 4 golden dawn", narration: "وأشرق الفجر الذهبي" },
      ],
    },
    mockStoryAdapter,
  );
  assert.equal(created.scenes.length, 4);

  // Step B: Run generation — scene 4 fails, scenes 1..3 MUST remain checkpointed!
  const firstRun = await generateStoryImages(
    { storyId: created.storyId, mode: "all" },
    mockStoryAdapter,
  );
  assert.equal(firstRun.ok, false);
  assert.equal(firstRun.generatedCount, 3);
  assert.deepEqual(firstRun.failedSceneNumbers, [4]);
  assert.equal(storeScenes.get("sc_1")?.status, "done");
  assert.equal(storeScenes.get("sc_2")?.status, "done");
  assert.equal(storeScenes.get("sc_3")?.status, "done");
  assert.equal(storeScenes.get("sc_4")?.status, "failed");

  // Step C: Resume with mode = "missing_only" — ONLY scene 4 runs and succeeds!
  const recoveryRun = await generateStoryImages(
    { storyId: created.storyId, mode: "missing_only" },
    mockStoryAdapter,
  );
  assert.equal(recoveryRun.ok, true);
  assert.equal(recoveryRun.generatedCount, 1, "missing_only must only generate the 1 failed scene");
  assert.deepEqual(recoveryRun.failedSceneNumbers, []);
  assert.equal(storeScenes.get("sc_4")?.status, "done");

  // Step D: Assemble directly into Video Edit project referencing story:<id>:scene:<n>
  const editPlan = buildVideoEditPlanFromAssets({
    title: recoveryRun.storyName,
    aspectRatio: recoveryRun.aspectRatio,
    filter: "cinematic",
    items: recoveryRun.scenes.map((sc) => ({
      ref: sc.ref,
      headline: `المشهد ${sc.sceneNumber}`,
      subtitle: sc.narration,
      durationSec: 3.5,
    })),
  });

  const editProject = buildProjectFromAiEditPlan(editPlan);
  assert.equal(editProject.tracks.videoTrack.length, 4);
  assert.equal(editProject.tracks.overlayTrack.length, 4);
  assert.equal(editProject.tracks.videoTrack[0]?.url, "story:story_desert:scene:1");
  assert.equal(editProject.tracks.videoTrack[3]?.url, "story:story_desert:scene:4");

  const mediaCache = createVideoEditMediaCache();
  await preloadVideoEditProjectMedia(editProject, mediaCache);
  assert.equal(mediaCache.images.size, 4, "Video Edit preloader must resolve all 4 story scene refs");

  disposeVideoEditMediaCache(mediaCache);
  assert.equal(mediaCache.images.size, 0);
  assert.equal(mediaCache.urlScope.size(), 0);
});
