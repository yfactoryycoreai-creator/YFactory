package app.yfactory.nativeapp.data.local

import kotlinx.coroutines.flow.Flow
import kotlinx.serialization.Serializable
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import java.util.UUID

@Serializable
data class MemoryBackupPayload(
    val version: Int = 1,
    val exportedAt: Long = System.currentTimeMillis(),
    val memories: List<MemoryBackupItem> = emptyList(),
)

@Serializable
data class MemoryBackupItem(
    val id: String,
    val scope: String = "global",
    val kind: String = "fact",
    val title: String,
    val content: String,
    val tagsCsv: String = "",
    val importance: Int = 2,
    val isActive: Boolean = true,
)

class Batch4Repository(
    private val dao: Batch4Dao,
    private val vaultManager: VaultManager,
) {
    private val json = Json {
        ignoreUnknownKeys = true
        prettyPrint = true
    }

    // ==================== PROJECTS ====================
    fun observeProjects(): Flow<List<ProjectEntity>> = dao.observeProjects()

    suspend fun getProjectsOnce(): List<ProjectEntity> = dao.getProjectsOnce()

    suspend fun getProjectById(id: String): ProjectEntity? = dao.getProjectById(id)

    suspend fun upsertProject(project: ProjectEntity) = dao.upsertProject(project)

    suspend fun deleteProject(id: String) = dao.deleteProjectById(id)

    // ==================== MCP SERVERS ====================
    fun observeMcpServers(): Flow<List<McpServerEntity>> = dao.observeMcpServers()

    suspend fun getMcpServersOnce(): List<McpServerEntity> = dao.getMcpServersOnce()

    suspend fun upsertMcpServer(server: McpServerEntity, authTokenOverride: String? = null) {
        dao.upsertMcpServer(server)
        if (authTokenOverride != null) {
            val cleaned = authTokenOverride.trim()
            if (cleaned.isEmpty()) {
                vaultManager.deleteApiKey(mcpVaultKey(server.id))
            } else {
                vaultManager.saveApiKey(mcpVaultKey(server.id), cleaned)
            }
        }
    }

    fun getMcpAuthToken(serverId: String): String? = vaultManager.getApiKey(mcpVaultKey(serverId))

    fun hasMcpAuthToken(serverId: String): Boolean = vaultManager.hasKey(mcpVaultKey(serverId))

    suspend fun deleteMcpServer(serverId: String) {
        dao.deleteMcpServerById(serverId)
        vaultManager.deleteApiKey(mcpVaultKey(serverId))
    }

    // ==================== SKILLS (EXACT 8 BUILT-INS) ====================
    fun observeSkills(): Flow<List<SkillEntity>> = dao.observeSkills()

    suspend fun getSkillsOnce(): List<SkillEntity> {
        ensureBuiltInSkillsSeeded()
        return dao.getSkillsOnce()
    }

    suspend fun ensureBuiltInSkillsSeeded() {
        dao.insertSkillsIgnore(BUILTIN_SKILLS)
    }

    suspend fun upsertSkill(skill: SkillEntity) = dao.upsertSkill(skill)

    suspend fun setSkillActive(id: String, active: Boolean) = dao.setSkillActive(id, active)

    suspend fun deleteCustomSkill(id: String) = dao.deleteCustomSkillById(id)

    suspend fun duplicateSkillAsCustom(source: SkillEntity): SkillEntity {
        val now = System.currentTimeMillis()
        val copy = source.copy(
            id = "skill_custom_${UUID.randomUUID().toString().take(8)}",
            name = "${source.name} (Copie)",
            nameAr = if (source.nameAr.isNotBlank()) "${source.nameAr} (نسخة)" else "",
            isBuiltIn = false,
            isActive = true,
            createdAt = now,
            updatedAt = now,
        )
        dao.upsertSkill(copy)
        return copy
    }

    suspend fun buildSkillsSystemDirective(scope: String): String {
        ensureBuiltInSkillsSeeded()
        val active = dao.getSkillsOnce().filter { sk ->
            sk.isActive && (sk.scope == "all" || sk.scope == scope)
        }
        if (active.isEmpty()) return ""
        return buildString {
            appendLine("ACTIVE YFACTORY SKILLS (follow these user-selected rules):")
            active.forEach { s ->
                appendLine("- [${s.name}]: ${s.instructions}")
            }
        }.trim().take(4200)
    }

    suspend fun applySkillsToImagePrompt(rawPrompt: String): String {
        ensureBuiltInSkillsSeeded()
        val active = dao.getSkillsOnce().filter { sk ->
            sk.isActive && (sk.scope == "all" || sk.scope == "image")
        }
        if (active.isEmpty()) return rawPrompt
        val cues = active.mapNotNull { s ->
            (s.promptPrefix.ifBlank { s.instructions }).trim().take(240).ifBlank { null }
        }
        if (cues.isEmpty()) return rawPrompt
        return "${rawPrompt.trim()}\n\n[Style & Direction Rules: ${cues.joinToString(" | ")}]"
    }

    suspend fun applySkillsToStoryPrompt(rawPrompt: String): String {
        ensureBuiltInSkillsSeeded()
        val active = dao.getSkillsOnce().filter { sk ->
            sk.isActive && (sk.scope == "all" || sk.scope == "stories")
        }
        if (active.isEmpty()) return rawPrompt
        val cues = active.mapNotNull { s ->
            (s.promptPrefix.ifBlank { s.instructions }).trim().take(220).ifBlank { null }
        }
        if (cues.isEmpty()) return rawPrompt
        return "${rawPrompt.trim()}\nSkill Direction: ${cues.joinToString(" · ")}"
    }

    // ==================== LOCAL MEMORY & CHECKPOINTS ====================
    fun observeMemories(): Flow<List<MemoryEntity>> = dao.observeMemories()

    suspend fun getMemoriesOnce(): List<MemoryEntity> = dao.getMemoriesOnce()

    suspend fun upsertMemory(memory: MemoryEntity) = dao.upsertMemory(memory)

    suspend fun setMemoryActive(id: String, active: Boolean) = dao.setMemoryActive(id, active)

    suspend fun deleteMemory(id: String) = dao.deleteMemoryById(id)

    suspend fun clearAllMemories() = dao.clearAllMemories()

    suspend fun buildMemorySystemDirective(): String {
        val active = dao.getMemoriesOnce().filter { it.isActive }.take(20)
        if (active.isEmpty()) return ""
        return buildString {
            appendLine("USER LOCAL MEMORY (facts & preferences saved locally by the user):")
            active.forEach { m ->
                appendLine("- [${m.kind}] ${m.title}: ${m.content}")
            }
        }.trim().take(3200)
    }

    fun observeCheckpoints(): Flow<List<MemoryCheckpointEntity>> = dao.observeCheckpoints()

    suspend fun createCheckpoint(name: String, summary: String = ""): MemoryCheckpointEntity {
        val current = dao.getMemoriesOnce()
        val snapshot = exportMemoriesJson(current)
        val cp = MemoryCheckpointEntity(
            id = "cp_${UUID.randomUUID().toString().take(10)}",
            name = name.trim().ifBlank { "Snapshot" },
            summary = summary.trim().ifBlank { "${current.size} fait(s) enregistré(s)" },
            snapshotJson = snapshot,
            createdAt = System.currentTimeMillis(),
        )
        dao.upsertCheckpoint(cp)
        return cp
    }

    suspend fun restoreCheckpoint(checkpoint: MemoryCheckpointEntity): Int {
        return importMemoriesJson(checkpoint.snapshotJson, replaceExisting = true)
    }

    suspend fun deleteCheckpoint(id: String) = dao.deleteCheckpointById(id)

    suspend fun exportMemoriesJson(source: List<MemoryEntity>? = null): String {
        val list = source ?: dao.getMemoriesOnce()
        val payload = MemoryBackupPayload(
            version = 1,
            exportedAt = System.currentTimeMillis(),
            memories = list.map {
                MemoryBackupItem(
                    id = it.id,
                    scope = it.scope,
                    kind = it.kind,
                    title = it.title,
                    content = it.content,
                    tagsCsv = it.tagsCsv,
                    importance = it.importance,
                    isActive = it.isActive,
                )
            },
        )
        return json.encodeToString(payload)
    }

    suspend fun importMemoriesJson(rawJson: String, replaceExisting: Boolean = false): Int {
        val payload = runCatching {
            json.decodeFromString<MemoryBackupPayload>(rawJson)
        }.getOrElse {
            throw IllegalArgumentException("Format JSON de mémoire invalide.")
        }
        if (replaceExisting) {
            dao.clearAllMemories()
        }
        val now = System.currentTimeMillis()
        payload.memories.forEach { item ->
            val cleanTitle = item.title.trim()
            val cleanContent = item.content.trim()
            if (cleanTitle.isNotEmpty() || cleanContent.isNotEmpty()) {
                dao.upsertMemory(
                    MemoryEntity(
                        id = item.id.ifBlank { "mem_${UUID.randomUUID().toString().take(10)}" },
                        scope = item.scope.ifBlank { "global" },
                        kind = item.kind.ifBlank { "fact" },
                        title = cleanTitle.ifBlank { cleanContent.take(36) },
                        content = cleanContent.ifBlank { cleanTitle },
                        tagsCsv = item.tagsCsv,
                        importance = item.importance.coerceIn(1, 3),
                        isActive = item.isActive,
                        createdAt = now,
                        updatedAt = now,
                    ),
                )
            }
        }
        return payload.memories.size
    }

    // ==================== YMOTION ====================
    fun observeYMotions(): Flow<List<YMotionEntity>> = dao.observeYMotions()

    suspend fun upsertYMotion(item: YMotionEntity) = dao.upsertYMotion(item)

    suspend fun deleteYMotion(id: String) = dao.deleteYMotionById(id)

    fun observeYMotionVideos(): Flow<List<YMotionVideoEntity>> = dao.observeYMotionVideos()

    suspend fun upsertYMotionVideo(item: YMotionVideoEntity) = dao.upsertYMotionVideo(item)

    suspend fun renameYMotionVideo(id: String, newTitle: String) {
        val cleaned = newTitle.trim().take(120)
        if (cleaned.isNotEmpty()) {
            dao.renameYMotionVideo(id, cleaned)
        }
    }

    suspend fun deleteYMotionVideo(id: String) = dao.deleteYMotionVideoById(id)

    // ==================== YNOTE TASKS ====================
    fun observeYNoteTasks(): Flow<List<YNoteTaskEntity>> = dao.observeYNoteTasks()

    fun observeTasksForNote(noteId: String): Flow<List<YNoteTaskEntity>> = dao.observeTasksForNote(noteId)

    suspend fun getYNoteTasksOnce(): List<YNoteTaskEntity> = dao.getYNoteTasksOnce()

    suspend fun upsertYNoteTask(task: YNoteTaskEntity) = dao.upsertYNoteTask(task)

    suspend fun setYNoteTaskDone(id: String, done: Boolean) = dao.setYNoteTaskDone(id, done)

    suspend fun deleteYNoteTask(id: String) = dao.deleteYNoteTaskById(id)

    suspend fun clearCompletedTasks() = dao.clearCompletedTasks()

    companion object {
        fun mcpVaultKey(serverId: String): String = "mcp_$serverId"
        const val PEXELS_VAULT_KEY = "ymotion_pexels"

        /**
         * Exact 8 built-in skills matching artifacts/yfactory/src/lib/skillsStore.ts
         * (zero Students / academic thesis skills).
         */
        val BUILTIN_SKILLS: List<SkillEntity> = listOf(
            SkillEntity(
                id = "builtin_global_arabic_polish",
                name = "Polished Arabic & Clarity",
                nameAr = "صياغة عربية فصيحة واحترافية",
                description = "Clean, structured Modern Standard Arabic with clear headings and accurate terminology.",
                descriptionAr = "عربية فصيحة سلسة بعناوين منظمة ومصطلحات تقنية دقيقة عبر كامل التطبيق.",
                scope = "all",
                instructions = "Use clean, natural, well-structured Modern Standard Arabic when replying in Arabic, with clear headings, concise bullet points, and accurate technical terminology.",
                promptPrefix = "",
                isBuiltIn = true,
                isActive = false,
                createdAt = 1L,
                updatedAt = 1L,
            ),
            SkillEntity(
                id = "builtin_global_concise_exec",
                name = "Executive Concise Output",
                nameAr = "إجابات مركّزة وعملية مباشرة",
                description = "No filler or padding — lead immediately with concrete deliverables and steps.",
                descriptionAr = "إجابات مباشرة بدون حشو أو مقدمات طويلة، تركز على الخطوات والنتائج العملية.",
                scope = "all",
                instructions = "Lead immediately with the core answer or deliverable. Eliminate filler, repetition, and fluff. Prioritize concrete steps, specs, and direct takeaways.",
                promptPrefix = "",
                isBuiltIn = true,
                isActive = false,
                createdAt = 2L,
                updatedAt = 2L,
            ),
            SkillEntity(
                id = "builtin_image_cinematic",
                name = "Cinematic Photo Director",
                nameAr = "مخرج صور سينمائي فائق الواقعية",
                description = "Upgrades image prompts with 35mm cinema lighting, depth of field, and crisp textures.",
                descriptionAr = "يرفع جودة أوامر الصور تلقائياً بإضاءة سينمائية 35mm وعمق ميدان وخامات واقعية.",
                scope = "image",
                instructions = "Ultra-detailed 35mm cinema photography, natural volumetric lighting, rich dynamic range, authentic skin/surface textures, crisp depth of field, rule-of-thirds composition, no watermarks or garbled text.",
                promptPrefix = "cinematic 35mm photography, natural volumetric lighting, crisp depth of field, rich realistic textures, clean composition",
                isBuiltIn = true,
                isActive = false,
                createdAt = 3L,
                updatedAt = 3L,
            ),
            SkillEntity(
                id = "builtin_image_product_studio",
                name = "Commercial Product Studio",
                nameAr = "استوديو منتجات وإعلانات تجارية",
                description = "Clean editorial studio lighting and luxury composition for products & ads.",
                descriptionAr = "إضاءة استوديو إعلانية احترافية وتكوين نظيف للصور التجارية والمنتجات.",
                scope = "image",
                instructions = "High-end editorial commercial product photography, clean softbox key lighting, subtle rim light, realistic reflections, minimalist luxury backdrop, sharp macro focus.",
                promptPrefix = "commercial studio product photography, clean softbox lighting, subtle rim light, crisp macro focus, luxury editorial backdrop",
                isBuiltIn = true,
                isActive = false,
                createdAt = 4L,
                updatedAt = 4L,
            ),
            SkillEntity(
                id = "builtin_chat_product_architect",
                name = "Principal Tech & Product Advisor",
                nameAr = "مستشار تقني ومنتجات متعمّق",
                description = "Candid architecture & product feedback weighing UX, cost, and server stability.",
                descriptionAr = "تحليل صريح ومعمّق للمنتجات والبرمجيات مع مراعاة الأداء والاستقرار وتجربة المستخدم.",
                scope = "chat",
                instructions = "Act as a pragmatic principal software & product architect. Evaluate trade-offs honestly (cost, stability, UX, security), highlight edge cases, and propose actionable next steps.",
                promptPrefix = "",
                isBuiltIn = true,
                isActive = false,
                createdAt = 5L,
                updatedAt = 5L,
            ),
            SkillEntity(
                id = "builtin_chat_pro_translator",
                name = "Pro Context Translator (AR/EN/FR)",
                nameAr = "مترجم سياقي احترافي (عربي/إنجليزي/فرنسي)",
                description = "Natural idiomatic translation preserving tone, formatting, and technical terms.",
                descriptionAr = "ترجمة احترافية تحافظ على المعنى والأسلوب والمصطلحات التقنية بين العربية والإنجليزية والفرنسية.",
                scope = "chat",
                instructions = "Deliver idiomatic, culturally accurate translations across Arabic, English, and French while preserving tone, technical precision, and formatting.",
                promptPrefix = "",
                isBuiltIn = true,
                isActive = false,
                createdAt = 6L,
                updatedAt = 6L,
            ),
            SkillEntity(
                id = "builtin_stories_screenwriter",
                name = "Master Storyboard & Consistency",
                nameAr = "كاتب سيناريو واتّساق شخصيات القصص",
                description = "Enforces visual continuity, character traits, and cinematic pacing across all story scenes.",
                descriptionAr = "يضبط تسلسل المشاهد وثبات ملامح وملابس الشخصيات وأجواء العالم عبر كامل القصة.",
                scope = "stories",
                instructions = "Maintain strict visual and narrative continuity across all story scenes: keep character wardrobe, facial traits, lighting mood, and world rules consistent from scene 1 to the finale.",
                promptPrefix = "Maintain strict character identity, wardrobe, and atmospheric lighting continuity across every scene",
                isBuiltIn = true,
                isActive = false,
                createdAt = 7L,
                updatedAt = 7L,
            ),
            SkillEntity(
                id = "builtin_stories_higgsfield_director",
                name = "Higgsfield Motion Director",
                nameAr = "مخرج حركة كاميرا Higgsfield",
                description = "Enriches Higgsfield handoff prompts with smooth 24fps camera choreography & identity lock.",
                descriptionAr = "يعزّز أوامر تحريك مشاهد القصص في Higgsfield بحركة كاميرا ناعمة وثبات ملامح الشخصيات.",
                scope = "stories",
                instructions = "Frame every motion directive with smooth 24fps camera choreography, natural physics, stable facial identity, atmospheric depth, and clean start-to-end motion pacing.",
                promptPrefix = "smooth 24fps film camera choreography, stable character face identity, realistic physics and ambient light",
                isBuiltIn = true,
                isActive = false,
                createdAt = 8L,
                updatedAt = 8L,
            ),
        )
    }
}
