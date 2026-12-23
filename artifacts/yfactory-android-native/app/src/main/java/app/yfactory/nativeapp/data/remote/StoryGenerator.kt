package app.yfactory.nativeapp.data.remote

import app.yfactory.nativeapp.data.local.AppSettings
import app.yfactory.nativeapp.data.model.BookChapterData
import app.yfactory.nativeapp.data.model.DEFAULT_NEGATIVE_PROMPT
import app.yfactory.nativeapp.data.model.StoryChapter
import app.yfactory.nativeapp.data.model.StoryGenre
import app.yfactory.nativeapp.data.model.StoryLanguage
import app.yfactory.nativeapp.data.model.withMotionSuffix
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json

@Serializable
private data class GeneratedChapterDto(
    val title: String = "",
    val text: String = "",
    val imagePrompt: String = "",
    val negativePrompt: String = "",
    val motionPrompt: String = "",
)

@Serializable
private data class GeneratedStoryDto(
    val title: String = "",
    val coverPrompt: String = "",
    val chapters: List<GeneratedChapterDto> = emptyList(),
)

@Serializable
private data class ComposedBookChapterDto(
    val title: String = "",
    val subtitle: String = "",
    val quote: String = "",
    val body: String = "",
)

@Serializable
private data class ComposedBookDto(
    val title: String = "",
    val subtitle: String = "",
    val prefaceTitle: String = "",
    val prefaceText: String = "",
    val backCoverTitle: String = "",
    val backCoverSynopsis: String = "",
    val authorBio: String = "",
    val chapters: List<ComposedBookChapterDto> = emptyList(),
)

data class GeneratedStoryResult(
    val title: String,
    val coverPrompt: String,
    val chapters: List<StoryChapter>,
)

data class ComposedBookResult(
    val title: String,
    val subtitle: String,
    val prefaceTitle: String,
    val prefaceText: String,
    val backCoverTitle: String,
    val backCoverSynopsis: String,
    val authorBio: String,
    val chapters: List<BookChapterData>,
)

class StoryGenerator(private val providerRouter: AiProviderRouter) {
    private val json = Json { ignoreUnknownKeys = true; isLenient = true }

    companion object {
        const val MIN_SCENES = 5
        const val MAX_SCENES = 100
        const val SCENE_BATCH_SIZE = 12

        fun computeBatchRanges(totalScenes: Int, batchSize: Int = SCENE_BATCH_SIZE): List<IntRange> {
            val safeTotal = totalScenes.coerceIn(MIN_SCENES, MAX_SCENES)
            val safeBatch = batchSize.coerceIn(1, 20)
            val ranges = mutableListOf<IntRange>()
            var start = 1
            while (start <= safeTotal) {
                val end = minOf(start + safeBatch - 1, safeTotal)
                ranges += start..end
                start = end + 1
            }
            return ranges
        }
    }

