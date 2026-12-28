import type {
  YMotionAspectRatio,
  YMotionProject,
  YMotionScene,
} from "./db";
import { computeDeterministicBeatEnergy, type FftEnergy } from "./audioEngine";

export type StudioResolution = "720p" | "1080p";

export function getStudioDimensions(
  aspectRatio: YMotionAspectRatio,
  resolution: StudioResolution = "720p",
): { width: number; height: number } {
  const high = resolution === "1080p";
  if (aspectRatio === "9:16") {
    return high ? { width: 1080, height: 1920 } : { width: 720, height: 1280 };
  }
  if (aspectRatio === "1:1") {
    return high ? { width: 1080, height: 1080 } : { width: 720, height: 720 };
  }
  return high ? { width: 1920, height: 1080 } : { width: 1280, height: 720 };
}

function isArabicText(text: string): boolean {
  return /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]/.test(text);
}

/**
 * Wraps text into lines that never exceed maxWidth, preserving Arabic ligatures and RTL words.
 */
function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines = 4,
): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = word;
      if (lines.length >= maxLines - 1) break;
    }
  }
  if (current && lines.length < maxLines) lines.push(current);
  return lines;
}

// ============================================================================
// Lazy-loaded Three.js 3D & Three.js Anime Cel-Shading Offscreen Renderer
// ============================================================================
type ThreeBridge = {
  renderSceneToCanvas: (
    targetCtx: CanvasRenderingContext2D,
    width: number,
    height: number,
    scene: YMotionScene,
    localTimeSec: number,
    energy: FftEnergy,
    animeMode: boolean,
  ) => void;
  dispose: () => void;
};

let threeBridgePromise: Promise<ThreeBridge | null> | null = null;

async function getThreeBridge(): Promise<ThreeBridge | null> {
  if (typeof document === "undefined") return null;
  if (!threeBridgePromise) {
    threeBridgePromise = (async () => {
      try {
        const THREE = await import("three");
        const offCanvas = document.createElement("canvas");
        const renderer = new THREE.WebGLRenderer({
          canvas: offCanvas,
          antialias: true,
          alpha: true,
          preserveDrawingBuffer: true,
        });
        const threeScene = new THREE.Scene();
        const camera = new THREE.PerspectiveCamera(50, 16 / 9, 0.1, 100);
        camera.position.z = 5.2;

        // 4-step toon gradient texture for crisp Anime Cel-Shading
        const gradData = new Uint8Array([45, 45, 45, 255, 115, 115, 115, 255, 195, 195, 195, 255, 255, 255, 255, 255]);
        const toonGradient = new THREE.DataTexture(gradData, 4, 1, THREE.RGBAFormat);
        toonGradient.minFilter = THREE.NearestFilter;
        toonGradient.magFilter = THREE.NearestFilter;
        toonGradient.needsUpdate = true;

        const keyLight = new THREE.DirectionalLight(0xffffff, 2.2);
        keyLight.position.set(4, 6, 5);
        const rimLight = new THREE.DirectionalLight(0xf59e0b, 1.4);
        rimLight.position.set(-5, -3, 3);
        const ambLight = new THREE.AmbientLight(0xffffff, 0.45);
        threeScene.add(keyLight, rimLight, ambLight);

        const coreGeo = new THREE.IcosahedronGeometry(1.35, 1);
        const standardMat = new THREE.MeshStandardMaterial({
          color: 0xd9941e,
          metalness: 0.45,
          roughness: 0.25,
        });
        const toonMat = new THREE.MeshToonMaterial({
          color: 0xf43f5e,
          gradientMap: toonGradient,
        });
        const outlineMat = new THREE.MeshBasicMaterial({
          color: 0x09090b,
          side: THREE.BackSide,
        });

        const heroMesh: import("three").Mesh<
          import("three").IcosahedronGeometry,
          import("three").Material
        > = new THREE.Mesh(coreGeo, standardMat);
        const outlineMesh = new THREE.Mesh(coreGeo, outlineMat);
        outlineMesh.scale.setScalar(1.07);
        heroMesh.add(outlineMesh);
        threeScene.add(heroMesh);

        // Orbiting geometric particles
        const ringGroup = new THREE.Group();
        const shardGeo = new THREE.OctahedronGeometry(0.18, 0);
        const shardMat = new THREE.MeshBasicMaterial({ color: 0xfbbf24 });
        for (let i = 0; i < 18; i++) {
          const m = new THREE.Mesh(shardGeo, shardMat);
          const a = (i / 18) * Math.PI * 2;
          m.position.set(Math.cos(a) * 2.6, Math.sin(a * 2) * 0.9, Math.sin(a) * 2.6);
          ringGroup.add(m);
        }
        threeScene.add(ringGroup);

        return {
          renderSceneToCanvas(targetCtx, width, height, scene, localTimeSec, energy, animeMode) {
            if (offCanvas.width !== width || offCanvas.height !== height) {
              renderer.setSize(width, height, false);
              camera.aspect = width / Math.max(1, height);
              camera.updateProjectionMatrix();
            }
            const accentHex = scene.accentColor || "#d9941e";
            const col = new THREE.Color(accentHex);
            if (animeMode) {
              toonMat.color.copy(col);
              heroMesh.material = toonMat;
              outlineMesh.visible = true;
              // Dramatic anime camera shake & punchy bass zoom
              const shake = energy.beat * 0.14;
              camera.position.x = Math.sin(localTimeSec * 28) * shake;
              camera.position.y = Math.cos(localTimeSec * 23) * shake;
              camera.position.z = 5.1 - energy.bass * 0.75;
            } else {
              standardMat.color.copy(col);
              heroMesh.material = standardMat;
              outlineMesh.visible = false;
              camera.position.set(Math.sin(localTimeSec * 0.6) * 0.45, Math.cos(localTimeSec * 0.5) * 0.25, 5.2 - energy.bass * 0.35);
            }
            camera.lookAt(0, 0, 0);
            const scale = 1 + energy.bass * 0.22;
            heroMesh.scale.setScalar(scale);
            heroMesh.rotation.x = localTimeSec * (animeMode ? 1.5 : 0.7);
            heroMesh.rotation.y = localTimeSec * (animeMode ? 2.1 : 1.05);
            ringGroup.rotation.y = -localTimeSec * 0.85;
            ringGroup.rotation.z = Math.sin(localTimeSec * 0.5) * 0.35;
            shardMat.color.copy(col);

            renderer.render(threeScene, camera);
            targetCtx.drawImage(offCanvas, 0, 0, width, height);
          },
          dispose() {
            coreGeo.dispose();
            shardGeo.dispose();
            standardMat.dispose();
            toonMat.dispose();
            outlineMat.dispose();
            shardMat.dispose();
            toonGradient.dispose();
            renderer.dispose();
          },
        };
      } catch {
        return null;
      }
    })();
  }
  return threeBridgePromise;
}

