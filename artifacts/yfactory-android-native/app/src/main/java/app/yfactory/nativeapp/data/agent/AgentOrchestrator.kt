package app.yfactory.nativeapp.data.agent

import app.yfactory.nativeapp.data.local.AppSettings
import app.yfactory.nativeapp.data.local.Batch4Repository
import app.yfactory.nativeapp.data.local.GeneratedImageEntity
import app.yfactory.nativeapp.data.local.MemoryEntity
import app.yfactory.nativeapp.data.local.MiniAppEntity
import app.yfactory.nativeapp.data.local.NoteEntity
import app.yfactory.nativeapp.data.local.StoryEntity
import app.yfactory.nativeapp.data.local.StudioRepository
import app.yfactory.nativeapp.data.local.VaultManager
import app.yfactory.nativeapp.data.local.YMotionEntity
import app.yfactory.nativeapp.data.local.YNoteTaskEntity
import app.yfactory.nativeapp.data.mcp.McpClient
import app.yfactory.nativeapp.data.mcp.McpToolInfo
import app.yfactory.nativeapp.data.model.AiProvider
import app.yfactory.nativeapp.data.model.DEFAULT_NEGATIVE_PROMPT
import app.yfactory.nativeapp.data.model.SearchMode
import app.yfactory.nativeapp.data.model.StoryChapter
import app.yfactory.nativeapp.data.model.StoryGenre
import app.yfactory.nativeapp.data.model.StoryLanguage
import app.yfactory.nativeapp.data.model.withMotionSuffix
import app.yfactory.nativeapp.data.remote.AiProviderRouter
import app.yfactory.nativeapp.data.remote.ChatAttachment
import app.yfactory.nativeapp.data.remote.ImageAspectRatio
import app.yfactory.nativeapp.data.remote.ImageGenerationClient
import app.yfactory.nativeapp.data.remote.ImageStylePreset
import app.yfactory.nativeapp.data.remote.StoryGenerator
import app.yfactory.nativeapp.data.ysearch.TurnSource
import app.yfactory.nativeapp.data.ysearch.YSearchEngine
import app.yfactory.nativeapp.ui.tools.YMotionSceneItem
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.serialization.Serializable
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.intOrNull
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import java.io.File
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone
import java.util.UUID

@Serializable
data class AgentTaskLog(
    val id: String = UUID.randomUUID().toString(),
    val stepIndex: Int,
    val toolName: String,
    val inputSummary: String,
    val outputSummary: String,
    val status: String, // "running" | "done" | "error"
    val timestamp: Long = System.currentTimeMillis(),
)

data class AgentLoopResult(
    val contextNotes: String,
    val steps: List<AgentTaskLog>,
    val sources: List<TurnSource>,
    val generatedAttachments: List<ChatAttachment> = emptyList(),
)

/**
 * Multi-step abortable Agent IA orchestrator (up to 6 steps), mirroring React's `chatAgent.ts`
 * & `mediaTools.ts` capability architecture:
 * - Image (`generate_image`, `edit_image` -> saved to Image history + rendered inline in chat)
 * - Stories (`read_stories`, `create_story`, `update_story_scenes` -> narration + motion prompts)
 * - Video / YMotion (`create_ymotion_storyboard`, `launch_higgsfield_video` -> zero server-side rendering)
 * - YSearch (`web_search`, `deep_search`)
 * - YApps (`create_yapp`), YNotes (`save_note`, `list_notes`, `add_task`), Local Memory, & Remote MCP Connectors.
 */
