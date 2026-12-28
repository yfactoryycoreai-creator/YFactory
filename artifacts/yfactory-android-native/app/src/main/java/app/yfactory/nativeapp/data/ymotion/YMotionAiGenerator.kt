package app.yfactory.nativeapp.data.ymotion

import app.yfactory.nativeapp.data.local.AppSettings
import app.yfactory.nativeapp.data.local.VaultManager
import app.yfactory.nativeapp.data.model.AiProvider
import app.yfactory.nativeapp.data.remote.AiProviderRouter
import app.yfactory.nativeapp.data.remote.ChatTurn
import app.yfactory.nativeapp.data.remote.StreamEvent
import app.yfactory.nativeapp.data.remote.TimelineStep
import kotlinx.coroutines.flow.Flow
import java.util.UUID

enum class YMotionTool(
    val id: String,
    val labelAr: String,
    val labelFr: String,
    val labelEn: String,
    val promptDirective: String,
) {
    AUTO(
        id = "auto",
        labelAr = "تلقائي",
        labelFr = "Auto",
        labelEn = "Auto",
        promptDirective = "Automatically pick the best combination of Canvas 2D, SVG, 3D perspective, kinetic typography, and Web Audio procedural SFX for this prompt.",
    ),
    CANVAS_2D(
        id = "canvas2d",
        labelAr = "Canvas 2D",
        labelFr = "Canvas 2D",
        labelEn = "Canvas 2D",
        promptDirective = "Use a high-DPI HTML5 Canvas 2D renderer with smooth 60fps requestAnimationFrame physics, layered parallax, particle systems, and dynamic lighting.",
    ),
    THREE_3D(
        id = "three3d",
        labelAr = "Three.js 3D",
        labelFr = "Three.js 3D",
        labelEn = "Three.js 3D",
        promptDirective = "Use 3D camera motion, perspective projection, volumetric lighting, and Three.js (or pure WebGL / 3D-projected Canvas geometry with zero broken external dependencies) for cinematic depth.",
    ),
    ANIME_FX(
        id = "anime_fx",
        labelAr = "مؤثرات أنمي",
        labelFr = "Anime FX",
        labelEn = "Anime FX",
        promptDirective = "Include intense anime visual FX: speed lines, impact frames, aura energy flares, hit-stop flashes, shockwave rings, and dramatic camera shake.",
    ),
    KINETIC_TEXT(
        id = "kinetic_text",
        labelAr = "نص حركي",
        labelFr = "Texte cinétique",
        labelEn = "Kinetic Text",
        promptDirective = "Include expressive kinetic typography synced to action beats with crisp high-contrast titles and full Arabic RTL / Latin LTR support.",
    ),
    AUDIO_SFX(
        id = "audio_sfx",
        labelAr = "مؤثرات صوتية",
        labelFr = "Audio SFX",
        labelEn = "Audio SFX",
        promptDirective = "Synthesize procedural Web Audio API rhythm pulses, whooshes, risers, and impact SFX synced to animation beats (safely guarded if AudioContext is suspended).",
    );

    fun labelFor(languageCode: String): String = when (languageCode.lowercase()) {
        "ar" -> labelAr
        "fr" -> labelFr
        else -> labelEn
    }
}

fun interface YMotionStreamTransport {
    fun stream(
        provider: AiProvider,
        modelId: String,
        history: List<ChatTurn>,
        settings: AppSettings,
        systemPrompt: String,
    ): Flow<StreamEvent>
}

data class YMotionGenerationResult(
    val html: String,
    val providerId: String,
    val modelId: String,
    val steps: List<TimelineStep>,
)

object YMotionAiGenerator {

    /**
     * Multi-select tool toggle logic:
     * - Tapping AUTO resets to {AUTO}.
     * - Tapping any specific tool removes AUTO and toggles that tool on/off.
     * - Removing the last specific tool falls back to {AUTO}.
     */
    fun toggleTool(current: Set<YMotionTool>, clicked: YMotionTool): Set<YMotionTool> {
        if (clicked == YMotionTool.AUTO) return setOf(YMotionTool.AUTO)
        val withoutAuto = current - YMotionTool.AUTO
        val next = if (clicked in withoutAuto) withoutAuto - clicked else withoutAuto + clicked
        return next.ifEmpty { setOf(YMotionTool.AUTO) }
    }

