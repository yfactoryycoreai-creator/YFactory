package app.yfactory.nativeapp.ui.skills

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
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.ContentCopy
import androidx.compose.material.icons.rounded.DeleteOutline
import androidx.compose.material.icons.rounded.Edit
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
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import app.yfactory.nativeapp.data.local.Batch4Repository
import app.yfactory.nativeapp.data.local.SkillEntity
import app.yfactory.nativeapp.theme.GoldContainer
import app.yfactory.nativeapp.theme.GoldPrimary
import app.yfactory.nativeapp.theme.ObsidianBg
import app.yfactory.nativeapp.theme.ObsidianBorder
import app.yfactory.nativeapp.theme.ObsidianCard
import app.yfactory.nativeapp.theme.ObsidianRaised
import app.yfactory.nativeapp.theme.ObsidianSurface
import app.yfactory.nativeapp.theme.OnGold
import app.yfactory.nativeapp.theme.StatusRed
import app.yfactory.nativeapp.theme.TextPrimary
import app.yfactory.nativeapp.theme.TextSecondary
import app.yfactory.nativeapp.theme.TextTertiary
import kotlinx.coroutines.launch
import java.util.UUID

private val SKILL_SCOPE_TABS = listOf(
    "all" to "All (Global)",
    "image" to "Image",
    "chat" to "Chat",
    "stories" to "My Stories",
)

