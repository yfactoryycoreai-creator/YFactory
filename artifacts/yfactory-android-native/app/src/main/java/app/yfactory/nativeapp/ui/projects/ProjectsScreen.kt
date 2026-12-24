package app.yfactory.nativeapp.ui.projects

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
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.ChatBubbleOutline
import androidx.compose.material.icons.rounded.DeleteOutline
import androidx.compose.material.icons.rounded.DriveFileRenameOutline
import androidx.compose.material.icons.rounded.Folder
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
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
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import app.yfactory.nativeapp.data.local.Batch4Repository
import app.yfactory.nativeapp.data.local.ChatRepository
import app.yfactory.nativeapp.data.local.ConversationEntity
import app.yfactory.nativeapp.data.local.ProjectEntity
import app.yfactory.nativeapp.theme.GoldContainer
import app.yfactory.nativeapp.theme.GoldPrimary
import app.yfactory.nativeapp.theme.ObsidianBg
import app.yfactory.nativeapp.theme.ObsidianBorder
import app.yfactory.nativeapp.theme.ObsidianCard
import app.yfactory.nativeapp.theme.ObsidianSurface
import app.yfactory.nativeapp.theme.OnGold
import app.yfactory.nativeapp.theme.StatusRed
import app.yfactory.nativeapp.theme.TextPrimary
import app.yfactory.nativeapp.theme.TextSecondary
import app.yfactory.nativeapp.theme.TextTertiary
import kotlinx.coroutines.launch
import java.util.UUID

private val PROJECT_COLORS = listOf("#D4AF37", "#4CC38A", "#5B9BF0", "#E87A90", "#A78BFA", "#F97316")