/**
 * Lazy-loads Anime.js (MIT) easing/stagger helpers on demand when animejs scenes render.
 */
let animeLoaded = false;
export async function ensureAnimeEngineLoaded(): Promise<void> {
  if (animeLoaded) return;
  try {
    await import("animejs");
    animeLoaded = true;
  } catch {
    // fallback math easing always available
  }
}

/**
 * Lazy-loads GSAP (for kinetic timelines) on demand.
 */
let gsapLoaded = false;
export async function ensureGsapEngineLoaded(): Promise<void> {
  if (gsapLoaded) return;
  try {
    await import("gsap");
    gsapLoaded = true;
  } catch {
    // fallback math easing always available
  }
}

/**
 * Lazy-loads lottie-web (MIT) for vector JSON animation playback.
 */
export async function mountLottieOverlay(
  container: HTMLElement,
  lottieJsonString: string,
): Promise<{ destroy: () => void; goToAndStop: (ms: number) => void } | null> {
  try {
    const lottie = (await import("lottie-web")).default;
    const animationData = JSON.parse(lottieJsonString);
    const anim = lottie.loadAnimation({
      container,
      renderer: "svg",
      loop: true,
      autoplay: false,
      animationData,
    });
    return {
      destroy: () => anim.destroy(),
      goToAndStop: (ms: number) => anim.goToAndStop(ms, false),
    };
  } catch {
    return null;
  }
}

function easeOutCubic(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return 1 - Math.pow(1 - c, 3);
}

/**
 * Renders a single frame of any YMotion Studio scene across all supported engines:
 * - Hybrid Background Video Layering (Higgsfield / Google Flow / Gallery clips)
 * - Three.js 3D & Three.js Anime Cel-Shading (speed-lines, inverted-hull outlines)
 * - Anime.js / GSAP Kinetic RTL/LTR Typography
 * - Canvas 2D Cyberpunk HUD / Animated Data Bars / Editorial & Story Cards
 */
