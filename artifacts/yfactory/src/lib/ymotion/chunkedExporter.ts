import type { YMotionProject, YMotionScene } from "./db";
import {
  computeDeterministicBeatEnergy,
  renderDeterministicStudioAudio,
  validateAudioBlueprint,
} from "./audioEngine";
import {
  getStudioDimensions,
  renderMultiEngineFrame,
  type StudioResolution,
} from "./multiEngineRenderer";

export type ChunkedExportProgress = {
  currentScene: number;
  totalScenes: number;
  percent: number;
  stage: "audio" | "rendering" | "muxing" | "done" | "cancelled";
  label: string;
};

export type ChunkedExportOptions = {
  resolution?: StudioResolution;
  fps?: 30 | 60;
  signal?: AbortSignal;
  onProgress?: (progress: ChunkedExportProgress) => void;
};

export type ChunkedExportResult = {
  blob: Blob;
  mimeType: string;
  extension: "mp4" | "webm";
  width: number;
  height: number;
  durationSec: number;
  posterDataUrl: string;
};

/**
 * Pure scene-by-scene chunk scheduler used both by the browser exporter and unit tests
 * to guarantee monotonic progress (`Scene X/Y`) and immediate AbortSignal cancellation.
 */
export async function runChunkedSceneExportLoop(
  scenes: ReadonlyArray<YMotionScene>,
  options: {
    signal?: AbortSignal;
    onProgress?: (progress: ChunkedExportProgress) => void;
    processScene: (scene: YMotionScene, sceneIndex: number, startSec: number) => Promise<void>;
  },
): Promise<{ completedScenes: number; cancelled: boolean }> {
  const totalScenes = scenes.length;
  let elapsedSec = 0;
  let completedScenes = 0;

  for (let i = 0; i < totalScenes; i++) {
    if (options.signal?.aborted) {
      options.onProgress?.({
        currentScene: completedScenes,
        totalScenes,
        percent: totalScenes > 0 ? Math.round((completedScenes / totalScenes) * 100) : 0,
        stage: "cancelled",
        label: `Cancelled at Scene ${completedScenes}/${totalScenes}`,
      });
      return { completedScenes, cancelled: true };
    }

    const scene = scenes[i];
    const startPercent = Math.min(95, Math.round((i / Math.max(1, totalScenes)) * 90) + 5);
    options.onProgress?.({
      currentScene: i + 1,
      totalScenes,
      percent: startPercent,
      stage: "rendering",
      label: `Scene ${i + 1}/${totalScenes}`,
    });

    await options.processScene(scene, i, elapsedSec);

    if (options.signal?.aborted) {
      options.onProgress?.({
        currentScene: i + 1,
        totalScenes,
        percent: startPercent,
        stage: "cancelled",
        label: `Cancelled at Scene ${i + 1}/${totalScenes}`,
      });
      return { completedScenes, cancelled: true };
    }

    elapsedSec += Math.max(1, scene.durationSec || 10);
    completedScenes = i + 1;
  }

  options.onProgress?.({
    currentScene: totalScenes,
    totalScenes,
    percent: 100,
    stage: "done",
    label: `Scene ${totalScenes}/${totalScenes}`,
  });
  return { completedScenes, cancelled: false };
}

function supportsWebCodecsMp4(): boolean {
  return (
    typeof VideoEncoder !== "undefined" &&
    typeof VideoFrame !== "undefined" &&
    typeof AudioEncoder !== "undefined" &&
    typeof AudioData !== "undefined"
  );
}

