import {
  addClip,
  addTextOverlay,
  createEmptyVideoEditProject,
  deleteClip,
  duplicateClip,
  recomputeProjectDuration,
  reorderClip,
  splitClipAtTime,
  trimClip,
  updateClipAudioSettings,
  updateClipFilter,
  updateClipFitMode,
  updateClipSpeed,
  updateTextOverlay,
} from "./timelineOps";
import {
  MAX_HISTORY,
  type AudioClip,
  type TextOverlayClip,
  type VideoClip,
  type VideoEditAspectRatio,
  type VideoEditFilter,
  type VideoEditFitMode,
  type VideoEditProject,
  type VideoEditSelection,
  type VideoEditSpeed,
  type VideoEditState,
  type VideoEditTrackKind,
} from "./types";

export type VideoEditAction =
  | { type: "LOAD_PROJECT"; project: VideoEditProject; markClean?: boolean }
  | { type: "SET_TITLE"; title: string }
  | { type: "SET_ASPECT_RATIO"; aspectRatio: VideoEditAspectRatio }
  | { type: "SET_PLAYHEAD"; timeSec: number }
  | { type: "SELECT"; selection: VideoEditSelection }
  | { type: "ADD_VIDEO_CLIP"; clip: VideoClip }
  | { type: "ADD_AUDIO_CLIP"; clip: AudioClip }
  | { type: "ADD_TEXT_OVERLAY"; overlay: Omit<TextOverlayClip, "id"> & { id?: string } }
  | { type: "UPDATE_TEXT_OVERLAY"; id: string; patch: Partial<Omit<TextOverlayClip, "id">> }
  | { type: "SPLIT_AT_PLAYHEAD"; track: "video" | "audio"; id: string }
  | { type: "TRIM_CLIP"; track: "video" | "audio"; id: string; trimStartSec: number; trimEndSec?: number }
  | { type: "REORDER_VIDEO_CLIP"; id: string; direction: "left" | "right" | number }
  | { type: "DELETE_CLIP"; track: VideoEditTrackKind; id: string }
  | { type: "DUPLICATE_CLIP"; track: VideoEditTrackKind; id: string }
  | { type: "SET_CLIP_SPEED"; id: string; speed: VideoEditSpeed }
  | { type: "SET_CLIP_FILTER"; id: string; filter: VideoEditFilter }
  | { type: "SET_CLIP_FIT_MODE"; id: string; fitMode: VideoEditFitMode }
  | {
      type: "UPDATE_CLIP_AUDIO";
      track: "video" | "audio";
      id: string;
      patch: { volume?: number; muted?: boolean; startSec?: number };
    }
  | { type: "UNDO" }
  | { type: "REDO" };

export function createInitialVideoEditState(
  initialProject?: VideoEditProject,
): VideoEditState {
  const project = recomputeProjectDuration(
    initialProject ?? createEmptyVideoEditProject(),
  );
  const firstVideo = project.tracks.videoTrack[0];
  return {
    project,
    past: [],
    future: [],
    selection: firstVideo ? { track: "video", id: firstVideo.id } : null,
    playheadSec: 0,
    dirty: false,
  };
}

function commitProjectChange(
  state: VideoEditState,
  nextProject: VideoEditProject,
  nextSelection?: VideoEditSelection,
): VideoEditState {
  if (nextProject === state.project) {
    return state;
  }
  const past = [...state.past, state.project].slice(-MAX_HISTORY);
  const clampedPlayhead = Math.max(
    0,
    Math.min(state.playheadSec, Math.max(0, nextProject.durationSec)),
  );
  return {
    ...state,
    project: nextProject,
    past,
    future: [],
    selection: nextSelection !== undefined ? nextSelection : state.selection,
    playheadSec: clampedPlayhead,
    dirty: true,
  };
}

function validateSelection(
  project: VideoEditProject,
  selection: VideoEditSelection,
): VideoEditSelection {
  if (!selection) return null;
  if (selection.track === "video") {
    return project.tracks.videoTrack.some((c) => c.id === selection.id)
      ? selection
      : project.tracks.videoTrack[0]
        ? { track: "video", id: project.tracks.videoTrack[0].id }
        : null;
  }
  if (selection.track === "overlay") {
    return project.tracks.overlayTrack.some((c) => c.id === selection.id)
      ? selection
      : null;
  }
  return project.tracks.audioTrack.some((c) => c.id === selection.id)
    ? selection
    : null;
}

