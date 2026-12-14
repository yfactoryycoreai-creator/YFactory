import { selectBestVideoMimeType } from "../codeVideo/exporter";
import { buildUniqueExportFilename } from "../yfactoryExportBus";
import {
  createVideoEditMediaCache,
  disposeVideoEditMediaCache,
  preloadVideoEditProjectMedia,
  renderVideoEditFrame,
  seekVideoElement,
} from "./renderer";
import { findVideoClipAtTime } from "./timelineOps";
import {
  getVideoEditDimensions,
  type VideoEditProject,
  type VideoEditQuality,
} from "./types";

export type ExportVideoEditProgress = {
  progress: number; // 0..1
  currentSec: number;
  totalSec: number;
};

export type ExportVideoEditOptions = {
  quality?: VideoEditQuality;
};

export type ExportVideoEditResult = {
  file: File;
  blob: Blob;
  mimeType: string;
  extension: "mp4" | "webm";
  filename: string;
  durationSec: number;
  width: number;
  height: number;
};

type MixedAudioHandle = {
  track: MediaStreamTrack;
  stop: () => void;
};

async function buildMixedAudioTrack(
  project: VideoEditProject,
  totalSec: number,
  signal?: AbortSignal,
): Promise<MixedAudioHandle | null> {
  const hasAudioClips = project.tracks.audioTrack.some((c) => !c.muted && c.volume > 0 && Boolean(c.url));
  const hasVideoAudio = project.tracks.videoTrack.some(
    (c) => c.sourceType === "video" && !c.muted && c.volume > 0 && Boolean(c.url),
  );
  if (!hasAudioClips && !hasVideoAudio) return null;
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
    const baseTime = ctx.currentTime + 0.05;
    let scheduledAny = false;

    // Decode & schedule audioTrack clips
    for (const clip of project.tracks.audioTrack) {
      if (signal?.aborted) break;
      if (clip.muted || clip.volume <= 0 || !clip.url) continue;
      try {
        const res = await fetch(clip.url);
        const buf = await res.arrayBuffer();
        const decoded = await ctx.decodeAudioData(buf.slice(0));
        const source = ctx.createBufferSource();
        source.buffer = decoded;
        const gain = ctx.createGain();
        gain.gain.setValueAtTime(clip.volume, baseTime + clip.startSec);
        source.connect(gain);
        gain.connect(dest);
        const offset = Math.max(0, Math.min(clip.trimStartSec, Math.max(0, decoded.duration - 0.05)));
        const dur = Math.min(clip.durationSec, Math.max(0.05, totalSec - clip.startSec));
        source.start(baseTime + clip.startSec, offset, dur);
        scheduledAny = true;
        stopCallbacks.push(() => {
          try {
            source.stop();
          } catch {
            // ignore
          }
        });
      } catch {
        // Skip undecodable audio clips gracefully
      }
    }

    // Decode & schedule embedded audio from local video clips
    for (const clip of project.tracks.videoTrack) {
      if (signal?.aborted) break;
      if (clip.sourceType !== "video" || clip.muted || clip.volume <= 0 || !clip.url) {
        continue;
      }
      try {
        const res = await fetch(clip.url);
        const buf = await res.arrayBuffer();
        const decoded = await ctx.decodeAudioData(buf.slice(0));
        const source = ctx.createBufferSource();
        source.buffer = decoded;
        source.playbackRate.value = clip.speed;
        const gain = ctx.createGain();
        gain.gain.setValueAtTime(clip.volume, baseTime + clip.startSec);
        source.connect(gain);
        gain.connect(dest);
        const offset = Math.max(0, Math.min(clip.trimStartSec, Math.max(0, decoded.duration - 0.05)));
        const sourceDur = Math.max(0.05, clip.trimEndSec - clip.trimStartSec);
        source.start(baseTime + clip.startSec, offset, sourceDur);
        scheduledAny = true;
        stopCallbacks.push(() => {
          try {
            source.stop();
          } catch {
            // ignore
          }
        });
      } catch {
        // Silent video files or un-decodable codecs are skipped cleanly
      }
    }

    const audioTrack = dest.stream.getAudioTracks()[0];
    if (!scheduledAny || !audioTrack) {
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

/**
 * Exports a VideoEditProject 100% client-side using HTML5 <canvas>, Web Audio API, and MediaRecorder.
 */
export async function exportVideoEditProject(
  project: VideoEditProject,
  options: ExportVideoEditOptions = {},
  onProgress?: (progress: ExportVideoEditProgress) => void,
  signal?: AbortSignal,
): Promise<ExportVideoEditResult> {
  if (typeof document === "undefined" || typeof MediaRecorder === "undefined") {
    throw new Error("Local video export is not supported in this browser.");
  }

  const totalSec = Math.max(0.5, project.durationSec);
  if (project.tracks.videoTrack.length === 0 && project.tracks.overlayTrack.length === 0) {
    throw new Error("Add at least one clip or text overlay before exporting.");
  }

  const chosen = selectBestVideoMimeType();
  if (!chosen) {
    throw new Error("MediaRecorder is unavailable in this browser.");
  }

  if (signal?.aborted) {
    throw new DOMException("Export cancelled", "AbortError");
  }

  const quality: VideoEditQuality = options.quality ?? "720p";
  const { width, height } = getVideoEditDimensions(project.aspectRatio, quality);
  const fps = project.fps || 30;

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Could not initialize 2D canvas context for video export.");
  }

  if (typeof canvas.captureStream !== "function") {
    throw new Error("Canvas stream capture is not supported in this browser.");
  }

  const cache = createVideoEditMediaCache();
  try {
    await preloadVideoEditProjectMedia(project, cache);
    if (signal?.aborted) {
      throw new DOMException("Export cancelled", "AbortError");
    }

    // Ensure initial video frame is seeked before starting MediaRecorder
    const firstActive = findVideoClipAtTime(project, 0);
    if (firstActive?.clip.sourceType === "video" && firstActive.clip.url) {
      const vid = cache.videos.get(firstActive.clip.url);
      if (vid) {
        await seekVideoElement(vid, firstActive.localSourceSec);
      }
    }

    renderVideoEditFrame(ctx, project, 0, { width, height, cache });

    const videoStream = canvas.captureStream(fps);
    const audioHandle = await buildMixedAudioTrack(project, totalSec, signal);
    if (signal?.aborted) {
      audioHandle?.stop();
      videoStream.getTracks().forEach((t) => t.stop());
      throw new DOMException("Export cancelled", "AbortError");
    }

    const combinedStream = new MediaStream();
    videoStream.getVideoTracks().forEach((t) => combinedStream.addTrack(t));
    if (audioHandle) {
      combinedStream.addTrack(audioHandle.track);
    }

    const bitrate = quality === "1080p" ? 5_200_000 : 3_000_000;
    let recorder: MediaRecorder;
    try {
      recorder = new MediaRecorder(combinedStream, {
        mimeType: chosen.mimeType,
        videoBitsPerSecond: bitrate,
      });
    } catch {
      recorder = new MediaRecorder(combinedStream, { videoBitsPerSecond: bitrate });
    }

    const chunks: BlobPart[] = [];
    recorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) {
        chunks.push(ev.data);
      }
    };

    const result = await new Promise<ExportVideoEditResult>((resolve, reject) => {
      let rafId: number | null = null;
      let settled = false;
      let activePlayingVideo: HTMLVideoElement | null = null;
      let activeClipId: string | null = null;

      const stopActiveVideo = () => {
        if (activePlayingVideo) {
          try {
            activePlayingVideo.pause();
          } catch {
            // ignore
          }
          activePlayingVideo = null;
        }
        activeClipId = null;
      };

      const cleanup = () => {
        if (rafId !== null) {
          cancelAnimationFrame(rafId);
          rafId = null;
        }
        stopActiveVideo();
        audioHandle?.stop();
        combinedStream.getTracks().forEach((t) => t.stop());
        signal?.removeEventListener("abort", handleAbort);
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

      signal?.addEventListener("abort", handleAbort, { once: true });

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
        const filename = buildUniqueExportFilename(
          project.title || "yfactory-edit",
          ext,
        );
        const file = new File([blob], filename, { type: finalMime });
        onProgress?.({ progress: 1, currentSec: totalSec, totalSec });
        resolve({
          file,
          blob,
          mimeType: finalMime,
          extension: ext,
          filename,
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

        // Keep HTML5 <video> element playing smoothly during export
        const active = findVideoClipAtTime(project, clampedSec);
        if (active && active.clip.sourceType === "video" && active.clip.url) {
          const vid = cache.videos.get(active.clip.url) ?? null;
          if (vid) {
            if (activeClipId !== active.clip.id) {
              stopActiveVideo();
              activeClipId = active.clip.id;
              activePlayingVideo = vid;
              vid.muted = true;
              vid.playbackRate = active.clip.speed;
              try {
                vid.currentTime = active.localSourceSec;
              } catch {
                // ignore
              }
              void vid.play().catch(() => undefined);
            } else if (Math.abs(vid.currentTime - active.localSourceSec) > 0.35) {
              try {
                vid.currentTime = active.localSourceSec;
              } catch {
                // ignore
              }
            }
          }
        } else {
          stopActiveVideo();
        }

        renderVideoEditFrame(ctx, project, clampedSec, { width, height, cache });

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

    return result;
  } finally {
    disposeVideoEditMediaCache(cache);
  }
}