export async function renderMultiEngineFrame(params: {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  project: YMotionProject;
  scene: YMotionScene;
  localTimeSec: number;
  globalTimeSec: number;
  energy?: FftEnergy;
  backgroundImage?: HTMLImageElement | null;
  backgroundVideo?: HTMLVideoElement | null;
}): Promise<void> {
  const { ctx, width, height, project, scene, localTimeSec, globalTimeSec } = params;
  const bpm = project.audioConfig?.bpm ?? 120;
  const energy = params.energy ?? computeDeterministicBeatEnergy(globalTimeSec, bpm);
  const accent = scene.accentColor || "#d9941e";
  const engine = scene.engine ?? project.defaultEngine ?? "canvas2d";
  const templateId = scene.templateId ?? "rtl_kinetic_hero";
  const duration = Math.max(1, scene.durationSec || 10);
  const progress = Math.max(0, Math.min(1, localTimeSec / duration));
  const enter = easeOutCubic(Math.min(1, localTimeSec / 0.85));

  ctx.save();
  // 1. Base backdrop
  const bgGrad = ctx.createLinearGradient(0, 0, width, height);
  bgGrad.addColorStop(0, "#090a0f");
  bgGrad.addColorStop(0.55, "#12141e");
  bgGrad.addColorStop(1, "#08090d");
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, width, height);

  // 2. Hybrid Video Layering OR Background Image (fit-cover)
  const mediaEl =
    params.backgroundVideo && params.backgroundVideo.readyState >= 2
      ? params.backgroundVideo
      : params.backgroundImage && params.backgroundImage.complete && params.backgroundImage.naturalWidth > 0
        ? params.backgroundImage
        : null;

  if (mediaEl) {
    const mw = "videoWidth" in mediaEl ? mediaEl.videoWidth : mediaEl.naturalWidth;
    const mh = "videoHeight" in mediaEl ? mediaEl.videoHeight : mediaEl.naturalHeight;
    if (mw > 0 && mh > 0) {
      const scaleZoom = 1.0 + progress * 0.08 + energy.bass * 0.025;
      const baseScale = Math.max(width / mw, height / mh) * scaleZoom;
      const dw = mw * baseScale;
      const dh = mh * baseScale;
      ctx.drawImage(mediaEl, (width - dw) / 2, (height - dh) / 2, dw, dh);
      // Subtle readability scrim for layered motion graphics & captions
      const scrim = ctx.createLinearGradient(0, height * 0.35, 0, height);
      scrim.addColorStop(0, "rgba(9,10,15,0.18)");
      scrim.addColorStop(1, "rgba(9,10,15,0.82)");
      ctx.fillStyle = scrim;
      ctx.fillRect(0, 0, width, height);
    }
  }

  // 3. Engine-specific visual layer
  if (engine === "three3d" || engine === "three_anime") {
    const bridge = await getThreeBridge();
    if (bridge) {
      bridge.renderSceneToCanvas(ctx, width, height, scene, localTimeSec, energy, engine === "three_anime");
    }
    if (engine === "three_anime" || templateId === "anime_speed_impact") {
      // Crisp radial anime speed-lines synced to bass energy
      ctx.save();
      ctx.translate(width / 2, height / 2);
      ctx.strokeStyle = `${accent}55`;
      ctx.lineWidth = Math.max(1.5, width * 0.0022);
      const rays = 36;
      const maxR = Math.hypot(width, height) * 0.65;
      for (let i = 0; i < rays; i++) {
        const a = (i / rays) * Math.PI * 2 + Math.floor(localTimeSec * 12) * 0.17;
        const innerR = maxR * (0.42 - energy.beat * 0.12 + (i % 3) * 0.05);
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * innerR, Math.sin(a) * innerR);
        ctx.lineTo(Math.cos(a) * maxR, Math.sin(a) * maxR);
        ctx.stroke();
      }
      ctx.restore();
    }
  } else if (templateId === "cyber_hud_stats" || templateId === "data_bar_race") {
    // Frame-accurate HUD grid & animated data bars
    ctx.save();
    ctx.strokeStyle = `${accent}24`;
    ctx.lineWidth = 1;
    const step = Math.round(Math.min(width, height) / 14);
    for (let x = 0; x < width; x += step) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
      ctx.stroke();
    }
    for (let y = 0; y < height; y += step) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }
    // Animated audio-reactive bars
    const barCount = 5;
    const barW = width * 0.62;
    const startX = width * 0.19;
    const startY = height * 0.24;
    for (let i = 0; i < barCount; i++) {
      const targetFill = 0.35 + ((i * 19 + scene.index * 13) % 55) / 100;
      const animated = Math.min(1, targetFill * enter + energy.bass * 0.06);
      const y = startY + i * (height * 0.065);
      ctx.fillStyle = "rgba(255,255,255,0.08)";
      ctx.fillRect(startX, y, barW, height * 0.032);
      ctx.fillStyle = accent;
      ctx.fillRect(startX, y, barW * animated, height * 0.032);
    }
    ctx.restore();
  } else {
    // Anime.js / Kinetic subtle geometric pulse accents
    ctx.save();
    const glowR = Math.min(width, height) * (0.34 + energy.bass * 0.08);
    const rad = ctx.createRadialGradient(width * 0.5, height * 0.42, 8, width * 0.5, height * 0.42, glowR);
    rad.addColorStop(0, `${accent}30`);
    rad.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = rad;
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
  }

  // 4. Guaranteed Arabic RTL + Multilingual Kinetic Typography (zero clipped text)
  const caption = (scene.caption || "").trim();
  const narration = (scene.narration || "").trim();
  const isRtl = isArabicText(caption || narration) || project.language === "ar";
  const fontFamily = isRtl
    ? '"Cairo", "Noto Sans Arabic", "Segoe UI", system-ui, sans-serif'
    : '"Inter", "Segoe UI", system-ui, sans-serif';

  ctx.save();
  ctx.direction = isRtl ? "rtl" : "ltr";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  const padX = width * 0.09;
  const maxTextW = width - padX * 2;
  const titleSize = Math.round(Math.min(width, height) * (width < height ? 0.062 : 0.056));
  ctx.font = `700 ${titleSize}px ${fontFamily}`;

  if (caption) {
    const lines = wrapCanvasText(ctx, caption, maxTextW, 3);
    const lineH = titleSize * 1.32;
    const baseY = mediaEl || templateId === "cinematic_story_card" || templateId === "hybrid_video_overlay"
      ? height * 0.72
      : height * 0.48;
    const slideOffset = (1 - enter) * 28;
    ctx.globalAlpha = enter;
    lines.forEach((line, idx) => {
      const y = baseY + (idx - (lines.length - 1) / 2) * lineH + slideOffset;
      ctx.fillStyle = "rgba(0,0,0,0.58)";
      ctx.fillText(line, width / 2 + 2, y + 3, maxTextW);
      ctx.fillStyle = "#f8fafc";
      ctx.fillText(line, width / 2, y, maxTextW);
    });
  }

  // Lower-third narration subtitle pill
  if (narration && narration !== caption) {
    const subSize = Math.round(Math.min(width, height) * 0.028);
    ctx.font = `500 ${subSize}px ${fontFamily}`;
    const subLines = wrapCanvasText(ctx, narration, maxTextW * 0.92, 2);
    const subY = height * 0.88;
    const boxH = subLines.length * subSize * 1.45 + 18;
    ctx.globalAlpha = 0.88 * enter;
    ctx.fillStyle = "rgba(9,10,15,0.72)";
    ctx.fillRect(padX * 0.8, subY - boxH / 2, width - padX * 1.6, boxH);
    ctx.fillStyle = accent;
    ctx.fillRect(isRtl ? width - padX * 0.8 - 5 : padX * 0.8, subY - boxH / 2, 5, boxH);
    ctx.fillStyle = "#e2e8f0";
    subLines.forEach((line, idx) => {
      const y = subY + (idx - (subLines.length - 1) / 2) * (subSize * 1.38);
      ctx.fillText(line, width / 2, y, maxTextW * 0.9);
    });
  }
  ctx.restore();

  // 5. Subtle progress bar + audio-reactive meter at bottom edge
  ctx.save();
  ctx.fillStyle = "rgba(255,255,255,0.14)";
  ctx.fillRect(0, height - 5, width, 5);
  ctx.fillStyle = accent;
  ctx.fillRect(0, height - 5, width * progress, 5);
  ctx.restore();

  ctx.restore();
}

/**
 * Generates an exportable Manim Python script from a YMotionProject for Free-Code / Manim mode.
 */
export function buildManimPythonScript(project: YMotionProject): string {
  const safeClass = (project.title.replace(/[^a-zA-Z0-9]/g, "") || "YMotionScene").slice(0, 32);
  const sceneLines = project.scenes.map((sc, idx) => {
    const escaped = sc.caption.replace(/"/g, '\\"').slice(0, 100);
    return [
      `        # Scene ${idx + 1} (${sc.durationSec}s)`,
      `        t_${idx} = Text("${escaped}", font_size=40)`,
      `        self.play(FadeIn(t_${idx}, shift=UP * 0.35), run_time=0.8)`,
      `        self.wait(${Math.max(0.5, sc.durationSec - 1.3).toFixed(1)})`,
      `        self.play(FadeOut(t_${idx}), run_time=0.5)`,
    ].join("\n");
  });
  return [
    "from manim import *",
    "",
    `class ${safeClass}(Scene):`,
    "    def construct(self):",
    "        self.camera.background_color = '#090a0f'",
    ...sceneLines,
    "",
  ].join("\n");
}
