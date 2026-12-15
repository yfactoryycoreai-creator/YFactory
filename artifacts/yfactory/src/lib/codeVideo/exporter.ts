import { createAssetUrlScope } from "../agent/assetBridge";
import { buildUniqueExportFilename } from "../yfactoryExportBus";
import { preloadCodeVideoMedia, renderCodeVideoFrame } from "./renderer";
import {
  getCodeVideoDimensions,
  getCodeVideoTotalDuration,
  type CodeVideoAudioMode,
  type CodeVideoMediaAsset,
  type CodeVideoQuality,
  type CodeVideoSpec,
} from "./types";

export type ExportCodeVideoProgress = {
  progress: number; // 0..1
  currentSec: number;
  totalSec: number;
};

export type ExportCodeVideoOptions = {
  quality?: CodeVideoQuality;
  mediaAssets?: CodeVideoMediaAsset[];
  audioMode?: CodeVideoAudioMode;
  audioFile?: File | null;
  signal?: AbortSignal;
};

export type ExportCodeVideoResult = {
  blob: Blob;
  mimeType: string;
  extension: "mp4" | "webm";
  filename: string;
  durationSec: number;
  width: number;
  height: number;
};

const PREFERRED_MIME_TYPES: Array<{ mime: string; ext: "mp4" | "webm" }> = [
  { mime: "video/mp4;codecs=avc1.42E01E,mp4a.40.2", ext: "mp4" },
  { mime: "video/mp4;codecs=avc1", ext: "mp4" },
  { mime: "video/mp4", ext: "mp4" },
  { mime: "video/webm;codecs=vp9,opus", ext: "webm" },
  { mime: "video/webm;codecs=vp9", ext: "webm" },
  { mime: "video/webm;codecs=vp8,opus", ext: "webm" },
  { mime: "video/webm;codecs=vp8", ext: "webm" },
  { mime: "video/webm", ext: "webm" },
];

export function selectBestVideoMimeType(): { mimeType: string; extension: "mp4" | "webm" } | null {
  if (typeof MediaRecorder === "undefined" || typeof MediaRecorder.isTypeSupported !== "function") {
    return null;
  }
  for (const candidate of PREFERRED_MIME_TYPES) {
    try {
      if (MediaRecorder.isTypeSupported(candidate.mime)) {
        return { mimeType: candidate.mime, extension: candidate.ext };
      }
    } catch {
      // continue checking next candidate
    }
  }
  return { mimeType: "video/webm", extension: "webm" };
}

type AudioMuxHandle = {
  track: MediaStreamTrack;
  stop: () => void;
};

async function createOptionalAudioTrack(
  durationSec: number,
  audioMode: CodeVideoAudioMode,
  audioFile?: File | null,
): Promise<AudioMuxHandle | null> {
  if (audioMode === "none" && !audioFile) return null;
  if (typeof window === "undefined") return null;

  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;

  let ctx: AudioContext | null = null;
  try {
    ctx = new AudioCtx();
    if (ctx.state === "suspended") {
      await ctx.resume().catch(() => undefined);
    }
    const dest = ctx.createMediaStreamDestination();
    const stopCallbacks: Array<() => void> = [];

    if (audioFile) {
      const arrayBuf = await audioFile.arrayBuffer();
      const decoded = await ctx.decodeAudioData(arrayBuf.slice(0));
      const source = ctx.createBufferSource();
      source.buffer = decoded;
      source.loop = decoded.duration < durationSec;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.85, ctx.currentTime);
      source.connect(gain);
      gain.connect(dest);
      source.start(ctx.currentTime);
      stopCallbacks.push(() => {
        try {
          source.stop();
        } catch {
          // ignore
        }
      });
    } else if (audioMode === "ambient" || audioMode === "chime") {
      // Subtle synthesized warm chord pad or soft chime pulse
      const master = ctx.createGain();
      master.gain.setValueAtTime(0.001, ctx.currentTime);
      master.gain.linearRampToValueAtTime(0.08, ctx.currentTime + 0.5);
      master.gain.setValueAtTime(
        0.08,
        ctx.currentTime + Math.max(0.6, durationSec - 0.6),
      );
      master.gain.linearRampToValueAtTime(0.0001, ctx.currentTime + durationSec);
      master.connect(dest);

      const freqs = audioMode === "chime" ? [261.63, 329.63, 392.0] : [130.81, 196.0, 261.63];
      for (const freq of freqs) {
        const osc = ctx.createOscillator();
        osc.type = audioMode === "chime" ? "triangle" : "sine";
        osc.frequency.setValueAtTime(freq, ctx.currentTime);
        const oscGain = ctx.createGain();
        oscGain.gain.setValueAtTime(0.32, ctx.currentTime);
        osc.connect(oscGain);
        oscGain.connect(master);
        osc.start(ctx.currentTime);
        osc.stop(ctx.currentTime + durationSec + 0.2);
        stopCallbacks.push(() => {
          try {
            osc.stop();
          } catch {
            // ignore
          }
        });
      }
    }

    const audioTrack = dest.stream.getAudioTracks()[0];
    if (!audioTrack) {
      void ctx.close().catch(() => undefined);
      return null;
    }

    return {
      track: audioTrack,
      stop: () => {
        for (const fn of stopCallbacks) fn();
        audioTrack.stop();
        void ctx?.close().catch(() => undefined);
      },
    };
  } catch {
    if (ctx) {
      void ctx.close().catch(() => undefined);
    }
    return null;
  }
}

