package app.yfactory.nativeapp.data.local

import kotlinx.coroutines.flow.Flow

class StudioRepository(private val dao: StudioDao) {
    // Images
    fun observeImages(): Flow<List<GeneratedImageEntity>> = dao.observeImages()

    suspend fun insertImage(image: GeneratedImageEntity) = dao.insertImage(image)

    suspend fun deleteImage(image: GeneratedImageEntity) {
        dao.deleteImageById(image.id)
        LocalImageStorage.deleteFileSafely(image.filePath)
    }

    // Stories
    fun observeStories(): Flow<List<StoryEntity>> = dao.observeStories()

    suspend fun getStoryById(id: String): StoryEntity? = dao.getStoryById(id)

    suspend fun upsertStory(story: StoryEntity) = dao.upsertStory(story)

    suspend fun deleteStory(story: StoryEntity, chapterImagePaths: List<String>) {
        dao.deleteStoryById(story.id)
        LocalImageStorage.deleteFileSafely(story.coverImagePath)
        chapterImagePaths.forEach { LocalImageStorage.deleteFileSafely(it) }
    }

    // Published Books
    fun observePublishedBooks(): Flow<List<PublishedBookEntity>> = dao.observePublishedBooks()

    suspend fun getPublishedBookById(id: String): PublishedBookEntity? = dao.getPublishedBookById(id)

    suspend fun upsertPublishedBook(book: PublishedBookEntity) = dao.upsertPublishedBook(book)

    suspend fun deletePublishedBook(id: String) = dao.deletePublishedBookById(id)

    // Notes
    fun observeNotes(): Flow<List<NoteEntity>> = dao.observeNotes()

    suspend fun upsertNote(note: NoteEntity) = dao.upsertNote(note)

    suspend fun deleteNote(id: String) = dao.deleteNoteById(id)

    // Mini Apps
    fun observeMiniApps(): Flow<List<MiniAppEntity>> = dao.observeMiniApps()

    suspend fun upsertMiniApp(app: MiniAppEntity) = dao.upsertMiniApp(app)

    suspend fun deleteMiniApp(id: String) = dao.deleteMiniAppById(id)
}
