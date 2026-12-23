package app.yfactory.nativeapp.data.remote

import app.yfactory.nativeapp.data.local.AppSettings
import app.yfactory.nativeapp.data.model.StoryChapter
import app.yfactory.nativeapp.data.model.StoryGenre
import app.yfactory.nativeapp.data.model.StoryLanguage
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json

@Serializable
private data class GeneratedChapterDto(
    val title: String = "",
    val text: String = "",
    val imagePrompt: String = "",
    val motionPrompt: String = "",
)

@Serializable
private data class GeneratedStoryDto(
    val title: String = "",
    val coverPrompt: String = "",
    val chapters: List<GeneratedChapterDto> = emptyList(),
)

data class GeneratedStoryResult(
    val title: String,
    val coverPrompt: String,
    val chapters: List<StoryChapter>,
)

class StoryGenerator(private val providerRouter: AiProviderRouter) {
    private val json = Json { ignoreUnknownKeys = true; isLenient = true }

    suspend fun generateStory(
        topic: String,
        genre: StoryGenre,
        language: StoryLanguage,
        chapterCount: Int,
        settings: AppSettings,
    ): Result<GeneratedStoryResult> {
        val target = providerRouter.resolveBestChatTarget(settings)
            ?: return Result.failure(
                IllegalStateException("Configurez d'abord une clé API texte dans Provider Center."),
            )

        val langInstruction = when (language) {
            StoryLanguage.AR -> "Arabic (العربية) with rich, fluent, natural literary prose"
            StoryLanguage.FR -> "French (français) with rich, evocative prose"
            StoryLanguage.EN -> "English with vivid, engaging prose"
        }

        val systemPrompt = """
            You are an acclaimed author and book art director.
            Respond ONLY with valid JSON (no markdown fences, no extra commentary) using this exact schema:
            {
              "title": "Compelling book title in the requested language",
              "coverPrompt": "Detailed English illustration prompt for the book cover (single scene, no text)",
              "chapters": [
                {
                  "title": "Chapter title in requested language",
                  "text": "2 to 4 well-written paragraphs in requested language",
                  "imagePrompt": "Detailed English illustration prompt for this chapter scene (single scene, no text)",
                  "motionPrompt": "Short cinematic camera motion prompt in English for animating this scene"
                }
              ]
            }
        """.trimIndent()

        val userPrompt = """
            Write an illustrated book about: "$topic"
            Genre: ${genre.label}
            Language for title, chapter titles, and story text: $langInstruction
            Number of chapters: $chapterCount
            Keep character appearances consistent across all imagePrompt entries.
            Return ONLY the JSON object.
        """.trimIndent()

        val raw = providerRouter.completeJson(
            provider = target.first,
            modelId = target.second,
            settings = settings,
            systemPrompt = systemPrompt,
            userPrompt = userPrompt,
            temperature = 0.75,
            maxTokens = 3200,
            timeoutMs = 75_000L,
        ) ?: return Result.failure(
            IllegalStateException("Le modèle ${target.first.shortName} n'a pas répondu. Réessayez."),
        )

        return Result.success(parseStoryOutput(raw, topic, chapterCount))
    }

