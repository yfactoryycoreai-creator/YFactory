import type {
  YMotionAudioConfig,
  YMotionAudioCue,
  YMotionAudioPresetId,
  YMotionSfxKind,
} from "./db";

export type AudioPresetBlueprint = {
  id: YMotionAudioPresetId;
  label: { ar: string; fr: string; en: string };
  bpm: number;
  musicalKey: string;
  chords: string[][];
  bassNotes: string[];
  melodyNotes: string[];
  hasDrums: boolean;
  reverbDecay: number;
  defaultSfx: YMotionSfxKind;
};

export const AUDIO_PRESETS: Record<Exclude<YMotionAudioPresetId, "custom_code">, AudioPresetBlueprint> = {
  cinematic_thriller: {
    id: "cinematic_thriller",
    label: {
      ar: "إثارة سينمائية",
      fr: "Thriller Cinématique",
      en: "Cinematic Thriller",
    },
    bpm: 92,
    musicalKey: "D minor",
    chords: [
      ["D3", "F3", "A3"],
      ["Bb2", "D3", "F3"],
      ["G2", "Bb2", "D3"],
      ["A2", "C#3", "E3"],
    ],
    bassNotes: ["D1", "D1", "Bb1", "A1"],
    melodyNotes: ["A4", "F4", "E4", "D4", "F4", "A4", "G4", "E4"],
    hasDrums: true,
    reverbDecay: 3.4,
    defaultSfx: "hit",
  },
  anime_action: {
    id: "anime_action",
    label: {
      ar: "أكشن أنمي",
      fr: "Action Anime",
      en: "Anime Action",
    },
    bpm: 148,
    musicalKey: "E minor",
    chords: [
      ["E3", "G3", "B3"],
      ["C3", "E3", "G3"],
      ["D3", "F#3", "A3"],
      ["B2", "D#3", "F#3"],
    ],
    bassNotes: ["E2", "E2", "C2", "D2"],
    melodyNotes: ["E5", "G5", "B5", "A5", "G5", "F#5", "E5", "D5"],
    hasDrums: true,
    reverbDecay: 1.8,
    defaultSfx: "anime_impact",
  },
  modern_tech_ad: {
    id: "modern_tech_ad",
    label: {
      ar: "إعلان تقني عصري",
      fr: "Pub Tech Moderne",
      en: "Modern Tech Ad",
    },
    bpm: 122,
    musicalKey: "C minor",
    chords: [
      ["C3", "Eb3", "G3"],
      ["Ab2", "C3", "Eb3"],
      ["Eb3", "G3", "Bb3"],
      ["Bb2", "D3", "F3"],
    ],
    bassNotes: ["C2", "Ab1", "Eb2", "Bb1"],
    melodyNotes: ["G4", "Bb4", "C5", "Eb5", "D5", "C5", "Bb4", "G4"],
    hasDrums: true,
    reverbDecay: 2.1,
    defaultSfx: "whoosh",
  },
  emotional_story: {
    id: "emotional_story",
    label: {
      ar: "قصة عاطفية",
      fr: "Histoire Émotionnelle",
      en: "Emotional Story",
    },
    bpm: 76,
    musicalKey: "G major",
    chords: [
      ["G3", "B3", "D4"],
      ["E3", "G3", "B3"],
      ["C3", "E3", "G3"],
      ["D3", "F#3", "A3"],
    ],
    bassNotes: ["G2", "E2", "C2", "D2"],
    melodyNotes: ["D5", "B4", "G4", "A4", "B4", "C5", "B4", "A4"],
    hasDrums: false,
    reverbDecay: 4.2,
    defaultSfx: "riser",
  },
  minimal_corporate: {
    id: "minimal_corporate",
    label: {
      ar: "مؤسسي هادئ",
      fr: "Corporate Minimal",
      en: "Minimal Corporate",
    },
    bpm: 112,
    musicalKey: "F major",
    chords: [
      ["F3", "A3", "C4"],
      ["C3", "E3", "G3"],
      ["D3", "F3", "A3"],
      ["Bb2", "D3", "F3"],
    ],
    bassNotes: ["F2", "C2", "D2", "Bb1"],
    melodyNotes: ["C5", "A4", "F4", "G4", "A4", "C5", "D5", "C5"],
    hasDrums: true,
    reverbDecay: 1.6,
    defaultSfx: "chime",
  },
  ambient_scifi: {
    id: "ambient_scifi",
    label: {
      ar: "خيال علمي هادئ",
      fr: "Sci-Fi Ambiant",
      en: "Ambient Sci-Fi",
    },
    bpm: 84,
    musicalKey: "A minor",
    chords: [
      ["A2", "E3", "B3"],
      ["F2", "C3", "G3"],
      ["G2", "D3", "A3"],
      ["E2", "B2", "F#3"],
    ],
    bassNotes: ["A1", "F1", "G1", "E1"],
    melodyNotes: ["E5", "B4", "A4", "G4", "E4", "A4", "C5", "B4"],
    hasDrums: false,
    reverbDecay: 5.0,
    defaultSfx: "riser",
  },
};

