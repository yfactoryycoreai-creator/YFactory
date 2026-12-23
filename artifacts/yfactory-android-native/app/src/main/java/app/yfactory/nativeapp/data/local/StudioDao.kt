package app.yfactory.nativeapp.data.local

import androidx.room.Dao
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.Query
import androidx.room.Update
import kotlinx.coroutines.flow.Flow

@Dao
interface StudioDao {
    // Generated Images
    @Query("SELECT * FROM generated_images ORDER BY createdAt DESC")
    fun observeImages(): Flow<List<GeneratedImageEntity>>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertImage(image: GeneratedImageEntity)

    @Query("DELETE FROM generated_images WHERE id = :id")
    suspend fun deleteImageById(id: String)

    // Stories
    @Query("SELECT * FROM stories ORDER BY updatedAt DESC")
    fun observeStories(): Flow<List<StoryEntity>>

    @Query("SELECT * FROM stories WHERE id = :id LIMIT 1")
    suspend fun getStoryById(id: String): StoryEntity?

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertStory(story: StoryEntity)

    @Update
    suspend fun updateStory(story: StoryEntity)

    @Query("DELETE FROM stories WHERE id = :id")
    suspend fun deleteStoryById(id: String)

    // Published Books (Editorial PDF Book Publisher)
    @Query("SELECT * FROM published_books ORDER BY updatedAt DESC")
    fun observePublishedBooks(): Flow<List<PublishedBookEntity>>

    @Query("SELECT * FROM published_books WHERE id = :id LIMIT 1")
    suspend fun getPublishedBookById(id: String): PublishedBookEntity?

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertPublishedBook(book: PublishedBookEntity)

    @Query("DELETE FROM published_books WHERE id = :id")
    suspend fun deletePublishedBookById(id: String)

    // Notes (pinned first, then recently updated)
    @Query("SELECT * FROM notes ORDER BY isPinned DESC, updatedAt DESC")
    fun observeNotes(): Flow<List<NoteEntity>>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertNote(note: NoteEntity)

    @Query("DELETE FROM notes WHERE id = :id")
    suspend fun deleteNoteById(id: String)

    // Mini Apps & HTML Ads / Motion Artifacts (pinned first, then recently updated)
    @Query("SELECT * FROM mini_apps ORDER BY isPinned DESC, updatedAt DESC")
    fun observeMiniApps(): Flow<List<MiniAppEntity>>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertMiniApp(app: MiniAppEntity)

    @Query("DELETE FROM mini_apps WHERE id = :id")
    suspend fun deleteMiniAppById(id: String)
}
