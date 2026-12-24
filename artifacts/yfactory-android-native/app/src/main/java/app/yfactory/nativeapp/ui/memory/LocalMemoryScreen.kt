package app.yfactory.nativeapp.ui.memory

import android.content.Intent
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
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
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.BookmarkAdd
import androidx.compose.material.icons.rounded.DeleteOutline
import androidx.compose.material.icons.rounded.Download
import androidx.compose.material.icons.rounded.Edit
import androidx.compose.material.icons.rounded.Psychology
import androidx.compose.material.icons.rounded.Restore
import androidx.compose.material.icons.rounded.Upload
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.core.content.FileProvider
import app.yfactory.nativeapp.data.local.AppSettings
import app.yfactory.nativeapp.data.local.Batch4Repository
import app.yfactory.nativeapp.data.local.MemoryCheckpointEntity
import app.yfactory.nativeapp.data.local.MemoryEntity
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
import kotlinx.coroutines.launch
import java.io.File
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.UUID

@Composable
fun LocalMemoryScreen(
    settings: AppSettings,
    batch4Repository: Batch4Repository,
    onToggleAutoMemory: (Boolean) -> Unit,
    onBack: () -> Unit,
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val memories by batch4Repository.observeMemories().collectAsState(initial = emptyList())
    val checkpoints by batch4Repository.observeCheckpoints().collectAsState(initial = emptyList())
    var showCheckpointsTab by remember { mutableStateOf(false) }
    var editingMemory by remember { mutableStateOf<MemoryEntity?>(null) }
    var showAddMemory by remember { mutableStateOf(false) }
    var showAddCheckpoint by remember { mutableStateOf(false) }
    var statusText by remember { mutableStateOf<String?>(null) }
    var statusError by remember { mutableStateOf(false) }

    val importJsonLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.OpenDocument(),
    ) { uri ->
        if (uri != null) {
            scope.launch {
                runCatching {
                    val raw = context.contentResolver.openInputStream(uri)?.use { it.readBytes().toString(Charsets.UTF_8) }.orEmpty()
                    val count = batch4Repository.importMemoriesJson(raw, replaceExisting = false)
                    statusError = false
                    statusText = "$count fait(s) importé(s)."
                }.onFailure {
                    statusError = true
                    statusText = it.message ?: "Import JSON invalide."
                }
            }
        }
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(ObsidianBg),
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .height(58.dp)
                .background(ObsidianSurface)
                .padding(horizontal = 12.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            app.yfactory.nativeapp.ui.components.RoundedBackButton(onClick = onBack)
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = "Mémoire locale",
                    style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.SemiBold),
                    color = TextPrimary,
                )
                Text(
                    text = "${memories.count { it.isActive }} actif(s) · ${checkpoints.size} checkpoint(s)",
                    style = MaterialTheme.typography.labelSmall,
                    color = TextTertiary,
                )
            }
            IconButton(onClick = { importJsonLauncher.launch(arrayOf("application/json", "text/*")) }) {
                Icon(Icons.Rounded.Download, "Importer JSON", tint = TextSecondary, modifier = Modifier.size(19.dp))
            }
            IconButton(onClick = {
                scope.launch {
                    val jsonStr = batch4Repository.exportMemoriesJson()
                    runCatching {
                        val dir = File(context.cacheDir, "exports").apply { mkdirs() }
                        val file = File(dir, "yfactory-memory.json")
                        file.writeText(jsonStr, Charsets.UTF_8)
                        val uri = FileProvider.getUriForFile(context, "${context.packageName}.fileprovider", file)
                        val intent = Intent(Intent.ACTION_SEND).apply {
                            type = "application/json"
                            putExtra(Intent.EXTRA_STREAM, uri)
                            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                        }
                        context.startActivity(Intent.createChooser(intent, "Exporter mémoire (.json)"))
                    }
                }
            }) {
                Icon(Icons.Rounded.Upload, "Exporter JSON", tint = GoldPrimary, modifier = Modifier.size(19.dp))
            }
        }
        HorizontalDivider(thickness = 0.5.dp, color = ObsidianBorder)

        // Auto-memory toggle banner
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .background(ObsidianCard)
                .padding(horizontal = 14.dp, vertical = 10.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Icon(Icons.Rounded.Psychology, null, tint = GoldPrimary, modifier = Modifier.size(20.dp))
            Column(modifier = Modifier.weight(1f)) {
                Text("Mémoire automatique", style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.SemiBold), color = TextPrimary)
                Text("Retient vos préférences clés au fil des discussions.", style = MaterialTheme.typography.labelSmall, color = TextSecondary)
            }
            Switch(
                checked = settings.autoMemoryEnabled,
                onCheckedChange = onToggleAutoMemory,
                colors = SwitchDefaults.colors(checkedThumbColor = OnGold, checkedTrackColor = GoldPrimary),
            )
        }
        HorizontalDivider(thickness = 0.5.dp, color = ObsidianBorder)

        // Tabs: Mémoires | Checkpoints
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 14.dp, vertical = 10.dp),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            listOf(false to "Faits (${memories.size})", true to "Checkpoints (${checkpoints.size})").forEach { (isCp, label) ->
                val sel = showCheckpointsTab == isCp
                Box(
                    modifier = Modifier
                        .weight(1f)
                        .clip(RoundedCornerShape(10.dp))
                        .background(if (sel) GoldContainer else ObsidianCard)
                        .border(1.dp, if (sel) GoldPrimary else ObsidianBorder, RoundedCornerShape(10.dp))
                        .clickable { showCheckpointsTab = isCp }
                        .padding(vertical = 8.dp),
                    contentAlignment = Alignment.Center,
                ) {
                    Text(
                        label,
                        style = MaterialTheme.typography.labelMedium.copy(fontWeight = if (sel) FontWeight.SemiBold else FontWeight.Medium),
                        color = if (sel) GoldPrimary else TextSecondary,
                    )
                }
            }
        }

        if (!statusText.isNullOrBlank()) {
            Text(
                text = statusText.orEmpty(),
                style = MaterialTheme.typography.labelSmall,
                color = if (statusError) StatusRed else StatusGreen,
                modifier = Modifier.padding(horizontal = 14.dp, vertical = 4.dp),
            )
        }

        LazyColumn(
            modifier = Modifier.weight(1f).fillMaxWidth(),
            contentPadding = PaddingValues(horizontal = 14.dp, vertical = 4.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            if (!showCheckpointsTab) {
                item(key = "add_mem_btn") {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(42.dp)
                            .clip(RoundedCornerShape(12.dp))
                            .background(GoldPrimary)
                            .clickable { showAddMemory = true },
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.Center,
                    ) {
                        Icon(Icons.Rounded.Add, null, tint = OnGold, modifier = Modifier.size(17.dp))
                        Spacer(modifier = Modifier.width(6.dp))
                        Text("Ajouter un fait mémoire", style = MaterialTheme.typography.labelLarge, color = OnGold, fontWeight = FontWeight.SemiBold)
                    }
                }
                items(memories, key = { it.id }) { mem ->
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(14.dp))
                            .background(ObsidianCard)
                            .border(1.dp, if (mem.isActive) ObsidianBorder else ObsidianBorder.copy(alpha = 0.4f), RoundedCornerShape(14.dp))
                            .padding(12.dp),
                        verticalArrangement = Arrangement.spacedBy(5.dp),
                    ) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Column(modifier = Modifier.weight(1f)) {
                                Text(mem.title, style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.SemiBold), color = TextPrimary)
                                Text(mem.kind, style = MaterialTheme.typography.labelSmall, color = GoldPrimary)
                            }
                            Switch(
                                checked = mem.isActive,
                                onCheckedChange = { scope.launch { batch4Repository.setMemoryActive(mem.id, it) } },
                                colors = SwitchDefaults.colors(checkedThumbColor = OnGold, checkedTrackColor = GoldPrimary),
                            )
                        }
                        Text(mem.content, style = MaterialTheme.typography.bodySmall, color = TextSecondary)
                        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.End) {
                            var confirmDeleteMem by remember(mem.id) { mutableStateOf(false) }
                            IconButton(onClick = { editingMemory = mem }, modifier = Modifier.size(30.dp)) {
                                Icon(Icons.Rounded.Edit, "Modifier", tint = GoldPrimary, modifier = Modifier.size(16.dp))
                            }
                            IconButton(onClick = { confirmDeleteMem = true }, modifier = Modifier.size(30.dp)) {
                                Icon(Icons.Rounded.DeleteOutline, "Supprimer", tint = StatusRed, modifier = Modifier.size(16.dp))
                            }
                            if (confirmDeleteMem) {
                                app.yfactory.nativeapp.ui.components.YFactoryConfirmDeleteDialog(
                                    title = "Supprimer cette mémoire ?",
                                    message = "L'entrée « ${mem.title} » sera définitivement supprimée de votre mémoire locale.",
                                    onDismiss = { confirmDeleteMem = false },
                                    onConfirm = {
                                        confirmDeleteMem = false
                                        scope.launch { batch4Repository.deleteMemory(mem.id) }
                                    },
                                )
                            }
                        }
                    }
                }
            } else {
                item(key = "add_cp_btn") {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(42.dp)
                            .clip(RoundedCornerShape(12.dp))
                            .background(GoldPrimary)
                            .clickable { showAddCheckpoint = true },
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.Center,
                    ) {
                        Icon(Icons.Rounded.BookmarkAdd, null, tint = OnGold, modifier = Modifier.size(17.dp))
                        Spacer(modifier = Modifier.width(6.dp))
                        Text("Créer un checkpoint", style = MaterialTheme.typography.labelLarge, color = OnGold, fontWeight = FontWeight.SemiBold)
                    }
                }
                items(checkpoints, key = { it.id }) { cp ->
                    val dateStr = remember(cp.createdAt) {
                        SimpleDateFormat("dd MMM yyyy · HH:mm", Locale.getDefault()).format(Date(cp.createdAt))
                    }
                    var confirmDeleteCp by remember(cp.id) { mutableStateOf(false) }
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(14.dp))
                            .background(ObsidianCard)
                            .border(1.dp, ObsidianBorder, RoundedCornerShape(14.dp))
                            .padding(12.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text(cp.name, style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.SemiBold), color = TextPrimary, maxLines = 1, overflow = TextOverflow.Ellipsis)
                            Text("${cp.summary} · $dateStr", style = MaterialTheme.typography.labelSmall, color = TextSecondary)
                        }
                        Row(
                            modifier = Modifier
                                .clip(RoundedCornerShape(8.dp))
                                .background(ObsidianRaised)
                                .clickable {
                                    scope.launch {
                                        val count = batch4Repository.restoreCheckpoint(cp)
                                        statusError = false
                                        statusText = "Checkpoint restauré ($count fait(s))."
                                    }
                                }
                                .padding(horizontal = 9.dp, vertical = 6.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(4.dp),
                        ) {
                            Icon(Icons.Rounded.Restore, null, tint = GoldPrimary, modifier = Modifier.size(14.dp))
                            Text("Restaurer", style = MaterialTheme.typography.labelSmall, color = GoldPrimary)
                        }
                        IconButton(onClick = { confirmDeleteCp = true }, modifier = Modifier.size(30.dp)) {
                            Icon(Icons.Rounded.DeleteOutline, "Supprimer", tint = StatusRed, modifier = Modifier.size(16.dp))
                        }
                    }
                    if (confirmDeleteCp) {
                        app.yfactory.nativeapp.ui.components.YFactoryConfirmDeleteDialog(
                            title = "Supprimer le checkpoint « ${cp.name} » ?",
                            message = "Ce point de restauration sera définitivement supprimé.",
                            onDismiss = { confirmDeleteCp = false },
                            onConfirm = {
                                confirmDeleteCp = false
                                scope.launch { batch4Repository.deleteCheckpoint(cp.id) }
                            },
                        )
                    }
                }
            }
            item(key = "mem_bottom") { Spacer(modifier = Modifier.height(20.dp)) }
        }
    }

    if (showAddMemory) {
        MemoryEditorDialog(
            initial = null,
            onDismiss = { showAddMemory = false },
            onSave = { title, content, kind ->
                showAddMemory = false
                val now = System.currentTimeMillis()
                scope.launch {
                    batch4Repository.upsertMemory(
                        MemoryEntity(
                            id = "mem_${UUID.randomUUID().toString().take(8)}",
                            scope = "global",
                            kind = kind,
                            title = title,
                            content = content,
                            isActive = true,
                            createdAt = now,
                            updatedAt = now,
                        ),
                    )
                }
            },
        )
    }

    editingMemory?.let { target ->
        MemoryEditorDialog(
            initial = target,
            onDismiss = { editingMemory = null },
            onSave = { title, content, kind ->
                editingMemory = null
                scope.launch {
                    batch4Repository.upsertMemory(
                        target.copy(
                            title = title,
                            content = content,
                            kind = kind,
                            updatedAt = System.currentTimeMillis(),
                        ),
                    )
                }
            },
        )
    }

    if (showAddCheckpoint) {
        var cpName by remember { mutableStateOf("") }
        AlertDialog(
            onDismissRequest = { showAddCheckpoint = false },
            shape = app.yfactory.nativeapp.theme.YFShapes.Dialog,
            containerColor = ObsidianCard,
            titleContentColor = TextPrimary,
            title = { Text("Nouveau checkpoint mémoire") },
            text = {
                OutlinedTextField(
                    value = cpName,
                    onValueChange = { cpName = it },
                    label = { Text("Nom du snapshot") },
                    placeholder = { Text("Ex: Avant refonte produit") },
                    singleLine = true,
                    shape = app.yfactory.nativeapp.theme.YFShapes.Control,
                    modifier = Modifier.fillMaxWidth(),
                )
            },
            confirmButton = {
                TextButton(
                    onClick = {
                        showAddCheckpoint = false
                        scope.launch {
                            batch4Repository.createCheckpoint(cpName.ifBlank { "Snapshot" })
                            statusError = false
                            statusText = "Checkpoint enregistré."
                        }
                    },
                ) { Text("Créer", color = GoldPrimary) }
            },
            dismissButton = {
                TextButton(onClick = { showAddCheckpoint = false }) { Text("Annuler", color = TextSecondary) }
            },
        )
    }
}

