package app.yfactory.nativeapp.ui.chat

import android.annotation.SuppressLint
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.os.Handler
import android.os.Looper
import android.provider.MediaStore
import android.util.Base64
import android.view.View
import android.webkit.ConsoleMessage
import android.webkit.JavascriptInterface
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.VolumeOff
import androidx.compose.material.icons.automirrored.rounded.VolumeUp
import androidx.compose.material.icons.rounded.Code
import androidx.compose.material.icons.rounded.Download
import androidx.compose.material.icons.rounded.Fullscreen
import androidx.compose.material.icons.rounded.FullscreenExit
import androidx.compose.material.icons.rounded.Pause
import androidx.compose.material.icons.rounded.PlayArrow
import androidx.compose.material.icons.rounded.Replay
import androidx.compose.material.icons.rounded.Stop
import androidx.compose.material.icons.rounded.Visibility
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextDirection
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.core.content.FileProvider
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import app.yfactory.nativeapp.theme.CodeBlockBg
import app.yfactory.nativeapp.theme.GoldContainer
import app.yfactory.nativeapp.theme.GoldPrimary
import app.yfactory.nativeapp.theme.MonospaceStyle
import app.yfactory.nativeapp.theme.ObsidianBg
import app.yfactory.nativeapp.theme.ObsidianBorder
import app.yfactory.nativeapp.theme.ObsidianCard
import app.yfactory.nativeapp.theme.ObsidianRaised
import app.yfactory.nativeapp.theme.ObsidianSurface
import app.yfactory.nativeapp.theme.OnGold
import app.yfactory.nativeapp.theme.StatusGreen
import app.yfactory.nativeapp.theme.StatusRed
import app.yfactory.nativeapp.theme.TextPrimary
import app.yfactory.nativeapp.theme.TextSecondary
import app.yfactory.nativeapp.theme.TextTertiary
import app.yfactory.nativeapp.theme.YFShapes
import java.io.ByteArrayInputStream
import java.io.File
import java.io.FileOutputStream

/**
 * Zero-server-cost `Vidéo par code` engine for YFactory Android Native.
 *
 * - Injects a Three.js + GLSL Shaders + Web Audio API prompt template for the user's BYOK model.
 * - Extracts self-contained HTML5 animated video scenes from assistant replies.
 * - Wraps the HTML with an isolated runtime shim that enforces RAF pause/dispose,
 *   AudioContext mute/close, WebGL `preserveDrawingBuffer` + `WEBGL_lose_context`,
 *   lightweight 2D Canvas fallback, and chunked `canvas.captureStream()` + `MediaRecorder`
 *   local WebM export via an Android `@JavascriptInterface` bridge (with `.html` fallback).
 */
object CodeVideoEngine {

    const val MODE_PREFIX = "[Mode Vidéo par code]"
    private const val SANDBOX_ORIGIN = "https://yfactory-codevideo.local/"
    private const val BRIDGE_NAME = "YFactoryCodeVideoBridge"

    private val ALLOWED_CDN_HOSTS = setOf(
        "cdn.jsdelivr.net",
        "unpkg.com",
        "cdnjs.cloudflare.com",
    )

    fun isCodeVideoPrompt(prompt: String): Boolean =
        prompt.trimStart().startsWith(MODE_PREFIX, ignoreCase = true)

    fun stripModePrefix(prompt: String): String =
        prompt.trimStart().removePrefix(MODE_PREFIX).trim()

    fun buildSystemPrompt(basePrompt: String, languageCode: String): String {
        val langHint = when (languageCode.lowercase()) {
            "ar" -> "Write the brief 1-2 line introduction in Arabic."
            "en" -> "Write the brief 1-2 line introduction in English."
            else -> "Write the brief 1-2 line introduction in French."
        }
        val directive = """
            [YFACTORY CODE VIDEO ENGINE — THREE.JS + GLSL + WEB AUDIO — ZERO SERVER COST]
            The user wants a real-time procedural animated video generated strictly in code (no external video/audio files, zero server rendering).
            $langHint
            Then output EXACTLY ONE complete, self-contained fenced ```html code block starting with <!DOCTYPE html> that renders a cinematic, mobile-friendly procedural 3D video scene:
            1. 3D Engine & Shaders:
               - Load Three.js r160 via <script src="https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.min.js"></script>.
               - Build a visually rich procedural 3D environment with dynamic lighting, animated camera choreography (smooth orbit/dolly/pan), particle systems, and at least one custom GLSL ShaderMaterial (vertex + fragment shaders with uniforms like uTime, uResolution, uAudio).
               - Create the WebGLRenderer with { antialias: true, alpha: false, preserveDrawingBuffer: true, powerPreference: 'default' } and cap renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5)) so low-end Android GPUs stay smooth.
            2. Lightweight 2D Canvas Fallback:
               - Wrap Three.js initialization in try/catch AND check `if (typeof THREE === 'undefined' || !gl)`. If WebGL or Three.js CDN is unavailable, immediately launch a rich procedural 2D <canvas> fallback animation (layered gradients, glowing particles, kinetic typography, smooth motion) so the scene ALWAYS plays on every Android phone.
            3. Synchronized Procedural Web Audio API:
               - Synthesize an ambient procedural soundtrack/soundscape using Web Audio API (`AudioContext`, oscillators, BiquadFilter, GainNode envelopes, LFOs) synchronized to the visual beat/time.
               - Start/resume AudioContext cleanly on first user interaction or when played, and never throw if audio is suspended.
            4. Layout & Cleanliness:
               - Full-bleed responsive canvas (`html, body { margin:0; padding:0; width:100%; height:100%; overflow:hidden; background:#0B0B0E; } canvas { display:block; width:100%; height:100%; }`), responsive resize handler, and optional subtle on-canvas title/HUD without blocking controls (the host Android app provides Play/Pause/Restart/Mute/Export controls).
               - Use ONLY procedural geometry/shaders/audio — NEVER reference external images, videos, MP3s, or servers.
        """.trimIndent()
        return if (basePrompt.isBlank()) directive else "$basePrompt\n\n$directive"
    }

