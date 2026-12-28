package app.yfactory.nativeapp.data.local

import androidx.room.Entity
import androidx.room.PrimaryKey

@Entity(tableName = "projects")
data class ProjectEntity(
    @PrimaryKey val id: String,
    val name: String,
    val description: String = "",
    val instructions: String = "",
    val colorHex: String = "#D4AF37",
    val createdAt: Long = System.currentTimeMillis(),
    val updatedAt: Long = System.currentTimeMillis(),
)

/**
 * Remote MCP server configuration stored in Room.
 * Auth tokens are NEVER stored here — they live encrypted in VaultManager (AndroidKeyStore)
 * under key "mcp_<id>".
 */
@Entity(tableName = "mcp_servers")
data class McpServerEntity(
    @PrimaryKey val id: String,
    val presetId: String? = null,
    val category: String = "custom",
    val name: String,
    val url: String,
    val transportMode: String = "streamable-http", // "streamable-http" | "sse" | "auto"
    val customHeadersJson: String = "{}",
    val roleDescription: String = "",
    val requiresApproval: Boolean = false,
    val toolsJson: String = "[]",
    val enabledToolsJson: String = "[]",
    val isConnected: Boolean = false,
    val lastStatus: String = "",
    val isEnabled: Boolean = true,
    val createdAt: Long = System.currentTimeMillis(),
    val updatedAt: Long = System.currentTimeMillis(),
)

@Entity(tableName = "skills")
data class SkillEntity(
    @PrimaryKey val id: String,
    val name: String,
    val nameAr: String = "",
    val description: String = "",
    val descriptionAr: String = "",
    val scope: String = "all", // "all" | "image" | "chat" | "stories"
    val instructions: String,
    val promptPrefix: String = "",
    val isBuiltIn: Boolean = false,
    val isActive: Boolean = false,
    val createdAt: Long = System.currentTimeMillis(),
    val updatedAt: Long = System.currentTimeMillis(),
)

@Entity(tableName = "memories")
data class MemoryEntity(
    @PrimaryKey val id: String,
    val scope: String = "global", // "global" | "chat" | "story" | "style"
    val kind: String = "fact", // "fact" | "preference" | "project" | "note"
    val title: String,
    val content: String,
    val tagsCsv: String = "",
    val importance: Int = 2, // 1..3
    val isActive: Boolean = true,
    val createdAt: Long = System.currentTimeMillis(),
    val updatedAt: Long = System.currentTimeMillis(),
)

@Entity(tableName = "memory_checkpoints")
data class MemoryCheckpointEntity(
    @PrimaryKey val id: String,
    val name: String,
    val summary: String = "",
    val snapshotJson: String,
    val createdAt: Long = System.currentTimeMillis(),
)

@Entity(tableName = "ymotions")
data class YMotionEntity(
    @PrimaryKey val id: String,
    val title: String,
    val topic: String,
    val track: String = "documentary", // "documentary" | "explainer" | "storyboard"
    val aspectRatio: String = "9:16", // "9:16" | "16:9" | "1:1"
    val language: String = "fr", // "fr" | "ar" | "en"
    val stage: String = "draft", // "draft" | "ready"
    val scenesJson: String = "[]",
    val htmlExplainer: String = "",
    val engine: String = "animejs",
    val audioPresetId: String = "modern_tech_ad",
    val timelineStepsJson: String? = null,
    val createdAt: Long = System.currentTimeMillis(),
    val updatedAt: Long = System.currentTimeMillis(),
)

/**
 * Durable metadata for every exported, imported, or project item in YMotion's `My Videos` library.
 * Underlying video files live permanently in `context.filesDir/ymotion_videos/` (NEVER cacheDir).
 */
@Entity(tableName = "ymotion_videos")
data class YMotionVideoEntity(
    @PrimaryKey val id: String,
    val kind: String = "exported", // "exported" | "project" | "imported"
    val title: String,
    val projectId: String? = null,
    val filePath: String? = null,
    val thumbnailPath: String? = null,
    val durationSec: Int = 15,
    val aspectRatio: String = "16:9", // "9:16" | "16:9" | "1:1"
    val engine: String = "animejs",
    val mimeType: String = "video/mp4",
    val sizeBytes: Long = 0L,
    val createdAt: Long = System.currentTimeMillis(),
    val updatedAt: Long = System.currentTimeMillis(),
)

@Entity(tableName = "ynote_tasks")
data class YNoteTaskEntity(
    @PrimaryKey val id: String,
    val noteId: String? = null,
    val text: String,
    val isDone: Boolean = false,
    val createdAt: Long = System.currentTimeMillis(),
    val updatedAt: Long = System.currentTimeMillis(),
)
