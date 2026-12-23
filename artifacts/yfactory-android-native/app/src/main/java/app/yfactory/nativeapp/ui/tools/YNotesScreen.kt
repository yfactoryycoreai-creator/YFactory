package app.yfactory.nativeapp.ui.tools

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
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
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.ContentCopy
import androidx.compose.material.icons.rounded.DeleteOutline
import androidx.compose.material.icons.rounded.Description
import androidx.compose.material.icons.rounded.PushPin
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material.icons.rounded.Share
import androidx.compose.material.icons.rounded.Undo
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
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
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
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import androidx.core.content.FileProvider
import app.yfactory.nativeapp.data.local.AppSettings
import app.yfactory.nativeapp.data.local.NoteEntity
import app.yfactory.nativeapp.data.local.StudioRepository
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
import app.yfactory.nativeapp.ui.chat.MarkdownParser
import app.yfactory.nativeapp.ui.chat.StreamingMarkdownText
import kotlinx.coroutines.launch
import java.io.File
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.UUID

private val NOTE_COLORS = listOf(
    "#E5B84B", // Gold
    "#4CC38A", // Emerald
    "#5B9BF0", // Blue
    "#E87A90", // Rose
    "#9A9AA3", // Neutral
)

private enum class NoteAiAction(val label: String, val instruction: String) {
    SUMMARIZE("Résumer", "Summarize this note clearly with concise bullet points in the same language as the note."),
    FIX("Corriger", "Fix grammar, spelling, punctuation, and clarity without changing the meaning or language."),
    EXPAND("Développer", "Expand this note with structured details, examples, and clear Markdown headings in the same language."),
    TRANSLATE("Traduire", "If the note is in French or English, translate it into natural Arabic. If it is in Arabic, translate it into natural French."),
    OUTLINE("Plan", "Transform this note into a clean actionable Markdown outline with checkboxes (- [ ]) in the same language."),
}

