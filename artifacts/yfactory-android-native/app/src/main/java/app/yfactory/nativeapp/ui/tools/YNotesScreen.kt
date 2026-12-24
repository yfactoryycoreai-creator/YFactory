package app.yfactory.nativeapp.ui.tools

import android.Manifest
import android.app.Activity
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.media.MediaRecorder
import android.os.Build
import android.provider.OpenableColumns
import android.speech.RecognizerIntent
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.AutoAwesome
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material.icons.rounded.Checklist
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.ContentCopy
import androidx.compose.material.icons.rounded.ContentPaste
import androidx.compose.material.icons.rounded.DeleteOutline
import androidx.compose.material.icons.rounded.Description
import androidx.compose.material.icons.rounded.Mic
import androidx.compose.material.icons.rounded.PictureAsPdf
import androidx.compose.material.icons.rounded.PushPin
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material.icons.rounded.Share
import androidx.compose.material.icons.rounded.Stop
import androidx.compose.material.icons.rounded.Undo
import androidx.compose.material.icons.rounded.UploadFile
import androidx.compose.material3.Checkbox
import androidx.compose.material3.CheckboxDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import androidx.core.content.ContextCompat
import androidx.core.content.FileProvider
import app.yfactory.nativeapp.data.local.AppSettings
import app.yfactory.nativeapp.data.local.Batch4Repository
import app.yfactory.nativeapp.data.local.NoteEntity
import app.yfactory.nativeapp.data.local.StudioRepository
import app.yfactory.nativeapp.data.local.YNoteTaskEntity
import app.yfactory.nativeapp.data.remote.AiProviderRouter
import app.yfactory.nativeapp.theme.GoldContainer
import app.yfactory.nativeapp.theme.GoldPrimary
import app.yfactory.nativeapp.theme.ObsidianBg
import app.yfactory.nativeapp.theme.ObsidianBorder
import app.yfactory.nativeapp.theme.ObsidianCard
import app.yfactory.nativeapp.theme.ObsidianRaised
import app.yfactory.nativeapp.theme.ObsidianSurface
import app.yfactory.nativeapp.theme.OnGold
import app.yfactory.nativeapp.theme.StatusGreen
import app.yfactory.nativeapp.theme.StatusRed
import app.yfactory.nativeapp.theme.TextPrimary
import app.yfactory.nativeapp.theme.TextSecondary
import app.yfactory.nativeapp.theme.TextTertiary
import app.yfactory.nativeapp.ui.chat.DocxExporter
import app.yfactory.nativeapp.ui.chat.MarkdownParser
import app.yfactory.nativeapp.ui.chat.ReportExporter
import app.yfactory.nativeapp.ui.chat.StreamingMarkdownText
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import java.io.File
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.UUID

private val NOTE_COLORS = listOf(
    "#D4AF37", // Gold
    "#4CC38A", // Emerald
    "#5B9BF0", // Blue
    "#E87A90", // Rose
    "#9A9AA3", // Neutral
)

private enum class YNoteInputMode(val label: String) {
    RECORD("Enregistrer"),
    IMPORT("Importer"),
    PASTE("Coller texte"),
}

private enum class YNoteLang(val code: String, val label: String) {
    AUTO("auto", "Auto"),
    AR("ar", "العربية"),
    EN("en", "English"),
    FR("fr", "Français"),
}

private enum class NoteAiAction(val label: String, val instruction: String) {
    CLEAN("Transcrire / Nettoyer", "Clean and format this voice transcript or raw note cleanly with punctuation and headings in the requested language."),
    SUMMARIZE("Résumer", "Summarize this note clearly with concise bullet points and key decisions."),
    EXTRACT_TASKS("Extraire tâches", "Extract ONLY actionable to-do tasks as a plain list, one task per line, prefixed with '- '. No intro or outro."),
    FIX("Corriger", "Fix grammar, spelling, punctuation, and clarity without changing the meaning."),
    EXPAND("Développer", "Expand this note with structured details and clear Markdown headings."),
    TRANSLATE("Traduire", "If Arabic, translate to natural French. Otherwise translate to natural Modern Standard Arabic."),
}

