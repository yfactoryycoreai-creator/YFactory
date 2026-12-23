package app.yfactory.nativeapp.data.local

import android.content.Context
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.buildJsonArray
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.intOrNull
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.longOrNull
import kotlinx.serialization.json.put
import java.io.File

data class LocalStorageStats(
    val conversations: Int = 0,
    val messages: Int = 0,
    val images: Int = 0,
    val stories: Int = 0,
    val notes: Int = 0,
    val yapps: Int = 0,
    val ymotion: Int = 0,
    val projects: Int = 0,
    val skills: Int = 0,
    val mcpServers: Int = 0,
    val memories: Int = 0,
    val cacheBytes: Long = 0L,
    val dbBytes: Long = 0L,
)

/**
 * Computes live local storage metrics, clears app cache safely, and exports/imports
 * non-secret JSON backups (raw API keys are strictly excluded by default).
 */
object SettingsBackupManager {

    private val json = Json {
        ignoreUnknownKeys = true
        prettyPrint = true
    }

    suspend fun computeStats(context: Context, db: YFactoryDatabase): LocalStorageStats =
        withContext(Dispatchers.IO) {
            val sdb = db.openHelper.readableDatabase
            fun count(table: String): Int = runCatching {
                sdb.query("SELECT COUNT(*) FROM $table").use { c ->
                    if (c.moveToFirst()) c.getInt(0) else 0
                }
            }.getOrDefault(0)

            val dbFile = context.getDatabasePath("yfactory_native.db")
            val cacheBytes = dirSize(context.cacheDir)
            LocalStorageStats(
                conversations = count("conversations"),
                messages = count("messages"),
                images = count("generated_images"),
                stories = count("stories"),
                notes = count("notes"),
                yapps = count("mini_apps"),
                ymotion = count("ymotions"),
                projects = count("projects"),
                skills = count("skills"),
                mcpServers = count("mcp_servers"),
                memories = count("memories"),
                cacheBytes = cacheBytes,
                dbBytes = if (dbFile.exists()) dbFile.length() else 0L,
            )
        }

    suspend fun clearCache(context: Context): Long = withContext(Dispatchers.IO) {
        val before = dirSize(context.cacheDir)
        context.cacheDir.listFiles()?.forEach { runCatching { it.deleteRecursively() } }
        val after = dirSize(context.cacheDir)
        (before - after).coerceAtLeast(0L)
    }

    private fun dirSize(dir: File?): Long {
        if (dir == null || !dir.exists()) return 0L
        if (dir.isFile) return dir.length()
        return dir.listFiles()?.sumOf { dirSize(it) } ?: 0L
    }

    fun formatBytes(bytes: Long): String = when {
        bytes >= 1024L * 1024L * 1024L -> "%.2f Go".format(bytes / (1024.0 * 1024.0 * 1024.0))
        bytes >= 1024L * 1024L -> "%.1f Mo".format(bytes / (1024.0 * 1024.0))
        bytes >= 1024L -> "${bytes / 1024L} Ko"
        else -> "$bytes o"
    }

    suspend fun exportBackupJson(
        db: YFactoryDatabase,
        settings: AppSettings,
    ): String = withContext(Dispatchers.IO) {
        val sdb = db.openHelper.readableDatabase
        fun dumpTable(table: String): JsonArray = buildJsonArray {
            runCatching {
                sdb.query("SELECT * FROM $table").use { c ->
                    while (c.moveToNext()) {
                        add(
                            buildJsonObject {
                                for (i in 0 until c.columnCount) {
                                    val name = c.getColumnName(i)
                                    when (c.getType(i)) {
                                        android.database.Cursor.FIELD_TYPE_INTEGER -> put(name, c.getLong(i))
                                        android.database.Cursor.FIELD_TYPE_FLOAT -> put(name, c.getDouble(i))
                                        android.database.Cursor.FIELD_TYPE_STRING -> put(name, c.getString(i))
                                        android.database.Cursor.FIELD_TYPE_NULL -> put(name, null as String?)
                                        else -> Unit
                                    }
                                }
                            },
                        )
                    }
                }
            }
        }

        val root = buildJsonObject {
            put("format", "yfactory-native-backup")
            put("version", 1)
            put("includesApiKeys", false)
            put("exportedAt", System.currentTimeMillis())
            put(
                "settings",
                buildJsonObject {
                    put("languageCode", settings.languageCode)
                    put("chatFontSizeSp", settings.chatFontSizeSp)
                    put("defaultStartScreen", settings.defaultStartScreen)
                    put("themeMode", settings.themeMode)
                    put("systemPrompt", settings.systemPrompt)
                    put("autoNavigate", settings.autoNavigate)
                    put("hapticsEnabled", settings.hapticsEnabled)
                    put("temperature", settings.temperature)
                    put("maxTokens", settings.maxTokens)
                    put("ttsVoiceEnabled", settings.ttsVoiceEnabled)
                    put("autoMemoryEnabled", settings.autoMemoryEnabled)
                    put("userDisplayName", settings.userDisplayName)
                    put("ysearchEnabledSources", buildJsonArray { settings.ysearchEnabledSources.forEach { add(kotlinx.serialization.json.JsonPrimitive(it)) } })
                },
            )
            put("conversations", dumpTable("conversations"))
            put("messages", dumpTable("messages"))
            put("projects", dumpTable("projects"))
            put("notes", dumpTable("notes"))
            put("ynote_tasks", dumpTable("ynote_tasks"))
            put("stories", dumpTable("stories"))
            put("mini_apps", dumpTable("mini_apps"))
            put("ymotions", dumpTable("ymotions"))
            put("skills", dumpTable("skills"))
            put("mcp_servers", dumpTable("mcp_servers"))
            put("memories", dumpTable("memories"))
        }
        json.encodeToString(JsonObject.serializer(), root)
    }

