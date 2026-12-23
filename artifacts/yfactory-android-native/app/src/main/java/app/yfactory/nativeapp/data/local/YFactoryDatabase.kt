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
    ],
    version = 2,
    exportSchema = true,
)
abstract class YFactoryDatabase : RoomDatabase() {
    abstract fun chatDao(): ChatDao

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

        fun getInstance(context: Context): YFactoryDatabase {
            return instance ?: synchronized(this) {
                instance ?: Room.databaseBuilder(
                    context.applicationContext,
                    YFactoryDatabase::class.java,
                    "yfactory_native.db",
                )
                    .addMigrations(MIGRATION_1_2)
                    .fallbackToDestructiveMigration()
                    .fallbackToDestructiveMigrationOnDowngrade()
                    .build()
                    .also { instance = it }
            }
        }
    }
}