    /**
     * Generates a complete illustrated story with 5 to 100 scenes using resilient batched calls
     * so models never truncate JSON output. Supports live progress callbacks and cancellation.
     */
    suspend fun generateStory(
        topic: String,
        genre: StoryGenre,
        language: StoryLanguage,
        sceneCount: Int,
        settings: AppSettings,
        visualStyleLabel: String = "Illustration",
        onProgress: (completed: Int, total: Int, status: String) -> Unit = { _, _, _ -> },
        isCancelled: () -> Boolean = { false },
    ): Result<GeneratedStoryResult> {
        val target = providerRouter.resolveBestChatTarget(settings)
            ?: return Result.failure(
                IllegalStateException("Configurez d'abord une clé API texte dans le Centre des fournisseurs."),
            )

        val total = sceneCount.coerceIn(MIN_SCENES, MAX_SCENES)
        val batches = computeBatchRanges(total, SCENE_BATCH_SIZE)
        val langInstruction = when (language) {
            StoryLanguage.AR -> "Arabic (العربية) with rich, fluent, natural literary prose"
            StoryLanguage.FR -> "French (français) with rich, evocative prose"
            StoryLanguage.EN -> "English with vivid, engaging prose"
        }

        val allScenes = mutableListOf<StoryChapter>()
        var storyTitle = topic.trim().take(72).ifBlank { "Nouvelle histoire" }
        var coverPrompt = "Illustrated book cover art for $topic, $visualStyleLabel style, single scene, no text, no watermark"

        for ((batchIdx, range) in batches.withIndex()) {
            if (isCancelled()) {
                return if (allScenes.isNotEmpty()) {
                    Result.success(GeneratedStoryResult(storyTitle, coverPrompt, allScenes))
                } else {
                    Result.failure(IllegalStateException("Génération annulée."))
                }
            }
            onProgress(
                allScenes.size,
                total,
                "Écriture des scènes ${range.first}–${range.last} sur $total (lot ${batchIdx + 1}/${batches.size})…",
            )

            val batchCount = range.last - range.first + 1
            val continuationContext = if (allScenes.isNotEmpty()) {
                val tail = allScenes.takeLast(3).joinToString("\n") {
                    "- Scene ${it.index} (${it.title}): ${it.text.take(180)}"
                }
                "\nContinue seamlessly from the previous scenes of \"$storyTitle\":\n$tail\nKeep characters, visual traits, and tone 100% consistent."
            } else {
                ""
            }

            val systemPrompt = """
                You are an acclaimed author, storyboard director, and cinematic prompt engineer.
                Respond ONLY with valid JSON (no markdown fences, no extra commentary) using this exact schema:
                {
                  "title": "Compelling story title in the requested language",
                  "coverPrompt": "Detailed English illustration prompt for the cover (single scene, no text, no watermark)",
                  "chapters": [
                    {
                      "title": "Concise scene title in requested language",
                      "text": "Vivid narration (1 to 3 paragraphs) in requested language",
                      "imagePrompt": "Detailed English visual prompt describing character, pose, environment, lighting, composition in $visualStyleLabel style (single cohesive scene, no text)",
                      "negativePrompt": "Comma-separated things to avoid (e.g. text, watermark, blurry, distorted face, extra limbs, collage)",
                      "motionPrompt": "Short cinematic camera & subject motion prompt in English suitable for video animation"
                    }
                  ]
                }
            """.trimIndent()

            val userPrompt = """
                Story concept: "$topic"
                Genre: ${genre.label}
                Visual style: $visualStyleLabel
                Language for title, scene titles, and narration text: $langInstruction
                Total target story length: $total scenes.
                Generate EXACTLY $batchCount scenes for this batch (scenes ${range.first} through ${range.last}).$continuationContext
                Return ONLY the JSON object.
            """.trimIndent()

            val raw = providerRouter.completeJson(
                provider = target.first,
                modelId = target.second,
                settings = settings,
                systemPrompt = systemPrompt,
                userPrompt = userPrompt,
                temperature = 0.72,
                maxTokens = 4096,
                timeoutMs = 90_000L,
            )

            if (raw.isNullOrBlank()) {
                return if (allScenes.isNotEmpty()) {
                    Result.success(GeneratedStoryResult(storyTitle, coverPrompt, allScenes))
                } else {
                    Result.failure(
                        IllegalStateException("Le modèle ${target.first.shortName} n'a pas répondu. Réessayez."),
                    )
                }
            }

            val parsed = parseBatchOutput(raw, topic, batchCount, startIndex = range.first)
            if (batchIdx == 0) {
                storyTitle = parsed.title.ifBlank { storyTitle }
                coverPrompt = parsed.coverPrompt.ifBlank { coverPrompt }
            }
            parsed.chapters.forEachIndexed { offset, ch ->
                val seq = allScenes.size + 1
                allScenes += ch.copy(
                    index = seq,
                    sceneOrder = seq,
                    negativePrompt = ch.negativePrompt.ifBlank { DEFAULT_NEGATIVE_PROMPT },
                    motionPrompt = withMotionSuffix(
                        ch.motionPrompt.ifBlank { "Slow cinematic camera push-in on the scene." },
                    ),
                )
            }
            onProgress(allScenes.size, total, "${allScenes.size}/$total scènes écrites…")
        }

        return Result.success(
            GeneratedStoryResult(
                title = storyTitle,
                coverPrompt = coverPrompt,
                chapters = allScenes.take(total),
            ),
        )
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
            ?: return Result.failure(IllegalStateException("Configurez une clé API texte dans le Centre des fournisseurs."))

        val langName = when (language) {
            StoryLanguage.AR -> "Arabic"
            StoryLanguage.FR -> "French"
            StoryLanguage.EN -> "English"
        }
        val raw = providerRouter.completeJson(
            provider = target.first,
            modelId = target.second,
            settings = settings,
            systemPrompt = "You are a skilled author and storyboard director. Return ONLY valid JSON: {\"title\":\"...\",\"text\":\"...\",\"imagePrompt\":\"...\",\"negativePrompt\":\"...\",\"motionPrompt\":\"...\"}",
            userPrompt = "Rewrite scene $chapterIndex (\"$currentTitle\") of the ${genre.label} story \"$storyTitle\" in $langName (1 to 3 vivid paragraphs). Include English imagePrompt, negativePrompt, and cinematic motionPrompt.",
            temperature = 0.8,
            maxTokens = 1400,
            timeoutMs = 50_000L,
        ) ?: return Result.failure(IllegalStateException("Impossible de régénérer cette scène."))

        val cleaned = extractJsonBlock(raw)
        val parsed = runCatching { json.decodeFromString<GeneratedChapterDto>(cleaned) }.getOrNull()
        return if (parsed != null && parsed.text.isNotBlank()) {
            Result.success(
                StoryChapter(
                    index = chapterIndex,
                    sceneOrder = chapterIndex,
                    title = parsed.title.ifBlank { currentTitle },
                    text = parsed.text.trim(),
                    imagePrompt = parsed.imagePrompt.trim(),
                    negativePrompt = parsed.negativePrompt.trim().ifBlank { DEFAULT_NEGATIVE_PROMPT },
                    motionPrompt = withMotionSuffix(parsed.motionPrompt.ifBlank { "Slow cinematic dolly-in on the scene." }),
                ),
            )
        } else {
            Result.success(
                StoryChapter(
                    index = chapterIndex,
                    sceneOrder = chapterIndex,
                    title = currentTitle,
                    text = raw.trim(),
                    imagePrompt = "Book illustration for $storyTitle, scene $chapterIndex: $currentTitle",
                    negativePrompt = DEFAULT_NEGATIVE_PROMPT,
                    motionPrompt = withMotionSuffix("Slow cinematic pan across the scene."),
                ),
            )
        }
    }

