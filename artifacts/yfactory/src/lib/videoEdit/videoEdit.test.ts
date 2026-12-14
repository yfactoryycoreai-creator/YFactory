import test from "node:test";
import assert from "node:assert/strict";
import {
  addClip,
  addTextOverlay,
  buildProjectFromAiEditPlan,
  createAudioClip,
  createEmptyVideoEditProject,
  createInitialVideoEditState,
  createVideoClipFromCodeVideo,
  createVideoClipFromMedia,
  deleteClip,
  duplicateClip,
  extractAiVideoEditBlocks,
  MAX_HISTORY,
  parseAiVideoEditPlan,
  recomputeProjectDuration,
  reorderClip,
  splitClipAtTime,
  trimClip,
  updateClipFilter,
  updateClipSpeed,
  videoEditReducer,
} from "./index";
import { buildCodeVideoClipDescriptor, parseCodeVideoSpec } from "../codeVideo";
import {
  buildPermissionAwareSystemPrompt,
  DEFAULT_CHAT_PERMISSIONS,
} from "../chatAgent";

test("timelineOps: addClip, trimClip, updateClipSpeed, updateClipFilter, and recomputeProjectDuration", () => {
  let project = createEmptyVideoEditProject({ title: "Reel 1", aspectRatio: "9:16" });

  const v1 = createVideoClipFromMedia({
    id: "v1",
    sourceType: "video",
    name: "Intro",
    url: "blob:intro",
    durationSec: 10,
  });
  const img1 = createVideoClipFromMedia({
    id: "img1",
    sourceType: "image",
    name: "Slide",
    url: "blob:slide",
  });

  project = addClip(project, v1, "video");
  project = addClip(project, img1, "video");

  assert.equal(project.tracks.videoTrack.length, 2);
  assert.equal(project.tracks.videoTrack[0]!.startSec, 0);
  assert.equal(project.tracks.videoTrack[0]!.durationSec, 10);
  assert.equal(project.tracks.videoTrack[1]!.startSec, 10);
  assert.equal(project.tracks.videoTrack[1]!.durationSec, 3.5);
  assert.equal(project.durationSec, 13.5);

  // Trim v1 from 2s..8s (6s source) and set speed 1.5x => 4s timeline duration
  project = trimClip(project, "video", "v1", 2, 8);
  project = updateClipSpeed(project, "v1", 1.5);
  project = updateClipFilter(project, "v1", "warm-gold");

  assert.equal(project.tracks.videoTrack[0]!.trimStartSec, 2);
  assert.equal(project.tracks.videoTrack[0]!.trimEndSec, 8);
  assert.equal(project.tracks.videoTrack[0]!.durationSec, 4);
  assert.equal(project.tracks.videoTrack[0]!.filter, "warm-gold");
  assert.equal(project.tracks.videoTrack[1]!.startSec, 4);
  assert.equal(project.durationSec, 7.5);

  // Recomputing again is idempotent
  const recomputed = recomputeProjectDuration(project);
  assert.equal(recomputed.durationSec, 7.5);
});

test("timelineOps: splitClipAtTime, reorderClip, duplicateClip, deleteClip, and addTextOverlay", () => {
  let project = createEmptyVideoEditProject({ title: "Split Test", aspectRatio: "16:9" });
  const v1 = createVideoClipFromMedia({
    id: "v1",
    sourceType: "video",
    name: "Clip A",
    url: "blob:a",
    durationSec: 8,
  });
  project = addClip(project, v1, "video");

  // Split at 3s -> [0..3] and [3..8]
  project = splitClipAtTime(project, "video", "v1", 3);
  assert.equal(project.tracks.videoTrack.length, 2);
  assert.equal(project.tracks.videoTrack[0]!.durationSec, 3);
  assert.equal(project.tracks.videoTrack[1]!.startSec, 3);
  assert.equal(project.tracks.videoTrack[1]!.durationSec, 5);
  assert.equal(project.tracks.videoTrack[1]!.trimStartSec, 3);
  assert.equal(project.tracks.videoTrack[1]!.trimEndSec, 8);

  // Edge split too close to boundary does nothing
  const unchanged = splitClipAtTime(project, "video", "v1", 0.05);
  assert.equal(unchanged.tracks.videoTrack.length, 2);

  // Reorder second clip to left
  const secondId = project.tracks.videoTrack[1]!.id;
  project = reorderClip(project, secondId, "left");
  assert.equal(project.tracks.videoTrack[0]!.id, secondId);
  assert.equal(project.tracks.videoTrack[0]!.startSec, 0);
  assert.equal(project.tracks.videoTrack[1]!.startSec, 5);

  // Duplicate and delete
  project = duplicateClip(project, "video", secondId);
  assert.equal(project.tracks.videoTrack.length, 3);
  assert.equal(project.durationSec, 13);

  project = deleteClip(project, "video", "v1");
  assert.equal(project.tracks.videoTrack.length, 2);
  assert.equal(project.durationSec, 10);

  // Audio clip split
  const au = createAudioClip({
    id: "au1",
    name: "Beat",
    url: "blob:beat",
    durationSec: 6,
    startSec: 1,
  });
  project = addClip(project, au, "audio");
  project = splitClipAtTime(project, "audio", "au1", 4);
  assert.equal(project.tracks.audioTrack.length, 2);
  assert.equal(project.tracks.audioTrack[0]!.durationSec, 3);
  assert.equal(project.tracks.audioTrack[1]!.startSec, 4);
  assert.equal(project.tracks.audioTrack[1]!.trimStartSec, 3);
  assert.equal(project.tracks.audioTrack[1]!.durationSec, 3);

  // Text overlay extending beyond video updates project duration
  project = addTextOverlay(project, {
    text: "عنوان عربي تجريبي",
    startSec: 9,
    durationSec: 4,
    x: 0.5,
    y: 0.8,
    fontSize: 44,
    color: "#efb14a",
    bgStyle: "pill",
    animation: "slide-up",
  });
  assert.equal(project.tracks.overlayTrack.length, 1);
  assert.equal(project.durationSec, 13);
});