    data class ExtractedScene(
        val html: String,
        val isComplete: Boolean,
        val title: String,
        val byteCount: Int,
        val proseBefore: String,
        val proseAfter: String,
    )

    private val CLOSED_HTML_FENCE = Regex("```(?:html|htm)\\s*\\n([\\s\\S]*?)```", RegexOption.IGNORE_CASE)
    private val OPEN_HTML_FENCE = Regex("```(?:html|htm)\\s*\\n([\\s\\S]*)$", RegexOption.IGNORE_CASE)
    private val TITLE_TAG_REGEX = Regex("<title>([^<]{1,80})</title>", RegexOption.IGNORE_CASE)

    /**
     * Detects a runnable HTML5 Three.js / WebGL / Canvas video scene inside an assistant message.
     * Avoids hijacking ordinary HTML snippets by requiring full-document + animation/3D signals
     * unless [forceDetectHtml] is true (e.g., conversation used Code Video mode).
     */
    fun extractScene(markdown: String, isStreaming: Boolean, forceDetectHtml: Boolean = false): ExtractedScene? {
        if (markdown.length < 32) return null

        val closed = CLOSED_HTML_FENCE.find(markdown)
        if (closed != null) {
            val rawHtml = closed.groupValues[1].trim()
            if (isRunnableVideoHtml(rawHtml, forceDetectHtml)) {
                val title = TITLE_TAG_REGEX.find(rawHtml)?.groupValues?.get(1)?.trim().orEmpty()
                    .ifBlank { "Vidéo 3D · Three.js + GLSL" }
                val before = markdown.substring(0, closed.range.first).trim()
                val after = markdown.substring(closed.range.last + 1).trim()
                return ExtractedScene(
                    html = rawHtml,
                    isComplete = true,
                    title = title,
                    byteCount = rawHtml.toByteArray(Charsets.UTF_8).size,
                    proseBefore = before,
                    proseAfter = after,
                )
            }
        }

        if (isStreaming) {
            val open = OPEN_HTML_FENCE.find(markdown)
            if (open != null) {
                val partial = open.groupValues[1]
                val looksLikeVideo = forceDetectHtml ||
                    partial.contains("THREE", ignoreCase = true) ||
                    partial.contains("ShaderMaterial", ignoreCase = true) ||
                    partial.contains("AudioContext", ignoreCase = true) ||
                    partial.contains("requestAnimationFrame", ignoreCase = true) ||
                    (partial.contains("<!DOCTYPE", ignoreCase = true) && partial.contains("<canvas", ignoreCase = true))
                if (looksLikeVideo) {
                    val before = markdown.substring(0, open.range.first).trim()
                    val title = TITLE_TAG_REGEX.find(partial)?.groupValues?.get(1)?.trim().orEmpty()
                        .ifBlank { "Vidéo par code · Three.js + GLSL" }
                    return ExtractedScene(
                        html = partial,
                        isComplete = false,
                        title = title,
                        byteCount = partial.toByteArray(Charsets.UTF_8).size,
                        proseBefore = before,
                        proseAfter = "",
                    )
                }
            }
        }
        return null
    }

    private fun isRunnableVideoHtml(html: String, forceDetectHtml: Boolean): Boolean {
        val hasDoc = html.contains("<!DOCTYPE", ignoreCase = true) ||
            html.contains("<html", ignoreCase = true) ||
            html.contains("<canvas", ignoreCase = true)
        if (!hasDoc) return false
        if (forceDetectHtml) return true
        val has3dOrAnim = html.contains("THREE", ignoreCase = true) ||
            html.contains("ShaderMaterial", ignoreCase = true) ||
            html.contains("webgl", ignoreCase = true) ||
            html.contains("requestAnimationFrame", ignoreCase = true) ||
            html.contains("AudioContext", ignoreCase = true) ||
            html.contains("createShader", ignoreCase = true)
        val hasCanvas = html.contains("<canvas", ignoreCase = true) ||
            html.contains("WebGLRenderer", ignoreCase = true) ||
            html.contains("createElement('canvas')", ignoreCase = true) ||
            html.contains("createElement(\"canvas\")", ignoreCase = true)
        return has3dOrAnim && hasCanvas
    }