    fun buildMotionSystemPrompt(
        aspectRatio: String,
        tools: Set<YMotionTool>,
        languageCode: String,
    ): String {
        val effectiveTools = tools.ifEmpty { setOf(YMotionTool.AUTO) }
        val toolLines = effectiveTools.joinToString("\n") { "- ${it.labelEn}: ${it.promptDirective}" }
        val ratioNote = when (aspectRatio) {
            "9:16" -> "Vertical 9:16 framing (mobile reels / portrait)."
            "1:1" -> "Square 1:1 framing."
            else -> "Widescreen 16:9 cinematic framing."
        }
        val langNote = when (languageCode.lowercase()) {
            "ar" -> "Use Arabic text where appropriate with dir=\"rtl\" and clean Arabic-safe system fonts."
            "fr" -> "Use French captions/titles where appropriate unless the prompt is in another language."
            else -> "Match the language of the user's prompt (full Arabic RTL and Latin LTR support)."
        }

        return listOf(
            "You are YMotion, an expert real-time HTML5 motion-graphics director and creative coder.",
            "Output ONE complete, self-contained, immediately runnable HTML5 document (<!DOCTYPE html>...</html>) that vividly animates the user's EXACT prompt.",
            "STRICT REQUIREMENTS:",
            "1. Animate the EXACT subject, characters, action, mood, and choreography requested by the user. NEVER output generic placeholder circles, boxes, or unrelated templates.",
            "2. Aspect ratio & layout: $ratioNote Fill 100vw x 100vh cleanly with margin:0, overflow:hidden, and a rich dark OLED-compatible backdrop (#090A0F or scene-appropriate palette).",
            "3. Smooth 60fps animation using requestAnimationFrame with delta-time clamping.",
            "4. Zero broken external assets: draw all characters, environments, particles, typography, and effects procedurally with Canvas 2D / SVG / WebGL / CSS, and procedural Web Audio API SFX (wrapped in try/catch).",
            "5. Language & direction: $langNote",
            "6. MANDATORY TIMELINE CONTROL API: Attach `window.__YMOTION_API__ = { play(), pause(), restart(), seek(t) }` on window where:",
            "   - play() starts/resumes the animation",
            "   - pause() pauses cleanly on the current frame",
            "   - restart() resets time to 0 and plays from the beginning",
            "   - seek(t) jumps to time `t` in seconds",
            "   Auto-start playback immediately on load.",
            "7. Selected creative tools to combine:",
            toolLines,
            "8. Return ONLY the complete HTML document inside a single ```html ... ``` code block with no surrounding prose.",
        ).joinToString("\n")
    }

    private const val API_SHIM_SCRIPT = """<script>
(function(){
  if (!window.__YMOTION_API__) {
    var _paused = false;
    var _origRaf = window.requestAnimationFrame ? window.requestAnimationFrame.bind(window) : null;
    var _pending = [];
    if (_origRaf) {
      window.requestAnimationFrame = function(cb) {
        if (_paused) { _pending.push(cb); return 0; }
        return _origRaf(cb);
      };
    }
    window.__YMOTION_API__ = {
      play: function() {
        _paused = false;
        document.querySelectorAll('*').forEach(function(el){
          if (el.style && el.style.animationPlayState === 'paused') el.style.animationPlayState = 'running';
        });
        var q = _pending.splice(0);
        if (_origRaf) q.forEach(function(cb){ _origRaf(cb); });
      },
      pause: function() {
        _paused = true;
        document.querySelectorAll('*').forEach(function(el){
          if (el.style) el.style.animationPlayState = 'paused';
        });
      },
      restart: function() { window.location.reload(); },
      seek: function() {}
    };
  }
})();
</script>"""

    private val FENCED_HTML_REGEX = Regex("```(?:html|htm)\\s*\\n([\\s\\S]*?)```", RegexOption.IGNORE_CASE)
    private val ANY_FENCE_REGEX = Regex("```\\s*\\n([\\s\\S]*?)```")
    private val FULL_DOC_REGEX = Regex("(<!doctype\\s+html[\\s\\S]*</html>|<html[\\s\\S]*</html>)", RegexOption.IGNORE_CASE)
    private val HTML_TAG_REGEX = Regex("<(?:!doctype\\s+html|html|canvas|svg|script|style)", RegexOption.IGNORE_CASE)