@Composable
fun SkillsHubScreen(
    batch4Repository: Batch4Repository,
    onBack: () -> Unit,
) {
    val scope = rememberCoroutineScope()
    val skills by batch4Repository.observeSkills().collectAsState(initial = emptyList())
    var selectedTab by remember { mutableStateOf("all") }
    var editingSkill by remember { mutableStateOf<SkillEntity?>(null) }
    var showNewDialog by remember { mutableStateOf(false) }

    LaunchedEffect(Unit) {
        batch4Repository.ensureBuiltInSkillsSeeded()
    }

    val filtered = remember(skills, selectedTab) {
        if (selectedTab == "all") skills
        else skills.filter { it.scope == selectedTab || it.scope == "all" }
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
                    text = "Skills Hub",
                    style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.SemiBold),
                    color = TextPrimary,
                )
                Text(
                    text = "${skills.count { it.isActive }} actif(s) · ${skills.size} compétences",
                    style = MaterialTheme.typography.labelSmall,
                    color = TextTertiary,
                )
            }
            Row(
                modifier = Modifier
                    .padding(end = 6.dp)
                    .clip(RoundedCornerShape(100.dp))
                    .background(GoldPrimary)
                    .clickable { showNewDialog = true }
                    .padding(horizontal = 11.dp, vertical = 7.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(4.dp),
            ) {
                Icon(Icons.Rounded.Add, null, tint = OnGold, modifier = Modifier.size(15.dp))
                Text("New Skill", style = MaterialTheme.typography.labelMedium, color = OnGold, fontWeight = FontWeight.SemiBold)
            }
        }
        HorizontalDivider(thickness = 0.5.dp, color = ObsidianBorder)

        // Exact 4 scope filter tabs
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .horizontalScroll(rememberScrollState())
                .padding(horizontal = 14.dp, vertical = 10.dp),
            horizontalArrangement = Arrangement.spacedBy(7.dp),
        ) {
            SKILL_SCOPE_TABS.forEach { (id, label) ->
                val selected = selectedTab == id
                Box(
                    modifier = Modifier
                        .clip(RoundedCornerShape(100.dp))
                        .background(if (selected) GoldContainer else ObsidianCard)
                        .border(1.dp, if (selected) GoldPrimary else ObsidianBorder, RoundedCornerShape(100.dp))
                        .clickable { selectedTab = id }
                        .padding(horizontal = 12.dp, vertical = 6.dp),
                ) {
                    Text(
                        text = label,
                        style = MaterialTheme.typography.labelSmall.copy(
                            fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Medium,
                        ),
                        color = if (selected) GoldPrimary else TextSecondary,
                    )
                }
            }
        }

        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(horizontal = 14.dp, vertical = 4.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            items(filtered, key = { it.id }) { skill ->
                val scopeLabel = SKILL_SCOPE_TABS.firstOrNull { it.first == skill.scope }?.second ?: "Global"
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(14.dp))
                        .background(ObsidianCard)
                        .border(1.dp, if (skill.isActive) GoldPrimary else ObsidianBorder, RoundedCornerShape(14.dp))
                        .padding(12.dp),
                    verticalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                            Text(
                                text = skill.name,
                                style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.SemiBold),
                                color = TextPrimary,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                            Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                Box(
                                    modifier = Modifier
                                        .clip(RoundedCornerShape(6.dp))
                                        .background(GoldContainer)
                                        .padding(horizontal = 6.dp, vertical = 1.dp),
                                ) {
                                    Text(scopeLabel, style = MaterialTheme.typography.labelSmall, color = GoldPrimary)
                                }
                                if (skill.isBuiltIn) {
                                    Box(
                                        modifier = Modifier
                                            .clip(RoundedCornerShape(6.dp))
                                            .background(ObsidianRaised)
                                            .padding(horizontal = 6.dp, vertical = 1.dp),
                                    ) {
                                        Text("Intégré", style = MaterialTheme.typography.labelSmall, color = TextSecondary)
                                    }
                                }
                            }
                        }
                        Switch(
                            checked = skill.isActive,
                            onCheckedChange = { checked ->
                                scope.launch { batch4Repository.setSkillActive(skill.id, checked) }
                            },
                            colors = SwitchDefaults.colors(checkedThumbColor = OnGold, checkedTrackColor = GoldPrimary),
                        )
                    }
                    if (skill.description.isNotBlank()) {
                        Text(skill.description, style = MaterialTheme.typography.bodySmall, color = TextSecondary)
                    }
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.End,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        if (skill.isBuiltIn) {
                            Row(
                                modifier = Modifier
                                    .clip(RoundedCornerShape(8.dp))
                                    .background(ObsidianRaised)
                                    .clickable {
                                        scope.launch {
                                            val copy = batch4Repository.duplicateSkillAsCustom(skill)
                                            editingSkill = copy
                                        }
                                    }
                                    .padding(horizontal = 10.dp, vertical = 5.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(4.dp),
                            ) {
                                Icon(Icons.Rounded.ContentCopy, null, tint = GoldPrimary, modifier = Modifier.size(13.dp))
                                Text("Customize Copy", style = MaterialTheme.typography.labelSmall, color = GoldPrimary)
                            }
                        } else {
                            var confirmDeleteSkill by remember(skill.id) { mutableStateOf(false) }
                            IconButton(onClick = { editingSkill = skill }, modifier = Modifier.size(32.dp)) {
                                Icon(Icons.Rounded.Edit, "Modifier", tint = GoldPrimary, modifier = Modifier.size(16.dp))
                            }
                            IconButton(
                                onClick = { confirmDeleteSkill = true },
                                modifier = Modifier.size(32.dp),
                            ) {
                                Icon(Icons.Rounded.DeleteOutline, "Supprimer", tint = StatusRed, modifier = Modifier.size(16.dp))
                            }
                            if (confirmDeleteSkill) {
                                app.yfactory.nativeapp.ui.components.YFactoryConfirmDeleteDialog(
                                    title = "Supprimer « ${skill.name} » ?",
                                    message = "Cette compétence personnalisée sera définitivement supprimée.",
                                    onDismiss = { confirmDeleteSkill = false },
                                    onConfirm = {
                                        confirmDeleteSkill = false
                                        scope.launch { batch4Repository.deleteCustomSkill(skill.id) }
                                    },
                                )
                            }
                        }
                    }
                }
            }
            item(key = "skills_bottom") { Spacer(modifier = Modifier.height(20.dp)) }
        }
    }

    if (showNewDialog) {
        SkillEditorDialog(
            initial = null,
            onDismiss = { showNewDialog = false },
            onSave = { name, skScope, desc, instructions, active ->
                showNewDialog = false
                val now = System.currentTimeMillis()
                scope.launch {
                    batch4Repository.upsertSkill(
                        SkillEntity(
                            id = "skill_custom_${UUID.randomUUID().toString().take(8)}",
                            name = name,
                            description = desc,
                            scope = skScope,
                            instructions = instructions,
                            isBuiltIn = false,
                            isActive = active,
                            createdAt = now,
                            updatedAt = now,
                        ),
                    )
                }
            },
        )
    }

    editingSkill?.let { target ->
        SkillEditorDialog(
            initial = target,
            onDismiss = { editingSkill = null },
            onSave = { name, skScope, desc, instructions, active ->
                editingSkill = null
                scope.launch {
                    batch4Repository.upsertSkill(
                        target.copy(
                            name = name,
                            description = desc,
                            scope = skScope,
                            instructions = instructions,
                            isActive = active,
                            updatedAt = System.currentTimeMillis(),
                        ),
                    )
                }
            },
        )
    }
}

