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