export function videoEditReducer(
  state: VideoEditState,
  action: VideoEditAction,
): VideoEditState {
  switch (action.type) {
    case "LOAD_PROJECT": {
      const normalized = recomputeProjectDuration(action.project);
      const firstVideo = normalized.tracks.videoTrack[0];
      return {
        project: normalized,
        past: [],
        future: [],
        selection: firstVideo ? { track: "video", id: firstVideo.id } : null,
        playheadSec: 0,
        dirty: !action.markClean,
      };
    }

    case "SET_TITLE": {
      const nextTitle = action.title;
      if (nextTitle === state.project.title) return state;
      return commitProjectChange(state, { ...state.project, title: nextTitle });
    }

    case "SET_ASPECT_RATIO": {
      if (action.aspectRatio === state.project.aspectRatio) return state;
      return commitProjectChange(state, {
        ...state.project,
        aspectRatio: action.aspectRatio,
      });
    }

    case "SET_PLAYHEAD": {
      const maxT = Math.max(0, state.project.durationSec);
      const clamped = Math.max(0, Math.min(maxT, action.timeSec));
      if (Math.abs(clamped - state.playheadSec) < 0.0001) return state;
      return { ...state, playheadSec: clamped };
    }

    case "SELECT": {
      return { ...state, selection: action.selection };
    }

    case "ADD_VIDEO_CLIP": {
      const next = addClip(state.project, action.clip, "video");
      return commitProjectChange(state, next, {
        track: "video",
        id: action.clip.id,
      });
    }

    case "ADD_AUDIO_CLIP": {
      const next = addClip(state.project, action.clip, "audio");
      return commitProjectChange(state, next, {
        track: "audio",
        id: action.clip.id,
      });
    }

    case "ADD_TEXT_OVERLAY": {
      const next = addTextOverlay(state.project, action.overlay);
      const added = next.tracks.overlayTrack[next.tracks.overlayTrack.length - 1];
      return commitProjectChange(
        state,
        next,
        added ? { track: "overlay", id: added.id } : state.selection,
      );
    }

    case "UPDATE_TEXT_OVERLAY": {
      const next = updateTextOverlay(state.project, action.id, action.patch);
      return commitProjectChange(state, next);
    }

    case "SPLIT_AT_PLAYHEAD": {
      const next = splitClipAtTime(
        state.project,
        action.track,
        action.id,
        state.playheadSec,
      );
      return commitProjectChange(state, next);
    }

    case "TRIM_CLIP": {
      const next = trimClip(
        state.project,
        action.track,
        action.id,
        action.trimStartSec,
        action.trimEndSec,
      );
      return commitProjectChange(state, next);
    }

    case "REORDER_VIDEO_CLIP": {
      const next = reorderClip(state.project, action.id, action.direction);
      return commitProjectChange(state, next);
    }

    case "DELETE_CLIP": {
      const next = deleteClip(state.project, action.track, action.id);
      return commitProjectChange(
        state,
        next,
        validateSelection(next, state.selection),
      );
    }

    case "DUPLICATE_CLIP": {
      const next = duplicateClip(state.project, action.track, action.id);
      return commitProjectChange(state, next);
    }

    case "SET_CLIP_SPEED": {
      const next = updateClipSpeed(state.project, action.id, action.speed);
      return commitProjectChange(state, next);
    }

    case "SET_CLIP_FILTER": {
      const next = updateClipFilter(state.project, action.id, action.filter);
      return commitProjectChange(state, next);
    }

    case "SET_CLIP_FIT_MODE": {
      const next = updateClipFitMode(state.project, action.id, action.fitMode);
      return commitProjectChange(state, next);
    }

    case "UPDATE_CLIP_AUDIO": {
      const next = updateClipAudioSettings(
        state.project,
        action.track,
        action.id,
        action.patch,
      );
      return commitProjectChange(state, next);
    }

    case "UNDO": {
      if (state.past.length === 0) return state;
      const previous = state.past[state.past.length - 1]!;
      const nextPast = state.past.slice(0, -1);
      const nextFuture = [state.project, ...state.future].slice(0, MAX_HISTORY);
      return {
        ...state,
        project: previous,
        past: nextPast,
        future: nextFuture,
        selection: validateSelection(previous, state.selection),
        playheadSec: Math.min(state.playheadSec, previous.durationSec),
        dirty: nextPast.length > 0,
      };
    }

    case "REDO": {
      if (state.future.length === 0) return state;
      const next = state.future[0]!;
      const nextFuture = state.future.slice(1);
      const nextPast = [...state.past, state.project].slice(-MAX_HISTORY);
      return {
        ...state,
        project: next,
        past: nextPast,
        future: nextFuture,
        selection: validateSelection(next, state.selection),
        playheadSec: Math.min(state.playheadSec, next.durationSec),
        dirty: true,
      };
    }

    default:
      return state;
  }
}