    /**
     * Instruments the LLM-generated HTML5 scene with the YFactory native control & export shim:
     * - Intercepts `requestAnimationFrame` & timers for clean Pause / Resume / Dispose.
     * - Intercepts `AudioContext` / `webkitAudioContext` for Mute, Pause, WebM audio capture, and `close()` on exit.
     * - Forces `preserveDrawingBuffer: true` on WebGL contexts and releases GPU memory via `WEBGL_lose_context`.
     * - Implements `canvas.captureStream(30)` + `MediaRecorder` local WebM export with chunked Android bridge transfer.
     * - Provides an automatic 2D Canvas procedural fallback if WebGL/Three.js fails on low-end devices.
     */
    fun instrumentHtml(rawHtml: String): String {
        val shim = """
<script>
(function(){
  if (window.__yfRuntimeInstalled) return;
  window.__yfRuntimeInstalled = true;

  var paused = false;
  var muted = false;
  var disposed = false;
  var pendingRafQueue = [];
  var activeRafIds = new Set();
  var activeIntervals = new Set();
  var activeTimeouts = new Set();
  var audioContexts = [];
  var masterGains = [];
  var audioDestStreams = [];
  var glContexts = [];
  var activeRecorder = null;
  var exportTimer = null;
  var exportTick = null;

  var origRAF = window.requestAnimationFrame.bind(window);
  var origCAF = window.cancelAnimationFrame.bind(window);
  var origSetInterval = window.setInterval.bind(window);
  var origClearInterval = window.clearInterval.bind(window);
  var origSetTimeout = window.setTimeout.bind(window);
  var origClearTimeout = window.clearTimeout.bind(window);

  window.requestAnimationFrame = function(cb) {
    if (disposed) return 0;
    if (paused) {
      pendingRafQueue.push(cb);
      return -pendingRafQueue.length;
    }
    var id = origRAF(function(ts) {
      activeRafIds.delete(id);
      if (disposed) return;
      if (paused) {
        pendingRafQueue.push(cb);
        return;
      }
      try { cb(ts); } catch (e) { console.error(e); }
    });
    activeRafIds.add(id);
    return id;
  };

  window.cancelAnimationFrame = function(id) {
    activeRafIds.delete(id);
    try { origCAF(id); } catch (_) {}
  };

  window.setInterval = function() {
    if (disposed) return 0;
    var id = origSetInterval.apply(window, arguments);
    activeIntervals.add(id);
    return id;
  };
  window.clearInterval = function(id) {
    activeIntervals.delete(id);
    origClearInterval(id);
  };
  window.setTimeout = function() {
    if (disposed) return 0;
    var args = Array.prototype.slice.call(arguments);
    var origFn = args[0];
    if (typeof origFn === 'function') {
      var id;
      args[0] = function() {
        activeTimeouts.delete(id);
        if (!disposed) origFn.apply(this, arguments);
      };
      id = origSetTimeout.apply(window, args);
      activeTimeouts.add(id);
      return id;
    }
    return origSetTimeout.apply(window, args);
  };
  window.clearTimeout = function(id) {
    activeTimeouts.delete(id);
    origClearTimeout(id);
  };

  // Track WebGL contexts & guarantee preserveDrawingBuffer for MediaRecorder captureStream
  var origGetContext = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function(type, attrs) {
    var lower = String(type || '').toLowerCase();
    if (lower.indexOf('webgl') !== -1) {
      var safeAttrs = Object.assign({}, attrs || {}, { preserveDrawingBuffer: true });
      var ctx = origGetContext.call(this, type, safeAttrs);
      if (ctx) glContexts.push(ctx);
      return ctx;
    }
    return origGetContext.call(this, type, attrs);
  };

  // Wrap AudioContext / webkitAudioContext for mute, pause, export audio mixing, and strict close()
  var NativeAC = window.AudioContext || window.webkitAudioContext;
  if (NativeAC) {
    var WrappedAC = function(opts) {
      var ac = new NativeAC(opts);
      audioContexts.push(ac);
      try {
        var master = ac.createGain();
        master.gain.value = muted ? 0.0 : 1.0;
        var rawDest = ac.destination;
        master.connect(rawDest);
        masterGains.push(master);
        try {
          if (typeof ac.createMediaStreamDestination === 'function') {
            var streamDest = ac.createMediaStreamDestination();
            master.connect(streamDest);
            audioDestStreams.push(streamDest.stream);
          }
        } catch (_) {}
        try {
          Object.defineProperty(ac, 'destination', {
            get: function() { return master; },
            configurable: true
          });
        } catch (_) {}
      } catch (_) {}
      return ac;
    };
    WrappedAC.prototype = NativeAC.prototype;
    window.AudioContext = WrappedAC;
    if (window.webkitAudioContext) window.webkitAudioContext = WrappedAC;
  }

  function applyAudioState() {
    for (var i = 0; i < masterGains.length; i++) {
      try { masterGains[i].gain.value = muted ? 0.0 : 1.0; } catch (_) {}
    }
    for (var j = 0; j < audioContexts.length; j++) {
      var ac = audioContexts[j];
      try {
        if (paused) {
          if (ac.state === 'running') ac.suspend();
        } else if (!muted) {
          if (ac.state === 'suspended') ac.resume();
        }
      } catch (_) {}
    }
  }

  function findPrimaryCanvas() {
    var canvases = Array.prototype.slice.call(document.querySelectorAll('canvas'));
    if (!canvases.length) return null;
    canvases.sort(function(a, b) {
      return (b.width * b.height) - (a.width * a.height);
    });
    return canvases[0];
  }

  function stopActiveExport() {
    if (exportTimer) { origClearTimeout(exportTimer); exportTimer = null; }
    if (exportTick) { origClearInterval(exportTick); exportTick = null; }
    if (activeRecorder && activeRecorder.state !== 'inactive') {
      try { activeRecorder.stop(); } catch (_) {}
    }
  }

  function startFallback2DIfBlank() {
    if (disposed) return;
    var existing = findPrimaryCanvas();
    if (existing && existing.width > 0 && existing.height > 0 && (glContexts.length > 0 || window.__yf2DFallbackActive)) {
      return;
    }
    if (existing && existing.width > 0 && existing.height > 0) return;
    window.__yf2DFallbackActive = true;
    var c = document.createElement('canvas');
    c.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;display:block;background:#0B0B0E;';
    document.body.appendChild(c);
    var ctx = c.getContext('2d');
    if (!ctx) return;
    function resize() {
      c.width = Math.max(320, Math.floor(window.innerWidth));
      c.height = Math.max(180, Math.floor(window.innerHeight));
    }
    resize();
    window.addEventListener('resize', resize);
    var t0 = performance.now();
    var pts = [];
    for (var i = 0; i < 48; i++) {
      pts.push({ a: Math.random() * Math.PI * 2, r: 40 + Math.random() * 140, s: 0.3 + Math.random() * 0.9, sz: 1.5 + Math.random() * 2.5 });
    }
    function frame(now) {
      if (disposed) return;
      var t = (now - t0) * 0.001;
      var w = c.width, h = c.height;
      var g = ctx.createRadialGradient(w * 0.5, h * 0.5, 10, w * 0.5, h * 0.5, Math.max(w, h) * 0.7);
      g.addColorStop(0, '#1f1a10');
      g.addColorStop(1, '#0B0B0E');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      for (var i = 0; i < pts.length; i++) {
        var p = pts[i];
        var ang = p.a + t * p.s;
        var x = w * 0.5 + Math.cos(ang) * p.r * (0.85 + 0.15 * Math.sin(t + i));
        var y = h * 0.5 + Math.sin(ang * 0.8) * p.r * 0.6;
        ctx.fillStyle = 'rgba(212, 175, 55, ' + (0.35 + 0.45 * Math.sin(t * 2 + i)) + ')';
        ctx.beginPath();
        ctx.arc(x, y, p.sz, 0, Math.PI * 2);
        ctx.fill();
      }
      window.requestAnimationFrame(frame);
    }
    window.requestAnimationFrame(frame);
  }

  window.addEventListener('load', function() {
    origSetTimeout(startFallback2DIfBlank, 2200);
  });

  window.__yfVideoControl = {
    play: function() {
      if (disposed) return;
      paused = false;
      applyAudioState();
      var queued = pendingRafQueue.splice(0, pendingRafQueue.length);
      for (var i = 0; i < queued.length; i++) {
        window.requestAnimationFrame(queued[i]);
      }
    },
    pause: function() {
      paused = true;
      activeRafIds.forEach(function(id) { try { origCAF(id); } catch (_) {} });
      activeRafIds.clear();
      applyAudioState();
    },
    setMuted: function(isMuted) {
      muted = !!isMuted;
      applyAudioState();
    },
    startExport: function(durationSec) {
      var bridge = window.$BRIDGE_NAME;
      var canvas = findPrimaryCanvas();
      if (!canvas || typeof canvas.captureStream !== 'function' || typeof window.MediaRecorder === 'undefined') {
        if (bridge && bridge.onExportUnsupported) {
          bridge.onExportUnsupported('MediaRecorder ou canvas.captureStream() non pris en charge par ce WebView.');
        }
        return;
      }
      stopActiveExport();
      if (paused) window.__yfVideoControl.play();
      var sec = Math.max(3, Math.min(20, Number(durationSec) || 8));
      try {
        var stream = canvas.captureStream(30);
        if (!muted && audioDestStreams.length > 0) {
          var aTracks = audioDestStreams[0].getAudioTracks();
          if (aTracks && aTracks.length > 0) stream.addTrack(aTracks[0]);
        }
        var candidates = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm;codecs=vp8', 'video/webm'];
        var mimeType = '';
        for (var i = 0; i < candidates.length; i++) {
          if (typeof MediaRecorder.isTypeSupported === 'function' && MediaRecorder.isTypeSupported(candidates[i])) {
            mimeType = candidates[i];
            break;
          }
        }
        var chunks = [];
        var rec = mimeType
          ? new MediaRecorder(stream, { mimeType: mimeType, videoBitsPerSecond: 2500000 })
          : new MediaRecorder(stream);
        activeRecorder = rec;
        rec.ondataavailable = function(ev) {
          if (ev.data && ev.data.size > 0) chunks.push(ev.data);
        };
        rec.onerror = function(ev) {
          stopActiveExport();
          if (bridge && bridge.onExportError) {
            bridge.onExportError('Erreur MediaRecorder: ' + (ev && ev.error ? ev.error.message : 'inconnue'));
          }
        };
        rec.onstop = function() {
          if (exportTimer) { origClearTimeout(exportTimer); exportTimer = null; }
          if (exportTick) { origClearInterval(exportTick); exportTick = null; }
          try { stream.getTracks().forEach(function(tr) { tr.stop(); }); } catch (_) {}
          var finalMime = mimeType || 'video/webm';
          var blob = new Blob(chunks, { type: finalMime });
          if (!blob || blob.size === 0) {
            if (bridge && bridge.onExportError) bridge.onExportError('Aucune image capturée.');
            return;
          }
          var reader = new FileReader();
          reader.onloadend = function() {
            try {
              var res = String(reader.result || '');
              var comma = res.indexOf(',');
              var b64 = comma >= 0 ? res.slice(comma + 1) : res;
              if (bridge && bridge.onExportStart) bridge.onExportStart(finalMime);
              var chunkSize = 131072; // 128KB safe Binder chunk
              for (var pos = 0; pos < b64.length; pos += chunkSize) {
                if (bridge && bridge.onExportChunk) bridge.onExportChunk(b64.slice(pos, pos + chunkSize));
              }
              if (bridge && bridge.onExportComplete) bridge.onExportComplete();
            } catch (err) {
              if (bridge && bridge.onExportError) bridge.onExportError(String(err));
            }
          };
          reader.readAsDataURL(blob);
        };
        rec.start(250);
        var startedAt = Date.now();
        exportTick = origSetInterval(function() {
          var pct = Math.min(99, Math.floor(((Date.now() - startedAt) / (sec * 1000)) * 100));
          if (bridge && bridge.onExportProgress) bridge.onExportProgress(pct);
        }, 200);
        exportTimer = origSetTimeout(function() {
          if (activeRecorder && activeRecorder.state === 'recording') {
            try { activeRecorder.stop(); } catch (_) {}
          }
        }, sec * 1000);
      } catch (err) {
        if (bridge && bridge.onExportUnsupported) {
          bridge.onExportUnsupported(String(err && err.message ? err.message : err));
        }
      }
    },
    stopExport: function() {
      stopActiveExport();
    },
    dispose: function() {
      disposed = true;
      paused = true;
      stopActiveExport();
      pendingRafQueue.length = 0;
      activeRafIds.forEach(function(id) { try { origCAF(id); } catch (_) {} });
      activeRafIds.clear();
      activeIntervals.forEach(function(id) { try { origClearInterval(id); } catch (_) {} });
      activeIntervals.clear();
      activeTimeouts.forEach(function(id) { try { origClearTimeout(id); } catch (_) {} });
      activeTimeouts.clear();
      for (var i = 0; i < audioContexts.length; i++) {
        try { audioContexts[i].close(); } catch (_) {}
      }
      audioContexts.length = 0;
      masterGains.length = 0;
      audioDestStreams.length = 0;
      for (var k = 0; k < glContexts.length; k++) {
        try {
          var ext = glContexts[k].getExtension('WEBGL_lose_context');
          if (ext) ext.loseContext();
        } catch (_) {}
      }
      glContexts.length = 0;
    }
  };
})();
</script>
        """.trimIndent()

        val headIdx = rawHtml.indexOf("<head>", ignoreCase = true)
        return when {
            headIdx >= 0 -> rawHtml.substring(0, headIdx + 6) + "\n" + shim + "\n" + rawHtml.substring(headIdx + 6)
            rawHtml.contains("<html", ignoreCase = true) -> {
                val closeTag = rawHtml.indexOf('>', rawHtml.indexOf("<html", ignoreCase = true))
                if (closeTag >= 0) {
                    rawHtml.substring(0, closeTag + 1) + "\n<head>" + shim + "</head>\n" + rawHtml.substring(closeTag + 1)
                } else {
                    shim + "\n" + rawHtml
                }
            }
            else -> "<!DOCTYPE html><html><head><meta charset=\"utf-8\"/><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"/>$shim</head><body style=\"margin:0;background:#0B0B0E;overflow:hidden;\">$rawHtml</body></html>"
        }
    }

