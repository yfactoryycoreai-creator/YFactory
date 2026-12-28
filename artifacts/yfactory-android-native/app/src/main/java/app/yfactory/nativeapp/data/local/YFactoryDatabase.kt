package app.yfactory.nativeapp.data.local

import android.content.Context
import androidx.room.Database
import androidx.room.Room
import androidx.room.RoomDatabase
import androidx.room.migration.Migration
import androidx.sqlite.db.SupportSQLiteDatabase

@Database(
    entities = [
        ConversationEntity::class,
        MessageEntity::class,
        GeneratedImageEntity::class,
        StoryEntity::class,
        NoteEntity::class,
        MiniAppEntity::class,
        ProjectEntity::class,
        McpServerEntity::class,
        SkillEntity::class,
        MemoryEntity::class,
        MemoryCheckpointEntity::class,
        YMotionEntity::class,
        YMotionVideoEntity::class,
        YNoteTaskEntity::class,
        ProviderKeyEntity::class,
        CustomEndpointEntity::class,
        PingHistoryEntity::class,
        PublishedBookEntity::class,
    ],
    version = 8,
    exportSchema = true,
)
abstract class YFactoryDatabase : RoomDatabase() {
    abstract fun chatDao(): ChatDao
    abstract fun studioDao(): StudioDao
    abstract fun batch4Dao(): Batch4Dao
    abstract fun providerDao(): ProviderDao