class AgentOrchestrator(
    private val providerRouter: AiProviderRouter,
    private val ySearchEngine: YSearchEngine,
    private val studioRepository: StudioRepository,
    private val batch4Repository: Batch4Repository,
    private val mcpClient: McpClient,
    private val imageClient: ImageGenerationClient? = null,
    private val storyGenerator: StoryGenerator? = null,
    private val vaultManager: VaultManager? = null,
) {
    private val json = Json { ignoreUnknownKeys = true; isLenient = true }

    private val _taskLogs = MutableStateFlow<List<AgentTaskLog>>(emptyList())
    val taskLogs: StateFlow<List<AgentTaskLog>> = _taskLogs.asStateFlow()

    fun clearTaskLogs() {
        _taskLogs.value = emptyList()
    }

    private data class RemoteToolRoute(
        val serverId: String,
        val serverName: String,
        val url: String,
        val transportMode: String,
        val headersJson: String,
        val originalToolName: String,
        val description: String,
    )

    /**
     * Direct inline image generation helper (used when the composer `Image` pill is toggled ON
     * or when the agent invokes `generate_image`). Works even with zero text LLM keys via Pollinations.
     */
    suspend fun generateInlineImage(
        prompt: String,
        settings: AppSettings,
        aspectRatio: ImageAspectRatio = ImageAspectRatio.SQUARE,
        style: ImageStylePreset = ImageStylePreset.NONE,
    ): Result<ChatAttachment> {
        val client = imageClient
            ?: return Result.failure(IllegalStateException("Moteur d'image non initialisé."))
        val configured = vaultManager?.configuredProviders?.value.orEmpty()
        val result = client.generateImageWithOption(
            option = ImageGenerationClient.AUTO_OPTION,
            prompt = prompt,
            aspectRatio = aspectRatio,
            style = style,
            settings = settings,
            configuredProviders = configured,
        )
        return result.map { generated ->
            val now = System.currentTimeMillis()
            studioRepository.insertImage(
                GeneratedImageEntity(
                    id = generated.id,
                    prompt = prompt.trim(),
                    enhancedPrompt = null,
                    filePath = generated.filePath,
                    providerId = generated.providerId,
                    modelId = generated.modelId,
                    aspectRatio = aspectRatio.id,
                    stylePreset = style.id,
                    width = generated.width,
                    height = generated.height,
                    createdAt = now,
                    mode = "create",
                ),
            )
            ChatAttachment(
                id = generated.id,
                kind = "generated_image",
                name = prompt.trim().take(80).ifBlank { "Image générée" },
                mimeType = "image/png",
                localPath = generated.filePath,
                textContent = "${generated.providerId} · ${generated.modelId}",
                sizeBytes = runCatching { File(generated.filePath).length() }.getOrDefault(0L),
            )
        }
    }

    suspend fun runToolLoop(
        userPrompt: String,
        provider: AiProvider,
        modelId: String,
        settings: AppSettings,
        onStepUpdate: (List<AgentTaskLog>) -> Unit,
    ): AgentLoopResult {
        val steps = mutableListOf<AgentTaskLog>()
        val sources = mutableListOf<TurnSource>()
        val generatedAttachments = mutableListOf<ChatAttachment>()
        val observations = mutableListOf<String>()

        if (!settings.hasAnyAgentCapability) {
            return AgentLoopResult("", emptyList(), emptyList(), emptyList())
        }

        // Gather enabled remote MCP tools when Connectors permission is enabled
        val remoteRoutes = mutableMapOf<String, RemoteToolRoute>()
        if (settings.effectiveAgentCanConnectors) {
            val servers = batch4Repository.getMcpServersOnce().filter { it.isEnabled && it.isConnected }
            servers.forEach { srv ->
                val discovered = runCatching {
                    json.decodeFromString<List<McpToolInfo>>(srv.toolsJson)
                }.getOrDefault(emptyList())
                val enabledNames = runCatching {
                    json.decodeFromString<List<String>>(srv.enabledToolsJson).toSet()
                }.getOrDefault(discovered.map { it.name }.toSet())
                discovered.filter { it.name in enabledNames }.forEach { tool ->
                    val alias = "mcp_${srv.name.lowercase().replace(Regex("[^a-z0-9]"), "_").take(12)}_${tool.name}"
                    remoteRoutes[alias] = RemoteToolRoute(
                        serverId = srv.id,
                        serverName = srv.name,
                        url = srv.url,
                        transportMode = srv.transportMode,
                        headersJson = srv.customHeadersJson,
                        originalToolName = tool.name,
                        description = tool.description.take(180),
                    )
                }
            }
        }

        val toolCatalog = buildToolCatalog(settings, remoteRoutes)

        for (stepNumber in 1..MAX_STEPS) {
            val plannerSystem = """
                You are YFactory Agent IA tool planner. Decide if a tool call is needed before writing the final answer.
                Available tools (only call tools listed below — permissions are strictly enforced):
                $toolCatalog

                Respond ONLY with a single JSON object (no markdown fences):
                - To call a tool: {"action":"tool","tool":"TOOL_NAME","args":{...},"reason":"short label in user language"}
                - When you have enough information to answer the user: {"action":"final"}
                Keep tool calls minimal and directly helpful. Never loop unnecessarily.
            """.trimIndent()

            val plannerUser = buildString {
                appendLine("User request: $userPrompt")
                if (observations.isNotEmpty()) {
                    appendLine()
                    appendLine("Tool observations so far:")
                    observations.forEachIndexed { idx, obs ->
                        appendLine("--- Observation ${idx + 1} ---")
                        appendLine(obs.take(2500))
                    }
                }
            }

            val rawDecision = providerRouter.completeJson(
                provider = provider,
                modelId = modelId,
                settings = settings,
                systemPrompt = plannerSystem,
                userPrompt = plannerUser,
                temperature = 0.0,
                maxTokens = 450,
                timeoutMs = 18_000L,
            ) ?: break

            val parsed = parseJsonObjectLoose(rawDecision) ?: break
            val action = parsed["action"]?.jsonPrimitive?.contentOrNull?.lowercase().orEmpty()
            if (action != "tool") break

            val toolName = parsed["tool"]?.jsonPrimitive?.contentOrNull?.trim().orEmpty()
            if (toolName.isEmpty()) break
            val argsObj = runCatching { parsed["args"]?.jsonObject }.getOrNull()
            val reason = parsed["reason"]?.jsonPrimitive?.contentOrNull ?: toolName

            val runningStep = AgentTaskLog(
                stepIndex = steps.size + 1,
                toolName = toolName,
                inputSummary = reason.take(100),
                outputSummary = "Exécution…",
                status = "running",
            )
            steps.add(runningStep)
            pushLogs(steps, onStepUpdate)

            val (toolOut, isErr) = executeTool(
                toolName = toolName,
                args = argsObj,
                settings = settings,
                remoteRoutes = remoteRoutes,
                sourcesOut = sources,
                attachmentsOut = generatedAttachments,
            )
            observations.add("[$toolName]\n$toolOut")
            steps[steps.lastIndex] = runningStep.copy(
                outputSummary = toolOut.replace('\n', ' ').take(140),
                status = if (isErr) "error" else "done",
            )
            pushLogs(steps, onStepUpdate)
        }

        val contextBlock = if (observations.isEmpty()) "" else buildString {
            appendLine("AGENT IA TOOL RESULTS (use these verified outputs in your final answer; generated images are already rendered inline to the user):")
            observations.forEach { appendLine(it.take(3000)) }
        }.trim()

        return AgentLoopResult(
            contextNotes = contextBlock,
            steps = steps,
            sources = sources,
            generatedAttachments = generatedAttachments,
        )
    }

    private suspend fun executeTool(
        toolName: String,
        args: JsonObject?,
        settings: AppSettings,
        remoteRoutes: Map<String, RemoteToolRoute>,
        sourcesOut: MutableList<TurnSource>,
        attachmentsOut: MutableList<ChatAttachment>,
    ): Pair<String, Boolean> {
        if (!isToolPermitted(toolName, settings, remoteRoutes)) {
            return "Permission désactivée pour l'outil « $toolName ». Activez-la dans Permissions Agent IA." to true
        }
        return try {
            when (toolName) {
                // 1. IMAGE GENERATION & EDITING
                "generate_image", "edit_image" -> {
                    val prompt = args?.get("prompt")?.jsonPrimitive?.contentOrNull.orEmpty().trim()
                    if (prompt.isEmpty()) return "Prompt d'image vide." to true
                    val ratioStr = args?.get("aspect_ratio")?.jsonPrimitive?.contentOrNull.orEmpty()
                    val ratio = ImageAspectRatio.entries.firstOrNull { it.id == ratioStr } ?: ImageAspectRatio.SQUARE
                    val styleStr = args?.get("style")?.jsonPrimitive?.contentOrNull.orEmpty().lowercase()
                    val style = ImageStylePreset.entries.firstOrNull {
                        it.id == styleStr || it.label.lowercase() == styleStr
                    } ?: ImageStylePreset.NONE

                    val res = generateInlineImage(prompt = prompt, settings = settings, aspectRatio = ratio, style = style)
                    res.fold(
                        onSuccess = { att ->
                            attachmentsOut.add(att)
                            "Image générée et affichée dans la conversation (${att.textContent ?: "Auto"}, format ${ratio.id}) : « ${prompt.take(90)} »." to false
                        },
                        onFailure = { err ->
                            "Échec génération image : ${err.message?.take(140) ?: "erreur inconnue"}" to true
                        },
                    )
                }

                // 2. STORIES (READ / CREATE / UPDATE SCENES, NARRATION & MOTION PROMPTS)
                "read_stories" -> readStoriesContext() to false

                "create_story" -> {
                    val topic = args?.get("topic")?.jsonPrimitive?.contentOrNull.orEmpty().trim()
                    val titleArg = args?.get("title")?.jsonPrimitive?.contentOrNull.orEmpty().trim()
                    val effectiveTopic = topic.ifBlank { titleArg }
                    if (effectiveTopic.isEmpty()) return "Sujet de l'histoire vide." to true

                    val genreArg = args?.get("genre")?.jsonPrimitive?.contentOrNull.orEmpty().trim()
                    val genre = StoryGenre.entries.firstOrNull {
                        it.id.equals(genreArg, true) || it.name.equals(genreArg, true) || it.label.equals(genreArg, true)
                    } ?: StoryGenre.CONTE
                    val langArg = args?.get("language")?.jsonPrimitive?.contentOrNull.orEmpty().trim().lowercase()
                    val storyLang = when {
                        langArg.startsWith("ar") -> StoryLanguage.AR
                        langArg.startsWith("en") -> StoryLanguage.EN
                        else -> StoryLanguage.FR
                    }
                    val sceneCount = (args?.get("scene_count")?.jsonPrimitive?.intOrNull ?: 5).coerceIn(5, 20)
                    val visualStyle = args?.get("visual_style")?.jsonPrimitive?.contentOrNull.orEmpty().ifBlank { "illustration" }

                    val genResult = storyGenerator?.generateStory(
                        topic = effectiveTopic,
                        genre = genre,
                        language = storyLang,
                        sceneCount = sceneCount,
                        settings = settings,
                        visualStyleLabel = visualStyle,
                    )
                    val generated = genResult?.getOrNull()
                    val finalTitle = titleArg.ifBlank { generated?.title ?: effectiveTopic.take(64) }
                    val chapters = generated?.chapters?.takeIf { it.isNotEmpty() } ?: (1..sceneCount).map { idx ->
                        StoryChapter(
                            index = idx,
                            sceneOrder = idx,
                            title = "Scène $idx",
                            text = "Scène $idx de « $finalTitle » : $effectiveTopic.",
                            imagePrompt = "Cinematic illustration for $finalTitle, scene $idx, $visualStyle style, no text",
                            negativePrompt = DEFAULT_NEGATIVE_PROMPT,
                            motionPrompt = withMotionSuffix("Gentle cinematic camera push-in on scene $idx of $finalTitle"),
                        )
                    }
                    val now = System.currentTimeMillis()
                    val entity = StoryEntity(
                        id = "story_${UUID.randomUUID().toString().take(8)}",
                        title = finalTitle,
                        topic = effectiveTopic,
                        genre = genre.label,
                        language = storyLang.id,
                        chaptersJson = json.encodeToString(chapters),
                        coverImagePath = null,
                        createdAt = now,
                        updatedAt = now,
                        targetSceneCount = chapters.size,
                        visualStyle = visualStyle,
                    )
                    studioRepository.upsertStory(entity)
                    val preview = chapters.take(3).joinToString("\n") { ch ->
                        "- Scène ${ch.effectiveOrder} (${ch.title}): ${ch.text.take(100)} | Motion: ${ch.motionPrompt.take(70)}"
                    }
                    "Histoire « ${entity.title} » créée dans Mes histoires (ID: ${entity.id}, ${chapters.size} scènes avec narration et prompts vidéo):\n$preview" to false
                }

                "update_story_scenes" -> {
                    val storyId = args?.get("story_id")?.jsonPrimitive?.contentOrNull.orEmpty().trim()
                    val existing = if (storyId.isNotBlank()) studioRepository.getStoryById(storyId) else null
                    val targetStory = existing ?: getLatestStoryOnce()
                        ?: return "Aucune histoire trouvée à mettre à jour." to true

                    val newTitle = args?.get("title")?.jsonPrimitive?.contentOrNull?.trim().orEmpty()
                        .ifBlank { targetStory.title }
                    val narration = args?.get("narration")?.jsonPrimitive?.contentOrNull?.trim().orEmpty()
                    val imagePrompt = args?.get("image_prompt")?.jsonPrimitive?.contentOrNull?.trim().orEmpty()
                    val motionPrompt = args?.get("motion_prompt")?.jsonPrimitive?.contentOrNull?.trim().orEmpty()
                    val sceneTitle = args?.get("scene_title")?.jsonPrimitive?.contentOrNull?.trim().orEmpty()

                    val currentChapters = runCatching {
                        json.decodeFromString<List<StoryChapter>>(targetStory.chaptersJson)
                    }.getOrDefault(emptyList()).toMutableList()

                    if (narration.isNotBlank() || imagePrompt.isNotBlank() || motionPrompt.isNotBlank()) {
                        val nextIdx = currentChapters.size + 1
                        currentChapters.add(
                            StoryChapter(
                                index = nextIdx,
                                sceneOrder = nextIdx,
                                title = sceneTitle.ifBlank { "Scène $nextIdx" },
                                text = narration.ifBlank { "Nouvelle scène de $newTitle." },
                                imagePrompt = imagePrompt.ifBlank { "Cinematic scene $nextIdx for $newTitle, no text" },
                                negativePrompt = DEFAULT_NEGATIVE_PROMPT,
                                motionPrompt = withMotionSuffix(motionPrompt.ifBlank { "Smooth dolly tracking shot across scene $nextIdx" }),
                            ),
                        )
                    }
                    val updated = targetStory.copy(
                        title = newTitle,
                        chaptersJson = json.encodeToString(currentChapters),
                        targetSceneCount = maxOf(targetStory.targetSceneCount, currentChapters.size),
                        updatedAt = System.currentTimeMillis(),
                    )
                    studioRepository.upsertStory(updated)
                    "Histoire « ${updated.title} » mise à jour (${currentChapters.size} scènes enregistrées dans Mes histoires)." to false
                }

                // 3. VIDEO / YMOTION & HIGGSFIELD WORKFLOWS (ZERO SERVER-SIDE VIDEO RENDERING)
                "create_ymotion_storyboard" -> {
                    val topic = args?.get("topic")?.jsonPrimitive?.contentOrNull.orEmpty().trim()
                    val title = args?.get("title")?.jsonPrimitive?.contentOrNull.orEmpty().trim()
                        .ifBlank { topic.take(64).ifBlank { "Storyboard YMotion" } }
                    val effectiveTopic = topic.ifBlank { title }
                    val track = args?.get("track")?.jsonPrimitive?.contentOrNull.orEmpty().trim()
                        .takeIf { it in setOf("documentary", "explainer", "storyboard") } ?: "storyboard"
                    val ratio = args?.get("aspect_ratio")?.jsonPrimitive?.contentOrNull.orEmpty().trim()
                        .takeIf { it in setOf("9:16", "16:9") } ?: "9:16"
                    val lang = args?.get("language")?.jsonPrimitive?.contentOrNull.orEmpty().trim().lowercase()
                        .takeIf { it in setOf("fr", "ar", "en") } ?: settings.languageCode.takeIf { it in setOf("fr", "ar", "en") } ?: "fr"

                    val scenesFromArgs = runCatching {
                        args?.get("scenes")?.jsonArray?.mapIndexed { idx, el ->
                            val o = el.jsonObject
                            YMotionSceneItem(
                                index = idx + 1,
                                title = o["title"]?.jsonPrimitive?.contentOrNull.orEmpty().ifBlank { "Plan ${idx + 1}" },
                                narration = o["narration"]?.jsonPrimitive?.contentOrNull.orEmpty(),
                                visualQuery = o["visual_query"]?.jsonPrimitive?.contentOrNull.orEmpty(),
                                cameraPrompt = withMotionSuffix(o["camera_prompt"]?.jsonPrimitive?.contentOrNull.orEmpty().ifBlank { "Slow cinematic camera move" }),
                                lightingPrompt = o["lighting_prompt"]?.jsonPrimitive?.contentOrNull.orEmpty().ifBlank { "Warm amber key light, high contrast film grain" },
                            )
                        }
                    }.getOrNull().orEmpty()

                    val finalScenes = scenesFromArgs.ifEmpty {
                        listOf(
                            YMotionSceneItem(
                                index = 1,
                                title = "Ouverture · Hook",
                                narration = "Introduction visuelle sur : $effectiveTopic.",
                                visualQuery = effectiveTopic,
                                cameraPrompt = withMotionSuffix("Wide establishing drone glide moving slowly inward"),
                                lightingPrompt = "Golden hour rim lighting, cinematic contrast",
                            ),
                            YMotionSceneItem(
                                index = 2,
                                title = "Développement · Plan clé",
                                narration = "Exploration détaillée des moments forts de $effectiveTopic.",
                                visualQuery = "$effectiveTopic detail closeup",
                                cameraPrompt = withMotionSuffix("Smooth 35mm dolly tracking shot at eye level"),
                                lightingPrompt = "Soft studio diffused lighting, shallow depth of field",
                            ),
                            YMotionSceneItem(
                                index = 3,
                                title = "Climax · Final",
                                narration = "Conclusion mémorable et appel visuel final.",
                                visualQuery = "$effectiveTopic dramatic finale",
                                cameraPrompt = withMotionSuffix("Slow crane rise pulling back to reveal the full scene"),
                                lightingPrompt = "Warm amber accents against deep obsidian shadows",
                            ),
                        )
                    }

                    val now = System.currentTimeMillis()
                    val entity = YMotionEntity(
                        id = "ym_${UUID.randomUUID().toString().take(8)}",
                        title = title,
                        topic = effectiveTopic,
                        track = track,
                        aspectRatio = ratio,
                        language = lang,
                        stage = "ready",
                        scenesJson = json.encodeToString(finalScenes),
                        htmlExplainer = "",
                        createdAt = now,
                        updatedAt = now,
                    )
                    batch4Repository.upsertYMotion(entity)
                    "Projet vidéo YMotion « ${entity.title} » créé (piste: $track, format: $ratio, ${finalScenes.size} plans prêts pour YMotion Studio / Higgsfield : ${settings.higgsfieldWorkspaceUrl})." to false
                }

                "launch_higgsfield_video" -> {
                    val prompt = args?.get("prompt")?.jsonPrimitive?.contentOrNull.orEmpty().trim()
                    val sceneTitle = args?.get("scene_title")?.jsonPrimitive?.contentOrNull.orEmpty().trim()
                        .ifBlank { prompt.take(48).ifBlank { "Plan Higgsfield" } }
                    if (prompt.isEmpty()) return "Prompt vidéo Higgsfield vide." to true
                    val motionReady = withMotionSuffix(prompt)
                    val now = System.currentTimeMillis()
                    val scene = YMotionSceneItem(
                        index = 1,
                        title = sceneTitle,
                        narration = prompt,
                        visualQuery = prompt.take(100),
                        cameraPrompt = motionReady,
                        lightingPrompt = "Cinematic natural film lighting",
                    )
                    batch4Repository.upsertYMotion(
                        YMotionEntity(
                            id = "ym_hf_${UUID.randomUUID().toString().take(6)}",
                            title = "Higgsfield · $sceneTitle",
                            topic = prompt,
                            track = "storyboard",
                            aspectRatio = "9:16",
                            language = settings.languageCode,
                            stage = "ready",
                            scenesJson = json.encodeToString(listOf(scene)),
                            createdAt = now,
                            updatedAt = now,
                        ),
                    )
                    "Workflow Higgsfield préparé dans YMotion Studio (zéro rendu serveur). Prompt prêt : « $motionReady » | Espace Higgsfield : ${settings.higgsfieldWorkspaceUrl}" to false
                }

                // 4. YSEARCH (WEB / DEEP)
                "web_search", "deep_search" -> {
                    val query = args?.get("query")?.jsonPrimitive?.contentOrNull.orEmpty().trim()
                    if (query.isEmpty()) return "Requête web vide." to true
                    val mode = if (toolName == "deep_search") SearchMode.DEEP else SearchMode.WEB
                    val resp = ySearchEngine.search(
                        rawQuery = query,
                        mode = mode,
                        llmJsonCaller = null,
                        enabledSources = settings.ysearchEnabledSources,
                    )
                    val top = resp.results.take(if (mode == SearchMode.DEEP) 8 else 6)
                    top.forEach { s ->
                        if (sourcesOut.none { it.url == s.url }) {
                            sourcesOut.add(
                                TurnSource(
                                    id = "src_${sourcesOut.size + 1}",
                                    index = sourcesOut.size + 1,
                                    title = s.title,
                                    url = s.url,
                                    domain = s.domain,
                                    publisherLabel = s.source.ifBlank { s.domain },
                                    snippet = s.snippet,
                                    isOfficial = s.isOfficial,
                                    publishedDate = s.publishedDate,
                                ),
                            )
                        }
                    }
                    val text = top.joinToString("\n") { "- ${it.title} (${it.domain}): ${it.snippet.take(220)}" }
                    (text.ifBlank { "Aucun résultat web trouvé." }) to false
                }

                // 5. YNOTES
                "save_note" -> {
                    val title = args?.get("title")?.jsonPrimitive?.contentOrNull.orEmpty().trim()
                    val content = args?.get("content")?.jsonPrimitive?.contentOrNull.orEmpty().trim()
                    if (content.isEmpty()) return "Contenu de note vide." to true
                    val now = System.currentTimeMillis()
                    studioRepository.upsertNote(
                        NoteEntity(
                            id = UUID.randomUUID().toString(),
                            title = title.ifBlank { content.take(40) },
                            content = content,
                            tagsCsv = "agent",
                            colorHex = "#E5A93B",
                            isPinned = false,
                            createdAt = now,
                            updatedAt = now,
                        ),
                    )
                    "Note enregistrée dans YNotes : ${title.ifBlank { content.take(36) }}" to false
                }

                "list_notes" -> {
                    var notesText = ""
                    studioRepository.observeNotes().collect { notes ->
                        notesText = if (notes.isEmpty()) {
                            "Aucune note enregistrée."
                        } else {
                            notes.take(10).joinToString("\n") { "- ${it.title}: ${it.content.take(140)}" }
                        }
                        throw StopCollectSignal()
                    }
                    notesText to false
                }

                "add_task" -> {
                    val text = args?.get("text")?.jsonPrimitive?.contentOrNull.orEmpty().trim()
                    if (text.isEmpty()) return "Texte de tâche vide." to true
                    val now = System.currentTimeMillis()
                    batch4Repository.upsertYNoteTask(
                        YNoteTaskEntity(
                            id = "task_${UUID.randomUUID().toString().take(8)}",
                            noteId = null,
                            text = text,
                            isDone = false,
                            createdAt = now,
                            updatedAt = now,
                        ),
                    )
                    "Tâche ajoutée à YNotes : $text" to false
                }

                // 6. YAPPS
                "create_yapp" -> {
                    val title = args?.get("title")?.jsonPrimitive?.contentOrNull.orEmpty().trim()
                    val html = args?.get("html")?.jsonPrimitive?.contentOrNull.orEmpty().trim()
                    if (html.isEmpty()) return "HTML vide." to true
                    val now = System.currentTimeMillis()
                    studioRepository.upsertMiniApp(
                        MiniAppEntity(
                            id = UUID.randomUUID().toString(),
                            title = title.ifBlank { "YApp Agent" },
                            description = "Créé par Agent IA",
                            mode = "app",
                            htmlCode = html,
                            prompt = title,
                            isPinned = false,
                            createdAt = now,
                            updatedAt = now,
                        ),
                    )
                    "YApp créée : ${title.ifBlank { "YApp Agent" }}" to false
                }

                // 7. MEMORY & UTILITIES
                "save_memory" -> {
                    val title = args?.get("title")?.jsonPrimitive?.contentOrNull.orEmpty().trim()
                    val content = args?.get("content")?.jsonPrimitive?.contentOrNull.orEmpty().trim()
                    if (content.isEmpty()) return "Contenu mémoire vide." to true
                    val now = System.currentTimeMillis()
                    batch4Repository.upsertMemory(
                        MemoryEntity(
                            id = "mem_${UUID.randomUUID().toString().take(8)}",
                            scope = "global",
                            kind = "fact",
                            title = title.ifBlank { content.take(36) },
                            content = content,
                            isActive = true,
                            createdAt = now,
                            updatedAt = now,
                        ),
                    )
                    "Mémoire enregistrée : ${title.ifBlank { content.take(36) }}" to false
                }

                "recall_memory" -> {
                    val q = args?.get("query")?.jsonPrimitive?.contentOrNull.orEmpty().trim().lowercase()
                    val list = batch4Repository.getMemoriesOnce()
                    val hits = if (q.isEmpty()) list.take(10) else list.filter {
                        it.title.lowercase().contains(q) || it.content.lowercase().contains(q)
                    }.take(10)
                    if (hits.isEmpty()) "Aucune mémoire correspondante." to false
                    else hits.joinToString("\n") { "- [${it.kind}] ${it.title}: ${it.content}" } to false
                }

                "datetime_calculator" -> {
                    val expr = args?.get("expression")?.jsonPrimitive?.contentOrNull.orEmpty().trim()
                    val nowFmt = SimpleDateFormat("yyyy-MM-dd HH:mm:ss z", Locale.getDefault()).apply {
                        timeZone = TimeZone.getDefault()
                    }.format(Date())
                    if (expr.isEmpty()) {
                        "Date/heure locale actuelle : $nowFmt" to false
                    } else {
                        val calc = evalBasicMath(expr)
                        "Date/heure: $nowFmt | Calcul '$expr' = ${calc ?: "non évaluable"}" to false
                    }
                }

                else -> {
                    val route = remoteRoutes[toolName]
                        ?: return "Outil inconnu : $toolName" to true
                    val token = batch4Repository.getMcpAuthToken(route.serverId)
                    val customHeaders = mcpClient.parseCustomHeadersJson(route.headersJson)
                    val res = mcpClient.callTool(
                        url = route.url,
                        authToken = token,
                        customHeaders = customHeaders,
                        transportMode = route.transportMode,
                        toolName = route.originalToolName,
                        argumentsJson = args?.toString() ?: "{}",
                    )
                    res.output to res.isError
                }
            }
        } catch (_: StopCollectSignal) {
            "" to false
        } catch (t: Throwable) {
            "Erreur outil $toolName: ${t.message?.take(120)}" to true
        }
    }

    private suspend fun getLatestStoryOnce(): StoryEntity? {
        var found: StoryEntity? = null
        try {
            studioRepository.observeStories().collect { stories ->
                found = stories.firstOrNull()
                throw StopCollectSignal()
            }
        } catch (_: StopCollectSignal) {
        }
        return found
    }

    private suspend fun readStoriesContext(): String {
        var result = "Aucune histoire enregistrée."
        try {
            studioRepository.observeStories().collect { stories ->
                result = if (stories.isEmpty()) {
                    "Aucune histoire enregistrée."
                } else {
                    stories.take(6).joinToString("\n") { s ->
                        "- [${s.id}] « ${s.title} » (${s.genre}, ${s.language}, ${s.targetSceneCount} scènes) : ${s.topic.take(140)}"
                    }
                }
                throw StopCollectSignal()
            }
        } catch (_: StopCollectSignal) {
        }
        return result
    }

    private fun buildToolCatalog(
        settings: AppSettings,
        remoteRoutes: Map<String, RemoteToolRoute>,
    ): String = buildString {
        if (settings.effectiveAgentCanImage) {
            appendLine("- generate_image(prompt, aspect_ratio?, style?): Generate an image and render it inline in chat (aspect_ratio: 1:1|16:9|9:16|4:3|3:4, style: none|photo|cinematic|illustration|anime|3d|minimalist).")
            appendLine("- edit_image(prompt, aspect_ratio?): Re-imagine or generate an edited visual inline in chat.")
        }
        if (settings.effectiveAgentCanStories) {
            appendLine("- read_stories(): Read IDs, titles and summaries from the user's saved stories in Mes histoires.")
            appendLine("- create_story(title, topic, genre?, language?, scene_count?, visual_style?): Create a complete multi-scene story project with narration, image prompts, and motion prompts in Mes histoires.")
            appendLine("- update_story_scenes(story_id?, title?, scene_title?, narration?, image_prompt?, motion_prompt?): Append/update a scene with narration and motion prompt in an existing story.")
        }
        if (settings.effectiveAgentCanVideo) {
            appendLine("- create_ymotion_storyboard(title, topic, track?, aspect_ratio?, language?, scenes?): Create a client-side YMotion video storyboard project (track: documentary|explainer|storyboard, aspect_ratio: 9:16|16:9). Zero server-side video rendering.")
            appendLine("- launch_higgsfield_video(prompt, scene_title?): Prepare a Higgsfield video motion workflow and storyboard shot in YMotion Studio.")
        }
        if (settings.effectiveAgentCanSearch) {
            appendLine("- web_search(query): Search the web (YSearch Web) for fresh facts & sources.")
            appendLine("- deep_search(query): Run a deeper multi-source YSearch lookup.")
        }
        if (settings.effectiveAgentCanYApps) {
            appendLine("- create_yapp(title, html): Save a self-contained HTML mini-app into YApps.")
        }
        if (settings.effectiveAgentCanYNotes) {
            appendLine("- save_note(title, content): Save a note into YNotes.")
            appendLine("- list_notes(): List recent notes from YNotes.")
            appendLine("- add_task(text): Add an open task into YNotes tasks.")
        }
        if (settings.effectiveAgentCanConnectors) {
            appendLine("- save_memory(title, content): Save a persistent local memory fact.")
            appendLine("- recall_memory(query): Search saved local memory facts.")
            remoteRoutes.forEach { (alias, route) ->
                appendLine("- $alias (MCP ${route.serverName}): ${route.description.ifBlank { route.originalToolName }}")
            }
        }
        appendLine("- datetime_calculator(expression?): Current local date/time or simple math.")
    }

    private fun parseJsonObjectLoose(raw: String): JsonObject? {
        val clean = raw.trim()
            .removePrefix("```json")
            .removePrefix("```")
            .removeSuffix("```")
            .trim()
        val start = clean.indexOf('{')
        val end = clean.lastIndexOf('}')
        if (start < 0 || end <= start) return null
        return runCatching {
            json.parseToJsonElement(clean.substring(start, end + 1)).jsonObject
        }.getOrNull()
    }

    private fun evalBasicMath(expr: String): Double? {
        val clean = expr.replace(Regex("[^0-9.+\\-*/() ]"), "").replace(" ", "")
        if (clean.isEmpty()) return null
        return runCatching { SimpleExprParser(clean).parse() }.getOrNull()
    }

    private fun pushLogs(steps: List<AgentTaskLog>, onStepUpdate: (List<AgentTaskLog>) -> Unit) {
        val copy = steps.toList()
        _taskLogs.value = copy
        onStepUpdate(copy)
    }

    private class StopCollectSignal : RuntimeException()

    private class SimpleExprParser(private val s: String) {
        private var pos = 0
        fun parse(): Double = parseAddSub()
        private fun parseAddSub(): Double {
            var x = parseMulDiv()
            while (pos < s.length) {
                when (s[pos]) {
                    '+' -> { pos++; x += parseMulDiv() }
                    '-' -> { pos++; x -= parseMulDiv() }
                    else -> return x
                }
            }
            return x
        }
        private fun parseMulDiv(): Double {
            var x = parseFactor()
            while (pos < s.length) {
                when (s[pos]) {
                    '*' -> { pos++; x *= parseFactor() }
                    '/' -> { pos++; val d = parseFactor(); x = if (d == 0.0) Double.NaN else x / d }
                    else -> return x
                }
            }
            return x
        }
        private fun parseFactor(): Double {
            if (pos < s.length && s[pos] == '(') {
                pos++
                val v = parseAddSub()
                if (pos < s.length && s[pos] == ')') pos++
                return v
            }
            val start = pos
            if (pos < s.length && (s[pos] == '-' || s[pos] == '+')) pos++
            while (pos < s.length && (s[pos].isDigit() || s[pos] == '.')) pos++
            return s.substring(start, pos).toDouble()
        }
    }

    companion object {
        private const val MAX_STEPS = 6

        /** Pure permission gate matching React `isCommandPermitted` for unit testing and runtime safety. */
        fun isToolPermitted(
            toolName: String,
            settings: AppSettings,
            remoteRoutes: Map<String, *> = emptyMap<String, Any>(),
        ): Boolean = when (toolName) {
            "generate_image", "edit_image" -> settings.effectiveAgentCanImage
            "read_stories", "create_story", "update_story_scenes" -> settings.effectiveAgentCanStories
            "create_ymotion_storyboard", "launch_higgsfield_video" -> settings.effectiveAgentCanVideo
            "web_search", "deep_search" -> settings.effectiveAgentCanSearch
            "create_yapp" -> settings.effectiveAgentCanYApps
            "save_note", "list_notes", "add_task" -> settings.effectiveAgentCanYNotes
            "save_memory", "recall_memory" -> settings.effectiveAgentCanConnectors
            "datetime_calculator" -> true
            else -> settings.effectiveAgentCanConnectors && (remoteRoutes.isEmpty() || toolName in remoteRoutes)
        }
    }
}