    internal fun isAllowedHost(host: String?): Boolean {
        val h = host?.lowercase() ?: return false
        return h == "yfactory-codevideo.local" || h in ALLOWED_CDN_HOSTS
    }

    internal fun saveWebmAndShare(context: Context, title: String, bytes: ByteArray): Result<String> = runCatching {
        val safeName = title.lowercase()
            .replace(Regex("[^a-z0-9\\u0600-\\u06FF]+"), "-")
            .trim('-')
            .take(36)
            .ifEmpty { "yfactory-code-video" }
        val fileName = "${safeName}_${System.currentTimeMillis() % 10000}.webm"

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            val values = ContentValues().apply {
                put(MediaStore.Video.Media.DISPLAY_NAME, fileName)
                put(MediaStore.Video.Media.MIME_TYPE, "video/webm")
                put(MediaStore.Video.Media.RELATIVE_PATH, Environment.DIRECTORY_MOVIES + "/YFactory")
                put(MediaStore.Video.Media.IS_PENDING, 1)
            }
            val resolver = context.contentResolver
            val uri = resolver.insert(MediaStore.Video.Media.EXTERNAL_CONTENT_URI, values)
            if (uri != null) {
                resolver.openOutputStream(uri)?.use { it.write(bytes) }
                values.clear()
                values.put(MediaStore.Video.Media.IS_PENDING, 0)
                resolver.update(uri, values, null, null)
                return@runCatching "Vidéo enregistrée dans Movies/YFactory/$fileName"
            }
        }