export async function exportCodeVideoToBlob(
  spec: CodeVideoSpec,
  options: ExportCodeVideoOptions = {},
  onProgress?: (progress: ExportCodeVideoProgress) => void,
): Promise<ExportCodeVideoResult> {
  if (typeof document === "undefined" || typeof MediaRecorder === "undefined") {
    throw new Error("Local video recording is not supported in this browser.");
  }

  const chosen = selectBestVideoMimeType();
  if (!chosen) {
    throw new Error("MediaRecorder is unavailable in this browser.");
  }

  const quality: CodeVideoQuality = options.quality ?? "720p";
  const { width, height } = getCodeVideoDimensions(spec.aspectRatio, quality);
  const fps = Math.max(24, Math.min(60, spec.fps || 30));
  const totalSec = Math.max(0.5, getCodeVideoTotalDuration(spec));

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Could not initialize 2D canvas context for video export.");
  }

  if (options.signal?.aborted) {
    throw new DOMException("Export cancelled", "AbortError");
  }

  const urlScope = createAssetUrlScope();
  const mediaMap = await preloadCodeVideoMedia(spec, options.mediaAssets ?? [], {
    urlScope,
  });
  const scriptCache = new Map();

  if (options.signal?.aborted) {
    urlScope.dispose();
    throw new DOMException("Export cancelled", "AbortError");
  }

  // Draw frame 0 before starting MediaRecorder so first frame is never blank
  renderCodeVideoFrame(ctx, spec, 0, { width, height, mediaMap, scriptCache });

  if (typeof canvas.captureStream !== "function") {
    urlScope.dispose();
    throw new Error("Canvas stream capture is not supported in this browser.");
  }

  const videoStream = canvas.captureStream(fps);
  const audioHandle = await createOptionalAudioTrack(
    totalSec,
    options.audioMode ?? spec.audio?.mode ?? "none",
    options.audioFile,
  );

  const combinedStream = new MediaStream();
  videoStream.getVideoTracks().forEach((t) => combinedStream.addTrack(t));
  if (audioHandle) {
    combinedStream.addTrack(audioHandle.track);
  }

  const bitrate = quality === "1080p" ? 4_800_000 : 2_800_000;
  let recorder: MediaRecorder;
  try {
    recorder = new MediaRecorder(combinedStream, {
      mimeType: chosen.mimeType,
      videoBitsPerSecond: bitrate,
    });
  } catch {
    // Fallback without explicit codecs if browser rejects the combined track mime
    recorder = new MediaRecorder(combinedStream, { videoBitsPerSecond: bitrate });
  }

  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (ev) => {
    if (ev.data && ev.data.size > 0) {
      chunks.push(ev.data);
    }
  };

  return new Promise<ExportCodeVideoResult>((resolve, reject) => {
    let rafId: number | null = null;
    let settled = false;

    const cleanup = () => {
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      audioHandle?.stop();
      combinedStream.getTracks().forEach((track) => track.stop());
      options.signal?.removeEventListener("abort", handleAbort);
      urlScope.dispose();
    };

    const handleAbort = () => {
      if (settled) return;
      settled = true;
      try {
        if (recorder.state !== "inactive") {
          recorder.stop();
        }
      } catch {
        // ignore
      }
      cleanup();
      reject(new DOMException("Export cancelled", "AbortError"));
    };

    options.signal?.addEventListener("abort", handleAbort, { once: true });

    recorder.onerror = () => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new Error("Video encoding failed in browser MediaRecorder."));
    };

    recorder.onstop = () => {
      if (settled) return;
      settled = true;
      cleanup();
      const finalMime = recorder.mimeType || chosen.mimeType || "video/webm";
      const ext: "mp4" | "webm" = finalMime.includes("mp4") ? "mp4" : "webm";
      const blob = new Blob(chunks, { type: finalMime });
      if (blob.size === 0) {
        reject(new Error("Exported video is empty."));
        return;
      }
      onProgress?.({ progress: 1, currentSec: totalSec, totalSec });
      resolve({
        blob,
        mimeType: finalMime,
        extension: ext,
        filename: buildUniqueExportFilename("yfactory-video", ext),
        durationSec: totalSec,
        width,
        height,
      });
    };

    recorder.start(250);
    const startTs = performance.now();

    const step = (now: number) => {
      if (settled) return;
      const elapsedSec = (now - startTs) / 1000;
      const clampedSec = Math.min(totalSec, elapsedSec);

      renderCodeVideoFrame(ctx, spec, clampedSec, {
        width,
        height,
        mediaMap,
        scriptCache,
      });

      onProgress?.({
        progress: Math.min(0.99, clampedSec / totalSec),
        currentSec: clampedSec,
        totalSec,
      });

      if (elapsedSec >= totalSec) {
        try {
          if (recorder.state !== "inactive") {
            recorder.stop();
          }
        } catch {
          // ignore
        }
        return;
      }
      rafId = requestAnimationFrame(step);
    };

    rafId = requestAnimationFrame(step);
  });
}
