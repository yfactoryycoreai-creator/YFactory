import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  AUDIO_PRESETS,
  ZZFX_SFX_PRESETS,
  validateAudioBlueprint,
} from "./audioEngine";
import {
  YMOTION_TEMPLATES,
  importStoryToYMotionProject,
  parseAndRepairBlueprintBatch,
  planBatchesForDuration,
} from "./blueprintEngine";
import { runChunkedSceneExportLoop } from "./chunkedExporter";
import {
  createPersistentMemoryLibrary,
  type YMotionLibraryItem,
} from "./db";

describe("YMotion Studio Behavioral Suite", () => {
  it("Test 2: 10-minute (600s) blueprint batching repairs malformed weak-model JSON and validates Tone.js/ZzFX audio presets", () => {
    const plan = planBatchesForDuration(600);
    assert.equal(plan.totalDurationSec, 600);
    assert.ok(plan.totalScenes >= 40 && plan.totalScenes <= 60, `Expected 40-60 scenes, got ${plan.totalScenes}`);
    assert.ok(plan.batches.length >= 8, `Expected >= 8 batches of 5 scenes, got ${plan.batches.length}`);
    assert.ok(YMOTION_TEMPLATES.length >= 12, "Must ship 12+ battle-tested pro motion templates");

    // Simulate malformed weak-model output: markdown fence + trailing comma + truncated 3rd scene + missing 4th/5th scenes
    const malformedWeakModelJson = `
      \`\`\`json
      [
        {"caption": "مقدمة سريعة", "durationSec": 12, "engine": "three_anime", "templateId": "anime_speed_impact", "audioCue": "anime_impact",},
        {"caption": "المشهد الثاني", "durationSec": "invalid", "engine": "broken_engine", "audioCue": "invalid_sfx"},
        {"caption": "مشهد مقطوع"
      \`\`\`
    `;

    const { scenes, repairedCount } = parseAndRepairBlueprintBatch(malformedWeakModelJson, {
      startSceneIndex: 0,
      expectedCount: 5,
      defaultDurationSec: plan.sceneDurationSec,
      topic: "قصة تقنية عربية",
      language: "ar",
      defaultEngine: "animejs",
    });

    assert.equal(scenes.length, 5, "Batch repair must always produce exact expected batch size");
    assert.ok(repairedCount >= 3, "Malformed fields and missing scenes must be cleanly repaired");
    assert.equal(scenes[0].engine, "three_anime");
    assert.equal(scenes[1].engine, "animejs");
    assert.ok(scenes.every((s) => s.durationSec >= 4 && s.durationSec <= 20));

    // Validate all 6 Tone.js presets + ZzFX SFX cues + invalid audio config repair
    const presetKeys = Object.keys(AUDIO_PRESETS);
    assert.equal(presetKeys.length, 6, "Must ship 6 tested Tone.js audio presets");
    assert.ok(Object.keys(ZZFX_SFX_PRESETS).length >= 5, "Must ship ZzFX procedural SFX presets");

    const audioCheck = validateAudioBlueprint(
      {
        presetId: "nonexistent_preset" as never,
        bpm: 999,
        musicVolume: 5,
        sfxVolume: -1,
        cues: [{ id: "c1", timeSec: 9999, sfx: "bad_sfx" as never, gain: 2 }],
      },
      600,
    );
    assert.equal(audioCheck.valid, false);
    assert.equal(audioCheck.repairedConfig.presetId, "modern_tech_ad");
    assert.equal(audioCheck.repairedConfig.bpm, 200);
    assert.equal(audioCheck.repairedConfig.musicVolume, 1);
    assert.equal(audioCheck.repairedConfig.sfxVolume, 0);
    assert.equal(audioCheck.repairedConfig.cues[0].timeSec, 600);
  });

  it("Test 3: Persistent My Videos library survives reload/rehydration and NEVER deletes unless explicitly removed", async () => {
    const durableBackingMap = new Map<string, YMotionLibraryItem>();
    const session1 = createPersistentMemoryLibrary(durableBackingMap);

    const now = Date.now();
    await session1.save({
      id: "vid_exp_1",
      kind: "exported",
      title: "Anime Intro 60s",
      projectId: "prj_1",
      durationSec: 60,
      aspectRatio: "9:16",
      engine: "three_anime",
      mimeType: "video/mp4",
      sizeBytes: 4_200_000,
      createdAt: now - 2000,
      updatedAt: now - 1000,
    });
    await session1.save({
      id: "proj_1",
      kind: "project",
      title: "Draft Tech Ad",
      projectId: "prj_1",
      durationSec: 30,
      aspectRatio: "16:9",
      engine: "animejs",
      mimeType: "application/json",
      sizeBytes: 12_000,
      createdAt: now - 1000,
      updatedAt: now,
    });

    // Simulate full page reload / app restart by instantiating a brand new repository over the same durable store
    const session2 = createPersistentMemoryLibrary(durableBackingMap);
    const allAfterReload = await session2.list("all");
    assert.equal(allAfterReload.length, 2, "Items must never be auto-deleted on exit/reload");
    assert.equal(allAfterReload[0].id, "proj_1", "Most recently updated item appears first");

    const exportedOnly = await session2.list("exported");
    assert.equal(exportedOnly.length, 1);
    assert.equal(exportedOnly[0].aspectRatio, "9:16");

    // Rename persists
    await session2.rename("vid_exp_1", "Anime Intro Final Cut");
    const renamed = await session2.get("vid_exp_1");
    assert.equal(renamed?.title, "Anime Intro Final Cut");

    // Explicit delete removes only the targeted item
    await session2.remove("proj_1");
    const remaining = await session2.list("all");
    assert.equal(remaining.length, 1);
    assert.equal(remaining[0].id, "vid_exp_1");
  });

  it("Test 4: My Stories import builds ordered scenes and chunked exporter tracks monotonic progress + clean cancellation", async () => {
    const imported = importStoryToYMotionProject(
      {
        id: "story_42",
        storyName: "رحلة إلى المريخ",
        script: "الفصل الأول\n\nالفصل الثاني\n\nالفصل الثالث",
        aspectRatio: "9:16",
      },
      [
        { id: "img_3", index: 2, url: "https://example.com/3.jpg", imageUrl: "https://example.com/3.jpg", narration: "الهبوط. هبطت المركبة.", prompt: "mars landing" },
        { id: "img_1", index: 0, url: "https://example.com/1.jpg", imageUrl: "https://example.com/1.jpg", narration: "الانطلاق. بدأت الرحلة.", prompt: "rocket launch" },
        { id: "img_2", index: 1, url: "https://example.com/2.jpg", imageUrl: "https://example.com/2.jpg", narration: "المدار. في الفضاء.", prompt: "orbit" },
      ],
    );

    assert.equal(imported.sourceStoryId, "story_42");
    assert.equal(imported.language, "ar");
    assert.equal(imported.aspectRatio, "9:16");
    assert.deepEqual(
      imported.scenes.map((s) => s.caption),
      ["الانطلاق", "المدار", "الهبوط"],
      "Imported story scenes must be strictly ordered by sceneIndex",
    );
    assert.ok((imported.timelineSteps?.length ?? 0) >= 1, "Story import must record a unified Summary timeline step");

    // Chunked exporter monotonic progress test
    const progressEvents: number[] = [];
    const fullRun = await runChunkedSceneExportLoop(imported.scenes, {
      onProgress: (p) => progressEvents.push(p.percent),
      processScene: async () => {},
    });
    assert.equal(fullRun.cancelled, false);
    assert.equal(fullRun.completedScenes, 3);
    assert.equal(progressEvents[progressEvents.length - 1], 100);
    for (let i = 1; i < progressEvents.length; i++) {
      assert.ok(progressEvents[i] >= progressEvents[i - 1], "Export progress must be monotonic");
    }

    // Clean cancellation test
    const ac = new AbortController();
    const cancelRun = await runChunkedSceneExportLoop(imported.scenes, {
      signal: ac.signal,
      processScene: async (_scene, idx) => {
        if (idx === 0) ac.abort();
      },
    });
    assert.equal(cancelRun.cancelled, true);
    assert.ok(cancelRun.completedScenes < imported.scenes.length);
  });

  it("Test 5: Real AI YMotion generator calls provider transport with prompt, multi-select tools, and aspect ratio, and extracts runnable HTML", async () => {
    const {
      generateYMotionHtmlWithAi,
      extractRunnableMotionHtml,
      toggleYMotionTool,
    } = await import("./motionAiGenerator");

    // Multi-select tool toggling: combine Three.js 3D + Anime FX + Audio SFX simultaneously
    let tools = toggleYMotionTool(["auto"], "three3d");
    assert.deepEqual(tools, ["three3d"]);
    tools = toggleYMotionTool(tools, "anime_fx");
    tools = toggleYMotionTool(tools, "audio_sfx");
    assert.deepEqual(tools, ["three3d", "anime_fx", "audio_sfx"]);
    // Toggling one off keeps the rest
    tools = toggleYMotionTool(tools, "anime_fx");
    assert.deepEqual(tools, ["three3d", "audio_sfx"]);
    // Selecting Auto resets cleanly
    assert.deepEqual(toggleYMotionTool(tools, "auto"), ["auto"]);

    // Verify real AI transport invocation (no hardcoded dummy templates)
    let capturedPrompt = "";
    let capturedSystem = "";
    let transportCalled = false;
    const timelineSnapshots: number[] = [];

    const result = await generateYMotionHtmlWithAi({
      prompt: "Naruto vs Saitama anime fight",
      aspectRatio: "9:16",
      tools: ["three3d", "anime_fx", "audio_sfx"],
      language: "en",
      resolveTarget: async () => ({
        providerId: "gemini",
        model: "gemini-2.5-flash",
        keys: [{ id: "k1", apiKey: "test-key" }],
        openRouterKeys: [],
      }),
      transport: async (params) => {
        transportCalled = true;
        capturedSystem = params.messages[0]?.content ?? "";
        capturedPrompt = params.messages[1]?.content ?? "";
        params.onReasoningDelta?.("Choreographing Naruto vs Saitama clash");
        const htmlReply = [
          "```html",
          "<!DOCTYPE html><html><body><canvas id='stage'></canvas><script>",
          "window.__YMOTION_API__ = { play(){}, pause(){}, restart(){}, seek(t){} };",
          "</script></body></html>",
          "```",
        ].join("\n");
        params.onDelta?.(htmlReply);
        return {
          reply: htmlReply,
          toolCalls: [],
          keyIdUsed: "k1",
          usedFallback: "none",
        };
      },
      onTimelineUpdate: (steps) => {
        timelineSnapshots.push(steps.length);
      },
    });

    assert.equal(transportCalled, true, "Must invoke real AI provider transport");
    assert.ok(capturedPrompt.includes("Naruto vs Saitama anime fight"));
    assert.ok(capturedPrompt.includes("9:16"));
    assert.ok(capturedSystem.includes("Three.js 3D"));
    assert.ok(capturedSystem.includes("Anime FX"));
    assert.ok(capturedSystem.includes("Audio SFX"));
    assert.ok(result.html.includes("<!DOCTYPE html>"));
    assert.ok(result.html.includes("__YMOTION_API__"));
    assert.ok(result.html.includes("ymotion:control"), "Must include postMessage control bridge");
    assert.ok(timelineSnapshots.length >= 2, "Must stream real timeline steps");

    // Non-HTML / empty replies MUST throw (zero fake template fallback)
    assert.throws(() => extractRunnableMotionHtml(""));
    assert.throws(() => extractRunnableMotionHtml("Sorry, I cannot do that."));
  });

  it("Test 6: Deleting a saved motion video permanently removes it from persistent store", async () => {
    const store = new Map<string, YMotionLibraryItem>();
    const repo = createPersistentMemoryLibrary(store);
    const now = Date.now();
    await repo.save({
      id: "ym_ai_1",
      kind: "exported",
      title: "Naruto vs Saitama anime fight",
      durationSec: 15,
      aspectRatio: "9:16",
      engine: "three3d",
      selectedTools: ["three3d", "anime_fx"],
      generatedHtml: "<!DOCTYPE html><html><body><canvas></canvas></body></html>",
      mimeType: "text/html",
      sizeBytes: 64,
      createdAt: now,
      updatedAt: now,
    });

    assert.equal((await repo.list("all")).length, 1);
    await repo.remove("ym_ai_1");
    assert.equal(await repo.get("ym_ai_1"), null);
    assert.equal((await repo.list("all")).length, 0);
  });
});