        val dir = File(context.cacheDir, "exports").apply { mkdirs() }
        val file = File(dir, fileName)
        FileOutputStream(file).use { it.write(bytes) }
        val uri = FileProvider.getUriForFile(context, "${context.packageName}.fileprovider", file)
        val intent = Intent(Intent.ACTION_SEND).apply {
            type = "video/webm"
            putExtra(Intent.EXTRA_STREAM, uri)
            putExtra(Intent.EXTRA_SUBJECT, title)
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }
        val chooser = Intent.createChooser(intent, "Exporter la vidéo WebM").apply {
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        context.startActivity(chooser)
        "Vidéo WebM prête : $fileName"
    }

    internal fun exportHtmlFallback(context: Context, title: String, html: String): Result<String> = runCatching {
        val safeName = title.lowercase()
            .replace(Regex("[^a-z0-9\\u0600-\\u06FF]+"), "-")
            .trim('-')
            .take(36)
            .ifEmpty { "yfactory-code-video" }
        val dir = File(context.cacheDir, "exports").apply { mkdirs() }
        val file = File(dir, "$safeName.html")
        file.writeText(html, Charsets.UTF_8)
        val uri = FileProvider.getUriForFile(context, "${context.packageName}.fileprovider", file)
        val intent = Intent(Intent.ACTION_SEND).apply {
            type = "text/html"
            putExtra(Intent.EXTRA_STREAM, uri)
            putExtra(Intent.EXTRA_SUBJECT, title)
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }
        context.startActivity(Intent.createChooser(intent, "Exporter la scène HTML5"))
        "Scène HTML5 autonome exportée ($safeName.html)"
    }
}

private class CodeVideoJsBridge(
    private val appContext: Context,
    private val title: String,
    private val onProgress: (Int) -> Unit,
    private val onComplete: (String) -> Unit,
    private val onUnsupported: (String) -> Unit,
    private val onError: (String) -> Unit,
) {
    private val mainHandler = Handler(Looper.getMainLooper())
    private val chunkBuffer = StringBuilder()

    @JavascriptInterface
    fun onExportStart(mimeType: String?) {
        synchronized(chunkBuffer) { chunkBuffer.setLength(0) }
    }

    @JavascriptInterface
    fun onExportChunk(base64Slice: String?) {
        if (!base64Slice.isNullOrEmpty()) {
            synchronized(chunkBuffer) { chunkBuffer.append(base64Slice) }
        }
    }

    @JavascriptInterface
    fun onExportProgress(percent: Int) {
        mainHandler.post { onProgress(percent.coerceIn(0, 100)) }
    }

    @JavascriptInterface
    fun onExportComplete() {
        val encoded = synchronized(chunkBuffer) {
            val s = chunkBuffer.toString()
            chunkBuffer.setLength(0)
            s
        }
        if (encoded.isBlank()) {
            mainHandler.post { onError("Flux vidéo vide.") }
            return
        }
        runCatching {
            val bytes = Base64.decode(encoded, Base64.DEFAULT)
            val saved = CodeVideoEngine.saveWebmAndShare(appContext, title, bytes)
            mainHandler.post {
                saved.fold(
                    onSuccess = { msg -> onComplete(msg) },
                    onFailure = { err -> onError(err.message ?: "Impossible d'enregistrer le fichier WebM.") },
                )
            }
        }.onFailure { err ->
            mainHandler.post { onError(err.message ?: "Erreur de décodage WebM.") }
        }
    }

    @JavascriptInterface
    fun onExportUnsupported(reason: String?) {
        synchronized(chunkBuffer) { chunkBuffer.setLength(0) }
        mainHandler.post {
            onUnsupported(reason?.take(140) ?: "Export WebM indisponible sur ce WebView.")
        }
    }

    @JavascriptInterface
    fun onExportError(reason: String?) {
        synchronized(chunkBuffer) { chunkBuffer.setLength(0) }
        mainHandler.post {
            onError(reason?.take(140) ?: "Échec de l'export WebM.")
        }
    }

    fun clearBuffer() {
        synchronized(chunkBuffer) { chunkBuffer.setLength(0) }
    }
}

