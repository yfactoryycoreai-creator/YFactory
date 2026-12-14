import test from "node:test";
import assert from "node:assert/strict";
import {
  buildCodeVideoClipDescriptor,
  compileProceduralScript,
  getCodeVideoDimensions,
  getCodeVideoTotalDuration,
  hasRtlText,
  inspectStreamingCodeVideo,
  isFallbackCodeVideoJson,
  isLikelyStreamingCodeVideoJson,
  normalizeCodeVideoFences,
  parseCodeVideoSpec,
  resolveMediaAssetUrl,
  type CodeVideoMediaAsset,
} from "./index";

test("parseCodeVideoSpec parses valid spec and recovers from trailing commas and comments", () => {
  const relaxed = `{
    // Intro reel
    "title": "مرحبا YFactory",
    "aspectRatio": "9:16",
    "fps": 30,
    "scenes": [
      {
        "id": "intro",
        "durationSec": 3.5,
        "transitionIn": "fade",
        "layers": [
          { "type": "badge", "text": "جديد", "x": 0.5, "y": 0.16, },
          { "type": "text", "text": "اصنع فيديوهات بالكود", "animation": "fade-up", },
          { "type": "progress-bar", "value": "video" },
        ],
      },
      {
        "id": "stats",
        "durationSec": 4,
        "transitionIn": "slide-up",
        "layers": [
          {
            "type": "chart",
            "chartType": "bar",
            "title": "Performance",
            "items": [
              { "label": "Local Canvas", "value": 98, "unit": "%" },
              { "label": "Zero Server", "value": 100, "unit": "%" },
            ],
          },
          { "type": "subtitle", "text": "سريع وخفيف على الجوال" },
        ],
      },
    ],
  }`;

  const result = parseCodeVideoSpec(relaxed);
  assert.equal(result.ok, true);
  if (!result.ok) return;

  assert.equal(result.spec.title, "مرحبا YFactory");
  assert.equal(result.spec.aspectRatio, "9:16");
  assert.equal(result.spec.fps, 30);
  assert.equal(result.spec.scenes.length, 2);
  assert.equal(getCodeVideoTotalDuration(result.spec), 7.5);

  const clip = buildCodeVideoClipDescriptor(result.spec);
  assert.equal(clip.kind, "yfactory-code-video-clip");
  assert.equal(clip.sceneCount, 2);
  assert.equal(clip.durationSec, 7.5);
});

test("parseCodeVideoSpec returns friendly error for malformed JSON or empty scenes", () => {
  const badJson = parseCodeVideoSpec("{ invalid json");
  assert.equal(badJson.ok, false);

  const emptyScenes = parseCodeVideoSpec(JSON.stringify({ title: "Empty", scenes: [] }));
  assert.equal(emptyScenes.ok, false);
});

test("inspectStreamingCodeVideo extracts live title, aspectRatio, and sceneCount while streaming", () => {
  const partial = `{"title":"Demo Reel","aspectRatio":"16:9","scenes":[{"id":"s1","durationSec":3,"layers":[{"type":"text","text":"Hi"}]},{"id":"s2","durationSec":4,"layers":[`;
  const info = inspectStreamingCodeVideo(partial);
  assert.equal(info.title, "Demo Reel");
  assert.equal(info.aspectRatio, "16:9");
  assert.equal(info.sceneCount, 2);
  assert.ok(info.estimatedProgress >= 12 && info.estimatedProgress <= 92);
});

test("compileProceduralScript blocks forbidden globals and safely executes pure canvas math", () => {
  const blockedWindow = compileProceduralScript("window.alert(1)");
  assert.equal(blockedWindow.disabled, true);

  const blockedFetch = compileProceduralScript("fetch('https://evil.test')");
  assert.equal(blockedFetch.disabled, true);

  const blockedProto = compileProceduralScript("const x = ({}).constructor");
  assert.equal(blockedProto.disabled, true);

  let called = false;
  const fakeCtx = {
    save() {},
    restore() {},
    fillRect() {
      called = true;
    },
    fillStyle: "",
  } as unknown as CanvasRenderingContext2D;

  const safe = compileProceduralScript(
    "ctx.fillStyle = palette.primary; ctx.fillRect(0, 0, width * progress, 10);",
  );
  assert.equal(safe.disabled, false);
  safe.draw(fakeCtx, {
    t: 1,
    progress: 0.5,
    width: 720,
    height: 1280,
    palette: {
      primary: "#f0b24a",
      accent: "#ffd584",
      text: "#f4f4f5",
      mutedText: "#a1a1aa",
      surface: "#202024",
      background: "#141416",
    },
  });
  assert.equal(called, true);
});