@Composable
fun YNotesScreen(
    settings: AppSettings,
    studioRepository: StudioRepository,
    batch4Repository: Batch4Repository,
    providerRouter: AiProviderRouter,
    onBack: () -> Unit,
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val notes by studioRepository.observeNotes().collectAsState(initial = emptyList())
    val tasks by batch4Repository.observeYNoteTasks().collectAsState(initial = emptyList())
    var searchQuery by remember { mutableStateOf("") }
    var showTasksTab by remember { mutableStateOf(false) }
    var editingNote by remember { mutableStateOf<NoteEntity?>(null) }
    var newTaskText by remember { mutableStateOf("") }

    // Direct Hybrid Studio state (active immediately on open!)
    var studioMode by remember { mutableStateOf(YNoteInputMode.RECORD) }
    var selectedLang by remember { mutableStateOf(YNoteLang.AUTO) }
    var pasteDraft by remember { mutableStateOf("") }
    var studioStatus by remember { mutableStateOf<String?>(null) }
    var studioError by remember { mutableStateOf(false) }
    var studioAiBusy by remember { mutableStateOf(false) }

    // Live audio recording directly inside main YNotes screen
    var isRecording by remember { mutableStateOf(false) }
    var recordSeconds by remember { mutableIntStateOf(0) }
    var recordedFilePath by remember { mutableStateOf<String?>(null) }
    var activeRecorder by remember { mutableStateOf<MediaRecorder?>(null) }
    var lastCreatedNote by remember { mutableStateOf<NoteEntity?>(null) }

    DisposableEffect(Unit) {
        onDispose {
            runCatching {
                activeRecorder?.stop()
                activeRecorder?.release()
            }
            activeRecorder = null
        }
    }

    LaunchedEffect(isRecording) {
        if (isRecording) {
            recordSeconds = 0
            while (isRecording) {
                delay(1000L)
                recordSeconds++
            }
        }
    }

    val activeModelBadge = remember(settings.activeProvider, settings.activeModelId) {
        val m = settings.activeModelId.ifBlank { settings.activeProvider.shortName }
        if (m.contains("gemini", ignoreCase = true)) "Gemini Audio" else m
    }

    val openTasksCount = remember(tasks) { tasks.count { !it.isDone } }
    val filtered = remember(notes, searchQuery) {
        val q = searchQuery.trim().lowercase()
        if (q.isEmpty()) notes
        else notes.filter {
            it.title.lowercase().contains(q) ||
                it.content.lowercase().contains(q) ||
                it.tagsCsv.lowercase().contains(q)
        }
    }

    fun startStudioRecording() {
        val dir = File(context.filesDir, "ynotes_audio").apply { mkdirs() }
        val file = File(dir, "rec_${System.currentTimeMillis()}.m4a")
        runCatching {
            val recorder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                MediaRecorder(context)
            } else {
                @Suppress("DEPRECATION")
                MediaRecorder()
            }
            recorder.apply {
                setAudioSource(MediaRecorder.AudioSource.MIC)
                setOutputFormat(MediaRecorder.OutputFormat.MPEG_4)
                setAudioEncoder(MediaRecorder.AudioEncoder.AAC)
                setAudioSamplingRate(16000)
                setOutputFile(file.absolutePath)
                prepare()
                start()
            }
            activeRecorder = recorder
            recordedFilePath = file.absolutePath
            isRecording = true
            studioError = false
            studioStatus = "Enregistrement en cours…"
        }.onFailure {
            studioError = true
            studioStatus = "Micro indisponible : ${it.message?.take(60)}"
        }
    }

    fun stopStudioRecording() {
        runCatching {
            activeRecorder?.stop()
            activeRecorder?.release()
        }
        activeRecorder = null
        isRecording = false
        val stamp = String.format(Locale.getDefault(), "%02d:%02d", recordSeconds / 60, recordSeconds % 60)
        val fileName = recordedFilePath?.let { File(it).name } ?: "audio.m4a"
        val dateTitle = SimpleDateFormat("dd MMM · HH:mm", Locale.getDefault()).format(Date())
        val now = System.currentTimeMillis()
        val created = NoteEntity(
            id = UUID.randomUUID().toString(),
            title = "Note vocale · $dateTitle",
            content = "[Enregistrement audio: $fileName ($stamp)]",
            tagsCsv = "audio",
            colorHex = NOTE_COLORS.first(),
            isPinned = false,
            createdAt = now,
            updatedAt = now,
        )
        lastCreatedNote = created
        scope.launch { studioRepository.upsertNote(created) }
        studioError = false
        studioStatus = "Audio enregistré ($stamp). Utilisez Dicter ou ouvrez la note pour traiter avec l'IA."
    }

    fun runQuickAiOnText(inputText: String, action: NoteAiAction, titleHint: String? = null) {
        val clean = inputText.trim()
        if (clean.isEmpty() || studioAiBusy) return
        studioAiBusy = true
        studioError = false
        studioStatus = "IA : ${action.label}…"
        val langHint = if (selectedLang == YNoteLang.AUTO) "in the same language as the input" else "in ${selectedLang.label}"
        scope.launch {
            val target = providerRouter.resolveBestChatTarget(settings)
            if (target == null) {
                studioError = true
                studioStatus = "Configurez une clé API dans Clés API."
            } else {
                val result = providerRouter.completeJson(
                    provider = target.first,
                    modelId = target.second,
                    settings = settings,
                    systemPrompt = "${action.instruction} Output $langHint.",
                    userPrompt = clean,
                    temperature = 0.35,
                    maxTokens = 1800,
                    timeoutMs = 45_000L,
                )
                if (!result.isNullOrBlank()) {
                    val now = System.currentTimeMillis()
                    if (action == NoteAiAction.EXTRACT_TASKS) {
                        val lines = result.lines()
                            .map { it.trim().removePrefix("- ").removePrefix("* ").removePrefix("• ").trim() }
                            .filter { it.length >= 3 }
                            .take(15)
                        lines.forEach { t ->
                            batch4Repository.upsertYNoteTask(
                                YNoteTaskEntity(
                                    id = "task_${UUID.randomUUID().toString().take(8)}",
                                    noteId = lastCreatedNote?.id,
                                    text = t,
                                    isDone = false,
                                    createdAt = now,
                                    updatedAt = now,
                                ),
                            )
                        }
                        showTasksTab = true
                        studioError = false
                        studioStatus = "${lines.size} tâche(s) extraite(s) dans Tâches ouvertes !"
                    } else {
                        val base = lastCreatedNote
                        val dateTitle = SimpleDateFormat("dd MMM · HH:mm", Locale.getDefault()).format(Date())
                        val saved = NoteEntity(
                            id = base?.id ?: UUID.randomUUID().toString(),
                            title = titleHint?.takeIf { it.isNotBlank() } ?: base?.title ?: "Note IA · $dateTitle",
                            content = result.trim(),
                            tagsCsv = base?.tagsCsv?.ifBlank { "ia" } ?: "ia",
                            colorHex = base?.colorHex ?: NOTE_COLORS.first(),
                            isPinned = base?.isPinned ?: false,
                            createdAt = base?.createdAt ?: now,
                            updatedAt = now,
                        )
                        studioRepository.upsertNote(saved)
                        lastCreatedNote = saved
                        pasteDraft = ""
                        studioError = false
                        studioStatus = "${action.label} enregistré dans vos notes."
                    }
                } else {
                    studioError = true
                    studioStatus = "Échec de l'action IA."
                }
            }
            studioAiBusy = false
        }
    }

    val micPermLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.RequestPermission(),
    ) { granted ->
        if (granted) startStudioRecording() else {
            studioError = true
            studioStatus = "Permission microphone requise pour enregistrer."
        }
    }

    val speechLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.StartActivityForResult(),
    ) { result ->
        if (result.resultCode == Activity.RESULT_OK) {
            val spoken = result.data?.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS)?.firstOrNull()?.trim()
            if (!spoken.isNullOrEmpty()) {
                val now = System.currentTimeMillis()
                val dateTitle = SimpleDateFormat("dd MMM · HH:mm", Locale.getDefault()).format(Date())
                val note = NoteEntity(
                    id = UUID.randomUUID().toString(),
                    title = "Dictée · $dateTitle",
                    content = spoken,
                    tagsCsv = "dictée",
                    colorHex = NOTE_COLORS.first(),
                    isPinned = false,
                    createdAt = now,
                    updatedAt = now,
                )
                lastCreatedNote = note
                pasteDraft = spoken
                scope.launch { studioRepository.upsertNote(note) }
                studioError = false
                studioStatus = "Transcription vocale enregistrée ! Lancez un résumé ou extrayez les tâches."
            }
        }
    }

    val importLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.OpenDocument(),
    ) { uri ->
        if (uri != null) {
            val cr = context.contentResolver
            val mime = cr.getType(uri).orEmpty()
            val fileName = runCatching {
                cr.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { c ->
                    if (c.moveToFirst()) c.getString(0) else null
                }
            }.getOrNull() ?: "fichier"
            val now = System.currentTimeMillis()
            val body = if (mime.startsWith("audio/")) {
                "[Audio importé: $fileName]"
            } else {
                runCatching {
                    cr.openInputStream(uri)?.use { it.readBytes().toString(Charsets.UTF_8) }.orEmpty()
                }.getOrDefault("").trim().take(24_000)
            }
            if (body.isNotBlank()) {
                val imported = NoteEntity(
                    id = UUID.randomUUID().toString(),
                    title = fileName.substringBeforeLast('.').ifBlank { "Import · $fileName" },
                    content = body,
                    tagsCsv = if (mime.startsWith("audio/")) "audio" else "import",
                    colorHex = NOTE_COLORS.first(),
                    isPinned = false,
                    createdAt = now,
                    updatedAt = now,
                )
                lastCreatedNote = imported
                scope.launch { studioRepository.upsertNote(imported) }
                editingNote = imported
            }
        }
    }

    if (editingNote != null) {
        val currentNote = editingNote!!
        var confirmDeleteActiveNote by remember(currentNote.id) { mutableStateOf(false) }
        NoteEditorScreen(
            initialNote = currentNote,
            settings = settings,
            batch4Repository = batch4Repository,
            providerRouter = providerRouter,
            onSave = { updated ->
                editingNote = updated
                lastCreatedNote = updated
                scope.launch { studioRepository.upsertNote(updated) }
            },
            onDelete = { confirmDeleteActiveNote = true },
            onBack = { editingNote = null },
        )
        if (confirmDeleteActiveNote) {
            app.yfactory.nativeapp.ui.components.YFactoryConfirmDeleteDialog(
                title = "Supprimer cette note ?",
                message = "La note « ${currentNote.title.ifBlank { "Sans titre" }} » sera définitivement supprimée.",
                onDismiss = { confirmDeleteActiveNote = false },
                onConfirm = {
                    confirmDeleteActiveNote = false
                    val id = currentNote.id
                    editingNote = null
                    if (lastCreatedNote?.id == id) lastCreatedNote = null
                    scope.launch { studioRepository.deleteNote(id) }
                },
            )
        }
        return
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(ObsidianBg),
    ) {
        // Slim Header
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .height(58.dp)
                .background(ObsidianSurface)
                .padding(horizontal = 12.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            app.yfactory.nativeapp.ui.components.RoundedBackButton(
                onClick = {
                    if (isRecording) stopStudioRecording()
                    onBack()
                },
            )
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = "YNotes",
                    style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.SemiBold),
                    color = TextPrimary,
                )
                Text(
                    text = "${notes.size} note(s) · $openTasksCount tâche(s) ouverte(s)",
                    style = MaterialTheme.typography.labelSmall,
                    color = TextTertiary,
                )
            }
            Row(
                modifier = Modifier
                    .padding(end = 6.dp)
                    .clip(RoundedCornerShape(100.dp))
                    .background(ObsidianCard)
                    .border(1.dp, ObsidianBorder, RoundedCornerShape(100.dp))
                    .clickable {
                        val now = System.currentTimeMillis()
                        editingNote = NoteEntity(
                            id = UUID.randomUUID().toString(),
                            title = "",
                            content = "",
                            tagsCsv = "",
                            colorHex = NOTE_COLORS.first(),
                            isPinned = false,
                            createdAt = now,
                            updatedAt = now,
                        )
                    }
                    .padding(horizontal = 11.dp, vertical = 6.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(4.dp),
            ) {
                Icon(Icons.Rounded.Add, null, tint = GoldPrimary, modifier = Modifier.size(15.dp))
                Text("Note", style = MaterialTheme.typography.labelSmall, color = GoldPrimary, fontWeight = FontWeight.SemiBold)
            }
        }
        HorizontalDivider(thickness = 0.5.dp, color = ObsidianBorder)

        // Scrollable Hybrid Studio + Saved Notes & Open Tasks directly below
        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(horizontal = 14.dp, vertical = 10.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            // 1. ACTIVE HYBRID STUDIO CARD (Always visible immediately on open!)
            item(key = "hybrid_studio") {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(16.dp))
                        .background(ObsidianCard)
                        .border(1.dp, ObsidianBorder, RoundedCornerShape(16.dp))
                        .padding(12.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    // Segmented mode bar: Enregistrer | Importer | Coller texte
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(11.dp))
                            .background(ObsidianSurface)
                            .border(1.dp, ObsidianBorder, RoundedCornerShape(11.dp))
                            .padding(3.dp),
                        horizontalArrangement = Arrangement.spacedBy(3.dp),
                    ) {
                        YNoteInputMode.entries.forEach { mode ->
                            val sel = studioMode == mode
                            Box(
                                modifier = Modifier
                                    .weight(1f)
                                    .clip(RoundedCornerShape(8.dp))
                                    .background(if (sel) GoldContainer else Color.Transparent)
                                    .clickable { studioMode = mode }
                                    .padding(vertical = 7.dp),
                                contentAlignment = Alignment.Center,
                            ) {
                                Text(
                                    text = mode.label,
                                    style = MaterialTheme.typography.labelSmall.copy(
                                        fontWeight = if (sel) FontWeight.SemiBold else FontWeight.Medium,
                                    ),
                                    color = if (sel) GoldPrimary else TextSecondary,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                )
                            }
                        }
                    }

                    // Compact language selector pills + active AI model indicator (FlowRow prevents "Gemini Audio" clipping)
                    @OptIn(ExperimentalLayoutApi::class)
                    FlowRow(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                        verticalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        YNoteLang.entries.forEach { lang ->
                            val sel = selectedLang == lang
                            Box(
                                modifier = Modifier
                                    .clip(RoundedCornerShape(100.dp))
                                    .background(if (sel) GoldPrimary else ObsidianSurface)
                                    .border(1.dp, if (sel) GoldPrimary else ObsidianBorder, RoundedCornerShape(100.dp))
                                    .clickable { selectedLang = lang }
                                    .padding(horizontal = 10.dp, vertical = 4.dp),
                            ) {
                                Text(
                                    text = lang.label,
                                    style = MaterialTheme.typography.labelSmall.copy(
                                        fontWeight = if (sel) FontWeight.SemiBold else FontWeight.Normal,
                                    ),
                                    color = if (sel) OnGold else TextSecondary,
                                    maxLines = 1,
                                )
                            }
                        }
                        Row(
                            modifier = Modifier
                                .clip(RoundedCornerShape(100.dp))
                                .background(GoldContainer)
                                .padding(horizontal = 9.dp, vertical = 4.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(4.dp),
                        ) {
                            Icon(Icons.Rounded.AutoAwesome, null, tint = GoldPrimary, modifier = Modifier.size(11.dp))
                            Text(
                                text = activeModelBadge,
                                style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.Medium),
                                color = GoldPrimary,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                        }
                    }

                    // Studio Mode Body
                    when (studioMode) {
                        YNoteInputMode.RECORD -> {
                            val pulse = rememberInfiniteTransition(label = "studioWave").animateFloat(
                                initialValue = 0.35f,
                                targetValue = 1f,
                                animationSpec = infiniteRepeatable(tween(600), RepeatMode.Reverse),
                                label = "studioWaveVal",
                            )
                            Column(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clip(RoundedCornerShape(14.dp))
                                    .background(ObsidianSurface)
                                    .border(1.dp, if (isRecording) StatusRed else ObsidianBorder, RoundedCornerShape(14.dp))
                                    .padding(vertical = 16.dp, horizontal = 12.dp),
                                horizontalAlignment = Alignment.CenterHorizontally,
                                verticalArrangement = Arrangement.spacedBy(10.dp),
                            ) {
                                // Centered prominent record button
                                Box(
                                    modifier = Modifier
                                        .size(64.dp)
                                        .clip(CircleShape)
                                        .background(if (isRecording) StatusRed else GoldPrimary)
                                        .clickable {
                                            if (isRecording) {
                                                stopStudioRecording()
                                            } else {
                                                val granted = ContextCompat.checkSelfPermission(context, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED
                                                if (granted) startStudioRecording() else micPermLauncher.launch(Manifest.permission.RECORD_AUDIO)
                                            }
                                        },
                                    contentAlignment = Alignment.Center,
                                ) {
                                    Icon(
                                        imageVector = if (isRecording) Icons.Rounded.Stop else Icons.Rounded.Mic,
                                        contentDescription = if (isRecording) "Arrêter" else "Enregistrer",
                                        tint = if (isRecording) Color.White else OnGold,
                                        modifier = Modifier.size(30.dp),
                                    )
                                }

                                // Live timer & waveform
                                Row(
                                    horizontalArrangement = Arrangement.spacedBy(4.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    modifier = Modifier.height(20.dp),
                                ) {
                                    listOf(8, 15, 20, 12, 18, 14, 20, 10, 16, 8).forEachIndexed { idx, h ->
                                        val m = if (isRecording) (if (idx % 2 == 0) pulse.value else 1.25f - pulse.value) else 0.35f
                                        Box(
                                            modifier = Modifier
                                                .width(3.dp)
                                                .height((h * m).dp)
                                                .clip(RoundedCornerShape(3.dp))
                                                .background(if (isRecording) StatusRed else GoldPrimary.copy(alpha = 0.5f)),
                                        )
                                    }
                                    Spacer(modifier = Modifier.width(8.dp))
                                    Text(
                                        text = String.format(Locale.getDefault(), "%02d:%02d", recordSeconds / 60, recordSeconds % 60),
                                        style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.SemiBold),
                                        color = if (isRecording) StatusRed else TextPrimary,
                                    )
                                }

                                // Quick actions row: Dicter | Ouvrir dernière note
                                Row(
                                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                ) {
                                    Row(
                                        modifier = Modifier
                                            .clip(RoundedCornerShape(100.dp))
                                            .background(ObsidianCard)
                                            .border(1.dp, ObsidianBorder, RoundedCornerShape(100.dp))
                                            .clickable {
                                                val localeTag = when (selectedLang) {
                                                    YNoteLang.AR -> "ar-TN"
                                                    YNoteLang.EN -> "en-US"
                                                    YNoteLang.FR -> "fr-FR"
                                                    YNoteLang.AUTO -> Locale.getDefault().toLanguageTag()
                                                }
                                                val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
                                                    putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                                                    putExtra(RecognizerIntent.EXTRA_LANGUAGE, localeTag)
                                                }
                                                runCatching { speechLauncher.launch(intent) }.onFailure {
                                                    studioError = true
                                                    studioStatus = "Dictée vocale indisponible."
                                                }
                                            }
                                            .padding(horizontal = 13.dp, vertical = 7.dp),
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.spacedBy(5.dp),
                                    ) {
                                        Icon(Icons.Rounded.Mic, null, tint = GoldPrimary, modifier = Modifier.size(15.dp))
                                        Text("Dicter", style = MaterialTheme.typography.labelMedium, color = TextPrimary)
                                    }
                                    lastCreatedNote?.let { ln ->
                                        Row(
                                            modifier = Modifier
                                                .clip(RoundedCornerShape(100.dp))
                                                .background(GoldContainer)
                                                .clickable { editingNote = ln }
                                                .padding(horizontal = 12.dp, vertical = 7.dp),
                                            verticalAlignment = Alignment.CenterVertically,
                                            horizontalArrangement = Arrangement.spacedBy(4.dp),
                                        ) {
                                            Icon(Icons.Rounded.Description, null, tint = GoldPrimary, modifier = Modifier.size(14.dp))
                                            Text("Ouvrir la note", style = MaterialTheme.typography.labelMedium, color = GoldPrimary)
                                        }
                                    }
                                }
                            }
                        }

                        YNoteInputMode.IMPORT -> {
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clip(RoundedCornerShape(14.dp))
                                    .background(ObsidianSurface)
                                    .border(1.dp, GoldPrimary.copy(alpha = 0.45f), RoundedCornerShape(14.dp))
                                    .clickable {
                                        importLauncher.launch(arrayOf("audio/*", "text/*", "application/json"))
                                    }
                                    .padding(16.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(12.dp),
                            ) {
                                Box(
                                    modifier = Modifier
                                        .size(44.dp)
                                        .clip(RoundedCornerShape(12.dp))
                                        .background(GoldContainer),
                                    contentAlignment = Alignment.Center,
                                ) {
                                    Icon(Icons.Rounded.UploadFile, null, tint = GoldPrimary, modifier = Modifier.size(22.dp))
                                }
                                Column(modifier = Modifier.weight(1f)) {
                                    Text("Importer audio ou texte", style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.SemiBold), color = TextPrimary)
                                    Text("Formats : .mp3, .m4a, .wav, .txt, .md", style = MaterialTheme.typography.labelSmall, color = TextSecondary)
                                }
                            }
                        }

                        YNoteInputMode.PASTE -> {
                            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                OutlinedTextField(
                                    value = pasteDraft,
                                    onValueChange = { pasteDraft = it },
                                    placeholder = { Text("Collez une transcription, un résumé ou une idée…") },
                                    modifier = Modifier.fillMaxWidth().height(110.dp),
                                    shape = RoundedCornerShape(12.dp),
                                    colors = OutlinedTextFieldDefaults.colors(
                                        focusedBorderColor = GoldPrimary,
                                        unfocusedBorderColor = ObsidianBorder,
                                        focusedContainerColor = ObsidianSurface,
                                        unfocusedContainerColor = ObsidianSurface,
                                        cursorColor = GoldPrimary,
                                    ),
                                )
                                Row(
                                    modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
                                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                                ) {
                                    Box(
                                        modifier = Modifier
                                            .clip(RoundedCornerShape(10.dp))
                                            .background(if (pasteDraft.isNotBlank()) GoldPrimary else ObsidianRaised)
                                            .clickable(enabled = pasteDraft.isNotBlank()) {
                                                val now = System.currentTimeMillis()
                                                val dateTitle = SimpleDateFormat("dd MMM · HH:mm", Locale.getDefault()).format(Date())
                                                val saved = NoteEntity(
                                                    id = UUID.randomUUID().toString(),
                                                    title = pasteDraft.trim().lineSequence().firstOrNull()?.take(36)?.ifBlank { "Note · $dateTitle" } ?: "Note · $dateTitle",
                                                    content = pasteDraft.trim(),
                                                    tagsCsv = "",
                                                    colorHex = NOTE_COLORS.first(),
                                                    isPinned = false,
                                                    createdAt = now,
                                                    updatedAt = now,
                                                )
                                                lastCreatedNote = saved
                                                pasteDraft = ""
                                                scope.launch { studioRepository.upsertNote(saved) }
                                                studioError = false
                                                studioStatus = "Note enregistrée."
                                            }
                                            .padding(horizontal = 12.dp, vertical = 7.dp),
                                    ) {
                                        Text("Enregistrer", style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.SemiBold), color = if (pasteDraft.isNotBlank()) OnGold else TextTertiary)
                                    }
                                    Box(
                                        modifier = Modifier
                                            .clip(RoundedCornerShape(10.dp))
                                            .background(ObsidianSurface)
                                            .border(1.dp, ObsidianBorder, RoundedCornerShape(10.dp))
                                            .clickable(enabled = !studioAiBusy && pasteDraft.isNotBlank()) {
                                                runQuickAiOnText(pasteDraft, NoteAiAction.SUMMARIZE)
                                            }
                                            .padding(horizontal = 10.dp, vertical = 7.dp),
                                    ) {
                                        Text("Résumer IA", style = MaterialTheme.typography.labelSmall, color = GoldPrimary)
                                    }
                                    Box(
                                        modifier = Modifier
                                            .clip(RoundedCornerShape(10.dp))
                                            .background(ObsidianSurface)
                                            .border(1.dp, ObsidianBorder, RoundedCornerShape(10.dp))
                                            .clickable(enabled = !studioAiBusy && pasteDraft.isNotBlank()) {
                                                runQuickAiOnText(pasteDraft, NoteAiAction.EXTRACT_TASKS)
                                            }
                                            .padding(horizontal = 10.dp, vertical = 7.dp),
                                    ) {
                                        Text("Extraire tâches", style = MaterialTheme.typography.labelSmall, color = TextPrimary)
                                    }
                                    Box(
                                        modifier = Modifier
                                            .clip(RoundedCornerShape(10.dp))
                                            .background(ObsidianSurface)
                                            .border(1.dp, ObsidianBorder, RoundedCornerShape(10.dp))
                                            .clickable {
                                                val cm = context.getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager
                                                val clip = cm?.primaryClip?.getItemAt(0)?.coerceToText(context)?.toString().orEmpty()
                                                if (clip.isNotBlank()) pasteDraft = if (pasteDraft.isBlank()) clip else "$pasteDraft\n$clip"
                                            }
                                            .padding(horizontal = 10.dp, vertical = 7.dp),
                                    ) {
                                        Text("Coller", style = MaterialTheme.typography.labelSmall, color = TextSecondary)
                                    }
                                }
                            }
                        }
                    }

                    // Instant AI controls when a note/transcript is ready
                    if (lastCreatedNote != null && !lastCreatedNote!!.content.startsWith("[Enregistrement audio:") && studioMode == YNoteInputMode.RECORD) {
                        Row(
                            modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
                            horizontalArrangement = Arrangement.spacedBy(6.dp),
                        ) {
                            listOf(NoteAiAction.CLEAN, NoteAiAction.SUMMARIZE, NoteAiAction.EXTRACT_TASKS).forEach { act ->
                                Row(
                                    modifier = Modifier
                                        .clip(RoundedCornerShape(100.dp))
                                        .background(ObsidianSurface)
                                        .border(1.dp, ObsidianBorder, RoundedCornerShape(100.dp))
                                        .clickable(enabled = !studioAiBusy) {
                                            runQuickAiOnText(lastCreatedNote!!.content, act, lastCreatedNote!!.title)
                                        }
                                        .padding(horizontal = 10.dp, vertical = 5.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(4.dp),
                                ) {
                                    if (studioAiBusy) CircularProgressIndicator(modifier = Modifier.size(11.dp), strokeWidth = 1.5.dp, color = GoldPrimary)
                                    else Icon(Icons.Rounded.AutoAwesome, null, tint = GoldPrimary, modifier = Modifier.size(11.dp))
                                    Text(act.label, style = MaterialTheme.typography.labelSmall, color = TextPrimary)
                                }
                            }
                        }
                    }

                    studioStatus?.let { msg ->
                        Text(
                            text = msg,
                            style = MaterialTheme.typography.labelSmall,
                            color = if (studioError) StatusRed else StatusGreen,
                        )
                    }
                }
            }

            // 2. Saved Notes | Tâches ouvertes tab switcher
            item(key = "section_tabs") {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    Box(
                        modifier = Modifier
                            .weight(1f)
                            .clip(RoundedCornerShape(10.dp))
                            .background(if (!showTasksTab) GoldContainer else ObsidianCard)
                            .border(1.dp, if (!showTasksTab) GoldPrimary else ObsidianBorder, RoundedCornerShape(10.dp))
                            .clickable { showTasksTab = false }
                            .padding(vertical = 8.dp),
                        contentAlignment = Alignment.Center,
                    ) {
                        Text(
                            "Notes enregistrées (${notes.size})",
                            style = MaterialTheme.typography.labelMedium.copy(fontWeight = if (!showTasksTab) FontWeight.SemiBold else FontWeight.Medium),
                            color = if (!showTasksTab) GoldPrimary else TextSecondary,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                    Row(
                        modifier = Modifier
                            .weight(1f)
                            .clip(RoundedCornerShape(10.dp))
                            .background(if (showTasksTab) GoldContainer else ObsidianCard)
                            .border(1.dp, if (showTasksTab) GoldPrimary else ObsidianBorder, RoundedCornerShape(10.dp))
                            .clickable { showTasksTab = true }
                            .padding(vertical = 8.dp),
                        horizontalArrangement = Arrangement.Center,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text(
                            "Tâches ouvertes",
                            style = MaterialTheme.typography.labelMedium.copy(fontWeight = if (showTasksTab) FontWeight.SemiBold else FontWeight.Medium),
                            color = if (showTasksTab) GoldPrimary else TextSecondary,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                        if (openTasksCount > 0) {
                            Spacer(modifier = Modifier.width(6.dp))
                            Box(
                                modifier = Modifier
                                    .clip(CircleShape)
                                    .background(GoldPrimary)
                                    .padding(horizontal = 6.dp, vertical = 1.dp),
                            ) {
                                Text("$openTasksCount", style = MaterialTheme.typography.labelSmall, color = OnGold, fontWeight = FontWeight.Bold)
                            }
                        }
                    }
                }
            }

            if (showTasksTab) {
                item(key = "task_add_row") {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        OutlinedTextField(
                            value = newTaskText,
                            onValueChange = { newTaskText = it },
                            placeholder = { Text("Nouvelle tâche…") },
                            singleLine = true,
                            modifier = Modifier.weight(1f),
                            shape = RoundedCornerShape(12.dp),
                        )
                        Box(
                            modifier = Modifier
                                .size(46.dp)
                                .clip(RoundedCornerShape(12.dp))
                                .background(if (newTaskText.isBlank()) ObsidianRaised else GoldPrimary)
                                .clickable(enabled = newTaskText.isNotBlank()) {
                                    val text = newTaskText.trim()
                                    newTaskText = ""
                                    val now = System.currentTimeMillis()
                                    scope.launch {
                                        batch4Repository.upsertYNoteTask(
                                            YNoteTaskEntity(
                                                id = "task_${UUID.randomUUID().toString().take(8)}",
                                                noteId = null,
                                                text = text,
                                                isDone = false,
                                                createdAt = now,
                                                updatedAt = now,
                                            ),
                                        )
                                    }
                                },
                            contentAlignment = Alignment.Center,
                        ) {
                            Icon(Icons.Rounded.Add, "Ajouter", tint = if (newTaskText.isBlank()) TextTertiary else OnGold)
                        }
                    }
                }
                if (tasks.any { it.isDone }) {
                    item(key = "tasks_clear_done") {
                        var confirmClearDone by remember { mutableStateOf(false) }
                        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.End) {
                            Text(
                                "Effacer les tâches terminées",
                                style = MaterialTheme.typography.labelSmall,
                                color = StatusRed,
                                modifier = Modifier.clickable { confirmClearDone = true }.padding(4.dp),
                            )
                        }
                        if (confirmClearDone) {
                            app.yfactory.nativeapp.ui.components.YFactoryConfirmDeleteDialog(
                                title = "Effacer les tâches terminées ?",
                                message = "Toutes les tâches cochées seront définitivement supprimées.",
                                onDismiss = { confirmClearDone = false },
                                onConfirm = {
                                    confirmClearDone = false
                                    scope.launch { batch4Repository.clearCompletedTasks() }
                                },
                            )
                        }
                    }
                }
                if (tasks.isEmpty()) {
                    item(key = "tasks_empty") {
                        Box(modifier = Modifier.fillMaxWidth().padding(vertical = 24.dp), contentAlignment = Alignment.Center) {
                            Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(6.dp)) {
                                Icon(Icons.Rounded.Checklist, null, tint = GoldPrimary.copy(alpha = 0.7f), modifier = Modifier.size(28.dp))
                                Text("Aucune tâche extraite.", style = MaterialTheme.typography.bodySmall, color = TextSecondary)
                            }
                        }
                    }
                } else {
                    items(tasks, key = { it.id }) { task ->
                        var confirmDeleteTask by remember(task.id) { mutableStateOf(false) }
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(12.dp))
                                .background(ObsidianCard)
                                .border(1.dp, ObsidianBorder, RoundedCornerShape(12.dp))
                                .padding(horizontal = 6.dp, vertical = 4.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Checkbox(
                                checked = task.isDone,
                                onCheckedChange = { checked ->
                                    scope.launch { batch4Repository.setYNoteTaskDone(task.id, checked) }
                                },
                                colors = CheckboxDefaults.colors(checkedColor = GoldPrimary, checkmarkColor = OnGold),
                            )
                            Text(
                                text = task.text,
                                style = MaterialTheme.typography.bodyMedium.copy(
                                    textDecoration = if (task.isDone) TextDecoration.LineThrough else TextDecoration.None,
                                ),
                                color = if (task.isDone) TextTertiary else TextPrimary,
                                modifier = Modifier.weight(1f),
                            )
                            IconButton(onClick = { confirmDeleteTask = true }) {
                                Icon(Icons.Rounded.DeleteOutline, "Supprimer", tint = TextTertiary, modifier = Modifier.size(18.dp))
                            }
                        }
                        if (confirmDeleteTask) {
                            app.yfactory.nativeapp.ui.components.YFactoryConfirmDeleteDialog(
                                title = "Supprimer cette tâche ?",
                                message = "La tâche « ${task.text.take(80)} » sera définitivement supprimée.",
                                onDismiss = { confirmDeleteTask = false },
                                onConfirm = {
                                    confirmDeleteTask = false
                                    scope.launch { batch4Repository.deleteYNoteTask(task.id) }
                                },
                            )
                        }
                    }
                }
            } else {
                item(key = "notes_search") {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(40.dp)
                            .clip(RoundedCornerShape(12.dp))
                            .background(ObsidianCard)
                            .border(1.dp, ObsidianBorder, RoundedCornerShape(12.dp))
                            .padding(horizontal = 12.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        Icon(Icons.Rounded.Search, null, tint = TextTertiary, modifier = Modifier.size(18.dp))
                        Box(modifier = Modifier.weight(1f)) {
                            if (searchQuery.isEmpty()) {
                                Text("Rechercher une note ou un tag…", style = MaterialTheme.typography.bodySmall, color = TextTertiary)
                            }
                            BasicTextField(
                                value = searchQuery,
                                onValueChange = { searchQuery = it },
                                singleLine = true,
                                textStyle = MaterialTheme.typography.bodyMedium.copy(color = TextPrimary),
                                cursorBrush = SolidColor(GoldPrimary),
                                modifier = Modifier.fillMaxWidth(),
                            )
                        }
                        if (searchQuery.isNotEmpty()) {
                            Icon(
                                Icons.Rounded.Close,
                                "Effacer",
                                tint = TextTertiary,
                                modifier = Modifier.size(16.dp).clickable { searchQuery = "" },
                            )
                        }
                    }
                }

                if (filtered.isEmpty()) {
                    item(key = "notes_empty") {
                        Box(modifier = Modifier.fillMaxWidth().padding(vertical = 24.dp), contentAlignment = Alignment.Center) {
                            Text(
                                text = if (searchQuery.isBlank()) "Vos notes enregistrées apparaîtront ici." else "Aucun résultat.",
                                style = MaterialTheme.typography.bodySmall,
                                color = TextSecondary,
                            )
                        }
                    }
                } else {
                    items(filtered, key = { it.id }) { note ->
                        var confirmDeleteNote by remember(note.id) { mutableStateOf(false) }
                        NoteListCard(
                            note = note,
                            onOpen = { editingNote = note },
                            onTogglePin = {
                                scope.launch {
                                    studioRepository.upsertNote(
                                        note.copy(isPinned = !note.isPinned, updatedAt = System.currentTimeMillis()),
                                    )
                                }
                            },
                            onDelete = { confirmDeleteNote = true },
                        )
                        if (confirmDeleteNote) {
                            app.yfactory.nativeapp.ui.components.YFactoryConfirmDeleteDialog(
                                title = "Supprimer cette note ?",
                                message = "La note « ${note.title.ifBlank { "Sans titre" }} » sera définitivement supprimée.",
                                onDismiss = { confirmDeleteNote = false },
                                onConfirm = {
                                    confirmDeleteNote = false
                                    scope.launch { studioRepository.deleteNote(note.id) }
                                },
                            )
                        }
                    }
                }
            }

            item(key = "notes_bottom") { Spacer(modifier = Modifier.height(20.dp)) }
        }
    }
}