    /**
     * Extracts runnable HTML5 from the AI provider's raw response.
     * Throws IllegalStateException if no runnable HTML was returned (NEVER fabricates dummy templates).
     */
    fun extractRunnableMotionHtml(rawReply: String): String {
        val trimmed = rawReply.trim()
        if (trimmed.isEmpty()) {
            throw IllegalStateException("The AI model returned an empty response.")
        }

        val candidate = when {
            FENCED_HTML_REGEX.find(trimmed) != null ->
                FENCED_HTML_REGEX.find(trimmed)!!.groupValues[1].trim()

            ANY_FENCE_REGEX.find(trimmed)?.groupValues?.get(1)?.let { HTML_TAG_REGEX.containsMatchIn(it) } == true ->
                ANY_FENCE_REGEX.find(trimmed)!!.groupValues[1].trim()

            FULL_DOC_REGEX.find(trimmed) != null ->
                FULL_DOC_REGEX.find(trimmed)!!.groupValues[1].trim()

            HTML_TAG_REGEX.containsMatchIn(trimmed) ->
                "<!DOCTYPE html><html><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"></head><body style=\"margin:0;overflow:hidden;background:#090A0F\">$trimmed</body></html>"

            else -> ""
        }

        if (candidate.isBlank() || !HTML_TAG_REGEX.containsMatchIn(candidate)) {
            throw IllegalStateException("The AI model did not return a runnable HTML5 animation.")
        }

        return if (candidate.contains("__YMOTION_API__")) {
            candidate
        } else if (candidate.contains("</body>", ignoreCase = true)) {
            candidate.replace(Regex("</body>", RegexOption.IGNORE_CASE), "$API_SHIM_SCRIPT\n</body>")
        } else if (candidate.contains("</html>", ignoreCase = true)) {
            candidate.replace(Regex("</html>", RegexOption.IGNORE_CASE), "$API_SHIM_SCRIPT\n</html>")
        } else {
            "$candidate\n$API_SHIM_SCRIPT"
        }
    }

    fun resolveProviderAndModel(
        settings: AppSettings,
        vaultManager: VaultManager,
    ): Pair<AiProvider, String> {
        val preferred = settings.activeProvider
        val preferredHasKey = !vaultManager.getApiKey(preferred.id).isNullOrBlank() ||
            preferred == AiProvider.CUSTOM ||
            preferred == AiProvider.POLLINATIONS
        if (preferred.supportsChat && preferredHasKey) {
            val model = settings.activeModelId.trim()
                .ifBlank { settings.modelsFor(preferred).firstOrNull().orEmpty() }
                .ifBlank { preferred.defaultModels.firstOrNull().orEmpty() }
            if (model.isNotBlank()) return preferred to model
        }

        val configured = vaultManager.configuredProviders.value
        for (pid in configured) {
            val p = AiProvider.fromId(pid)
            if (p.supportsChat && !vaultManager.getApiKey(p.id).isNullOrBlank()) {
                val model = settings.modelsFor(p).firstOrNull()
                    ?: p.defaultModels.firstOrNull().orEmpty()
                if (model.isNotBlank()) return p to model
            }
        }
        val fallbackModel = settings.activeModelId.trim()
            .ifBlank { preferred.defaultModels.firstOrNull().orEmpty() }
        return preferred to fallbackModel
    }