@Composable
private fun MemoryEditorDialog(
    initial: MemoryEntity?,
    onDismiss: () -> Unit,
    onSave: (String, String, String) -> Unit,
) {
    var title by remember { mutableStateOf(initial?.title.orEmpty()) }
    var content by remember { mutableStateOf(initial?.content.orEmpty()) }
    var kind by remember { mutableStateOf(initial?.kind ?: "fact") }

    if (initial != null) {
        app.yfactory.nativeapp.ui.components.AutoSaveEffect(
            value = listOf(title.trim(), content.trim(), kind),
            savedValue = listOf(initial.title.trim(), initial.content.trim(), initial.kind),
            debounceMs = 700L,
            enabled = title.isNotBlank() || content.isNotBlank(),
        ) {
            onSave(title.trim(), content.trim(), kind)
        }
    }

    AlertDialog(
        onDismissRequest = onDismiss,
        shape = app.yfactory.nativeapp.theme.YFShapes.Dialog,
        containerColor = ObsidianCard,
        titleContentColor = TextPrimary,
        title = { Text(if (initial == null) "Ajouter une mémoire" else "Modifier la mémoire") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    listOf("fact", "preference", "project").forEach { k ->
                        val sel = kind == k
                        Box(
                            modifier = Modifier
                                .clip(RoundedCornerShape(100.dp))
                                .background(if (sel) GoldContainer else ObsidianCard)
                                .border(0.6.dp, if (sel) GoldPrimary else ObsidianBorder, RoundedCornerShape(100.dp))
                                .clickable { kind = k }
                                .padding(horizontal = 10.dp, vertical = 5.dp),
                        ) {
                            Text(k, style = MaterialTheme.typography.labelSmall, color = if (sel) GoldPrimary else TextSecondary)
                        }
                    }
                }
                OutlinedTextField(
                    value = title,
                    onValueChange = { title = it },
                    label = { Text("Titre") },
                    singleLine = true,
                    shape = app.yfactory.nativeapp.theme.YFShapes.Control,
                    modifier = Modifier.fillMaxWidth(),
                )
                OutlinedTextField(
                    value = content,
                    onValueChange = { content = it },
                    label = { Text("Fait / Préférence") },
                    minLines = 2,
                    maxLines = 5,
                    shape = app.yfactory.nativeapp.theme.YFShapes.Control,
                    modifier = Modifier.fillMaxWidth(),
                )
            }
        },
        confirmButton = {
            TextButton(
                onClick = { onSave(title.trim(), content.trim(), kind) },
                enabled = title.isNotBlank() && content.isNotBlank(),
            ) { Text("Enregistrer", color = GoldPrimary) }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) { Text("Annuler", color = TextSecondary) }
        },
    )
}