@Composable
private fun NoteListCard(
    note: NoteEntity,
    onOpen: () -> Unit,
    onTogglePin: () -> Unit,
    onDelete: () -> Unit,
) {
    val fallbackGold = GoldPrimary
    val accent = remember(note.colorHex, fallbackGold) {
        runCatching { Color(android.graphics.Color.parseColor(note.colorHex)) }.getOrDefault(fallbackGold)
    }
    val dateStr = remember(note.updatedAt) {
        SimpleDateFormat("dd MMM · HH:mm", Locale.getDefault()).format(Date(note.updatedAt))
    }
    val isRtl = remember(note.title, note.content) {
        MarkdownParser.isRtlText(note.title.ifBlank { note.content })
    }
    val tags = remember(note.tagsCsv) {
        note.tagsCsv.split(",").map { it.trim() }.filter { it.isNotEmpty() }
    }

    CompositionLocalProvider(LocalLayoutDirection provides if (isRtl) LayoutDirection.Rtl else LayoutDirection.Ltr) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .clip(app.yfactory.nativeapp.theme.YFShapes.CardCompact)
                .background(ObsidianCard)
                .border(0.5.dp, ObsidianBorder, app.yfactory.nativeapp.theme.YFShapes.CardCompact)
                .clickable { onOpen() }
                .padding(14.dp),
            verticalAlignment = Alignment.Top,
            horizontalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Box(modifier = Modifier.padding(top = 5.dp).size(9.dp).clip(CircleShape).background(accent))
            Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Text(
                    text = note.title.ifBlank { "Note sans titre" },
                    style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.SemiBold),
                    color = TextPrimary,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
                if (note.content.isNotBlank()) {
                    Text(
                        text = note.content,
                        style = MaterialTheme.typography.bodySmall,
                        color = TextSecondary,
                        maxLines = 2,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text(dateStr, style = MaterialTheme.typography.labelSmall, color = TextTertiary)
                    tags.take(3).forEach { tag ->
                        Box(
                            modifier = Modifier
                                .clip(RoundedCornerShape(7.dp))
                                .background(ObsidianRaised)
                                .padding(horizontal = 6.dp, vertical = 1.dp),
                        ) {
                            Text("#$tag", style = MaterialTheme.typography.labelSmall, color = GoldPrimary)
                        }
                    }
                }
            }
            Column(horizontalAlignment = Alignment.CenterHorizontally) {
                IconButton(onClick = onTogglePin, modifier = Modifier.size(30.dp)) {
                    Icon(app.yfactory.nativeapp.ui.components.YFIcons.Pin, "Épingler", tint = if (note.isPinned) GoldPrimary else TextTertiary, modifier = Modifier.size(16.dp))
                }
                IconButton(onClick = onDelete, modifier = Modifier.size(30.dp)) {
                    Icon(app.yfactory.nativeapp.ui.components.YFIcons.Trash2, "Supprimer", tint = TextTertiary, modifier = Modifier.size(16.dp))
                }
            }
        }
    }
}