test("videoEditReducer: supports CodeVideoSpec import and bounded MAX_HISTORY Undo/Redo", () => {
  const parsed = parseCodeVideoSpec(
    JSON.stringify({
      title: "Promo Scene",
      aspectRatio: "9:16",
      fps: 30,
      scenes: [{ id: "s1", durationSec: 4, layers: [{ type: "text", text: "Hello" }] }],
    }),
  );
  assert.equal(parsed.ok, true);
  if (!parsed.ok) return;

  const descriptor = buildCodeVideoClipDescriptor(parsed.spec);
  const cvClip = createVideoClipFromCodeVideo(descriptor);
  let state = createInitialVideoEditState();
  state = videoEditReducer(state, { type: "ADD_VIDEO_CLIP", clip: cvClip });
  assert.equal(state.project.tracks.videoTrack.length, 1);
  assert.equal(state.project.tracks.videoTrack[0]!.sourceType, "code-video");
  assert.equal(state.project.durationSec, 4);

  // Push > MAX_HISTORY edits and confirm past is capped at MAX_HISTORY
  for (let i = 0; i < MAX_HISTORY + 5; i += 1) {
    state = videoEditReducer(state, { type: "SET_TITLE", title: `Edit ${i}` });
  }
  assert.equal(state.past.length, MAX_HISTORY);

  const beforeUndoTitle = state.project.title;
  state = videoEditReducer(state, { type: "UNDO" });
  assert.notEqual(state.project.title, beforeUndoTitle);
  assert.equal(state.future.length, 1);

  state = videoEditReducer(state, { type: "REDO" });
  assert.equal(state.project.title, beforeUndoTitle);
  assert.equal(state.future.length, 0);
});

test("aiEditCommands: parses yfactory-edit blocks and builds project with overlays and filters", () => {
  const markdown = [
    "تم تجهيز خطة المونتاج لك:",
    "```yfactory-edit",
    `{
      // comment supported
      "title": "مونتاج عربي",
      "summary": "قص أول 5 ثوانٍ وإضافة فلتر سينمائي",
      "aspectRatio": "9:16",
      "globalFilter": "cinematic",
      "globalSpeed": 1.25,
      "clips": [{ "source": "attachment:0", "trimStartSec": 0, "trimEndSec": 5, }],
      "textOverlays": [{ "text": "أهلاً بكم في YFactory", "startSec": 0.5, "durationSec": 3, "bgStyle": "pill", "animation": "pop" }],
    }`,
    "```",
  ].join("\n");

  const blocks = extractAiVideoEditBlocks(markdown);
  assert.equal(blocks.length, 1);
  const plan = blocks[0]!;
  assert.equal(plan.title, "مونتاج عربي");
  assert.equal(plan.globalFilter, "cinematic");
  assert.equal(plan.globalSpeed, 1.25);
  assert.equal(plan.textOverlays.length, 1);

  const project = buildProjectFromAiEditPlan(plan, [
    { id: "attachment:0", url: "https://example.com/photo.jpg", source: "attachment" },
  ]);
  assert.equal(project.aspectRatio, "9:16");
  assert.equal(project.tracks.videoTrack.length, 1);
  assert.equal(project.tracks.videoTrack[0]!.filter, "cinematic");
  assert.equal(project.tracks.videoTrack[0]!.speed, 1.25);
  assert.equal(project.tracks.overlayTrack.length, 1);
  assert.equal(project.tracks.overlayTrack[0]!.text, "أهلاً بكم في YFactory");

  const bad = parseAiVideoEditPlan("not json at all");
  assert.equal(bad.ok, false);
});

test("chatAgent permissions: Video Edit enabled prompt teaches yfactory-edit with zero next-release guards", () => {
  const promptVideoEditOnly = buildPermissionAwareSystemPrompt(
    { ...DEFAULT_CHAT_PERMISSIONS, videoEdit: true },
    null,
  );
  assert.ok(promptVideoEditOnly.includes("Video Edit (ENABLED"));
  assert.ok(promptVideoEditOnly.includes("```yfactory-edit"));
  assert.ok(
    promptVideoEditOnly.includes("ACTIVE CAPABILITY OVERRIDE — VIDEO EDIT STUDIO IS ENABLED RIGHT NOW"),
  );
  assert.ok(!promptVideoEditOnly.includes("SCHEDULED FOR NEXT RELEASE"));
  assert.ok(!promptVideoEditOnly.includes("Video Edit (OFF"));

  const promptMaster = buildPermissionAwareSystemPrompt(
    { ...DEFAULT_CHAT_PERMISSIONS, agent: true },
    null,
  );
  assert.ok(promptMaster.includes("Video Edit (ENABLED"));
  assert.ok(promptMaster.includes("Code Video (ENABLED"));
  assert.ok(!promptMaster.includes("SCHEDULED FOR NEXT RELEASE"));

  const promptOff = buildPermissionAwareSystemPrompt(DEFAULT_CHAT_PERMISSIONS, null);
  assert.ok(promptOff.includes("Video Edit (OFF"));
  assert.ok(!promptOff.includes("VIDEO EDIT STUDIO IS ENABLED RIGHT NOW"));
});