    suspend fun importBackupJson(
        rawJson: String,
        db: YFactoryDatabase,
        preferencesManager: PreferencesManager,
    ): Result<Int> = withContext(Dispatchers.IO) {
        runCatching {
            val root = json.parseToJsonElement(rawJson).jsonObject
            require(root["format"]?.jsonPrimitive?.contentOrNull == "yfactory-native-backup") {
                "Format de sauvegarde non reconnu."
            }
            val sdb = db.openHelper.writableDatabase
            val tables = listOf(
                "conversations", "messages", "projects", "notes", "ynote_tasks",
                "stories", "mini_apps", "ymotions", "skills", "mcp_servers", "memories",
            )
            var restored = 0
            sdb.beginTransaction()
            try {
                for (table in tables) {
                    val arr = root[table]?.let { runCatching { it.jsonArray }.getOrNull() } ?: continue
                    for (elem in arr) {
                        val obj = runCatching { elem.jsonObject }.getOrNull() ?: continue
                        val cv = android.content.ContentValues()
                        obj.forEach { (k, v) ->
                            val prim = runCatching { v.jsonPrimitive }.getOrNull()
                            when {
                                prim == null || prim.contentOrNull == null -> cv.putNull(k)
                                prim.isString -> cv.put(k, prim.content)
                                prim.longOrNull != null -> cv.put(k, prim.longOrNull)
                                prim.content == "true" || prim.content == "false" -> cv.put(k, if (prim.content == "true") 1 else 0)
                                else -> prim.content.toDoubleOrNull()?.let { cv.put(k, it) } ?: cv.put(k, prim.content)
                            }
                        }
                        if (cv.size() > 0) {
                            runCatching {
                                sdb.insert(table, android.database.sqlite.SQLiteDatabase.CONFLICT_REPLACE, cv)
                                restored++
                            }
                        }
                    }
                }
                sdb.setTransactionSuccessful()
            } finally {
                sdb.endTransaction()
            }

            root["settings"]?.let { runCatching { it.jsonObject }.getOrNull() }?.let { s ->
                s["languageCode"]?.jsonPrimitive?.contentOrNull?.let { preferencesManager.setLanguageCode(it) }
                s["chatFontSizeSp"]?.jsonPrimitive?.contentOrNull?.toFloatOrNull()?.let { preferencesManager.setChatFontSizeSp(it) }
                s["defaultStartScreen"]?.jsonPrimitive?.contentOrNull?.let { preferencesManager.setDefaultStartScreen(it) }
                s["themeMode"]?.jsonPrimitive?.contentOrNull?.let { preferencesManager.setThemeMode(it) }
                s["systemPrompt"]?.jsonPrimitive?.contentOrNull?.let { preferencesManager.setSystemPrompt(it) }
                s["maxTokens"]?.jsonPrimitive?.intOrNull?.let { preferencesManager.setMaxTokens(it) }
                s["userDisplayName"]?.jsonPrimitive?.contentOrNull?.let { preferencesManager.setUserDisplayName(it) }
            }
            restored
        }
    }
}