@Composable
fun YNotesScreen(
    settings: AppSettings,
    studioRepository: StudioRepository,
    providerRouter: AiProviderRouter,
    onBack: () -> Unit,
) {
    val scope = rememberCoroutineScope()
    val notes by studioRepository.observeNotes().collectAsState(initial = emptyList())
    var searchQuery by remember { mutableStateOf("") }
    var editingNote by remember { mutableStateOf<NoteEntity?>(null) }

    val filtered = remember(notes, searchQuery) {
        val q = searchQuery.trim().lowercase()
        if (q.isEmpty()) notes
        else notes.filter {
            it.title.lowercase().contains(q) ||
                it.content.lowercase().contains(q) ||
                it.tagsCsv.lowercase().contains(q)
        }
    }

    if (editingNote != null) {
        NoteEditorScreen(
            initialNote = editingNote!!,
            settings = settings,
            providerRouter = providerRouter,
            onSave = { updated ->
                editingNote = updated
                scope.launch { studioRepository.upsertNote(updated) }
            },
            onDelete = {
                val id = editingNote!!.id
                editingNote = null
                scope.launch { studioRepository.deleteNote(id) }
            },
            onBack = { editingNote = null },
        )
        return
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(ObsidianBg),
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .height(54.dp)
                .background(ObsidianSurface)
                .padding(horizontal = 6.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            IconButton(onClick = onBack) {
                Icon(Icons.AutoMirrored.Rounded.ArrowBack, "Retour", tint = TextPrimary)
            }
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = "YNotes",
                    style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.SemiBold),
                    color = TextPrimary,
                )
                Text(
                    text = "${notes.size} note${if (notes.size > 1) "s" else ""} · Markdown & Actions IA",
                    style = MaterialTheme.typography.labelSmall,
                    color = TextTertiary,
                )
            }
            Row(
                modifier = Modifier
                    .padding(end = 6.dp)
                    .clip(RoundedCornerShape(100.dp))
                    .background(GoldPrimary)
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
                    .padding(horizontal = 12.dp, vertical = 7.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(4.dp),
            ) {
                Icon(Icons.Rounded.Add, null, tint = OnGold, modifier = Modifier.size(16.dp))
                Text("Note", style = MaterialTheme.typography.labelMedium, color = OnGold, fontWeight = FontWeight.SemiBold)
            }
        }
        HorizontalDivider(thickness = 0.5.dp, color = ObsidianBorder)

        // Search bar
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 14.dp, vertical = 10.dp)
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

        if (filtered.isEmpty()) {
            Box(modifier = Modifier.fillMaxSize().padding(24.dp), contentAlignment = Alignment.Center) {
                Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Icon(Icons.Rounded.Description, null, tint = GoldPrimary.copy(alpha = 0.7f), modifier = Modifier.size(32.dp))
                    Text(
                        text = if (searchQuery.isBlank()) "Aucune note pour le moment." else "Aucun résultat.",
                        style = MaterialTheme.typography.bodyMedium,
                        color = TextSecondary,
                    )
                }
            }
        } else {
            LazyColumn(
                modifier = Modifier.fillMaxSize(),
                contentPadding = PaddingValues(horizontal = 14.dp, vertical = 4.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                items(filtered, key = { it.id }) { note ->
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
                        onDelete = { scope.launch { studioRepository.deleteNote(note.id) } },
                    )
                }
                item(key = "notes_bottom") { Spacer(modifier = Modifier.height(20.dp)) }
            }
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
    val accent = remember(note.colorHex) {
        runCatching { Color(android.graphics.Color.parseColor(note.colorHex)) }.getOrDefault(GoldPrimary)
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
                .clip(RoundedCornerShape(14.dp))
                .background(ObsidianCard)
                .border(1.dp, ObsidianBorder, RoundedCornerShape(14.dp))
                .clickable { onOpen() }
                .padding(12.dp),
            verticalAlignment = Alignment.Top,
            horizontalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Box(
                modifier = Modifier
                    .padding(top = 5.dp)
                    .size(9.dp)
                    .clip(CircleShape)
                    .background(accent),
            )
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
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    Text(dateStr, style = MaterialTheme.typography.labelSmall, color = TextTertiary)
                    tags.take(3).forEach { tag ->
                        Box(
                            modifier = Modifier
                                .clip(RoundedCornerShape(6.dp))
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
                    Icon(
                        Icons.Rounded.PushPin,
                        "Épingler",
                        tint = if (note.isPinned) GoldPrimary else TextTertiary,
                        modifier = Modifier.size(16.dp),
                    )
                }
                IconButton(onClick = onDelete, modifier = Modifier.size(30.dp)) {
                    Icon(Icons.Rounded.DeleteOutline, "Supprimer", tint = TextTertiary, modifier = Modifier.size(16.dp))
                }
            }
        }
    }
}