/**
 * Verified ZzFX procedural SFX parameter arrays (MIT-licensed ZzFX engine).
 * Produces click-free cinematic hits, anime impacts, whooshes, chimes, and risers.
 */
export const ZZFX_SFX_PRESETS: Record<YMotionSfxKind, number[]> = {
  hit: [1.1, 0, 95, 0.01, 0.22, 0.38, 1, 2.2, -3.5, 0, 0, 0, 0, 0.6, 0, 0.2, 0, 0.72, 0.05],
  anime_impact: [1.3, 0, 140, 0.01, 0.14, 0.28, 3, 2.8, -7.2, 0, 0, 0, 0, 1.1, 0, 0.35, 0, 0.85, 0.02],
  whoosh: [0.85, 0, 260, 0.08, 0.16, 0.22, 4, 0.8, 4.5, 0, 0, 0, 0, 0.9, 0, 0.15, 0, 0.55, 0.09],
  chime: [0.75, 0, 880, 0.01, 0.12, 0.36, 0, 1.0, 0, 0, 180, 0.04, 0, 0, 0, 0, 0, 0.8, 0.02],
  riser: [0.8, 0, 180, 0.18, 0.35, 0.25, 2, 1.4, 6.2, 0.2, 0, 0, 0, 0.3, 0, 0.1, 0, 0.65, 0.12],
};

export type AudioValidationResult = {
  valid: boolean;
  repairedConfig: YMotionAudioConfig;
  warnings: string[];
};

const VALID_PRESETS = new Set<YMotionAudioPresetId>([
  "cinematic_thriller",
  "anime_action",
  "modern_tech_ad",
  "emotional_story",
  "minimal_corporate",
  "ambient_scifi",
  "custom_code",
]);

const VALID_SFX = new Set<YMotionSfxKind>([
  "hit",
  "anime_impact",
  "whoosh",
  "chime",
  "riser",
]);

/**
 * Validates and repairs any AI-generated or user-edited audio config so weak models
 * never produce broken audio parameters or out-of-range volumes/BPMs.
 */
