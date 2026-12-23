package app.yfactory.nativeapp.data.local

import androidx.room.Entity
import androidx.room.PrimaryKey

@Entity(tableName = "generated_images")
data class GeneratedImageEntity(
    @PrimaryKey val id: String,
    val prompt: String,
    val enhancedPrompt: String?,
    val filePath: String,
    val providerId: String,
    val modelId: String,
    val aspectRatio: String,
    val stylePreset: String,
    val width: Int,
    val height: Int,
    val createdAt: Long,
    val mode: String = "create", // "create" | "edit"
    val sourceImagePath: String? = null,
)

@Entity(tableName = "stories")
data class StoryEntity(
    @PrimaryKey val id: String,
    val title: String,
    val topic: String,
    val genre: String,
    val language: String,
    val chaptersJson: String,
    val coverImagePath: String?,
    val createdAt: Long,
    val updatedAt: Long,
    val targetSceneCount: Int = 5,
    val visualStyle: String = "illustration",
)

@Entity(tableName = "published_books")
data class PublishedBookEntity(
    @PrimaryKey val id: String,
    val sourceStoryId: String?,
    val title: String,
    val subtitle: String,
    val authorName: String,
    val language: String,
    val templateId: String,
    val pageSize: String,
    val fontFamily: String,
    val coverImagePath: String?,
    val prefaceTitle: String,
    val prefaceText: String,
    val backCoverTitle: String,
    val backCoverSynopsis: String,
    val authorBio: String,
    val editionIsbn: String,
    val publisherName: String,
    val copyrightYear: Int,
    val copyrightNotice: String,
    val licenseType: String,
    val chaptersJson: String,
    val accountSyncStatus: String, // "local" | "synced"
    val lastExportedAt: Long?,
    val createdAt: Long,
    val updatedAt: Long,
)

@Entity(tableName = "notes")
data class NoteEntity(
    @PrimaryKey val id: String,
    val title: String,
    val content: String,
    val tagsCsv: String,
    val colorHex: String,
    val isPinned: Boolean,
    val createdAt: Long,
    val updatedAt: Long,
)

@Entity(tableName = "mini_apps")
data class MiniAppEntity(
    @PrimaryKey val id: String,
    val title: String,
    val description: String,
    val mode: String, // "app" | "ad" | "motion"
    val htmlCode: String,
    val prompt: String,
    val isPinned: Boolean,
    val createdAt: Long,
    val updatedAt: Long,
)
