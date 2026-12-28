package app.yfactory.nativeapp.data.local

import androidx.room.Dao
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.Query
import kotlinx.coroutines.flow.Flow

@Dao
interface Batch4Dao {
    // Projects
    @Query("SELECT * FROM projects ORDER BY updatedAt DESC")
    fun observeProjects(): Flow<List<ProjectEntity>>

    @Query("SELECT * FROM projects ORDER BY updatedAt DESC")
    suspend fun getProjectsOnce(): List<ProjectEntity>

    @Query("SELECT * FROM projects WHERE id = :id LIMIT 1")
    suspend fun getProjectById(id: String): ProjectEntity?

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertProject(project: ProjectEntity)

    @Query("DELETE FROM projects WHERE id = :id")
    suspend fun deleteProjectById(id: String)

    // MCP Servers
    @Query("SELECT * FROM mcp_servers ORDER BY updatedAt DESC")
    fun observeMcpServers(): Flow<List<McpServerEntity>>

    @Query("SELECT * FROM mcp_servers ORDER BY updatedAt DESC")
    suspend fun getMcpServersOnce(): List<McpServerEntity>

    @Query("SELECT * FROM mcp_servers WHERE id = :id LIMIT 1")
    suspend fun getMcpServerById(id: String): McpServerEntity?

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertMcpServer(server: McpServerEntity)

    @Query("DELETE FROM mcp_servers WHERE id = :id")
    suspend fun deleteMcpServerById(id: String)

    // Skills
    @Query("SELECT * FROM skills ORDER BY isBuiltIn ASC, updatedAt DESC")
    fun observeSkills(): Flow<List<SkillEntity>>

    @Query("SELECT * FROM skills ORDER BY isBuiltIn ASC, updatedAt DESC")
    suspend fun getSkillsOnce(): List<SkillEntity>

    @Query("SELECT * FROM skills WHERE id = :id LIMIT 1")
    suspend fun getSkillById(id: String): SkillEntity?

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertSkill(skill: SkillEntity)

    @Insert(onConflict = OnConflictStrategy.IGNORE)
    suspend fun insertSkillsIgnore(skills: List<SkillEntity>)

    @Query("UPDATE skills SET isActive = :active, updatedAt = :updatedAt WHERE id = :id")
    suspend fun setSkillActive(id: String, active: Boolean, updatedAt: Long = System.currentTimeMillis())

    @Query("DELETE FROM skills WHERE id = :id AND isBuiltIn = 0")
    suspend fun deleteCustomSkillById(id: String)

    // Memories
    @Query("SELECT * FROM memories ORDER BY isActive DESC, importance DESC, updatedAt DESC")
    fun observeMemories(): Flow<List<MemoryEntity>>

    @Query("SELECT * FROM memories ORDER BY isActive DESC, importance DESC, updatedAt DESC")
    suspend fun getMemoriesOnce(): List<MemoryEntity>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertMemory(memory: MemoryEntity)

    @Query("UPDATE memories SET isActive = :active, updatedAt = :updatedAt WHERE id = :id")
    suspend fun setMemoryActive(id: String, active: Boolean, updatedAt: Long = System.currentTimeMillis())

    @Query("DELETE FROM memories WHERE id = :id")
    suspend fun deleteMemoryById(id: String)

    @Query("DELETE FROM memories")
    suspend fun clearAllMemories()

    // Memory Checkpoints
    @Query("SELECT * FROM memory_checkpoints ORDER BY createdAt DESC")
    fun observeCheckpoints(): Flow<List<MemoryCheckpointEntity>>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertCheckpoint(checkpoint: MemoryCheckpointEntity)

    @Query("DELETE FROM memory_checkpoints WHERE id = :id")
    suspend fun deleteCheckpointById(id: String)

    // YMotions
    @Query("SELECT * FROM ymotions ORDER BY updatedAt DESC")
    fun observeYMotions(): Flow<List<YMotionEntity>>

    @Query("SELECT * FROM ymotions WHERE id = :id LIMIT 1")
    suspend fun getYMotionById(id: String): YMotionEntity?

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertYMotion(item: YMotionEntity)

    @Query("DELETE FROM ymotions WHERE id = :id")
    suspend fun deleteYMotionById(id: String)

    // YMotion Persistent My Videos Library
    @Query("SELECT * FROM ymotion_videos ORDER BY updatedAt DESC")
    fun observeYMotionVideos(): Flow<List<YMotionVideoEntity>>

    @Query("SELECT * FROM ymotion_videos WHERE id = :id LIMIT 1")
    suspend fun getYMotionVideoById(id: String): YMotionVideoEntity?

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertYMotionVideo(item: YMotionVideoEntity)

    @Query("UPDATE ymotion_videos SET title = :title, updatedAt = :updatedAt WHERE id = :id")
    suspend fun renameYMotionVideo(id: String, title: String, updatedAt: Long = System.currentTimeMillis())

    @Query("DELETE FROM ymotion_videos WHERE id = :id")
    suspend fun deleteYMotionVideoById(id: String)

    // YNote Tasks
    @Query("SELECT * FROM ynote_tasks ORDER BY isDone ASC, updatedAt DESC")
    fun observeYNoteTasks(): Flow<List<YNoteTaskEntity>>

    @Query("SELECT * FROM ynote_tasks WHERE noteId = :noteId ORDER BY isDone ASC, createdAt ASC")
    fun observeTasksForNote(noteId: String): Flow<List<YNoteTaskEntity>>

    @Query("SELECT * FROM ynote_tasks ORDER BY isDone ASC, updatedAt DESC")
    suspend fun getYNoteTasksOnce(): List<YNoteTaskEntity>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertYNoteTask(task: YNoteTaskEntity)

    @Query("UPDATE ynote_tasks SET isDone = :done, updatedAt = :updatedAt WHERE id = :id")
    suspend fun setYNoteTaskDone(id: String, done: Boolean, updatedAt: Long = System.currentTimeMillis())

    @Query("DELETE FROM ynote_tasks WHERE id = :id")
    suspend fun deleteYNoteTaskById(id: String)

    @Query("DELETE FROM ynote_tasks WHERE isDone = 1")
    suspend fun clearCompletedTasks()
}
