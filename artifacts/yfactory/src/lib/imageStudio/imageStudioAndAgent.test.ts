import test from "node:test";
import assert from "node:assert/strict";
import {
  deleteStudioImage,
  getStudioImageById,
  listStudioImages,
  resetImageStoreForTests,
  saveStudioImage,
  toggleStudioImageSaved,
} from "./imageStore";
import {
  extractAgentCommand,
  resolveEffectivePermissions,
  DEFAULT_CHAT_PERMISSIONS,
} from "../chatAgent";
import {
  configureAssetBridge,
  resolveAssetToDrawable,
  registerStoryAssetSnapshot,
} from "../agent/assetBridge";
import {
  buildCodeVideoSpecFromAssets,
  buildVideoEditPlanFromAssets,
  generateImagesBatch,
  generateStoryImages,
  prependVisualBibleToPrompt,
  type MediaToolsAdapter,
  type StoryDetailHandle,
} from "../agent/mediaTools";
import { parseCodeVideoSpec, preloadCodeVideoMedia } from "../codeVideo";
import {
  buildProjectFromAiEditPlan,
  createVideoEditMediaCache,
  disposeVideoEditMediaCache,
  preloadVideoEditProjectMedia,
} from "../videoEdit";
import type { StoryVisualBible } from "../stories";

const TINY_PNG_DATA_URL =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

function makeFakeDrawable(id: string) {
  return {
    id,
    width: 1024,
    height: 1024,
    naturalWidth: 1024,
    naturalHeight: 1024,
    complete: true,
    close() {
      // noop
    },
  } as unknown as ImageBitmap;
}

test("1. imageStore.ts persistent save, read, filter, chat-source linking, savedToFactory toggle, and delete", async () => {
  resetImageStoreForTests();

  const studioImg = await saveStudioImage({
    id: "studio_1",
    createdAt: 1000,
    prompt: "Desert castle at sunset",
    modelId: "agnes",
    aspectRatio: "16:9",
    mode: "create",
    source: "studio",
    savedToFactory: false,
    imageSource: TINY_PNG_DATA_URL,
  });

  const chatImg = await saveStudioImage({
    id: "chat_1",
    createdAt: 2000,
    prompt: "Minimalist espresso machine ad",
    modelId: "openai",
    aspectRatio: "3:4",
    mode: "create",
    source: "chat-agent",
    sourceChatId: "conv_abc_123",
    sourceChatTitle: "Coffee Brand Launch",
    savedToFactory: false,
    imageSource: TINY_PNG_DATA_URL,
  });

  assert.equal(studioImg.aspectRatio, "16:9");
  assert.equal(studioImg.width, 1344);
  assert.equal(studioImg.height, 756);
  assert.ok(studioImg.blob instanceof Blob);

  assert.equal(chatImg.source, "chat-agent");
  assert.equal(chatImg.sourceChatId, "conv_abc_123");
  assert.equal(chatImg.sourceChatTitle, "Coffee Brand Launch");
  assert.equal(chatImg.aspectRatio, "3:4");

  // All filter returns newest first
  const all = await listStudioImages({ filter: "all" });
  assert.equal(all.length, 2);
  assert.equal(all[0]?.id, "chat_1");
  assert.equal(all[1]?.id, "studio_1");

  // From Chat filter
  const fromChat = await listStudioImages({ filter: "chat-agent" });
  assert.equal(fromChat.length, 1);
  assert.equal(fromChat[0]?.sourceChatId, "conv_abc_123");

  // Saved filter toggles cleanly without deleting unsaved items
  assert.equal((await listStudioImages({ filter: "saved" })).length, 0);
  await toggleStudioImageSaved("chat_1", true);
  const savedOnly = await listStudioImages({ filter: "saved" });
  assert.equal(savedOnly.length, 1);
  assert.equal(savedOnly[0]?.id, "chat_1");
  assert.ok(await getStudioImageById("studio_1"), "unsaved item must remain persisted");

  // Explicit delete removes only the targeted item
  const deleted = await deleteStudioImage("studio_1");
  assert.equal(deleted, true);
  assert.equal(await getStudioImageById("studio_1"), null);
  assert.equal((await listStudioImages({ filter: "all" })).length, 1);
});