/**
 * Interactive hardware-accelerated Three.js + GLSL + Web Audio player card rendered inline in Chat.
 * Handles streaming build state (fixed height, zero jitter), Play / Pause / Restart / Mute,
 * local WebM export via `canvas.captureStream()` + `MediaRecorder` with graceful `.html` fallback,
 * and strict GPU/Audio/WebView disposal on `DisposableEffect.onDispose`.
 */
@Composable
fun CodeVideoPlayerCard(
    scene: CodeVideoEngine.ExtractedScene,
    onFeedbackBanner: (String) -> Unit = {},
    modifier: Modifier = Modifier,
) {
    val context = LocalContext.current
    var showCode by remember(scene.title) { mutableStateOf(false) }
    var isFullscreen by remember(scene.title) { mutableStateOf(false) }

    if (!scene.isComplete) {
        // Stable-height calm building placeholder while LLM streams HTML/GLSL code
        Column(
            modifier = modifier
                .fillMaxWidth()
                .clip(YFShapes.Card)
                .background(ObsidianCard)
                .border(0.6.dp, ObsidianBorder, YFShapes.Card)
                .padding(14.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                BrokenRingLoader(size = 16.dp, color = GoldPrimary)
                Text(
                    text = "Vidéo par code · Three.js + GLSL + Audio",
                    style = MaterialTheme.typography.labelLarge.copy(fontWeight = FontWeight.SemiBold),
                    color = TextPrimary,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.weight(1f),
                )
                val kb = (scene.byteCount / 1024f)
                Text(
                    text = String.format(java.util.Locale.US, "%.1f Ko", kb),
                    style = MaterialTheme.typography.labelSmall.copy(fontFamily = FontFamily.Monospace),
                    color = GoldPrimary,
                )
            }
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(148.dp)
                    .clip(RoundedCornerShape(12.dp))
                    .background(ObsidianBg)
                    .border(0.5.dp, ObsidianBorder, RoundedCornerShape(12.dp)),
                contentAlignment = Alignment.Center,
            ) {
                Column(
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                    modifier = Modifier.padding(horizontal = 16.dp),
                ) {
                    OrbitPairLoader(size = 22.dp, color = GoldPrimary)
                    Text(
                        text = "Construction de la scène 3D, des shaders GLSL et de l'audio procédural…",
                        style = MaterialTheme.typography.bodySmall,
                        color = TextSecondary,
                        maxLines = 2,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
            }
        }
        return
    }

    if (isFullscreen) {
        Dialog(
            onDismissRequest = { isFullscreen = false },
            properties = DialogProperties(usePlatformDefaultWidth = false),
        ) {
            Column(
                modifier = Modifier
                    .fillMaxSize()
                    .background(ObsidianBg)
                    .statusBarsPadding()
                    .navigationBarsPadding(),
            ) {
                CodeVideoSurfaceAndControls(
                    scene = scene,
                    showCode = showCode,
                    isFullscreen = true,
                    onToggleCode = { showCode = !showCode },
                    onToggleFullscreen = { isFullscreen = false },
                    onFeedbackBanner = onFeedbackBanner,
                    modifier = Modifier.fillMaxSize(),
                )
            }
        }
    } else {
        Column(
            modifier = modifier
                .fillMaxWidth()
                .clip(YFShapes.Card)
                .background(ObsidianCard)
                .border(0.6.dp, ObsidianBorder, YFShapes.Card),
        ) {
            CodeVideoSurfaceAndControls(
                scene = scene,
                showCode = showCode,
                isFullscreen = false,
                onToggleCode = { showCode = !showCode },
                onToggleFullscreen = { isFullscreen = true },
                onFeedbackBanner = onFeedbackBanner,
                modifier = Modifier.fillMaxWidth(),
            )
        }
    }
}

@Composable
private fun CodeVideoSurfaceAndControls(
    scene: CodeVideoEngine.ExtractedScene,
    showCode: Boolean,
    isFullscreen: Boolean,
    onToggleCode: () -> Unit,
    onToggleFullscreen: () -> Unit,
    onFeedbackBanner: (String) -> Unit,
    modifier: Modifier = Modifier,
) {
    val context = LocalContext.current
    val lifecycleOwner = LocalLifecycleOwner.current
    val instrumentedHtml = remember(scene.html) { CodeVideoEngine.instrumentHtml(scene.html) }

    var isPlaying by remember(scene.html) { mutableStateOf(true) }
    var isMuted by remember(scene.html) { mutableStateOf(false) }
    var isExporting by remember(scene.html) { mutableStateOf(false) }
    var exportProgress by remember(scene.html) { mutableIntStateOf(0) }
    var statusMessage by remember(scene.html) { mutableStateOf<String?>(null) }
    var statusIsError by remember(scene.html) { mutableStateOf(false) }
    var reloadNonce by remember(scene.html) { mutableIntStateOf(0) }
    var webViewRef by remember { mutableStateOf<WebView?>(null) }

    fun evalControl(js: String) {
        webViewRef?.evaluateJavascript(js, null)
    }

    // Pause RAF + WebAudio when app goes to background; resume if user had it playing
    DisposableEffect(lifecycleOwner, webViewRef) {
        val observer = LifecycleEventObserver { _, event ->
            val wv = webViewRef ?: return@LifecycleEventObserver
            when (event) {
                Lifecycle.Event.ON_PAUSE -> {
                    wv.evaluateJavascript("window.__yfVideoControl && window.__yfVideoControl.pause();", null)
                    wv.onPause()
                }
                Lifecycle.Event.ON_RESUME -> {
                    wv.onResume()
                    if (isPlaying) {
                        wv.evaluateJavascript("window.__yfVideoControl && window.__yfVideoControl.play();", null)
                    }
                }
                else -> Unit
            }
        }
        lifecycleOwner.lifecycle.addObserver(observer)
        onDispose {
            lifecycleOwner.lifecycle.removeObserver(observer)
        }
    }

    Column(modifier = modifier) {
        // Header bar
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .background(ObsidianSurface)
                .padding(horizontal = 12.dp, vertical = 8.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Box(
                modifier = Modifier
                    .size(8.dp)
                    .clip(CircleShape)
                    .background(if (isPlaying) GoldPrimary else TextTertiary),
            )
            Text(
                text = scene.title,
                style = MaterialTheme.typography.labelLarge.copy(fontWeight = FontWeight.SemiBold),
                color = TextPrimary,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.weight(1f),
            )
            Text(
                text = "3D · GLSL · Audio",
                style = MaterialTheme.typography.labelSmall.copy(
                    fontSize = 10.sp,
                    fontFamily = FontFamily.Monospace,
                ),
                color = GoldPrimary,
            )
            Box(
                modifier = Modifier
                    .size(34.dp)
                    .clip(RoundedCornerShape(8.dp))
                    .background(ObsidianRaised)
                    .clickable { onToggleFullscreen() },
                contentAlignment = Alignment.Center,
            ) {
                Icon(
                    imageVector = if (isFullscreen) Icons.Rounded.FullscreenExit else Icons.Rounded.Fullscreen,
                    contentDescription = if (isFullscreen) "Quitter plein écran" else "Plein écran",
                    tint = TextPrimary,
                    modifier = Modifier.size(17.dp),
                )
            }
        }
        HorizontalDivider(thickness = 0.5.dp, color = ObsidianBorder)

        // Stage: isolated hardware-accelerated WebView OR Code view
        Box(
            modifier = if (isFullscreen) {
                Modifier
                    .weight(1f)
                    .fillMaxWidth()
                    .background(ObsidianBg)
            } else {
                Modifier
                    .fillMaxWidth()
                    .aspectRatio(16f / 9f)
                    .background(ObsidianBg)
            },
        ) {
            if (showCode) {
                CompositionLocalProvider(LocalLayoutDirection provides LayoutDirection.Ltr) {
                    Box(
                        modifier = Modifier
                            .fillMaxSize()
                            .background(CodeBlockBg)
                            .verticalScroll(rememberScrollState())
                            .horizontalScroll(rememberScrollState())
                            .padding(12.dp),
                    ) {
                        Text(
                            text = scene.html,
                            style = MonospaceStyle.copy(textDirection = TextDirection.Ltr),
                            color = TextPrimary,
                        )
                    }
                }
            } else {
                IsolatedCodeVideoWebView(
                    html = instrumentedHtml,
                    title = scene.title,
                    reloadNonce = reloadNonce,
                    onWebViewReady = { wv -> webViewRef = wv },
                    onWebViewDisposed = { webViewRef = null },
                    onExportProgress = { pct -> exportProgress = pct },
                    onExportSuccess = { msg ->
                        isExporting = false
                        exportProgress = 0
                        statusIsError = false
                        statusMessage = msg
                        onFeedbackBanner(msg)
                    },
                    onExportUnsupported = { reason ->
                        isExporting = false
                        exportProgress = 0
                        statusIsError = false
                        val fallbackMsg = "Export WebM non supporté par ce WebView ($reason) — exportation de la scène HTML5 autonome."
                        statusMessage = fallbackMsg
                        onFeedbackBanner(fallbackMsg)
                        CodeVideoEngine.exportHtmlFallback(context, scene.title, scene.html)
                    },
                    onExportError = { err ->
                        isExporting = false
                        exportProgress = 0
                        statusIsError = true
                        statusMessage = err
                        onFeedbackBanner(err)
                    },
                    modifier = Modifier.fillMaxSize(),
                )
            }
        }

        HorizontalDivider(thickness = 0.5.dp, color = ObsidianBorder)

        // Controls bar (touch-friendly >= 40dp, horizontalScroll prevents overflow at 360dp)
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .background(ObsidianSurface)
                .horizontalScroll(rememberScrollState())
                .padding(horizontal = 10.dp, vertical = 8.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            CodeVideoControlButton(
                icon = if (isPlaying) Icons.Rounded.Pause else Icons.Rounded.PlayArrow,
                label = if (isPlaying) "Pause" else "Lire",
                highlighted = isPlaying,
                onClick = {
                    isPlaying = !isPlaying
                    if (isPlaying) {
                        evalControl("window.__yfVideoControl && window.__yfVideoControl.play();")
                    } else {
                        evalControl("window.__yfVideoControl && window.__yfVideoControl.pause();")
                    }
                },
            )
            CodeVideoControlButton(
                icon = Icons.Rounded.Replay,
                label = "Relancer",
                onClick = {
                    isPlaying = true
                    isMuted = false
                    reloadNonce += 1
                },
            )
            CodeVideoControlButton(
                icon = if (isMuted) Icons.AutoMirrored.Rounded.VolumeOff else Icons.AutoMirrored.Rounded.VolumeUp,
                label = if (isMuted) "Muet" else "Audio",
                highlighted = !isMuted,
                onClick = {
                    isMuted = !isMuted
                    evalControl("window.__yfVideoControl && window.__yfVideoControl.setMuted(${isMuted});")
                },
            )
            CodeVideoControlButton(
                icon = if (isExporting) Icons.Rounded.Stop else Icons.Rounded.Download,
                label = if (isExporting) "WebM $exportProgress%" else "Exporter WebM",
                highlighted = isExporting,
                onClick = {
                    if (showCode) {
                        CodeVideoEngine.exportHtmlFallback(context, scene.title, scene.html)
                            .onSuccess { onFeedbackBanner(it) }
                    } else if (isExporting) {
                        evalControl("window.__yfVideoControl && window.__yfVideoControl.stopExport();")
                    } else {
                        isExporting = true
                        exportProgress = 0
                        statusMessage = "Capture vidéo WebM locale (8s)…"
                        statusIsError = false
                        evalControl("window.__yfVideoControl && window.__yfVideoControl.startExport(8);")
                    }
                },
            )
            CodeVideoControlButton(
                icon = if (showCode) Icons.Rounded.Visibility else Icons.Rounded.Code,
                label = if (showCode) "Aperçu" else "Code",
                onClick = onToggleCode,
            )
        }

        if (!statusMessage.isNullOrBlank()) {
            Text(
                text = statusMessage.orEmpty(),
                style = MaterialTheme.typography.labelSmall,
                color = if (statusIsError) StatusRed else StatusGreen,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier
                    .fillMaxWidth()
                    .background(ObsidianSurface)
                    .padding(start = 12.dp, end = 12.dp, bottom = 8.dp),
            )
        }
    }
}

@Composable
private fun CodeVideoControlButton(
    icon: ImageVector,
    label: String,
    highlighted: Boolean = false,
    onClick: () -> Unit,
) {
    Row(
        modifier = Modifier
            .height(40.dp)
            .clip(RoundedCornerShape(10.dp))
            .background(if (highlighted) GoldContainer else ObsidianCard)
            .border(
                width = 0.6.dp,
                color = if (highlighted) GoldPrimary.copy(alpha = 0.65f) else ObsidianBorder,
                shape = RoundedCornerShape(10.dp),
            )
            .clickable { onClick() }
            .padding(horizontal = 11.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(5.dp),
    ) {
        Icon(
            imageVector = icon,
            contentDescription = label,
            tint = if (highlighted) GoldPrimary else TextPrimary,
            modifier = Modifier.size(16.dp),
        )
        Text(
            text = label,
            style = MaterialTheme.typography.labelSmall.copy(
                fontWeight = if (highlighted) FontWeight.SemiBold else FontWeight.Medium,
            ),
            color = if (highlighted) GoldPrimary else TextPrimary,
            maxLines = 1,
            softWrap = false,
        )
    }
}

@SuppressLint("SetJavaScriptEnabled")
@Composable
private fun IsolatedCodeVideoWebView(
    html: String,
    title: String,
    reloadNonce: Int,
    onWebViewReady: (WebView) -> Unit,
    onWebViewDisposed: () -> Unit,
    onExportProgress: (Int) -> Unit,
    onExportSuccess: (String) -> Unit,
    onExportUnsupported: (String) -> Unit,
    onExportError: (String) -> Unit,
    modifier: Modifier = Modifier,
) {
    val context = LocalContext.current
    val appContext = remember(context) { context.applicationContext }
    var webViewHolder by remember { mutableStateOf<WebView?>(null) }
    val jsBridge = remember(title) {
        CodeVideoJsBridge(
            appContext = appContext,
            title = title,
            onProgress = onExportProgress,
            onComplete = onExportSuccess,
            onUnsupported = onExportUnsupported,
            onError = onExportError,
        )
    }

    // Strict disposal: cancel RAF, close AudioContext, release WebGL context, and destroy WebView
    DisposableEffect(Unit) {
        onDispose {
            jsBridge.clearBuffer()
            webViewHolder?.apply {
                runCatching {
                    evaluateJavascript("window.__yfVideoControl && window.__yfVideoControl.dispose();", null)
                }
                runCatching { removeJavascriptInterface("YFactoryCodeVideoBridge") }
                runCatching { stopLoading() }
                runCatching { onPause() }
                runCatching { loadUrl("about:blank") }
                runCatching { clearHistory() }
                runCatching { removeAllViews() }
                runCatching { destroy() }
            }
            webViewHolder = null
            onWebViewDisposed()
        }
    }

    AndroidView(
        modifier = modifier,
        factory = { ctx ->
            WebView(ctx).apply {
                setLayerType(View.LAYER_TYPE_HARDWARE, null)
                setBackgroundColor(android.graphics.Color.parseColor("#0B0B0E"))
                settings.apply {
                    javaScriptEnabled = true
                    mediaPlaybackRequiresUserGesture = false
                    domStorageEnabled = false
                    allowFileAccess = false
                    allowContentAccess = false
                    @Suppress("DEPRECATION")
                    allowFileAccessFromFileURLs = false
                    @Suppress("DEPRECATION")
                    allowUniversalAccessFromFileURLs = false
                    mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
                    loadWithOverviewMode = true
                    useWideViewPort = true
                    builtInZoomControls = false
                    displayZoomControls = false
                }
                addJavascriptInterface(jsBridge, "YFactoryCodeVideoBridge")
                webChromeClient = object : WebChromeClient() {
                    override fun onConsoleMessage(consoleMessage: ConsoleMessage?): Boolean = true
                }
                webViewClient = object : WebViewClient() {
                    override fun shouldOverrideUrlLoading(view: WebView?, request: WebResourceRequest?): Boolean {
                        // Block all external navigation out of the sandbox
                        return true
                    }

                    override fun shouldInterceptRequest(
                        view: WebView?,
                        request: WebResourceRequest?,
                    ): WebResourceResponse? {
                        val url = request?.url ?: return null
                        val scheme = url.scheme?.lowercase().orEmpty()
                        if (scheme == "data" || scheme == "blob" || scheme == "about") return null
                        if (scheme == "https" && CodeVideoEngine.isAllowedHost(url.host)) {
                            return null
                        }
                        // Block all other network origins to keep the WebView strictly isolated
                        return WebResourceResponse(
                            "text/plain",
                            "UTF-8",
                            403,
                            "Blocked",
                            emptyMap(),
                            ByteArrayInputStream(ByteArray(0)),
                        )
                    }
                }
                val tagKey = Pair(html.hashCode(), reloadNonce)
                tag = tagKey
                loadDataWithBaseURL(
                    "https://yfactory-codevideo.local/",
                    html,
                    "text/html",
                    "UTF-8",
                    null,
                )
                webViewHolder = this
                onWebViewReady(this)
            }
        },
        update = { wv ->
            val tagKey = Pair(html.hashCode(), reloadNonce)
            if (wv.tag != tagKey) {
                wv.tag = tagKey
                wv.evaluateJavascript("window.__yfVideoControl && window.__yfVideoControl.dispose();", null)
                wv.loadDataWithBaseURL(
                    "https://yfactory-codevideo.local/",
                    html,
                    "text/html",
                    "UTF-8",
                    null,
                )
            }
        },
    )
}