export function validateAudioBlueprint(
  input: Partial<YMotionAudioConfig> | null | undefined,
  maxDurationSec = 600,
): AudioValidationResult {
  const warnings: string[] = [];
  const rawPreset = input?.presetId;
  const presetId: YMotionAudioPresetId =
    rawPreset && VALID_PRESETS.has(rawPreset) ? rawPreset : "modern_tech_ad";
  if (rawPreset && !VALID_PRESETS.has(rawPreset)) {
    warnings.push(`Unknown audio preset "${String(rawPreset)}", repaired to "modern_tech_ad".`);
  }

  const basePreset =
    presetId === "custom_code"
      ? AUDIO_PRESETS.modern_tech_ad
      : AUDIO_PRESETS[presetId];

  const rawBpm = Number(input?.bpm);
  const bpm = Number.isFinite(rawBpm) ? Math.min(200, Math.max(55, Math.round(rawBpm))) : basePreset.bpm;

  const clampVol = (v: unknown, fallback: number) => {
    const n = Number(v);
    return Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : fallback;
  };

  const cues: YMotionAudioCue[] = Array.isArray(input?.cues)
    ? input.cues
        .map((c, idx) => {
          const sfx: YMotionSfxKind =
            c && VALID_SFX.has(c.sfx) ? c.sfx : basePreset.defaultSfx;
          const timeSec = Number.isFinite(Number(c?.timeSec))
            ? Math.min(maxDurationSec, Math.max(0, Number(c.timeSec)))
            : 0;
          const gain = clampVol(c?.gain, 0.8);
          return {
            id: typeof c?.id === "string" && c.id ? c.id : `cue_${idx}`,
            timeSec,
            sfx,
            gain,
            sceneId: typeof c?.sceneId === "string" ? c.sceneId : undefined,
          };
        })
        .sort((a, b) => a.timeSec - b.timeSec)
    : [];

  return {
    valid: warnings.length === 0,
    warnings,
    repairedConfig: {
      presetId,
      bpm,
      musicalKey:
        typeof input?.musicalKey === "string" && input.musicalKey.trim()
          ? input.musicalKey.trim()
          : basePreset.musicalKey,
      musicVolume: clampVol(input?.musicVolume, 0.78),
      sfxVolume: clampVol(input?.sfxVolume, 0.85),
      voiceoverVolume: clampVol(input?.voiceoverVolume, 1.0),
      audioReactive: input?.audioReactive ?? true,
      useSmplrInstruments: input?.useSmplrInstruments ?? false,
      customCode: typeof input?.customCode === "string" ? input.customCode : undefined,
      voiceoverName: typeof input?.voiceoverName === "string" ? input.voiceoverName : undefined,
      voiceoverDataUrl:
        typeof input?.voiceoverDataUrl === "string" ? input.voiceoverDataUrl : undefined,
      cues,
    },
  };
}

export type FftEnergy = {
  bass: number;
  mid: number;
  treble: number;
  beat: number;
};

/**
 * Deterministic fallback FFT energy for offline frame-by-frame export or silent preview.
 */
export function computeDeterministicBeatEnergy(timeSec: number, bpm: number): FftEnergy {
  const safeBpm = Math.max(55, Math.min(200, bpm || 120));
  const beatsPerSec = safeBpm / 60;
  const phase = (timeSec * beatsPerSec) % 1;
  const beat = Math.exp(-phase * 5.2);
  const bass = 0.25 + 0.75 * beat;
  const mid = 0.3 + 0.45 * Math.abs(Math.sin(timeSec * beatsPerSec * Math.PI * 0.5));
  const treble = 0.2 + 0.35 * Math.abs(Math.cos(timeSec * beatsPerSec * Math.PI * 2));
  return { bass, mid, treble, beat };
}

/**
 * Live Web Audio AnalyserNode FFT bridge for real-time audio-reactive visuals.
 */
export class AudioReactiveAnalyser {
  private analyser: AnalyserNode | null = null;
  private bins: Uint8Array<ArrayBuffer> | null = null;

  attach(audioContext: BaseAudioContext, sourceNode: AudioNode): void {
    const analyser = audioContext.createAnalyser();
    analyser.fftSize = 256;
    analyser.smoothingTimeConstant = 0.78;
    sourceNode.connect(analyser);
    this.analyser = analyser;
    this.bins = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));
  }

  sample(fallbackTimeSec: number, bpm: number): FftEnergy {
    if (!this.analyser || !this.bins) {
      return computeDeterministicBeatEnergy(fallbackTimeSec, bpm);
    }
    this.analyser.getByteFrequencyData(this.bins);
    let bassSum = 0;
    let midSum = 0;
    let trebleSum = 0;
    for (let i = 0; i < 10; i++) bassSum += this.bins[i] ?? 0;
    for (let i = 10; i < 40; i++) midSum += this.bins[i] ?? 0;
    for (let i = 40; i < 96; i++) trebleSum += this.bins[i] ?? 0;
    const bass = Math.min(1, bassSum / (10 * 255));
    const mid = Math.min(1, midSum / (30 * 255));
    const treble = Math.min(1, trebleSum / (56 * 255));
    return { bass, mid, treble, beat: Math.max(bass, (bass + mid) * 0.65) };
  }

  detach(): void {
    this.analyser = null;
    this.bins = null;
  }
}