test("2. Legacy Image Agent hijack disabled and clean destination routing (Image Studio vs My Stories)", async () => {
  resetImageStoreForTests();

  // extractAgentCommand MUST NOT hijack empty replies with a forced generate_image command
  const imagePerm = resolveEffectivePermissions({
    ...DEFAULT_CHAT_PERMISSIONS,
    image: true,
  });
  const noHijack = extractAgentCommand("", imagePerm, "Draw a sunset", null);
  assert.equal(noHijack.command, null, "empty reply must not trigger legacy Image Agent hijack");

  // Standalone chat image batch routes into imageStore with sourceChatId/sourceChatTitle
  const batchRes = await generateImagesBatch(
    {
      prompts: [{ prompt: "Golden sand dunes", label: "Dunes" }],
      aspectRatio: "1:1",
      sourceChatId: "conv_999",
      sourceChatTitle: "Desert Posters",
    },
    {
      generateImage: async () => ({
        dataUrl: TINY_PNG_DATA_URL,
        provider: "agnes",
        sizeBytes: 68,
      }),
    },
  );
  assert.equal(batchRes.ok, true);
  assert.equal(batchRes.assets.length, 1);
  const storedInStudio = await listStudioImages({ filter: "chat-agent" });
  assert.equal(storedInStudio.length, 1);
  assert.equal(storedInStudio[0]?.sourceChatId, "conv_999");
  assert.equal(storedInStudio[0]?.sourceChatTitle, "Desert Posters");

  // Story scenes route ONLY to My Stories and MUST NOT pollute Image Studio
  resetImageStoreForTests();
  const storyId = "st_routing_test";
  const story: StoryDetailHandle = {
    storyId,
    storyName: "رحلة الروبوت الرسام",
    script: "روبوت صغير يرسم النجوم في الصحراء",
    aspectRatio: "9:16",
    targetCount: 2,
    imageCount: 0,
    characterTraits: [],
    coverRef: `story:${storyId}:cover`,
    scenes: [
      { sceneNumber: 1, id: "s1", ref: `story:${storyId}:scene:1`, status: "pending", prompt: "Robot holds a glowing brush", narration: "المشهد الأول", motionPrompt: "" },
      { sceneNumber: 2, id: "s2", ref: `story:${storyId}:scene:2`, status: "pending", prompt: "Robot paints stars in the sky", narration: "المشهد الثاني", motionPrompt: "" },
    ],
  };

  const storyRes = await generateStoryImages(
    { storyId, mode: "all" },
    {
      getStory: async () => ({
        story,
        snapshot: { storyId, storyName: story.storyName, scenes: [] },
      }),
      generateImage: async () => ({
        dataUrl: TINY_PNG_DATA_URL,
        provider: "agnes",
        sizeBytes: 68,
      }),
      persistStoryVisualBible: async () => undefined,
      markSceneStatus: async () => undefined,
      checkpointSceneSuccess: async () => undefined,
      persistStoryImageBytes: async (_sid, _url, num) => ({
        url: `https://cdn.example.com/${storyId}/scene-${num}.webp`,
        sizeBytes: 512,
        storagePath: `cloudinary/${storyId}/scene-${num}`,
      }),
      generateSceneText: async () => ({ narration: "سرد", motionPrompt: "slow zoom" }),
    },
  );

  assert.equal(storyRes.ok, true);
  assert.equal(storyRes.generatedCount, 2);
  assert.equal(
    (await listStudioImages({ filter: "all" })).length,
    0,
    "My Stories scenes must NEVER be dumped into Image Studio Recent generations",
  );
});