test("hasRtlText, resolveMediaAssetUrl, and getCodeVideoDimensions behave accurately", () => {
  assert.equal(hasRtlText("مرحبا بالعالم"), true);
  assert.equal(hasRtlText("Hello World"), false);

  const assets: CodeVideoMediaAsset[] = [
    { id: "attachment:0", url: "data:image/png;base64,AAA", source: "attachment" },
    { id: "generated:0", url: "https://example.com/gen.png", source: "generated" },
    { id: "story:0", url: "https://example.com/scene1.jpg", source: "story" },
  ];

  assert.equal(resolveMediaAssetUrl("image:0", assets), "data:image/png;base64,AAA");
  assert.equal(resolveMediaAssetUrl("generated:0", assets), "https://example.com/gen.png");
  assert.equal(resolveMediaAssetUrl("story:0", assets), "https://example.com/scene1.jpg");
  assert.equal(resolveMediaAssetUrl("javascript:alert(1)", assets), null);

  assert.deepEqual(getCodeVideoDimensions("9:16", "720p"), { width: 720, height: 1280 });
  assert.deepEqual(getCodeVideoDimensions("16:9", "1080p"), { width: 1920, height: 1080 });
  assert.deepEqual(getCodeVideoDimensions("1:1", "720p"), { width: 720, height: 720 });
});

test("parseCodeVideoSpec parses both ```yfactory-video and fallback ```json blocks matching CodeVideoSpec", () => {
  const specJson = JSON.stringify({
    title: "فيديو تعريفي 10 ثواني",
    aspectRatio: "9:16",
    fps: 30,
    scenes: [
      {
        id: "s1",
        durationSec: 5,
        transitionIn: "fade",
        layers: [
          { type: "text", text: "أهلاً بك في YFactory", x: 0.5, y: 0.45, fontSize: 52 },
          { type: "progress-bar", value: "video" },
        ],
      },
      {
        id: "s2",
        durationSec: 5,
        transitionIn: "slide-up",
        layers: [
          { type: "shape", shape: "pill", x: 0.5, y: 0.3, width: 0.4, height: 0.08 },
          { type: "text", text: "ابدأ الآن", x: 0.5, y: 0.5, fontSize: 48 },
        ],
      },
    ],
  });

  const yfactoryFenced = `إليك الفيديو المطلوب:\n\`\`\`yfactory-video\n${specJson}\n\`\`\``;
  const res1 = parseCodeVideoSpec(yfactoryFenced);
  assert.equal(res1.ok, true);
  if (res1.ok) {
    assert.equal(res1.spec.title, "فيديو تعريفي 10 ثواني");
    assert.equal(getCodeVideoTotalDuration(res1.spec), 10);
  }

  const jsonFenced = `تفضل التصميم:\n\`\`\`json\n${specJson}\n\`\`\``;
  const res2 = parseCodeVideoSpec(jsonFenced);
  assert.equal(res2.ok, true);
  if (res2.ok) {
    assert.equal(res2.spec.scenes.length, 2);
    assert.equal(res2.spec.aspectRatio, "9:16");
  }

  assert.equal(isFallbackCodeVideoJson(specJson), true);
  assert.equal(isFallbackCodeVideoJson(JSON.stringify({ name: "regular json", count: 3 })), false);

  assert.equal(
    isLikelyStreamingCodeVideoJson('{"title":"Reel","aspectRatio":"9:16","scenes":[{"id":"s1","durationSec":5'),
    true,
  );
  assert.equal(isLikelyStreamingCodeVideoJson('{"users":[{"id":1,"name":"Ali"'), false);

  const normalized = normalizeCodeVideoFences(jsonFenced);
  assert.ok(normalized.includes("```yfactory-video\n"));
  assert.ok(!normalized.includes("```json\n"));

  const ordinaryJsonMd = 'Example:\n```json\n{"hello":"world"}\n```';
  assert.equal(normalizeCodeVideoFences(ordinaryJsonMd), ordinaryJsonMd);
});