    /**
     * Composes a complete editorial book (preface, enriched chapters with quotes/subtitles,
     * back-cover synopsis, and author bio) for the native PDF Book Publisher.
     */
    suspend fun composeFullBookWithAi(
        bookTitle: String,
        authorName: String,
        language: StoryLanguage,
        toneLabel: String,
        sourceChapters: List<StoryChapter>,
        settings: AppSettings,
        extraInstructions: String = "",
    ): Result<ComposedBookResult> {
        val target = providerRouter.resolveBestChatTarget(settings)
            ?: return Result.failure(IllegalStateException("Configurez une clé API texte dans le Centre des fournisseurs."))

        val langName = when (language) {
            StoryLanguage.AR -> "Arabic (العربية — elegant literary prose)"
            StoryLanguage.FR -> "French (français — refined editorial prose)"
            StoryLanguage.EN -> "English (rich literary editorial prose)"
        }
        val sceneDigest = sourceChapters.take(24).joinToString("\n") { ch ->
            "Scene ${ch.index} | Title: ${ch.title} | Text: ${ch.text.take(280)}"
        }

        val systemPrompt = """
            You are a senior book editor and novelist.
            Compose a cohesive, publish-ready illustrated book in JSON format ONLY (no markdown fences):
            {
              "title": "Polished book title",
              "subtitle": "Compelling editorial subtitle",
              "prefaceTitle": "Preface / Introduction heading",
              "prefaceText": "Warm, engaging 2-paragraph preface for readers",
              "backCoverTitle": "Back-cover heading",
              "backCoverSynopsis": "Gripping 1-2 paragraph back-cover blurb",
              "authorBio": "Short tasteful 2-sentence author biography",
              "chapters": [
                {
                  "title": "Chapter title",
                  "subtitle": "Optional poetic chapter lead-in",
                  "quote": "Memorable single-line pull quote from this chapter",
                  "body": "Enriched literary prose (2 to 4 paragraphs) faithfully preserving events"
                }
              ]
            }
        """.trimIndent()

        val userPrompt = """
            Book working title: "$bookTitle"
            Author: "${authorName.ifBlank { "Auteur" }}"
            Language for ALL text fields: $langName
            Editorial tone: $toneLabel
            ${if (extraInstructions.isNotBlank()) "Author instructions: $extraInstructions" else ""}
            Source scenes to transform into polished book chapters (preserve plot & character consistency):
            $sceneDigest
            Output ONLY the JSON object.
        """.trimIndent()

        val raw = providerRouter.completeJson(
            provider = target.first,
            modelId = target.second,
            settings = settings,
            systemPrompt = systemPrompt,
            userPrompt = userPrompt,
            temperature = 0.72,
            maxTokens = 4096,
            timeoutMs = 90_000L,
        ) ?: return Result.failure(IllegalStateException("Le modèle n'a pas répondu. Réessayez."))

        val cleaned = extractJsonBlock(raw)
        val parsed = runCatching { json.decodeFromString<ComposedBookDto>(cleaned) }.getOrNull()
            ?: return Result.failure(IllegalStateException("La composition éditoriale n'a pas pu être interprétée. Réessayez."))

        val chapters = if (parsed.chapters.isNotEmpty()) {
            parsed.chapters.mapIndexed { idx, ch ->
                val srcImg = sourceChapters.getOrNull(idx)?.imagePath
                BookChapterData(
                    index = idx + 1,
                    title = ch.title.trim().ifBlank { sourceChapters.getOrNull(idx)?.title ?: "Chapitre ${idx + 1}" },
                    subtitle = ch.subtitle.trim(),
                    quote = ch.quote.trim(),
                    body = ch.body.trim().ifBlank { sourceChapters.getOrNull(idx)?.text.orEmpty() },
                    imagePath = srcImg,
                    layout = if (idx == 0) "chapter_opener" else if (idx % 3 == 2) "quote_callout" else "image_top_text_bottom",
                )
            }
        } else {
            sourceChapters.mapIndexed { idx, ch ->
                BookChapterData(
                    index = idx + 1,
                    title = ch.title,
                    body = ch.text,
                    imagePath = ch.imagePath,
                )
            }
        }

        return Result.success(
            ComposedBookResult(
                title = parsed.title.trim().ifBlank { bookTitle },
                subtitle = parsed.subtitle.trim(),
                prefaceTitle = parsed.prefaceTitle.trim().ifBlank {
                    when (language) {
                        StoryLanguage.AR -> "مقدمة الكتاب"
                        StoryLanguage.FR -> "Préface"
                        StoryLanguage.EN -> "Preface"
                    }
                },
                prefaceText = parsed.prefaceText.trim(),
                backCoverTitle = parsed.backCoverTitle.trim().ifBlank {
                    when (language) {
                        StoryLanguage.AR -> "عن هذا الكتاب"
                        StoryLanguage.FR -> "À propos du livre"
                        StoryLanguage.EN -> "About This Book"
                    }
                },
                backCoverSynopsis = parsed.backCoverSynopsis.trim(),
                authorBio = parsed.authorBio.trim(),
                chapters = chapters,
            ),
        )
    }