    suspend fun generateMotionHtml(
        prompt: String,
        aspectRatio: String,
        tools: Set<YMotionTool>,
        settings: AppSettings,
        provider: AiProvider,
        modelId: String,
        transport: YMotionStreamTransport,
        onTimelineUpdate: (List<TimelineStep>) -> Unit = {},
    ): YMotionGenerationResult {
        val cleanPrompt = prompt.trim()
        require(cleanPrompt.isNotEmpty()) { "Prompt cannot be blank." }

        val effectiveTools = tools.ifEmpty { setOf(YMotionTool.AUTO) }
        val toolsCsv = effectiveTools.joinToString(", ") { it.labelEn }
        val systemPrompt = buildMotionSystemPrompt(aspectRatio, effectiveTools, settings.languageCode)
        val userTurn = ChatTurn(
            role = "user",
            content = listOf(
                "Create a full, vivid, self-contained HTML5 motion-graphics animation for:",
                "\"$cleanPrompt\"",
                "Aspect ratio: $aspectRatio",
                "Enabled tools: $toolsCsv",
                "Remember: expose window.__YMOTION_API__ = { play(), pause(), restart(), seek(t) } and return ONLY the runnable HTML document.",
            ).joinToString("\n"),
        )

        val steps = mutableListOf<TimelineStep>()
        val genStepId = "ym_gen_${UUID.randomUUID().toString().take(8)}"
        val thinkStepId = "ym_think_${UUID.randomUUID().toString().take(8)}"
        steps += TimelineStep(
            id = genStepId,
            kind = "tool",
            title = "${provider.displayName} · $modelId",
            status = "running",
            inputSummary = "$aspectRatio · $toolsCsv",
        )
        onTimelineUpdate(steps.toList())

        val outputBuilder = StringBuilder()
        var thinkingChars = 0
        var lastEmitCount = 0

        transport.stream(provider, modelId, listOf(userTurn), settings, systemPrompt)
            .collect { event ->
                when (event) {
                    is StreamEvent.ThinkingDelta -> {
                        thinkingChars += event.text.length
                        val thinkStep = TimelineStep(
                            id = thinkStepId,
                            kind = "thinking",
                            title = when (settings.languageCode.lowercase()) {
                                "ar" -> "التفكير وتخطيط الحركة"
                                "fr" -> "Planification de l'animation"
                                else -> "Planning motion choreography"
                            },
                            status = "running",
                            outputSummary = "$thinkingChars chars",
                        )
                        val idx = steps.indexOfFirst { it.id == thinkStepId }
                        if (idx >= 0) steps[idx] = thinkStep else steps.add(0, thinkStep)
                        if (thinkingChars - lastEmitCount >= 80 || idx < 0) {
                            lastEmitCount = thinkingChars
                            onTimelineUpdate(steps.toList())
                        }
                    }

                    is StreamEvent.Delta -> {
                        outputBuilder.append(event.text)
                        val len = outputBuilder.length
                        if (len - lastEmitCount >= 120) {
                            lastEmitCount = len
                            val idx = steps.indexOfFirst { it.id == genStepId }
                            if (idx >= 0) {
                                steps[idx] = steps[idx].copy(outputSummary = "$len chars")
                                onTimelineUpdate(steps.toList())
                            }
                        }
                    }

                    is StreamEvent.Failed -> {
                        val idx = steps.indexOfFirst { it.id == genStepId }
                        if (idx >= 0) {
                            steps[idx] = steps[idx].copy(
                                status = "error",
                                outputSummary = event.message.take(160),
                            )
                            onTimelineUpdate(steps.toList())
                        }
                        throw IllegalStateException(event.message)
                    }

                    StreamEvent.Completed -> Unit
                }
            }

        val thinkIdx = steps.indexOfFirst { it.id == thinkStepId }
        if (thinkIdx >= 0) {
            steps[thinkIdx] = steps[thinkIdx].copy(status = "done")
        }

        val html = try {
            extractRunnableMotionHtml(outputBuilder.toString())
        } catch (err: Throwable) {
            val idx = steps.indexOfFirst { it.id == genStepId }
            if (idx >= 0) {
                steps[idx] = steps[idx].copy(
                    status = "error",
                    outputSummary = (err.message ?: "Invalid HTML").take(160),
                )
                onTimelineUpdate(steps.toList())
            }
            throw err
        }

        val genIdx = steps.indexOfFirst { it.id == genStepId }
        if (genIdx >= 0) {
            steps[genIdx] = steps[genIdx].copy(
                status = "done",
                outputSummary = "${(html.length / 1024f).let { String.format(java.util.Locale.US, "%.1f", it) }} KB HTML5",
            )
        }
        onTimelineUpdate(steps.toList())

        return YMotionGenerationResult(
            html = html,
            providerId = provider.id,
            modelId = modelId,
            steps = steps.toList(),
        )
    }

    fun routerTransport(providerRouter: AiProviderRouter): YMotionStreamTransport =
        YMotionStreamTransport { provider, modelId, history, settings, systemPrompt ->
            providerRouter.streamChat(
                provider = provider,
                modelId = modelId,
                history = history,
                settings = settings,
                systemPromptOverride = systemPrompt,
            )
        }
}