    suspend fun regenerateChapter(
        storyTitle: String,
        genre: StoryGenre,
        language: StoryLanguage,
        chapterIndex: Int,
        currentTitle: String,
        settings: AppSettings,
    ): Result<StoryChapter> {
        val target = providerRouter.resolveBestChatTarget(settings)
            ?: return Result.failure(IllegalStateException("Configurez une clé API texte dans Provider Center."))

        val langName = when (language) {
            StoryLanguage.AR -> "Arabic"
            StoryLanguage.FR -> "French"
            StoryLanguage.EN -> "English"
        }
        val raw = providerRouter.completeJson(
            provider = target.first,
            modelId = target.second,
            settings = settings,
            systemPrompt = "You are a skilled author. Return ONLY valid JSON: {\"title\":\"...\",\"text\":\"...\",\"imagePrompt\":\"...\",\"motionPrompt\":\"...\"}",
            userPrompt = "Rewrite chapter $chapterIndex (\"$currentTitle\") of the $genre book \"$storyTitle\" in $langName (2 to 4 vivid paragraphs). Include English imagePrompt and motionPrompt.",
            temperature = 0.8,
            maxTokens = 1200,
            timeoutMs = 45_000L,
        ) ?: return Result.failure(IllegalStateException("Impossible de régénérer ce chapitre."))

        val cleaned = extractJsonBlock(raw)
        val parsed = runCatching { json.decodeFromString<GeneratedChapterDto>(cleaned) }.getOrNull()
        return if (parsed != null && parsed.text.isNotBlank()) {
            Result.success(
                StoryChapter(
                    index = chapterIndex,
                    title = parsed.title.ifBlank { currentTitle },
                    text = parsed.text.trim(),
                    imagePrompt = parsed.imagePrompt.trim(),
                    motionPrompt = parsed.motionPrompt.trim(),
                ),
            )
        } else {
            Result.success(
                StoryChapter(
                    index = chapterIndex,
                    title = currentTitle,
                    text = raw.trim(),
                    imagePrompt = "Book illustration for $storyTitle, chapter $chapterIndex: $currentTitle",
                ),
            )
        }
    }

    private fun parseStoryOutput(raw: String, fallbackTopic: String, expectedCount: Int): GeneratedStoryResult {
        val cleaned = extractJsonBlock(raw)
        val parsed = runCatching { json.decodeFromString<GeneratedStoryDto>(cleaned) }.getOrNull()
        if (parsed != null && parsed.chapters.isNotEmpty()) {
            return GeneratedStoryResult(
                title = parsed.title.trim().ifEmpty { fallbackTopic.take(60) },
                coverPrompt = parsed.coverPrompt.trim().ifEmpty { "Illustrated book cover art for $fallbackTopic, rich editorial style, no text" },
                chapters = parsed.chapters.mapIndexed { idx, ch ->
                    StoryChapter(
                        index = idx + 1,
                        title = ch.title.trim().ifEmpty { "Chapitre ${idx + 1}" },
                        text = ch.text.trim(),
                        imagePrompt = ch.imagePrompt.trim().ifEmpty { "Storybook illustration for ${ch.title}" },
                        motionPrompt = ch.motionPrompt.trim().ifEmpty { "Slow cinematic camera push-in on the scene." },
                    )
                },
            )
        }

        // Resilient fallback if model returned Markdown instead of JSON
        val sections = raw.trim().split(Regex("(?m)^##?\\s+")).map { it.trim() }.filter { it.isNotEmpty() }
        val chapters = if (sections.size >= 2) {
            sections.take(expectedCount).mapIndexed { idx, sec ->
                val lines = sec.lines()
                val title = lines.firstOrNull().orEmpty().trim().ifEmpty { "Chapitre ${idx + 1}" }
                val body = lines.drop(1).joinToString("\n").trim().ifEmpty { sec }
                StoryChapter(
                    index = idx + 1,
                    title = title,
                    text = body,
                    imagePrompt = "Illustrated book scene for $title, warm storytelling art, no text",
                    motionPrompt = "Gentle cinematic dolly-in on the scene.",
                )
            }
        } else {
            listOf(
                StoryChapter(
                    index = 1,
                    title = fallbackTopic.take(48),
                    text = raw.trim(),
                    imagePrompt = "Illustrated book scene for $fallbackTopic, warm editorial art, no text",
                    motionPrompt = "Slow cinematic pan over the illustration.",
                ),
            )
        }
        return GeneratedStoryResult(
            title = fallbackTopic.take(60),
            coverPrompt = "Illustrated book cover for $fallbackTopic, warm editorial style, no text",
            chapters = chapters,
        )
    }

    private fun extractJsonBlock(raw: String): String {
        val trimmed = raw.trim()
        val fenceMatch = Regex("```(?:json)?\\s*([\\s\\S]*?)```", RegexOption.IGNORE_CASE).find(trimmed)
        if (fenceMatch != null) return fenceMatch.groupValues[1].trim()
        val start = trimmed.indexOf('{')
        val end = trimmed.lastIndexOf('}')
        if (start >= 0 && end > start) return trimmed.substring(start, end + 1)
        return trimmed
    }
}