@Composable
private fun SkillEditorDialog(
    initial: SkillEntity?,
    onDismiss: () -> Unit,
    onSave: (String, String, String, String, Boolean) -> Unit,
) {
    var name by remember { mutableStateOf(initial?.name.orEmpty()) }
    var skScope by remember { mutableStateOf(initial?.scope ?: "all") }
    var desc by remember { mutableStateOf(initial?.description.orEmpty()) }
    var instructions by remember { mutableStateOf(initial?.instructions.orEmpty()) }
    var isActive by remember { mutableStateOf(initial?.isActive ?: true) }

    if (initial != null && !initial.isBuiltIn) {
        app.yfactory.nativeapp.ui.components.AutoSaveEffect(
            value = listOf(name.trim(), skScope, desc.trim(), instructions.trim(), isActive.toString()),
            savedValue = listOf(initial.name.trim(), initial.scope, initial.description.trim(), initial.instructions.trim(), initial.isActive.toString()),
            debounceMs = 700L,
            enabled = name.isNotBlank() && instructions.isNotBlank(),
        ) {
            onSave(name.trim(), skScope, desc.trim(), instructions.trim(), isActive)
        }
    }

    AlertDialog(
        onDismissRequest = onDismiss,
        shape = app.yfactory.nativeapp.theme.YFShapes.Dialog,
        containerColor = ObsidianCard,
        titleContentColor = TextPrimary,
        title = { Text(if (initial == null) "Nouvelle Skill" else "Modifier la Skill") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                OutlinedTextField(
                    value = name,
                    onValueChange = { name = it },
                    label = { Text("Nom") },
                    singleLine = true,
                    shape = app.yfactory.nativeapp.theme.YFShapes.Control,
                    modifier = Modifier.fillMaxWidth(),
                )
                Row(
                    modifier = Modifier.horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    SKILL_SCOPE_TABS.forEach { (id, label) ->
                        val sel = skScope == id
                        Box(
                            modifier = Modifier
                                .clip(RoundedCornerShape(100.dp))
                                .background(if (sel) GoldContainer else ObsidianCard)
                                .border(0.6.dp, if (sel) GoldPrimary else ObsidianBorder, RoundedCornerShape(100.dp))
                                .clickable { skScope = id }
                                .padding(horizontal = 9.dp, vertical = 5.dp),
                        ) {
                            Text(label, style = MaterialTheme.typography.labelSmall, color = if (sel) GoldPrimary else TextSecondary)
                        }
                    }
                }
                OutlinedTextField(
                    value = desc,
                    onValueChange = { desc = it },
                    label = { Text("Description") },
                    singleLine = true,
                    shape = app.yfactory.nativeapp.theme.YFShapes.Control,
                    modifier = Modifier.fillMaxWidth(),
                )
                OutlinedTextField(
                    value = instructions,
                    onValueChange = { instructions = it },
                    label = { Text("Instructions système") },
                    minLines = 3,
                    maxLines = 6,
                    shape = app.yfactory.nativeapp.theme.YFShapes.Control,
                    modifier = Modifier.fillMaxWidth(),
                )
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text("Active", style = MaterialTheme.typography.bodySmall, color = TextPrimary, modifier = Modifier.weight(1f))
                    Switch(
                        checked = isActive,
                        onCheckedChange = { isActive = it },
                        colors = SwitchDefaults.colors(checkedThumbColor = OnGold, checkedTrackColor = GoldPrimary),
                    )
                }
            }
        },
        confirmButton = {
            TextButton(
                onClick = { onSave(name.trim(), skScope, desc.trim(), instructions.trim(), isActive) },
                enabled = name.isNotBlank() && instructions.isNotBlank(),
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