@Composable
private fun NoteEditorScreen(
    initialNote: NoteEntity,
    settings: AppSettings,
    batch4Repository: Batch4Repository,
    providerRouter: AiProviderRouter,
    onSave: (NoteEntity) -> Unit,
    onDelete: () -> Unit,
    onBack: () -> Unit,
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var title by remember(initialNote.id) { mutableStateOf(initialNote.title) }
    var content by remember(initialNote.id) { mutableStateOf(initialNote.content) }
    var tagsCsv by remember(initialNote.id) { mutableStateOf(initialNote.tagsCsv) }
    var colorHex by remember(initialNote.id) { mutableStateOf(initialNote.colorHex) }
    var isPinned by remember(initialNote.id) { mutableStateOf(initialNote.isPinned) }
    var inputMode by remember { mutableStateOf(YNoteInputMode.PASTE) }
    var selectedLang by remember { mutableStateOf(YNoteLang.AUTO) }
    var showPreview by remember { mutableStateOf(false) }
    var aiBusy by remember { mutableStateOf(false) }
    var previousContent by remember { mutableStateOf<String?>(null) }
    var statusText by remember { mutableStateOf<String?>(null) }
    var statusError by remember { mutableStateOf(false) }

    // Audio recording state
    var isRecording by remember { mutableStateOf(false) }
    var recordSeconds by remember { mutableIntStateOf(0) }
    var recordedFilePath by remember { mutableStateOf<String?>(null) }
    var activeRecorder by remember { mutableStateOf<MediaRecorder?>(null) }

    DisposableEffect(Unit) {
        onDispose {
            runCatching {
                activeRecorder?.stop()
                activeRecorder?.release()
            }
            activeRecorder = null
        }
    }

    LaunchedEffect(isRecording) {
        if (isRecording) {
            recordSeconds = 0
            while (isRecording) {
                delay(1000L)
                recordSeconds++
            }
        }
    }

    fun saveCurrent(t: String = title, c: String = content, tags: String = tagsCsv, col: String = colorHex, pin: Boolean = isPinned) {
        onSave(
            initialNote.copy(
                title = t,
                content = c,
                tagsCsv = tags,
                colorHex = col,
                isPinned = pin,
                updatedAt = System.currentTimeMillis(),
            ),
        )
    }

    // Global Auto-Save on debounce, ON_PAUSE, ON_STOP, and Back exit for YNotes edits
    app.yfactory.nativeapp.ui.components.AutoSaveEffect(
        value = listOf(title, content, tagsCsv, colorHex, isPinned.toString()),
        savedValue = listOf(initialNote.title, initialNote.content, initialNote.tagsCsv, initialNote.colorHex, initialNote.isPinned.toString()),
        debounceMs = 600L,
        enabled = title.isNotBlank() || content.isNotBlank(),
    ) {
        saveCurrent()
    }

    fun startAudioRecording() {
        val dir = File(context.filesDir, "ynotes_audio").apply { mkdirs() }
        val file = File(dir, "rec_${System.currentTimeMillis()}.m4a")
        runCatching {
            val recorder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                MediaRecorder(context)
            } else {
                @Suppress("DEPRECATION")
                MediaRecorder()
            }
            recorder.apply {
                setAudioSource(MediaRecorder.AudioSource.MIC)
                setOutputFormat(MediaRecorder.OutputFormat.MPEG_4)
                setAudioEncoder(MediaRecorder.AudioEncoder.AAC)
                setAudioSamplingRate(16000)
                setOutputFile(file.absolutePath)
                prepare()
                start()
            }
            activeRecorder = recorder
            recordedFilePath = file.absolutePath
            isRecording = true
            statusError = false
            statusText = "Enregistrement audio local en cours…"
        }.onFailure {
            statusError = true
            statusText = "Impossible de démarrer le micro : ${it.message?.take(60)}"
        }
    }

    fun stopAudioRecording() {
        runCatching {
            activeRecorder?.stop()
            activeRecorder?.release()
        }
        activeRecorder = null
        isRecording = false
        val name = recordedFilePath?.let { File(it).name } ?: "audio.m4a"
        val stamp = String.format(Locale.getDefault(), "%02d:%02d", recordSeconds / 60, recordSeconds % 60)
        val marker = "\n[Enregistrement audio: $name ($stamp)]"
        content = (content + marker).trim()
        saveCurrent(c = content)
        statusError = false
        statusText = "Audio sauvegardé ($stamp). Lancez la dictée ou collez la transcription."
    }

    val micPermLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.RequestPermission(),
    ) { granted ->
        if (granted) startAudioRecording() else {
            statusError = true
            statusText = "Permission microphone requise pour enregistrer."
        }
    }

    val speechLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.StartActivityForResult(),
    ) { result ->
        if (result.resultCode == Activity.RESULT_OK) {
            val spoken = result.data?.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS)?.firstOrNull()?.trim()
            if (!spoken.isNullOrEmpty()) {
                content = if (content.isBlank()) spoken else "$content\n$spoken"
                saveCurrent(c = content)
                statusError = false
                statusText = "Transcription vocale ajoutée."
            }
        }
    }

    val importLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.OpenDocument(),
    ) { uri ->
        if (uri != null) {
            val cr = context.contentResolver
            val mime = cr.getType(uri).orEmpty()
            val fileName = runCatching {
                cr.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { c ->
                    if (c.moveToFirst()) c.getString(0) else null
                }
            }.getOrNull() ?: "fichier"
            if (mime.startsWith("audio/")) {
                content = (content + "\n[Audio importé: $fileName]").trim()
                if (title.isBlank()) title = fileName.substringBeforeLast('.')
                saveCurrent()
                statusError = false
                statusText = "Fichier audio importé : $fileName"
            } else {
                val txt = runCatching {
                    cr.openInputStream(uri)?.use { it.readBytes().toString(Charsets.UTF_8) }.orEmpty()
                }.getOrDefault("").trim().take(24_000)
                if (txt.isNotBlank()) {
                    content = if (content.isBlank()) txt else "$content\n\n$txt"
                    if (title.isBlank()) title = fileName.substringBeforeLast('.')
                    saveCurrent()
                    statusError = false
                    statusText = "Texte importé depuis $fileName"
                }
            }
        }
    }

    val isRtl = remember(content, title) { MarkdownParser.isRtlText(content.ifBlank { title }) }

    Column(modifier = Modifier.fillMaxSize().background(ObsidianBg)) {
        // Header bar
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .height(54.dp)
                .background(ObsidianSurface)
                .padding(horizontal = 6.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            IconButton(onClick = {
                if (isRecording) stopAudioRecording()
                if (title.isNotBlank() || content.isNotBlank()) saveCurrent()
                onBack()
            }) {
                Icon(Icons.AutoMirrored.Rounded.ArrowBack, "Retour", tint = TextPrimary)
            }
            Row(
                modifier = Modifier
                    .clip(RoundedCornerShape(100.dp))
                    .background(ObsidianCard)
                    .padding(2.dp),
            ) {
                listOf(false to "Éditer", true to "Aperçu").forEach { (isPrev, label) ->
                    val selected = showPreview == isPrev
                    Box(
                        modifier = Modifier
                            .clip(RoundedCornerShape(100.dp))
                            .background(if (selected) GoldContainer else Color.Transparent)
                            .clickable { showPreview = isPrev }
                            .padding(horizontal = 10.dp, vertical = 5.dp),
                    ) {
                        Text(label, style = MaterialTheme.typography.labelSmall, color = if (selected) GoldPrimary else TextSecondary)
                    }
                }
            }
            Spacer(modifier = Modifier.weight(1f))
            IconButton(onClick = {
                ReportExporter.printAsPdf(context, title.ifBlank { "Note" }, content, emptyList())
            }) {
                Icon(Icons.Rounded.PictureAsPdf, "PDF", tint = TextSecondary, modifier = Modifier.size(18.dp))
            }
            IconButton(onClick = {
                DocxExporter.shareDocxFile(context, title.ifBlank { "Note" }, content, emptyList())
            }) {
                Icon(Icons.Rounded.Description, "DOCX", tint = GoldPrimary, modifier = Modifier.size(18.dp))
            }
            IconButton(onClick = {
                exportMarkdownNote(context, title.ifBlank { "note" }, content)
            }) {
                Icon(Icons.Rounded.Share, "Markdown", tint = TextSecondary, modifier = Modifier.size(18.dp))
            }
            IconButton(onClick = onDelete) {
                Icon(Icons.Rounded.DeleteOutline, "Supprimer", tint = StatusRed, modifier = Modifier.size(18.dp))
            }
        }
        HorizontalDivider(thickness = 0.5.dp, color = ObsidianBorder)

        // 3 Input Mode Tabs: Enregistrer | Importer | Coller texte
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .background(ObsidianSurface)
                .padding(horizontal = 14.dp, vertical = 7.dp),
            horizontalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            YNoteInputMode.entries.forEach { mode ->
                val sel = inputMode == mode
                Box(
                    modifier = Modifier
                        .weight(1f)
                        .clip(RoundedCornerShape(9.dp))
                        .background(if (sel) GoldContainer else ObsidianCard)
                        .border(1.dp, if (sel) GoldPrimary else ObsidianBorder, RoundedCornerShape(9.dp))
                        .clickable { inputMode = mode }
                        .padding(vertical = 6.dp),
                    contentAlignment = Alignment.Center,
                ) {
                    Text(mode.label, style = MaterialTheme.typography.labelSmall.copy(fontWeight = if (sel) FontWeight.SemiBold else FontWeight.Normal), color = if (sel) GoldPrimary else TextSecondary)
                }
            }
        }

        // Language selector pills: Auto | العربية | English | Français
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .background(ObsidianSurface)
                .horizontalScroll(rememberScrollState())
                .padding(horizontal = 14.dp, vertical = 4.dp),
            horizontalArrangement = Arrangement.spacedBy(6.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            YNoteLang.entries.forEach { lang ->
                val sel = selectedLang == lang
                Box(
                    modifier = Modifier
                        .clip(RoundedCornerShape(100.dp))
                        .background(if (sel) GoldPrimary else ObsidianCard)
                        .clickable { selectedLang = lang }
                        .padding(horizontal = 10.dp, vertical = 4.dp),
                ) {
                    Text(lang.label, style = MaterialTheme.typography.labelSmall, color = if (sel) OnGold else TextSecondary, fontWeight = if (sel) FontWeight.SemiBold else FontWeight.Normal)
                }
            }
        }

        // AI Actions bar
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .background(ObsidianSurface)
                .horizontalScroll(rememberScrollState())
                .padding(horizontal = 14.dp, vertical = 7.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(7.dp),
        ) {
            if (previousContent != null) {
                Row(
                    modifier = Modifier
                        .clip(RoundedCornerShape(100.dp))
                        .background(ObsidianRaised)
                        .clickable {
                            content = previousContent!!
                            previousContent = null
                            saveCurrent(c = content)
                        }
                        .padding(horizontal = 9.dp, vertical = 5.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(4.dp),
                ) {
                    Icon(Icons.Rounded.Undo, null, tint = GoldPrimary, modifier = Modifier.size(13.dp))
                    Text("Annuler", style = MaterialTheme.typography.labelSmall, color = GoldPrimary)
                }
            }
            NoteAiAction.entries.forEach { action ->
                Row(
                    modifier = Modifier
                        .clip(RoundedCornerShape(100.dp))
                        .background(ObsidianCard)
                        .border(1.dp, ObsidianBorder, RoundedCornerShape(100.dp))
                        .clickable(enabled = !aiBusy && content.isNotBlank()) {
                            aiBusy = true
                            statusText = "IA : ${action.label}…"
                            statusError = false
                            val langHint = if (selectedLang == YNoteLang.AUTO) "in the same language as the input" else "in ${selectedLang.label}"
                            scope.launch {
                                val target = providerRouter.resolveBestChatTarget(settings)
                                if (target == null) {
                                    statusError = true
                                    statusText = "Configurez une clé API dans Clés API."
                                } else {
                                    val result = providerRouter.completeJson(
                                        provider = target.first,
                                        modelId = target.second,
                                        settings = settings,
                                        systemPrompt = "${action.instruction} Output $langHint.",
                                        userPrompt = content,
                                        temperature = 0.35,
                                        maxTokens = 1800,
                                        timeoutMs = 45_000L,
                                    )
                                    if (!result.isNullOrBlank()) {
                                        if (action == NoteAiAction.EXTRACT_TASKS) {
                                            val lines = result.lines()
                                                .map { it.trim().removePrefix("- ").removePrefix("* ").removePrefix("• ").trim() }
                                                .filter { it.length >= 3 }
                                                .take(15)
                                            val now = System.currentTimeMillis()
                                            lines.forEach { t ->
                                                batch4Repository.upsertYNoteTask(
                                                    YNoteTaskEntity(
                                                        id = "task_${UUID.randomUUID().toString().take(8)}",
                                                        noteId = initialNote.id,
                                                        text = t,
                                                        isDone = false,
                                                        createdAt = now,
                                                        updatedAt = now,
                                                    ),
                                                )
                                            }
                                            statusError = false
                                            statusText = "${lines.size} tâche(s) ajoutée(s) dans Tâches ouvertes !"
                                        } else {
                                            previousContent = content
                                            content = result.trim()
                                            saveCurrent(c = content)
                                            statusError = false
                                            statusText = "${action.label} appliqué."
                                        }
                                    } else {
                                        statusError = true
                                        statusText = "Échec de l'action IA."
                                    }
                                }
                                aiBusy = false
                            }
                        }
                        .padding(horizontal = 10.dp, vertical = 5.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(4.dp),
                ) {
                    if (aiBusy) CircularProgressIndicator(modifier = Modifier.size(12.dp), strokeWidth = 1.5.dp, color = GoldPrimary)
                    else Icon(Icons.Rounded.AutoAwesome, null, tint = GoldPrimary, modifier = Modifier.size(12.dp))
                    Text(action.label, style = MaterialTheme.typography.labelSmall, color = TextPrimary)
                }
            }
        }
        HorizontalDivider(thickness = 0.5.dp, color = ObsidianBorder)

        if (!statusText.isNullOrBlank()) {
            Text(
                text = statusText.orEmpty(),
                style = MaterialTheme.typography.labelSmall,
                color = if (statusError) StatusRed else StatusGreen,
                modifier = Modifier.padding(horizontal = 14.dp, vertical = 5.dp),
            )
        }

        // Contextual input mode panel
        when (inputMode) {
            YNoteInputMode.RECORD -> {
                val pulse = rememberInfiniteTransition(label = "wave").animateFloat(
                    initialValue = 0.35f,
                    targetValue = 1f,
                    animationSpec = infiniteRepeatable(tween(600), RepeatMode.Reverse),
                    label = "waveVal",
                )
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 14.dp, vertical = 8.dp)
                        .clip(RoundedCornerShape(14.dp))
                        .background(ObsidianCard)
                        .border(1.dp, if (isRecording) StatusRed else ObsidianBorder, RoundedCornerShape(14.dp))
                        .padding(14.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    // Waveform bar indicator
                    Row(
                        horizontalArrangement = Arrangement.spacedBy(4.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        modifier = Modifier.height(26.dp),
                    ) {
                        val heights = listOf(10, 18, 24, 14, 22, 16, 26, 12, 20, 10)
                        heights.forEachIndexed { idx, baseH ->
                            val mult = if (isRecording) (if (idx % 2 == 0) pulse.value else 1.25f - pulse.value) else 0.3f
                            Box(
                                modifier = Modifier
                                    .width(4.dp)
                                    .height((baseH * mult).dp)
                                    .clip(RoundedCornerShape(4.dp))
                                    .background(if (isRecording) StatusRed else GoldPrimary.copy(alpha = 0.5f)),
                            )
                        }
                    }
                    Text(
                        text = String.format(Locale.getDefault(), "%02d:%02d", recordSeconds / 60, recordSeconds % 60),
                        style = MaterialTheme.typography.titleLarge.copy(fontWeight = FontWeight.SemiBold),
                        color = TextPrimary,
                    )
                    Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        Row(
                            modifier = Modifier
                                .clip(RoundedCornerShape(100.dp))
                                .background(if (isRecording) StatusRed else GoldPrimary)
                                .clickable {
                                    if (isRecording) {
                                        stopAudioRecording()
                                    } else {
                                        val granted = ContextCompat.checkSelfPermission(context, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED
                                        if (granted) startAudioRecording() else micPermLauncher.launch(Manifest.permission.RECORD_AUDIO)
                                    }
                                }
                                .padding(horizontal = 16.dp, vertical = 9.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(6.dp),
                        ) {
                            Icon(if (isRecording) Icons.Rounded.Stop else Icons.Rounded.Mic, null, tint = if (isRecording) Color.White else OnGold, modifier = Modifier.size(16.dp))
                            Text(if (isRecording) "Arrêter" else "Enregistrer", style = MaterialTheme.typography.labelLarge, color = if (isRecording) Color.White else OnGold)
                        }
                        Row(
                            modifier = Modifier
                                .clip(RoundedCornerShape(100.dp))
                                .background(ObsidianRaised)
                                .border(1.dp, ObsidianBorder, RoundedCornerShape(100.dp))
                                .clickable {
                                    val localeTag = when (selectedLang) {
                                        YNoteLang.AR -> "ar-TN"
                                        YNoteLang.EN -> "en-US"
                                        YNoteLang.FR -> "fr-FR"
                                        YNoteLang.AUTO -> Locale.getDefault().toLanguageTag()
                                    }
                                    val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
                                        putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                                        putExtra(RecognizerIntent.EXTRA_LANGUAGE, localeTag)
                                    }
                                    runCatching { speechLauncher.launch(intent) }.onFailure {
                                        statusError = true
                                        statusText = "Dictée vocale indisponible."
                                    }
                                }
                                .padding(horizontal = 14.dp, vertical = 9.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(6.dp),
                        ) {
                            Icon(Icons.Rounded.Mic, null, tint = GoldPrimary, modifier = Modifier.size(16.dp))
                            Text("Dicter texte", style = MaterialTheme.typography.labelLarge, color = TextPrimary)
                        }
                    }
                }
            }

            YNoteInputMode.IMPORT -> {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 14.dp, vertical = 8.dp)
                        .clip(RoundedCornerShape(14.dp))
                        .background(ObsidianCard)
                        .border(1.dp, GoldPrimary.copy(alpha = 0.4f), RoundedCornerShape(14.dp))
                        .clickable {
                            importLauncher.launch(arrayOf("audio/*", "text/*", "application/json"))
                        }
                        .padding(14.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    Icon(Icons.Rounded.UploadFile, null, tint = GoldPrimary, modifier = Modifier.size(24.dp))
                    Column {
                        Text("Importer audio / texte / Markdown", style = MaterialTheme.typography.titleSmall, color = TextPrimary)
                        Text("Sélectionnez un fichier .mp3, .m4a, .wav, .txt ou .md", style = MaterialTheme.typography.labelSmall, color = TextSecondary)
                    }
                }
            }

            YNoteInputMode.PASTE -> {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 14.dp, vertical = 6.dp),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    Row(
                        modifier = Modifier
                            .clip(RoundedCornerShape(10.dp))
                            .background(ObsidianCard)
                            .border(1.dp, ObsidianBorder, RoundedCornerShape(10.dp))
                            .clickable {
                                val cm = context.getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager
                                val clip = cm?.primaryClip?.getItemAt(0)?.coerceToText(context)?.toString().orEmpty()
                                if (clip.isNotBlank()) {
                                    content = if (content.isBlank()) clip else "$content\n\n$clip"
                                    saveCurrent(c = content)
                                    statusError = false
                                    statusText = "Texte collé."
                                }
                            }
                            .padding(horizontal = 10.dp, vertical = 6.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(5.dp),
                    ) {
                        Icon(Icons.Rounded.ContentPaste, null, tint = GoldPrimary, modifier = Modifier.size(14.dp))
                        Text("Coller transcription", style = MaterialTheme.typography.labelSmall, color = TextPrimary)
                    }
                    Row(
                        modifier = Modifier
                            .clip(RoundedCornerShape(10.dp))
                            .background(ObsidianCard)
                            .border(1.dp, ObsidianBorder, RoundedCornerShape(10.dp))
                            .clickable {
                                val cm = context.getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager
                                cm?.setPrimaryClip(ClipData.newPlainText("YNote", "$title\n\n$content".trim()))
                                statusError = false
                                statusText = "Note copiée."
                            }
                            .padding(horizontal = 10.dp, vertical = 6.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(5.dp),
                    ) {
                        Icon(Icons.Rounded.ContentCopy, null, tint = TextSecondary, modifier = Modifier.size(14.dp))
                        Text("Copier", style = MaterialTheme.typography.labelSmall, color = TextSecondary)
                    }
                }
            }
        }

        // Main editor body
        CompositionLocalProvider(LocalLayoutDirection provides if (isRtl) LayoutDirection.Rtl else LayoutDirection.Ltr) {
            Column(
                modifier = Modifier
                    .weight(1f)
                    .fillMaxWidth()
                    .verticalScroll(rememberScrollState())
                    .padding(horizontal = 14.dp, vertical = 6.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                OutlinedTextField(
                    value = title,
                    onValueChange = {
                        title = it
                        saveCurrent(t = it)
                    },
                    placeholder = { Text("Titre de la note") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth(),
                    textStyle = MaterialTheme.typography.titleMedium.copy(color = TextPrimary, fontWeight = FontWeight.SemiBold),
                    shape = RoundedCornerShape(12.dp),
                    colors = OutlinedTextFieldDefaults.colors(
                        focusedBorderColor = GoldPrimary,
                        unfocusedBorderColor = ObsidianBorder,
                        focusedContainerColor = ObsidianCard,
                        unfocusedContainerColor = ObsidianCard,
                        cursorColor = GoldPrimary,
                    ),
                )
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    NOTE_COLORS.forEach { hex ->
                        val c = runCatching { Color(android.graphics.Color.parseColor(hex)) }.getOrDefault(GoldPrimary)
                        Box(
                            modifier = Modifier
                                .size(20.dp)
                                .clip(CircleShape)
                                .background(c)
                                .border(if (colorHex == hex) 2.dp else 0.dp, TextPrimary, CircleShape)
                                .clickable {
                                    colorHex = hex
                                    saveCurrent(col = hex)
                                },
                        )
                    }
                    OutlinedTextField(
                        value = tagsCsv,
                        onValueChange = {
                            tagsCsv = it
                            saveCurrent(tags = it)
                        },
                        placeholder = { Text("Tags (virgule)") },
                        singleLine = true,
                        modifier = Modifier.weight(1f),
                        textStyle = MaterialTheme.typography.labelMedium.copy(color = GoldPrimary),
                        shape = RoundedCornerShape(10.dp),
                    )
                }

                if (showPreview) {
                    Box(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(14.dp))
                            .background(ObsidianCard)
                            .border(1.dp, ObsidianBorder, RoundedCornerShape(14.dp))
                            .padding(14.dp),
                    ) {
                        StreamingMarkdownText(markdown = content.ifBlank { "_Aucun contenu._" })
                    }
                } else {
                    OutlinedTextField(
                        value = content,
                        onValueChange = {
                            content = it
                            saveCurrent(c = it)
                        },
                        placeholder = { Text("Transcription, notes de réunion ou Markdown…") },
                        modifier = Modifier.fillMaxWidth().height(320.dp),
                        textStyle = MaterialTheme.typography.bodyMedium.copy(color = TextPrimary),
                        shape = RoundedCornerShape(14.dp),
                        colors = OutlinedTextFieldDefaults.colors(
                            focusedBorderColor = GoldPrimary,
                            unfocusedBorderColor = ObsidianBorder,
                            focusedContainerColor = ObsidianCard,
                            unfocusedContainerColor = ObsidianCard,
                            cursorColor = GoldPrimary,
                        ),
                    )
                }
            }
        }
    }
}

private fun exportMarkdownNote(context: Context, title: String, content: String) {
    val safeName = title.lowercase()
        .replace(Regex("[^a-z0-9\\u0600-\\u06FF]+"), "-")
        .trim('-')
        .take(40)
        .ifEmpty { "ynote" }
    val fullMd = "# $title\n\n$content".trim()
    runCatching {
        val dir = File(context.cacheDir, "exports").apply { mkdirs() }
        val file = File(dir, "$safeName.md")
        file.writeText(fullMd, Charsets.UTF_8)
        val uri = FileProvider.getUriForFile(context, "${context.packageName}.fileprovider", file)
        val send = Intent(Intent.ACTION_SEND).apply {
            type = "text/markdown"
            putExtra(Intent.EXTRA_STREAM, uri)
            putExtra(Intent.EXTRA_SUBJECT, title)
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }
        context.startActivity(Intent.createChooser(send, "Exporter note (.md)"))
    }.onFailure {
        val send = Intent(Intent.ACTION_SEND).apply {
            type = "text/plain"
            putExtra(Intent.EXTRA_TEXT, fullMd)
        }
        context.startActivity(Intent.createChooser(send, "Partager note"))
    }
}