@Composable
fun ProjectsScreen(
    batch4Repository: Batch4Repository,
    chatRepository: ChatRepository,
    conversations: List<ConversationEntity>,
    onStartChatInProject: (String) -> Unit,
    onOpenConversation: (String) -> Unit,
    onBack: () -> Unit,
) {
    val scope = rememberCoroutineScope()
    val projects by batch4Repository.observeProjects().collectAsState(initial = emptyList())
    var selectedProjectId by remember { mutableStateOf<String?>(null) }
    var editorTarget by remember { mutableStateOf<ProjectEntity?>(null) }
    var showCreateDialog by remember { mutableStateOf(false) }
    var pendingDeleteProject by remember { mutableStateOf<ProjectEntity?>(null) }

    val selectedProject = remember(projects, selectedProjectId) {
        projects.firstOrNull { it.id == selectedProjectId }
    }

    if (selectedProject != null) {
        val projConvs = remember(conversations, selectedProject.id) {
            conversations.filter { it.projectId == selectedProject.id }
        }
        ProjectDetailScreen(
            project = selectedProject,
            conversations = projConvs,
            onBack = { selectedProjectId = null },
            onEdit = { editorTarget = selectedProject },
            onDelete = { pendingDeleteProject = selectedProject },
            onNewChat = { onStartChatInProject(selectedProject.id) },
            onOpenConversation = onOpenConversation,
        )
    }
    pendingDeleteProject?.let { target ->
        app.yfactory.nativeapp.ui.components.YFactoryConfirmDeleteDialog(
            title = "Supprimer le projet « ${target.name} » ?",
            message = "Le projet sera supprimé. Les conversations associées seront conservées hors projet.",
            onDismiss = { pendingDeleteProject = null },
            onConfirm = {
                pendingDeleteProject = null
                scope.launch {
                    chatRepository.clearProjectFromConversations(target.id)
                    batch4Repository.deleteProject(target.id)
                    selectedProjectId = null
                }
            },
        )
    }
    if (selectedProject == null) {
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
                        text = "Projets",
                        style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.SemiBold),
                        color = TextPrimary,
                    )
                    Text(
                        text = "${projects.size} dossier${if (projects.size > 1) "s" else ""} · Instructions dédiées",
                        style = MaterialTheme.typography.labelSmall,
                        color = TextTertiary,
                    )
                }
                Row(
                    modifier = Modifier
                        .padding(end = 6.dp)
                        .clip(RoundedCornerShape(100.dp))
                        .background(GoldPrimary)
                        .clickable { showCreateDialog = true }
                        .padding(horizontal = 12.dp, vertical = 7.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(4.dp),
                ) {
                    Icon(Icons.Rounded.Add, null, tint = OnGold, modifier = Modifier.size(16.dp))
                    Text("Projet", style = MaterialTheme.typography.labelMedium, color = OnGold, fontWeight = FontWeight.SemiBold)
                }
            }
            HorizontalDivider(thickness = 0.5.dp, color = ObsidianBorder)

            if (projects.isEmpty()) {
                Box(modifier = Modifier.fillMaxSize().padding(24.dp), contentAlignment = Alignment.Center) {
                    Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        Icon(Icons.Rounded.Folder, null, tint = GoldPrimary.copy(alpha = 0.8f), modifier = Modifier.size(36.dp))
                        Text("Aucun projet pour le moment", style = MaterialTheme.typography.titleSmall, color = TextPrimary)
                        Text(
                            text = "Regroupez vos discussions par dossier avec des instructions système personnalisées.",
                            style = MaterialTheme.typography.bodySmall,
                            color = TextSecondary,
                        )
                    }
                }
            } else {
                LazyColumn(
                    modifier = Modifier.fillMaxSize(),
                    contentPadding = PaddingValues(14.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    items(projects, key = { it.id }) { proj ->
                        val count = conversations.count { it.projectId == proj.id }
                        val color = runCatching { Color(android.graphics.Color.parseColor(proj.colorHex)) }.getOrDefault(GoldPrimary)
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(14.dp))
                                .background(ObsidianCard)
                                .border(1.dp, ObsidianBorder, RoundedCornerShape(14.dp))
                                .clickable { selectedProjectId = proj.id }
                                .padding(14.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(12.dp),
                        ) {
                            Box(
                                modifier = Modifier
                                    .size(40.dp)
                                    .clip(RoundedCornerShape(10.dp))
                                    .background(color.copy(alpha = 0.16f)),
                                contentAlignment = Alignment.Center,
                            ) {
                                Icon(Icons.Rounded.Folder, null, tint = color, modifier = Modifier.size(22.dp))
                            }
                            Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                                Text(
                                    text = proj.name,
                                    style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.SemiBold),
                                    color = TextPrimary,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                )
                                Text(
                                    text = proj.description.ifBlank { "$count discussion${if (count > 1) "s" else ""}" },
                                    style = MaterialTheme.typography.labelSmall,
                                    color = TextSecondary,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                )
                            }
                            Box(
                                modifier = Modifier
                                    .clip(RoundedCornerShape(100.dp))
                                    .background(ObsidianSurface)
                                    .padding(horizontal = 8.dp, vertical = 3.dp),
                            ) {
                                Text("$count", style = MaterialTheme.typography.labelSmall, color = GoldPrimary)
                            }
                        }
                    }
                }
            }
        }
    }

    if (showCreateDialog) {
        ProjectEditorDialog(
            initial = null,
            onDismiss = { showCreateDialog = false },
            onSave = { name, desc, instructions, colorHex ->
                showCreateDialog = false
                val now = System.currentTimeMillis()
                scope.launch {
                    batch4Repository.upsertProject(
                        ProjectEntity(
                            id = "proj_${UUID.randomUUID().toString().take(10)}",
                            name = name,
                            description = desc,
                            instructions = instructions,
                            colorHex = colorHex,
                            createdAt = now,
                            updatedAt = now,
                        ),
                    )
                }
            },
        )
    }

    editorTarget?.let { target ->
        ProjectEditorDialog(
            initial = target,
            onDismiss = { editorTarget = null },
            onSave = { name, desc, instructions, colorHex ->
                editorTarget = null
                scope.launch {
                    batch4Repository.upsertProject(
                        target.copy(
                            name = name,
                            description = desc,
                            instructions = instructions,
                            colorHex = colorHex,
                            updatedAt = System.currentTimeMillis(),
                        ),
                    )
                }
            },
        )
    }
}

