package app.yfactory.nativeapp.data.agent

import app.yfactory.nativeapp.data.local.AppSettings
import app.yfactory.nativeapp.data.local.Batch4Repository
import app.yfactory.nativeapp.data.local.MemoryEntity
import app.yfactory.nativeapp.data.local.MiniAppEntity
import app.yfactory.nativeapp.data.local.NoteEntity
import app.yfactory.nativeapp.data.local.StudioRepository
import app.yfactory.nativeapp.data.local.YNoteTaskEntity
import app.yfactory.nativeapp.data.mcp.McpClient
import app.yfactory.nativeapp.data.mcp.McpToolInfo
import app.yfactory.nativeapp.data.model.AiProvider
import app.yfactory.nativeapp.data.model.SearchMode
import app.yfactory.nativeapp.data.remote.AiProviderRouter
import app.yfactory.nativeapp.data.ysearch.TurnSource
import app.yfactory.nativeapp.data.ysearch.YSearchEngine
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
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
)

/**
 * Multi-step abortable Agent IA orchestrator (up to 6 steps).
 * Executes built-in local tools (YSearch, YNotes, YNote Tasks, YApps, Local Memory,
 * Stories context, Date/Time Calculator) plus any connected remote MCP tools.
 */
class AgentOrchestrator(
    private val providerRouter: AiProviderRouter,
    private val ySearchEngine: YSearchEngine,
    private val studioRepository: StudioRepository,
    private val batch4Repository: Batch4Repository,
    private val mcpClient: McpClient,
) {
    private val json = Json { ignoreUnknownKeys = true }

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

    suspend fun runToolLoop(
        userPrompt: String,
        provider: AiProvider,
        modelId: String,
        settings: AppSettings,
        onStepUpdate: (List<AgentTaskLog>) -> Unit,
    ): AgentLoopResult {
        val steps = mutableListOf<AgentTaskLog>()
        val sources = mutableListOf<TurnSource>()
        val observations = mutableListOf<String>()

        if (!settings.agentFullAccess && !settings.agentConnectStories) {
            return AgentLoopResult("", emptyList(), emptyList())
        }

        // Gather enabled remote MCP tools when full access is enabled
        val remoteRoutes = mutableMapOf<String, RemoteToolRoute>()
        if (settings.agentFullAccess) {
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

        // Pre-inject stories summary if Connecté à vos histoires is ON
        if (settings.agentConnectStories) {
            val step = AgentTaskLog(
                stepIndex = steps.size + 1,
                toolName = "read_stories",
                inputSummary = "Chargement de vos histoires",
                outputSummary = "En cours…",
                status = "running",
            )
            steps.add(step)
            pushLogs(steps, onStepUpdate)
            val storiesText = readStoriesContext()
            observations.add("[read_stories]\n$storiesText")
            steps[steps.lastIndex] = step.copy(
                outputSummary = if (storiesText.startsWith("Aucune")) "Aucune histoire" else "Histoires chargées",
                status = "done",
            )
            pushLogs(steps, onStepUpdate)
        }

        val toolCatalog = buildToolCatalog(settings, remoteRoutes)

        for (stepNumber in 1..MAX_STEPS) {
            val plannerSystem = """
                You are YFactory Agent IA tool planner. Decide if a tool call is needed before writing the final answer.
                Available tools:
                $toolCatalog

                Respond ONLY with a single JSON object (no markdown fences):
                - To call a tool: {"action":"tool","tool":"TOOL_NAME","args":{...},"reason":"short French label"}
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
                maxTokens = 350,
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
                remoteRoutes = remoteRoutes,
                sourcesOut = sources,
            )
            observations.add("[$toolName]\n$toolOut")
            steps[steps.lastIndex] = runningStep.copy(
                outputSummary = toolOut.replace('\n', ' ').take(120),
                status = if (isErr) "error" else "done",
            )
            pushLogs(steps, onStepUpdate)
        }

        val contextBlock = if (observations.isEmpty()) "" else buildString {
            appendLine("AGENT IA TOOL RESULTS (use these verified outputs in your final answer):")
            observations.forEach { appendLine(it.take(3000)) }
        }.trim()

        return AgentLoopResult(
            contextNotes = contextBlock,
            steps = steps,
            sources = sources,
        )
    }

    private suspend fun executeTool(
        toolName: String,
        args: JsonObject?,
        remoteRoutes: Map<String, RemoteToolRoute>,
        sourcesOut: MutableList<TurnSource>,
    ): Pair<String, Boolean> {
        return try {
            when (toolName) {
                "web_search" -> {
                    val query = args?.get("query")?.jsonPrimitive?.contentOrNull.orEmpty().trim()
                    if (query.isEmpty()) return "Requête web vide." to true
                    val resp = ySearchEngine.search(query, SearchMode.WEB, null)
                    val top = resp.results.take(6)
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
                            colorHex = "#D4AF37",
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

                "read_stories" -> readStoriesContext() to false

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

    private suspend fun readStoriesContext(): String {
        var result = "Aucune histoire enregistrée."
        try {
            studioRepository.observeStories().collect { stories ->
                result = if (stories.isEmpty()) {
                    "Aucune histoire enregistrée."
                } else {
                    stories.take(5).joinToString("\n") { s ->
                        "- « ${s.title} » (${s.genre}, ${s.language}) : ${s.topic.take(140)}"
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
        if (settings.agentFullAccess) {
            appendLine("- web_search(query): Search the web for fresh facts & sources.")
            appendLine("- save_note(title, content): Save a note into YNotes.")
            appendLine("- list_notes(): List recent notes from YNotes.")
            appendLine("- add_task(text): Add an open task into YNotes tasks.")
            appendLine("- create_yapp(title, html): Save a self-contained HTML mini-app into YApps.")
            appendLine("- save_memory(title, content): Save a persistent local memory fact.")
            appendLine("- recall_memory(query): Search saved local memory facts.")
            appendLine("- datetime_calculator(expression?): Current local date/time or simple math.")
        }
        if (settings.agentConnectStories) {
            appendLine("- read_stories(): Read titles and summaries from the user's saved stories.")
        }
        remoteRoutes.forEach { (alias, route) ->
            appendLine("- $alias (MCP ${route.serverName}): ${route.description.ifBlank { route.originalToolName }}")
        }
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
        fun parse(): Double {
            val v = parseAddSub()
            return v
        }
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
    }
}