test("3. Locked verbatim Visual Bible prepended on every scene (including legacy stories) + checkpoint-per-scene recovery", async () => {
  const storyId = "st_legacy_robot";
  let persistedBible: StoryVisualBible | null = null;
  const capturedPrompts: string[] = [];
  const checkpointed: number[] = [];
  let failScene2Once = true;

  const storyState: StoryDetailHandle = {
    storyId,
    storyName: "رحلة الروبوت الرسام",
    script: "روبوت صغير نحاسي يحمل فرشاة رسم مضيئة",
    aspectRatio: "9:16",
    targetCount: 3,
    imageCount: 0,
    characterTraits: [],
    coverRef: `story:${storyId}:cover`,
    // Intentionally NO visualBible (legacy story!)
    scenes: [
      { sceneNumber: 1, id: "sc1", ref: `story:${storyId}:scene:1`, status: "pending", prompt: "Opening workshop scene", narration: "1", motionPrompt: "" },
      { sceneNumber: 2, id: "sc2", ref: `story:${storyId}:scene:2`, status: "pending", prompt: "Crossing golden dunes", narration: "2", motionPrompt: "" },
      { sceneNumber: 3, id: "sc3", ref: `story:${storyId}:scene:3`, status: "pending", prompt: "Painting the night sky", narration: "3", motionPrompt: "" },
    ],
  };
  const sceneUrls = new Map<number, string>();

  const adapter: Partial<MediaToolsAdapter> = {
    supportsReferenceConditioning: false,
    getStory: async () => ({
      story: {
        ...storyState,
        ...(persistedBible ? { visualBible: persistedBible } : {}),
        scenes: storyState.scenes.map((s) => ({ ...s })),
      },
      snapshot: {
        storyId,
        storyName: storyState.storyName,
        scenes: storyState.scenes.map((s) => ({
          sceneNumber: s.sceneNumber,
          url: sceneUrls.get(s.sceneNumber),
          status: s.status,
        })),
      },
    }),
    persistStoryVisualBible: async (_sid, vb) => {
      persistedBible = vb;
    },
    generateImage: async (prompt) => {
      capturedPrompts.push(prompt);
      if (prompt.includes("Crossing golden dunes") && failScene2Once) {
        failScene2Once = false;
        throw new Error("Simulated transient 503 on Scene 2");
      }
      return { dataUrl: TINY_PNG_DATA_URL, provider: "agnes", sizeBytes: 68 };
    },
    markSceneStatus: async (_sid, sceneId, status, error) => {
      const hit = storyState.scenes.find((s) => s.id === sceneId);
      if (hit) {
        hit.status = status;
        hit.error = error || undefined;
      }
    },
    checkpointSceneSuccess: async (_sid, sceneId, sceneNumber, payload) => {
      checkpointed.push(sceneNumber);
      sceneUrls.set(sceneNumber, payload.url);
      const hit = storyState.scenes.find((s) => s.id === sceneId);
      if (hit) {
        hit.status = "done";
        hit.prompt = payload.prompt ?? hit.prompt;
      }
    },
    persistStoryImageBytes: async (_sid, _url, num) => ({
      url: `https://cdn.example.com/${storyId}/scene-${num}.webp`,
      sizeBytes: 1024,
      storagePath: `cloudinary/${storyId}/scene-${num}`,
    }),
    generateSceneText: async () => ({ narration: "سرد", motionPrompt: "zoom" }),
  };

  // Run 1: Scene 2 fails, Scenes 1 and 3 checkpoint cleanly, Visual Bible is persisted before Scene 1
  const run1 = await generateStoryImages({ storyId, mode: "all" }, adapter);
  assert.ok(persistedBible !== null, "Legacy story must auto-generate and persist visualBible");
  assert.ok(persistedBible!.characterSheet.length > 10);
  assert.ok(persistedBible!.artStyle.length > 10);
  assert.deepEqual(run1.failedSceneNumbers, [2]);
  assert.deepEqual(checkpointed, [1, 3]);

  // Every prompt sent to the model MUST start with the verbatim Visual Bible prefix
  const expectedPrefix = `[CHARACTER SHEET: ${persistedBible!.characterSheet}] [ART STYLE: ${persistedBible!.artStyle}]`;
  for (const p of capturedPrompts) {
    assert.ok(p.startsWith(expectedPrefix), `Prompt missing verbatim Visual Bible prefix: ${p}`);
  }

  // Run 2: missing_only recovers ONLY Scene 2 using the exact same locked visualBible
  const run2 = await generateStoryImages({ storyId, mode: "missing_only" }, adapter);
  assert.equal(run2.ok, true);
  assert.equal(run2.generatedCount, 1);
  assert.deepEqual(checkpointed, [1, 3, 2]);
  assert.ok(
    prependVisualBibleToPrompt("Final scene", persistedBible!).startsWith(expectedPrefix),
  );
});