    private fun parseBatchOutput(
        raw: String,
        fallbackTopic: String,
        expectedCount: Int,
        startIndex: Int,
    ): GeneratedStoryResult {
        val cleaned = extractJsonBlock(raw)
        val parsed = runCatching { json.decodeFromString<GeneratedStoryDto>(cleaned) }.getOrNull()
        if (parsed != null && parsed.chapters.isNotEmpty()) {
            return GeneratedStoryResult(
                title = parsed.title.trim().ifEmpty { fallbackTopic.take(60) },
                coverPrompt = parsed.coverPrompt.trim().ifEmpty {
                    "Illustrated book cover art for $fallbackTopic, rich editorial style, no text"
                },
                chapters = parsed.chapters.mapIndexed { idx, ch ->
                    val seq = startIndex + idx
                    StoryChapter(
                        index = seq,
                        sceneOrder = seq,
                        title = ch.title.trim().ifEmpty { "Scène $seq" },
                        text = ch.text.trim(),
                        imagePrompt = ch.imagePrompt.trim().ifEmpty { "Storybook illustration for ${ch.title}" },
                        negativePrompt = ch.negativePrompt.trim().ifEmpty { DEFAULT_NEGATIVE_PROMPT },
                        motionPrompt = withMotionSuffix(
                            ch.motionPrompt.trim().ifEmpty { "Slow cinematic camera push-in on the scene." },
                        ),
                    )
                },
            )
        }

        // Resilient fallback if model returned Markdown instead of JSON
        val sections = raw.trim().split(Regex("(?m)^##?\\s+")).map { it.trim() }.filter { it.isNotEmpty() }
        val chapters = if (sections.size >= 2) {
            sections.take(expectedCount).mapIndexed { idx, sec ->
                val seq = startIndex + idx
                val lines = sec.lines()
                val title = lines.firstOrNull().orEmpty().trim().ifEmpty { "Scène $seq" }
                val body = lines.drop(1).joinToString("\n").trim().ifEmpty { sec }
                StoryChapter(
                    index = seq,
                    sceneOrder = seq,
                    title = title,
                    text = body,
                    imagePrompt = "Illustrated scene for $title, warm storytelling art, no text",
                    negativePrompt = DEFAULT_NEGATIVE_PROMPT,
                    motionPrompt = withMotionSuffix("Gentle cinematic dolly-in on the scene."),
                )
            }
        } else {
            listOf(
                StoryChapter(
                    index = startIndex,
                    sceneOrder = startIndex,
                    title = fallbackTopic.take(48),
                    text = raw.trim(),
                    imagePrompt = "Illustrated scene for $fallbackTopic, warm editorial art, no text",
                    negativePrompt = DEFAULT_NEGATIVE_PROMPT,
                    motionPrompt = withMotionSuffix("Slow cinematic pan over the illustration."),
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