@Composable
private fun ProjectDetailScreen(
    project: ProjectEntity,
    conversations: List<ConversationEntity>,
    onBack: () -> Unit,
    onEdit: () -> Unit,
    onDelete: () -> Unit,
    onNewChat: () -> Unit,
    onOpenConversation: (String) -> Unit,
) {
    val accent = runCatching { Color(android.graphics.Color.parseColor(project.colorHex)) }.getOrDefault(GoldPrimary)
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
            Box(modifier = Modifier.size(10.dp).clip(CircleShape).background(accent))
            Spacer(modifier = Modifier.width(8.dp))
            Text(
                text = project.name,
                style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.SemiBold),
                color = TextPrimary,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.weight(1f),
            )
            IconButton(onClick = onEdit) {
                Icon(Icons.Rounded.DriveFileRenameOutline, "Modifier", tint = TextSecondary, modifier = Modifier.size(19.dp))
            }
            IconButton(onClick = onDelete) {
                Icon(Icons.Rounded.DeleteOutline, "Supprimer", tint = StatusRed, modifier = Modifier.size(19.dp))
            }
        }
        HorizontalDivider(thickness = 0.5.dp, color = ObsidianBorder)

        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(14.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            if (project.description.isNotBlank() || project.instructions.isNotBlank()) {
                item(key = "proj_meta") {
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(14.dp))
                            .background(ObsidianCard)
                            .border(1.dp, ObsidianBorder, RoundedCornerShape(14.dp))
                            .padding(14.dp),
                        verticalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        if (project.description.isNotBlank()) {
                            Text(project.description, style = MaterialTheme.typography.bodySmall, color = TextSecondary)
                        }
                        if (project.instructions.isNotBlank()) {
                            Text("Instructions système", style = MaterialTheme.typography.labelSmall, color = GoldPrimary)
                            Text(project.instructions, style = MaterialTheme.typography.bodySmall, color = TextPrimary)
                        }
                    }
                }
            }

            item(key = "proj_new_chat") {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(44.dp)
                        .clip(RoundedCornerShape(12.dp))
                        .background(GoldPrimary)
                        .clickable { onNewChat() },
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.Center,
                ) {
                    Icon(Icons.Rounded.Add, null, tint = OnGold, modifier = Modifier.size(18.dp))
                    Spacer(modifier = Modifier.width(6.dp))
                    Text("Nouvelle discussion dans ce projet", style = MaterialTheme.typography.labelLarge, color = OnGold, fontWeight = FontWeight.SemiBold)
                }
            }

            if (conversations.isEmpty()) {
                item(key = "proj_empty") {
                    Text(
                        text = "Aucune discussion dans ce projet.",
                        style = MaterialTheme.typography.bodySmall,
                        color = TextTertiary,
                        modifier = Modifier.padding(vertical = 12.dp),
                    )
                }
            } else {
                items(conversations, key = { it.id }) { conv ->
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(12.dp))
                            .background(ObsidianCard)
                            .border(1.dp, ObsidianBorder, RoundedCornerShape(12.dp))
                            .clickable { onOpenConversation(conv.id) }
                            .padding(horizontal = 12.dp, vertical = 12.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                    ) {
                        Icon(Icons.Rounded.ChatBubbleOutline, null, tint = GoldPrimary, modifier = Modifier.size(17.dp))
                        Text(
                            text = conv.title,
                            style = MaterialTheme.typography.bodyMedium,
                            color = TextPrimary,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                            modifier = Modifier.weight(1f),
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun ProjectEditorDialog(
    initial: ProjectEntity?,
    onDismiss: () -> Unit,
    onSave: (String, String, String, String) -> Unit,
) {
    var name by remember { mutableStateOf(initial?.name.orEmpty()) }
    var description by remember { mutableStateOf(initial?.description.orEmpty()) }
    var instructions by remember { mutableStateOf(initial?.instructions.orEmpty()) }
    var colorHex by remember { mutableStateOf(initial?.colorHex ?: PROJECT_COLORS.first()) }

    if (initial != null) {
        app.yfactory.nativeapp.ui.components.AutoSaveEffect(
            value = listOf(name.trim(), description.trim(), instructions.trim(), colorHex),
            savedValue = listOf(initial.name.trim(), initial.description.trim(), initial.instructions.trim(), initial.colorHex),
            debounceMs = 700L,
            enabled = name.isNotBlank(),
        ) {
            onSave(name.trim(), description.trim(), instructions.trim(), colorHex)
        }
    }

    AlertDialog(
        onDismissRequest = onDismiss,
        shape = app.yfactory.nativeapp.theme.YFShapes.Dialog,
        containerColor = ObsidianCard,
        titleContentColor = TextPrimary,
        title = { Text(if (initial == null) "Nouveau projet" else "Modifier le projet") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                OutlinedTextField(
                    value = name,
                    onValueChange = { name = it },
                    label = { Text("Nom du projet") },
                    singleLine = true,
                    shape = app.yfactory.nativeapp.theme.YFShapes.Control,
                    modifier = Modifier.fillMaxWidth(),
                )
                OutlinedTextField(
                    value = description,
                    onValueChange = { description = it },
                    label = { Text("Description (optionnelle)") },
                    singleLine = true,
                    shape = app.yfactory.nativeapp.theme.YFShapes.Control,
                    modifier = Modifier.fillMaxWidth(),
                )
                OutlinedTextField(
                    value = instructions,
                    onValueChange = { instructions = it },
                    label = { Text("Instructions système du projet") },
                    minLines = 3,
                    maxLines = 5,
                    shape = app.yfactory.nativeapp.theme.YFShapes.Control,
                    modifier = Modifier.fillMaxWidth(),
                )
                Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    PROJECT_COLORS.forEach { hex ->
                        val c = runCatching { Color(android.graphics.Color.parseColor(hex)) }.getOrDefault(GoldPrimary)
                        Box(
                            modifier = Modifier
                                .size(24.dp)
                                .clip(CircleShape)
                                .background(c)
                                .border(if (colorHex == hex) 2.dp else 0.dp, TextPrimary, CircleShape)
                                .clickable { colorHex = hex },
                        )
                    }
                }
            }
        },
        confirmButton = {
            TextButton(
                onClick = { onSave(name.trim(), description.trim(), instructions.trim(), colorHex) },
                enabled = name.isNotBlank(),
            ) {
                Text("Enregistrer", color = GoldPrimary)
            }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) {
                Text("Annuler", color = TextSecondary)
            }
        },
    )
}