@Composable
private fun NoteEditorScreen(
    initialNote: NoteEntity,
    settings: AppSettings,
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
    var showPreview by remember { mutableStateOf(false) }
    var aiBusy by remember { mutableStateOf(false) }
    var previousContent by remember { mutableStateOf<String?>(null) }
    var statusText by remember { mutableStateOf<String?>(null) }
    var statusError by remember { mutableStateOf(false) }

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

    val isRtl = remember(content, title) { MarkdownParser.isRtlText(content.ifBlank { title }) }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(ObsidianBg),
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .height(54.dp)
                .background(ObsidianSurface)
                .padding(horizontal = 6.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            IconButton(onClick = {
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
                            .padding(horizontal = 11.dp, vertical = 5.dp),
                    ) {
                        Text(
                            label,
                            style = MaterialTheme.typography.labelSmall.copy(
                                fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Normal,
                            ),
                            color = if (selected) GoldPrimary else TextSecondary,
                        )
                    }
                }
            }
            Spacer(modifier = Modifier.weight(1f))
            IconButton(onClick = {
                val cm = context.getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager
                val text = listOf(title, content).filter { it.isNotBlank() }.joinToString("\n\n")
                cm?.setPrimaryClip(ClipData.newPlainText("YNote", text))
                statusError = false
                statusText = "Note copiée."
            }) {
                Icon(Icons.Rounded.ContentCopy, "Copier", tint = TextSecondary, modifier = Modifier.size(18.dp))
            }
            IconButton(onClick = {
                exportMarkdownNote(context, title.ifBlank { "note" }, content)
            }) {
                Icon(Icons.Rounded.Share, "Exporter .md", tint = GoldPrimary, modifier = Modifier.size(18.dp))
            }
            IconButton(onClick = onDelete) {
                Icon(Icons.Rounded.DeleteOutline, "Supprimer", tint = StatusRed, modifier = Modifier.size(18.dp))
            }
        }
        HorizontalDivider(thickness = 0.5.dp, color = ObsidianBorder)

        // Color dots + AI Actions bar
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .background(ObsidianSurface)
                .horizontalScroll(rememberScrollState())
                .padding(horizontal = 14.dp, vertical = 8.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            NOTE_COLORS.forEach { hex ->
                val c = runCatching { Color(android.graphics.Color.parseColor(hex)) }.getOrDefault(GoldPrimary)
                val selected = colorHex == hex
                Box(
                    modifier = Modifier
                        .size(20.dp)
                        .clip(CircleShape)
                        .background(c)
                        .border(if (selected) 2.dp else 0.dp, TextPrimary, CircleShape)
                        .clickable {
                            colorHex = hex
                            saveCurrent(col = hex)
                        },
                )
            }
            Spacer(modifier = Modifier.width(4.dp))
            if (previousContent != null) {
                Row(
                    modifier = Modifier
                        .clip(RoundedCornerShape(100.dp))
                        .background(ObsidianRaised)
                        .clickable {
                            content = previousContent!!
                            previousContent = null
                            saveCurrent(c = content)
                            statusText = "Modification IA annulée."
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
                            statusText = "Action IA : ${action.label}…"
                            statusError = false
                            scope.launch {
                                val target = providerRouter.resolveBestChatTarget(settings)
                                if (target == null) {
                                    statusError = true
                                    statusText = "Configurez une clé API dans Provider Center."
                                } else {
                                    val result = providerRouter.completeJson(
                                        provider = target.first,
                                        modelId = target.second,
                                        settings = settings,
                                        systemPrompt = "${action.instruction} Output ONLY the resulting Markdown note text.",
                                        userPrompt = content,
                                        temperature = 0.4,
                                        maxTokens = 1800,
                                        timeoutMs = 45_000L,
                                    )
                                    if (!result.isNullOrBlank()) {
                                        previousContent = content
                                        content = result.trim()
                                        saveCurrent(c = content)
                                        statusError = false
                                        statusText = "${action.label} appliqué (${target.first.shortName})."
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
                    if (aiBusy) {
                        CircularProgressIndicator(modifier = Modifier.size(12.dp), strokeWidth = 1.5.dp, color = GoldPrimary)
                    } else {
                        Icon(Icons.Rounded.AutoAwesome, null, tint = GoldPrimary, modifier = Modifier.size(12.dp))
                    }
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
                modifier = Modifier.padding(horizontal = 14.dp, vertical = 6.dp),
            )
        }

        CompositionLocalProvider(LocalLayoutDirection provides if (isRtl) LayoutDirection.Rtl else LayoutDirection.Ltr) {
            Column(
                modifier = Modifier
                    .weight(1f)
                    .fillMaxWidth()
                    .verticalScroll(rememberScrollState())
                    .padding(14.dp),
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

                OutlinedTextField(
                    value = tagsCsv,
                    onValueChange = {
                        tagsCsv = it
                        saveCurrent(tags = it)
                    },
                    placeholder = { Text("Tags séparés par virgule (ex: idées, projet)") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth(),
                    textStyle = MaterialTheme.typography.labelMedium.copy(color = GoldPrimary),
                    shape = RoundedCornerShape(10.dp),
                    colors = OutlinedTextFieldDefaults.colors(
                        focusedBorderColor = GoldPrimary,
                        unfocusedBorderColor = ObsidianBorder,
                        focusedContainerColor = ObsidianSurface,
                        unfocusedContainerColor = ObsidianSurface,
                        cursorColor = GoldPrimary,
                    ),
                )

                if (showPreview) {
                    Box(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(14.dp))
                            .background(ObsidianCard)
                            .border(1.dp, ObsidianBorder, RoundedCornerShape(14.dp))
                            .padding(14.dp),
                    ) {
                        StreamingMarkdownText(
                            markdown = content.ifBlank { "_Aucun contenu à prévisualiser._" },
                        )
                    }
                } else {
                    OutlinedTextField(
                        value = content,
                        onValueChange = {
                            content = it
                            saveCurrent(c = it)
                        },
                        placeholder = { Text("Écrivez en Markdown (titres #, listes, **gras**, RTL/LTR)…") },
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(380.dp),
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