/**
 * Generates deterministic 48kHz stereo AudioBuffer using Tone.Offline (MIT) +
 * ZzFX procedural SFX (MIT) + optional smplr (MIT) / user voiceover mixing.
 * Zero server required — runs 100% in browser.
 */
export async function renderDeterministicStudioAudio(
  rawConfig: Partial<YMotionAudioConfig>,
  totalDurationSec: number,
  sceneCues: YMotionAudioCue[] = [],
  sampleRate = 48_000,
): Promise<AudioBuffer> {
  const safeDuration = Math.min(600, Math.max(1, totalDurationSec));
  const { repairedConfig: config } = validateAudioBlueprint(rawConfig, safeDuration);
  const preset =
    config.presetId === "custom_code"
      ? AUDIO_PRESETS.modern_tech_ad
      : AUDIO_PRESETS[config.presetId];

  const Tone = await import("tone");
  const { zzfxG } = await import("zzfx");

  const toneBuffer = await Tone.Offline(
    async ({ transport }) => {
      transport.bpm.value = config.bpm;

      // Studio Mastering Chain: EQ3 -> Compressor -> Reverb -> Limiter
      const limiter = new Tone.Limiter(-1.0).toDestination();
      const reverb = new Tone.Reverb({ decay: preset.reverbDecay, wet: 0.24 }).connect(limiter);
      const compressor = new Tone.Compressor(-16, 3.5).connect(reverb);
      const eq = new Tone.EQ3({ low: 1.5, mid: -0.5, high: 1.2 }).connect(compressor);

      const musicGainDb = config.musicVolume <= 0.001 ? -60 : Tone.gainToDb(config.musicVolume * 0.65);

      const padSynth = new Tone.PolySynth(Tone.Synth, {
        oscillator: { type: "triangle" },
        envelope: { attack: 0.18, decay: 0.35, sustain: 0.55, release: 0.9 },
        volume: musicGainDb - 4,
      }).connect(eq);

      const bassSynth = new Tone.MonoSynth({
        oscillator: { type: "sawtooth" },
        filter: { Q: 2, type: "lowpass", frequency: 420 },
        envelope: { attack: 0.02, decay: 0.25, sustain: 0.45, release: 0.35 },
        volume: musicGainDb - 2,
      }).connect(eq);

      const leadSynth = new Tone.Synth({
        oscillator: { type: "sine" },
        envelope: { attack: 0.015, decay: 0.18, sustain: 0.2, release: 0.45 },
        volume: musicGainDb - 6,
      }).connect(eq);

      const kick = new Tone.MembraneSynth({
        pitchDecay: 0.04,
        octaves: 5,
        volume: musicGainDb - 1,
      }).connect(compressor);

      const beatSec = 60 / config.bpm;
      const barSec = beatSec * 4;
      const totalBars = Math.ceil(safeDuration / barSec);

      for (let bar = 0; bar < totalBars; bar++) {
        const barStart = bar * barSec;
        if (barStart >= safeDuration) break;

        const chord = preset.chords[bar % preset.chords.length];
        const bass = preset.bassNotes[bar % preset.bassNotes.length];

        padSynth.triggerAttackRelease(chord, barSec * 0.92, barStart, 0.55);
        bassSynth.triggerAttackRelease(bass, beatSec * 1.8, barStart, 0.72);
        if (barStart + beatSec * 2 < safeDuration) {
          bassSynth.triggerAttackRelease(bass, beatSec * 1.6, barStart + beatSec * 2, 0.6);
        }

        // Melodic arpeggio / motif
        for (let step = 0; step < 4; step++) {
          const noteTime = barStart + step * beatSec;
          if (noteTime >= safeDuration) break;
          const note = preset.melodyNotes[(bar * 4 + step) % preset.melodyNotes.length];
          leadSynth.triggerAttackRelease(note, beatSec * 0.48, noteTime, 0.42);
        }

        if (preset.hasDrums) {
          for (let beat = 0; beat < 4; beat++) {
            const kickTime = barStart + beat * beatSec;
            if (kickTime >= safeDuration) break;
            if (beat === 0 || beat === 2) {
              kick.triggerAttackRelease("C1", "8n", kickTime, 0.78);
            }
          }
        }
      }

      transport.start(0);
    },
    safeDuration,
    2,
    sampleRate,
  );

  const outputBuffer = toneBuffer.get();
  if (!outputBuffer) {
    throw new Error("Offline studio audio rendering returned an empty buffer.");
  }

  // Mix ZzFX procedural SFX cues deterministically into the 48kHz stereo AudioBuffer
  const allCues = [...config.cues, ...sceneCues];
  if (config.sfxVolume > 0.001 && allCues.length > 0) {
    const left = outputBuffer.getChannelData(0);
    const right = outputBuffer.getChannelData(Math.min(1, outputBuffer.numberOfChannels - 1));
    for (const cue of allCues) {
      const params = ZZFX_SFX_PRESETS[cue.sfx] ?? ZZFX_SFX_PRESETS.whoosh;
      const samples = zzfxG(...params);
      const startSample = Math.max(0, Math.floor(cue.timeSec * sampleRate));
      const gain = config.sfxVolume * cue.gain * 0.45;
      for (let i = 0; i < samples.length; i++) {
        const idx = startSample + i;
        if (idx >= left.length) break;
        const s = (samples[i] ?? 0) * gain;
        left[idx] = Math.max(-0.98, Math.min(0.98, left[idx] + s));
        right[idx] = Math.max(-0.98, Math.min(0.98, right[idx] + s));
      }
    }
  }

  // Optional user voiceover mixing
  if (config.voiceoverDataUrl && config.voiceoverVolume > 0.001) {
    try {
      const res = await fetch(config.voiceoverDataUrl);
      const arr = await res.arrayBuffer();
      const ctx = new OfflineAudioContext(2, outputBuffer.length, sampleRate);
      const voBuf = await ctx.decodeAudioData(arr);
      const voL = voBuf.getChannelData(0);
      const voR = voBuf.getChannelData(Math.min(1, voBuf.numberOfChannels - 1));
      const outL = outputBuffer.getChannelData(0);
      const outR = outputBuffer.getChannelData(Math.min(1, outputBuffer.numberOfChannels - 1));
      const len = Math.min(outL.length, voL.length);
      const vGain = config.voiceoverVolume;
      for (let i = 0; i < len; i++) {
        outL[i] = Math.max(-0.98, Math.min(0.98, outL[i] * 0.72 + voL[i] * vGain));
        outR[i] = Math.max(-0.98, Math.min(0.98, outR[i] * 0.72 + voR[i] * vGain));
      }
    } catch {
      // Ignore corrupt voiceover gracefully without crashing export
    }
  }

  return outputBuffer;
}

/**
 * Lazy-loads smplr (MIT) acoustic/cinematic instrument sampler on demand for live studio auditioning.
 */
export async function playSmplrPreviewChord(
  audioContext: AudioContext,
  notes: string[] = ["C4", "E4", "G4"],
): Promise<void> {
  try {
    const { SplendidGrandPiano } = await import("smplr");
    const piano = new SplendidGrandPiano(audioContext);
    await piano.load;
    const now = audioContext.currentTime;
    notes.forEach((note, idx) => {
      piano.start({ note, time: now + idx * 0.08, duration: 1.2, velocity: 82 });
    });
  } catch {
    // Graceful fallback if offline / SoundFont CDN unavailable
  }
}

/**
 * Plays a single ZzFX procedural SFX cue immediately in the browser for studio auditioning.
 */
export async function playSfxPreview(sfx: YMotionSfxKind): Promise<void> {
  try {
    const { zzfx } = await import("zzfx");
    const params = ZZFX_SFX_PRESETS[sfx] ?? ZZFX_SFX_PRESETS.whoosh;
    zzfx(...params);
  } catch {
    // Ignore autoplay restrictions
  }
}