test("4. assetBridge resolves imageStore asset:img:* and story:*:scene:* into Code Video & Video Edit", async () => {
  resetImageStoreForTests();
  configureAssetBridge({
    maxLruEntries: 6,
    resetStores: true,
    hooks: {
      createObjectURL: () => "blob:test-studio-url",
      revokeObjectURL: () => undefined,
      decodeSource: async ({ ref }) => ({
        drawable: makeFakeDrawable(ref),
        width: 1024,
        height: 1024,
      }),
    },
  });

  // Save directly in imageStore.ts (not saveMediaAsset) and verify assetBridge resolves it!
  const studioImg = await saveStudioImage({
    id: "studio_bridge_1",
    prompt: "Cinematic product shot",
    modelId: "agnes",
    aspectRatio: "9:16",
    mode: "create",
    source: "studio",
    imageSource: TINY_PNG_DATA_URL,
  });

  const resolvedStudio = await resolveAssetToDrawable(`asset:img:${studioImg.id}`);
  assert.ok(resolvedStudio, "assetBridge must resolve images saved in imageStore.ts");
  assert.equal(resolvedStudio.ref, `asset:img:${studioImg.id}`);

  // Register a story scene and wire both into Code Video & Video Edit
  registerStoryAssetSnapshot({
    storyId: "st_video_1",
    storyName: "Space Journey",
    coverUrl: "https://cdn.example.com/st_video_1/s1.webp",
    scenes: [
      { sceneNumber: 1, url: "https://cdn.example.com/st_video_1/s1.webp", status: "done" },
    ],
  });

  const spec = buildCodeVideoSpecFromAssets({
    title: "Bridge Showcase",
    aspectRatio: "9:16",
    items: [
      { ref: `asset:img:${studioImg.id}`, headline: "Studio Asset", durationSec: 3.5 },
      { ref: "story:st_video_1:scene:1", headline: "Story Scene 1", durationSec: 4 },
    ],
  });
  const parsed = parseCodeVideoSpec(JSON.stringify(spec));
  assert.ok(parsed.spec);
  const preloadedCodeVideo = await preloadCodeVideoMedia(parsed.spec, []);
  assert.ok(preloadedCodeVideo.get(`asset:img:${studioImg.id}`));
  assert.ok(preloadedCodeVideo.get("story:st_video_1:scene:1"));

  const editPlan = buildVideoEditPlanFromAssets({
    title: "Bridge Edit",
    aspectRatio: "9:16",
    items: [
      { ref: `asset:img:${studioImg.id}`, headline: "Studio Asset", durationSec: 3 },
      { ref: "story:st_video_1:scene:1", headline: "Story Scene 1", durationSec: 3 },
    ],
  });
  const project = buildProjectFromAiEditPlan(editPlan, []);
  const cache = createVideoEditMediaCache();
  await preloadVideoEditProjectMedia(project, cache);
  assert.ok(cache.images.get(`asset:img:${studioImg.id}`));
  assert.ok(cache.images.get("story:st_video_1:scene:1"));
  disposeVideoEditMediaCache(cache);
});