    companion object {
        @Volatile
        private var instance: YFactoryDatabase? = null

        val MIGRATION_1_2: Migration = object : Migration(1, 2) {
            override fun migrate(db: SupportSQLiteDatabase) {
                db.execSQL("ALTER TABLE messages ADD COLUMN sourcesJson TEXT")
                db.execSQL("ALTER TABLE messages ADD COLUMN followUpsJson TEXT")
                db.execSQL("ALTER TABLE messages ADD COLUMN searchMode TEXT")
                db.execSQL("ALTER TABLE messages ADD COLUMN activitySummaryJson TEXT")
            }
        }

        val MIGRATION_2_3: Migration = object : Migration(2, 3) {
            override fun migrate(db: SupportSQLiteDatabase) {
                db.execSQL(
                    """
                    CREATE TABLE IF NOT EXISTS `generated_images` (
                        `id` TEXT NOT NULL,
                        `prompt` TEXT NOT NULL,
                        `enhancedPrompt` TEXT,
                        `filePath` TEXT NOT NULL,
                        `providerId` TEXT NOT NULL,
                        `modelId` TEXT NOT NULL,
                        `aspectRatio` TEXT NOT NULL,
                        `stylePreset` TEXT NOT NULL,
                        `width` INTEGER NOT NULL,
                        `height` INTEGER NOT NULL,
                        `createdAt` INTEGER NOT NULL,
                        PRIMARY KEY(`id`)
                    )
                    """.trimIndent(),
                )
                db.execSQL(
                    """
                    CREATE TABLE IF NOT EXISTS `stories` (
                        `id` TEXT NOT NULL,
                        `title` TEXT NOT NULL,
                        `topic` TEXT NOT NULL,
                        `genre` TEXT NOT NULL,
                        `language` TEXT NOT NULL,
                        `chaptersJson` TEXT NOT NULL,
                        `coverImagePath` TEXT,
                        `createdAt` INTEGER NOT NULL,
                        `updatedAt` INTEGER NOT NULL,
                        PRIMARY KEY(`id`)
                    )
                    """.trimIndent(),
                )
                db.execSQL(
                    """
                    CREATE TABLE IF NOT EXISTS `notes` (
                        `id` TEXT NOT NULL,
                        `title` TEXT NOT NULL,
                        `content` TEXT NOT NULL,
                        `tagsCsv` TEXT NOT NULL,
                        `colorHex` TEXT NOT NULL,
                        `isPinned` INTEGER NOT NULL,
                        `createdAt` INTEGER NOT NULL,
                        `updatedAt` INTEGER NOT NULL,
                        PRIMARY KEY(`id`)
                    )
                    """.trimIndent(),
                )
                db.execSQL(
                    """
                    CREATE TABLE IF NOT EXISTS `mini_apps` (
                        `id` TEXT NOT NULL,
                        `title` TEXT NOT NULL,
                        `description` TEXT NOT NULL,
                        `mode` TEXT NOT NULL,
                        `htmlCode` TEXT NOT NULL,
                        `prompt` TEXT NOT NULL,
                        `isPinned` INTEGER NOT NULL,
                        `createdAt` INTEGER NOT NULL,
                        `updatedAt` INTEGER NOT NULL,
                        PRIMARY KEY(`id`)
                    )
                    """.trimIndent(),
                )
            }
        }

        val MIGRATION_3_4: Migration = object : Migration(3, 4) {
            override fun migrate(db: SupportSQLiteDatabase) {
                db.execSQL("ALTER TABLE conversations ADD COLUMN projectId TEXT")
                db.execSQL("ALTER TABLE messages ADD COLUMN attachmentsJson TEXT")

                db.execSQL(
                    """
                    CREATE TABLE IF NOT EXISTS `projects` (
                        `id` TEXT NOT NULL,
                        `name` TEXT NOT NULL,
                        `description` TEXT NOT NULL,
                        `instructions` TEXT NOT NULL,
                        `colorHex` TEXT NOT NULL,
                        `createdAt` INTEGER NOT NULL,
                        `updatedAt` INTEGER NOT NULL,
                        PRIMARY KEY(`id`)
                    )
                    """.trimIndent(),
                )
                db.execSQL(
                    """
                    CREATE TABLE IF NOT EXISTS `mcp_servers` (
                        `id` TEXT NOT NULL,
                        `presetId` TEXT,
                        `category` TEXT NOT NULL,
                        `name` TEXT NOT NULL,
                        `url` TEXT NOT NULL,
                        `transportMode` TEXT NOT NULL,
                        `customHeadersJson` TEXT NOT NULL,
                        `roleDescription` TEXT NOT NULL,
                        `requiresApproval` INTEGER NOT NULL,
                        `toolsJson` TEXT NOT NULL,
                        `enabledToolsJson` TEXT NOT NULL,
                        `isConnected` INTEGER NOT NULL,
                        `lastStatus` TEXT NOT NULL,
                        `isEnabled` INTEGER NOT NULL,
                        `createdAt` INTEGER NOT NULL,
                        `updatedAt` INTEGER NOT NULL,
                        PRIMARY KEY(`id`)
                    )
                    """.trimIndent(),
                )
                db.execSQL(
                    """
                    CREATE TABLE IF NOT EXISTS `skills` (
                        `id` TEXT NOT NULL,
                        `name` TEXT NOT NULL,
                        `nameAr` TEXT NOT NULL,
                        `description` TEXT NOT NULL,
                        `descriptionAr` TEXT NOT NULL,
                        `scope` TEXT NOT NULL,
                        `instructions` TEXT NOT NULL,
                        `promptPrefix` TEXT NOT NULL,
                        `isBuiltIn` INTEGER NOT NULL,
                        `isActive` INTEGER NOT NULL,
                        `createdAt` INTEGER NOT NULL,
                        `updatedAt` INTEGER NOT NULL,
                        PRIMARY KEY(`id`)
                    )
                    """.trimIndent(),
                )
                db.execSQL(
                    """
                    CREATE TABLE IF NOT EXISTS `memories` (
                        `id` TEXT NOT NULL,
                        `scope` TEXT NOT NULL,
                        `kind` TEXT NOT NULL,
                        `title` TEXT NOT NULL,
                        `content` TEXT NOT NULL,
                        `tagsCsv` TEXT NOT NULL,
                        `importance` INTEGER NOT NULL,
                        `isActive` INTEGER NOT NULL,
                        `createdAt` INTEGER NOT NULL,
                        `updatedAt` INTEGER NOT NULL,
                        PRIMARY KEY(`id`)
                    )
                    """.trimIndent(),
                )
                db.execSQL(
                    """
                    CREATE TABLE IF NOT EXISTS `memory_checkpoints` (
                        `id` TEXT NOT NULL,
                        `name` TEXT NOT NULL,
                        `summary` TEXT NOT NULL,
                        `snapshotJson` TEXT NOT NULL,
                        `createdAt` INTEGER NOT NULL,
                        PRIMARY KEY(`id`)
                    )
                    """.trimIndent(),
                )
                db.execSQL(
                    """
                    CREATE TABLE IF NOT EXISTS `ymotions` (
                        `id` TEXT NOT NULL,
                        `title` TEXT NOT NULL,
                        `topic` TEXT NOT NULL,
                        `track` TEXT NOT NULL,
                        `aspectRatio` TEXT NOT NULL,
                        `language` TEXT NOT NULL,
                        `stage` TEXT NOT NULL,
                        `scenesJson` TEXT NOT NULL,
                        `htmlExplainer` TEXT NOT NULL,
                        `createdAt` INTEGER NOT NULL,
                        `updatedAt` INTEGER NOT NULL,
                        PRIMARY KEY(`id`)
                    )
                    """.trimIndent(),
                )
                db.execSQL(
                    """
                    CREATE TABLE IF NOT EXISTS `ynote_tasks` (
                        `id` TEXT NOT NULL,
                        `noteId` TEXT,
                        `text` TEXT NOT NULL,
                        `isDone` INTEGER NOT NULL,
                        `createdAt` INTEGER NOT NULL,
                        `updatedAt` INTEGER NOT NULL,
                        PRIMARY KEY(`id`)
                    )
                    """.trimIndent(),
                )
            }
        }

        val MIGRATION_4_5: Migration = object : Migration(4, 5) {
            override fun migrate(db: SupportSQLiteDatabase) {
                db.execSQL(
                    """
                    CREATE TABLE IF NOT EXISTS `provider_keys` (
                        `id` TEXT NOT NULL,
                        `providerId` TEXT NOT NULL,
                        `label` TEXT NOT NULL,
                        `vaultAlias` TEXT NOT NULL,
                        `orderIndex` INTEGER NOT NULL,
                        `isEnabled` INTEGER NOT NULL,
                        `isEnabledInChat` INTEGER NOT NULL,
                        `createdAt` INTEGER NOT NULL,
                        `lastTestedAt` INTEGER,
                        `lastLatencyMs` INTEGER,
                        `lastStatusOk` INTEGER,
                        `lastError` TEXT,
                        PRIMARY KEY(`id`)
                    )
                    """.trimIndent(),
                )
                db.execSQL(
                    """
                    CREATE TABLE IF NOT EXISTS `custom_endpoints` (
                        `id` TEXT NOT NULL,
                        `name` TEXT NOT NULL,
                        `baseUrl` TEXT NOT NULL,
                        `protocol` TEXT NOT NULL,
                        `modelIdsJson` TEXT NOT NULL,
                        `defaultModelId` TEXT,
                        `headerNamesJson` TEXT NOT NULL,
                        `isEnabled` INTEGER NOT NULL,
                        `createdAt` INTEGER NOT NULL,
                        `updatedAt` INTEGER NOT NULL,
                        PRIMARY KEY(`id`)
                    )
                    """.trimIndent(),
                )
                db.execSQL(
                    """
                    CREATE TABLE IF NOT EXISTS `ping_history` (
                        `id` TEXT NOT NULL,
                        `providerId` TEXT NOT NULL,
                        `providerName` TEXT NOT NULL,
                        `endpoint` TEXT NOT NULL,
                        `latencyMs` INTEGER NOT NULL,
                        `statusCode` INTEGER NOT NULL,
                        `success` INTEGER NOT NULL,
                        `message` TEXT NOT NULL,
                        `testedAt` INTEGER NOT NULL,
                        PRIMARY KEY(`id`)
                    )
                    """.trimIndent(),
                )
            }
        }

        val MIGRATION_5_6: Migration = object : Migration(5, 6) {
            override fun migrate(db: SupportSQLiteDatabase) {
                db.execSQL("ALTER TABLE `generated_images` ADD COLUMN `mode` TEXT NOT NULL DEFAULT 'create'")
                db.execSQL("ALTER TABLE `generated_images` ADD COLUMN `sourceImagePath` TEXT")
                db.execSQL("ALTER TABLE `stories` ADD COLUMN `targetSceneCount` INTEGER NOT NULL DEFAULT 5")
                db.execSQL("ALTER TABLE `stories` ADD COLUMN `visualStyle` TEXT NOT NULL DEFAULT 'illustration'")
                db.execSQL(
                    """
                    CREATE TABLE IF NOT EXISTS `published_books` (
                        `id` TEXT NOT NULL,
                        `sourceStoryId` TEXT,
                        `title` TEXT NOT NULL,
                        `subtitle` TEXT NOT NULL,
                        `authorName` TEXT NOT NULL,
                        `language` TEXT NOT NULL,
                        `templateId` TEXT NOT NULL,
                        `pageSize` TEXT NOT NULL,
                        `fontFamily` TEXT NOT NULL,
                        `coverImagePath` TEXT,
                        `prefaceTitle` TEXT NOT NULL,
                        `prefaceText` TEXT NOT NULL,
                        `backCoverTitle` TEXT NOT NULL,
                        `backCoverSynopsis` TEXT NOT NULL,
                        `authorBio` TEXT NOT NULL,
                        `editionIsbn` TEXT NOT NULL,
                        `publisherName` TEXT NOT NULL,
                        `copyrightYear` INTEGER NOT NULL,
                        `copyrightNotice` TEXT NOT NULL,
                        `licenseType` TEXT NOT NULL,
                        `chaptersJson` TEXT NOT NULL,
                        `accountSyncStatus` TEXT NOT NULL,
                        `lastExportedAt` INTEGER,
                        `createdAt` INTEGER NOT NULL,
                        `updatedAt` INTEGER NOT NULL,
                        PRIMARY KEY(`id`)
                    )
                    """.trimIndent(),
                )
            }
        }

        val MIGRATION_6_7: Migration = object : Migration(6, 7) {
            override fun migrate(db: SupportSQLiteDatabase) {
                db.execSQL("ALTER TABLE `messages` ADD COLUMN `timelineStepsJson` TEXT")
            }
        }

        val MIGRATION_7_8: Migration = object : Migration(7, 8) {
            override fun migrate(db: SupportSQLiteDatabase) {
                db.execSQL("ALTER TABLE `ymotions` ADD COLUMN `engine` TEXT NOT NULL DEFAULT 'animejs'")
                db.execSQL("ALTER TABLE `ymotions` ADD COLUMN `audioPresetId` TEXT NOT NULL DEFAULT 'modern_tech_ad'")
                db.execSQL("ALTER TABLE `ymotions` ADD COLUMN `timelineStepsJson` TEXT")
                db.execSQL(
                    """
                    CREATE TABLE IF NOT EXISTS `ymotion_videos` (
                        `id` TEXT NOT NULL,
                        `kind` TEXT NOT NULL,
                        `title` TEXT NOT NULL,
                        `projectId` TEXT,
                        `filePath` TEXT,
                        `thumbnailPath` TEXT,
                        `durationSec` INTEGER NOT NULL,
                        `aspectRatio` TEXT NOT NULL,
                        `engine` TEXT NOT NULL,
                        `mimeType` TEXT NOT NULL,
                        `sizeBytes` INTEGER NOT NULL,
                        `createdAt` INTEGER NOT NULL,
                        `updatedAt` INTEGER NOT NULL,
                        PRIMARY KEY(`id`)
                    )
                    """.trimIndent(),
                )
            }
        }

        fun getInstance(context: Context): YFactoryDatabase {
            return instance ?: synchronized(this) {
                instance ?: Room.databaseBuilder(
                    context.applicationContext,
                    YFactoryDatabase::class.java,
                    "yfactory_native.db",
                )
                    .addMigrations(
                        MIGRATION_1_2,
                        MIGRATION_2_3,
                        MIGRATION_3_4,
                        MIGRATION_4_5,
                        MIGRATION_5_6,
                        MIGRATION_6_7,
                        MIGRATION_7_8,
                    )
                    .fallbackToDestructiveMigration()
                    .fallbackToDestructiveMigrationOnDowngrade()
                    .build()
                    .also { instance = it }
            }
        }
    }
}