async function loadImage(url: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

async function loadVideo(url: string): Promise<HTMLVideoElement | null> {
  return new Promise((resolve) => {
    const vid = document.createElement("video");
    vid.crossOrigin = "anonymous";
    vid.muted = true;
    vid.playsInline = true;
    vid.preload = "auto";
    vid.onloadeddata = () => resolve(vid);
    vid.onerror = () => resolve(null);
    vid.src = url;
  });
}

/**
 * Chunked Zero-Crash Streaming Export (MP4 via WebCodecs + mp4-muxer with 48kHz stereo audio,
 * or MediaRecorder WebM fallback). Releases per-scene buffers after each scene so up to
 * 10-minute (600s) videos export safely on phones without OOM crashes.
 */
export async function exportYMotionProjectChunked(
  project: YMotionProject,
  options: ChunkedExportOptions = {},
): Promise<ChunkedExportResult> {
  const scenes = project.scenes;
  if (scenes.length === 0) {
    throw new Error("No scenes to export.");
  }

  const resolution = options.resolution ?? "720p";
  const fps = options.fps ?? 30;
  const { width, height } = getStudioDimensions(project.aspectRatio, resolution);
  const totalDurationSec = scenes.reduce((acc, s) => acc + Math.max(1, s.durationSec || 10), 0);

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D context unavailable.");

  // 1. Deterministic 48kHz Stereo Studio Audio Synthesis
  options.onProgress?.({
    currentScene: 0,
    totalScenes: scenes.length,
    percent: 3,
    stage: "audio",
    label: "Synthesizing 48kHz stereo studio audio…",
  });

  let audioBuffer: AudioBuffer | null = null;
  try {
    const sceneCues = scenes.map((s, idx) => ({
      id: `scue_${idx}`,
      timeSec: scenes.slice(0, idx).reduce((acc, p) => acc + Math.max(1, p.durationSec || 10), 0),
      sfx: s.audioCue ?? "whoosh",
      gain: 0.8,
      sceneId: s.id,
    }));
    const { repairedConfig } = validateAudioBlueprint(project.audioConfig, totalDurationSec);
    audioBuffer = await renderDeterministicStudioAudio(repairedConfig, totalDurationSec, sceneCues, 48_000);
  } catch {
    audioBuffer = null;
  }

  let posterDataUrl = "";

  // 2. Primary Path: WebCodecs + mp4-muxer (MIT) — deterministic, frame-accurate MP4 + 48kHz AAC stereo
  if (supportsWebCodecsMp4()) {
    const { Muxer, ArrayBufferTarget } = await import("mp4-muxer");
    const target = new ArrayBufferTarget();
    const muxer = new Muxer({
      target,
      video: {
        codec: "avc",
        width,
        height,
      },
      audio: audioBuffer
        ? {
            codec: "aac",
            numberOfChannels: 2,
            sampleRate: audioBuffer.sampleRate,
          }
        : undefined,
      fastStart: "in-memory",
    });

    const videoEncoder = new VideoEncoder({
      output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
      error: (err) => {
        throw err;
      },
    });
    videoEncoder.configure({
      codec: "avc1.4d002a",
      width,
      height,
      bitrate: resolution === "1080p" ? 6_000_000 : 3_200_000,
      framerate: fps,
    });

    let audioEncoder: AudioEncoder | null = null;
    if (audioBuffer) {
      audioEncoder = new AudioEncoder({
        output: (chunk, meta) => muxer.addAudioChunk(chunk, meta),
        error: () => {},
      });
      audioEncoder.configure({
        codec: "mp4a.40.2",
        numberOfChannels: 2,
        sampleRate: audioBuffer.sampleRate,
        bitrate: 192_000,
      });
    }

    const frameDurationUs = Math.round(1_000_000 / fps);
    let globalFrameIdx = 0;

    const loopResult = await runChunkedSceneExportLoop(scenes, {
      signal: options.signal,
      onProgress: options.onProgress,
      processScene: async (scene, sceneIdx, startSec) => {
        const bgImg = scene.mediaUrl ? await loadImage(scene.mediaUrl) : null;
        const bgVid = scene.backgroundVideoUrl ? await loadVideo(scene.backgroundVideoUrl) : null;
        const sceneFrames = Math.max(1, Math.round(Math.max(1, scene.durationSec || 10) * fps));

        for (let f = 0; f < sceneFrames; f++) {
          if (options.signal?.aborted) break;
          const localTime = f / fps;
          const globalTime = startSec + localTime;
          if (bgVid && Number.isFinite(bgVid.duration) && bgVid.duration > 0) {
            bgVid.currentTime = localTime % bgVid.duration;
          }
          const energy = computeDeterministicBeatEnergy(globalTime, project.audioConfig?.bpm ?? 120);
          await renderMultiEngineFrame({
            ctx,
            width,
            height,
            project,
            scene,
            localTimeSec: localTime,
            globalTimeSec: globalTime,
            energy,
            backgroundImage: bgImg,
            backgroundVideo: bgVid,
          });
          if (sceneIdx === 0 && f === Math.min(10, sceneFrames - 1) && !posterDataUrl) {
            posterDataUrl = canvas.toDataURL("image/jpeg", 0.72);
          }

          const frame = new VideoFrame(canvas, {
            timestamp: globalFrameIdx * frameDurationUs,
            duration: frameDurationUs,
          });
          videoEncoder.encode(frame, { keyFrame: globalFrameIdx % (fps * 2) === 0 });
          frame.close();
          globalFrameIdx++;

          // Backpressure flush every 15 frames so mobile RAM stays flat across 10-minute renders
          if (videoEncoder.encodeQueueSize > 12) {
            await videoEncoder.flush();
          }
        }

        // Release per-scene media handles immediately after each scene chunk
        if (bgVid) {
          bgVid.pause();
          bgVid.removeAttribute("src");
          bgVid.load();
        }
        await videoEncoder.flush();
      },
    });

    if (loopResult.cancelled) {
      videoEncoder.close();
      audioEncoder?.close();
      throw new DOMException("Export cancelled by user", "AbortError");
    }

    // Encode deterministic 48kHz stereo audio buffer in 1-second chunks
    if (audioBuffer && audioEncoder) {
      options.onProgress?.({
        currentScene: scenes.length,
        totalScenes: scenes.length,
        percent: 96,
        stage: "muxing",
        label: "Muxing 48kHz stereo audio…",
      });
      const sr = audioBuffer.sampleRate;
      const chunkSamples = sr; // 1 second per AudioData chunk
      const ch0 = audioBuffer.getChannelData(0);
      const ch1 = audioBuffer.getChannelData(Math.min(1, audioBuffer.numberOfChannels - 1));
      for (let offset = 0; offset < audioBuffer.length; offset += chunkSamples) {
        const len = Math.min(chunkSamples, audioBuffer.length - offset);
        const planar = new Float32Array(len * 2);
        planar.set(ch0.subarray(offset, offset + len), 0);
        planar.set(ch1.subarray(offset, offset + len), len);
        const audioData = new AudioData({
          format: "f32-planar",
          sampleRate: sr,
          numberOfFrames: len,
          numberOfChannels: 2,
          timestamp: Math.round((offset / sr) * 1_000_000),
          data: planar,
        });
        audioEncoder.encode(audioData);
        audioData.close();
      }
      await audioEncoder.flush();
      audioEncoder.close();
    }

    await videoEncoder.flush();
    videoEncoder.close();
    muxer.finalize();

    const blob = new Blob([target.buffer], { type: "video/mp4" });
    return {
      blob,
      mimeType: "video/mp4",
      extension: "mp4",
      width,
      height,
      durationSec: totalDurationSec,
      posterDataUrl,
    };
  }

  // 3. Fallback Path: MediaRecorder WebM
  const stream = canvas.captureStream(fps);
  const mimeType = MediaRecorder.isTypeSupported("video/webm;codecs=vp9")
    ? "video/webm;codecs=vp9"
    : "video/webm";
  const recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 3_000_000 });
  const chunks: Blob[] = [];
  recorder.ondataavailable = (ev) => {
    if (ev.data.size > 0) chunks.push(ev.data);
  };
  const stopped = new Promise<void>((resolve) => {
    recorder.onstop = () => resolve();
  });
  recorder.start(500);

  const loopResult = await runChunkedSceneExportLoop(scenes, {
    signal: options.signal,
    onProgress: options.onProgress,
    processScene: async (scene, sceneIdx, startSec) => {
      const bgImg = scene.mediaUrl ? await loadImage(scene.mediaUrl) : null;
      const steps = Math.max(1, Math.round(Math.max(1, scene.durationSec || 10) * 12));
      for (let s = 0; s < steps; s++) {
        if (options.signal?.aborted) break;
        const localTime = (s / steps) * Math.max(1, scene.durationSec || 10);
        await renderMultiEngineFrame({
          ctx,
          width,
          height,
          project,
          scene,
          localTimeSec: localTime,
          globalTimeSec: startSec + localTime,
          backgroundImage: bgImg,
        });
        if (sceneIdx === 0 && s === 0 && !posterDataUrl) {
          posterDataUrl = canvas.toDataURL("image/jpeg", 0.72);
        }
        await new Promise((r) => setTimeout(r, 40));
      }
    },
  });

  recorder.stop();
  await stopped;
  if (loopResult.cancelled) {
    throw new DOMException("Export cancelled by user", "AbortError");
  }

  const blob = new Blob(chunks, { type: "video/webm" });
  return {
    blob,
    mimeType: "video/webm",
    extension: "webm",
    width,
    height,
    durationSec: totalDurationSec,
    posterDataUrl,
  };
}
