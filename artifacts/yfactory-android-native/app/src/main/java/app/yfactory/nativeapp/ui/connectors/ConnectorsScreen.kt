package app.yfactory.nativeapp.ui.connectors

import androidx.compose.animation.AnimatedVisibility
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
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material.icons.rounded.DeleteOutline
import androidx.compose.material.icons.rounded.ExpandLess
import androidx.compose.material.icons.rounded.ExpandMore
import androidx.compose.material.icons.rounded.Hub
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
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
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import app.yfactory.nativeapp.data.local.Batch4Repository
import app.yfactory.nativeapp.data.local.McpServerEntity
import app.yfactory.nativeapp.data.mcp.McpCategory
import app.yfactory.nativeapp.data.mcp.McpClient
import app.yfactory.nativeapp.data.mcp.McpConnectorPreset
import app.yfactory.nativeapp.data.mcp.McpPresetsCatalog
import app.yfactory.nativeapp.data.mcp.McpToolInfo
import app.yfactory.nativeapp.theme.GoldContainer
import app.yfactory.nativeapp.theme.GoldPrimary
import app.yfactory.nativeapp.theme.ObsidianBg
import app.yfactory.nativeapp.theme.ObsidianBorder
import app.yfactory.nativeapp.theme.ObsidianCard
import app.yfactory.nativeapp.theme.ObsidianRaised
import app.yfactory.nativeapp.theme.ObsidianSurface
import app.yfactory.nativeapp.theme.OnGold
import app.yfactory.nativeapp.theme.ScrimColor
import app.yfactory.nativeapp.theme.SheetSurface
import app.yfactory.nativeapp.theme.StatusGreen
import app.yfactory.nativeapp.theme.StatusRed
import app.yfactory.nativeapp.theme.TextPrimary
import app.yfactory.nativeapp.theme.TextSecondary
import app.yfactory.nativeapp.theme.TextTertiary
import app.yfactory.nativeapp.theme.YFShapes
import app.yfactory.nativeapp.ui.components.RoundedBackButton
import app.yfactory.nativeapp.ui.components.YFIcons
import app.yfactory.nativeapp.ui.components.pressScale
import kotlinx.coroutines.launch
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import java.util.UUID

private val mcpJson = Json { ignoreUnknownKeys = true }

@Composable
fun ConnectorsScreen(
    batch4Repository: Batch4Repository,
    mcpClient: McpClient,
    onBack: () -> Unit,
) {
    val scope = rememberCoroutineScope()
    val servers by batch4Repository.observeMcpServers().collectAsState(initial = emptyList())
    var selectedCategory by remember { mutableStateOf(McpCategory.ALL) }
    var editingPreset by remember { mutableStateOf<McpConnectorPreset?>(null) }
    var showCustomSheet by remember { mutableStateOf(false) }
    var expandedServerId by remember { mutableStateOf<String?>(null) }
    var pendingDeleteServer by remember { mutableStateOf<McpServerEntity?>(null) }

    pendingDeleteServer?.let { target ->
        app.yfactory.nativeapp.ui.components.YFactoryConfirmDeleteDialog(
            title = "Supprimer le connecteur « ${target.name} » ?",
            message = "Ce serveur MCP et sa configuration locale seront supprimés.",
            onDismiss = { pendingDeleteServer = null },
            onConfirm = {
                pendingDeleteServer = null
                scope.launch { batch4Repository.deleteMcpServer(target.id) }
            },
        )
    }

    val filteredPresets = remember(selectedCategory) {
        if (selectedCategory == McpCategory.ALL) McpPresetsCatalog.ALL
        else McpPresetsCatalog.ALL.filter { it.category == selectedCategory }
    }

    val filteredServers = remember(servers, selectedCategory) {
        if (selectedCategory == McpCategory.ALL) servers
        else servers.filter { it.category == selectedCategory.id || it.category == "custom" }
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
            RoundedBackButton(onClick = onBack)
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = "Connecteurs MCP",
                    style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.SemiBold),
                    color = TextPrimary,
                )
                Text(
                    text = "${servers.count { it.isConnected }} connecté(s) · Remote MCP HTTPS",
                    style = MaterialTheme.typography.labelSmall,
                    color = TextTertiary,
                )
            }
            Row(
                modifier = Modifier
                    .pressScale()
                    .clip(YFShapes.Pill)
                    .background(GoldPrimary)
                    .clickable { showCustomSheet = true }
                    .padding(horizontal = 12.dp, vertical = 7.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(4.dp),
            ) {
                Icon(YFIcons.Plus, null, tint = OnGold, modifier = Modifier.size(15.dp))
                Text("Custom", style = MaterialTheme.typography.labelMedium, color = OnGold, fontWeight = FontWeight.SemiBold)
            }
        }
        HorizontalDivider(thickness = 0.5.dp, color = ObsidianBorder)

        // Exact 6 category filter chips
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .horizontalScroll(rememberScrollState())
                .padding(horizontal = 14.dp, vertical = 10.dp),
            horizontalArrangement = Arrangement.spacedBy(7.dp),
        ) {
            McpCategory.entries.forEach { cat ->
                val selected = selectedCategory == cat
                Box(
                    modifier = Modifier
                        .clip(RoundedCornerShape(100.dp))
                        .background(if (selected) GoldContainer else ObsidianCard)
                        .border(1.dp, if (selected) GoldPrimary else ObsidianBorder, RoundedCornerShape(100.dp))
                        .clickable { selectedCategory = cat }
                        .padding(horizontal = 12.dp, vertical = 6.dp),
                ) {
                    Text(
                        text = cat.label,
                        style = MaterialTheme.typography.labelSmall.copy(
                            fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Medium,
                        ),
                        color = if (selected) GoldPrimary else TextSecondary,
                        maxLines = 1,
                        softWrap = false,
                    )
                }
            }
        }

        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(horizontal = 14.dp, vertical = 4.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            if (filteredServers.isNotEmpty()) {
                item(key = "hdr_connected") {
                    Text(
                        text = "SERVEURS CONFIGURÉS (${filteredServers.size})",
                        style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.SemiBold),
                        color = GoldPrimary,
                        modifier = Modifier.padding(vertical = 2.dp),
                    )
                }
                items(filteredServers, key = { "srv_${it.id}" }) { srv ->
                    val expanded = expandedServerId == srv.id
                    val tools = remember(srv.toolsJson) {
                        runCatching { mcpJson.decodeFromString<List<McpToolInfo>>(srv.toolsJson) }.getOrDefault(emptyList())
                    }
                    val enabledNames = remember(srv.enabledToolsJson, tools) {
                        runCatching { mcpJson.decodeFromString<List<String>>(srv.enabledToolsJson).toSet() }
                            .getOrDefault(tools.map { it.name }.toSet())
                    }
                    ConfiguredMcpServerCard(
                        server = srv,
                        tools = tools,
                        enabledToolNames = enabledNames,
                        expanded = expanded,
                        onToggleExpand = { expandedServerId = if (expanded) null else srv.id },
                        onToggleEnabled = { checked ->
                            scope.launch { batch4Repository.upsertMcpServer(srv.copy(isEnabled = checked)) }
                        },
                        onToggleTool = { toolName, enabled ->
                            val nextSet = enabledNames.toMutableSet()
                            if (enabled) nextSet.add(toolName) else nextSet.remove(toolName)
                            scope.launch {
                                batch4Repository.upsertMcpServer(
                                    srv.copy(
                                        enabledToolsJson = mcpJson.encodeToString(nextSet.toList()),
                                        updatedAt = System.currentTimeMillis(),
                                    ),
                                )
                            }
                        },
                        onRefresh = {
                            scope.launch {
                                val token = batch4Repository.getMcpAuthToken(srv.id)
                                val headers = mcpClient.parseCustomHeadersJson(srv.customHeadersJson)
                                val res = mcpClient.connectAndDiscover(srv.url, token, headers, srv.transportMode)
                                batch4Repository.upsertMcpServer(
                                    srv.copy(
                                        isConnected = res.success,
                                        toolsJson = if (res.success) mcpJson.encodeToString(res.tools) else srv.toolsJson,
                                        enabledToolsJson = if (res.success) mcpJson.encodeToString(res.tools.map { it.name }) else srv.enabledToolsJson,
                                        lastStatus = if (res.success) "${res.tools.size} outil(s) découvert(s)" else (res.error ?: "Erreur"),
                                        updatedAt = System.currentTimeMillis(),
                                    ),
                                )
                            }
                        },
                        onDelete = { pendingDeleteServer = srv },
                    )
                }
            }

            item(key = "hdr_catalog") {
                Text(
                    text = "CATALOGUE MCP (${filteredPresets.size})",
                    style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.SemiBold),
                    color = TextTertiary,
                    modifier = Modifier.padding(top = 6.dp, bottom = 2.dp),
                )
            }
            items(filteredPresets, key = { "pre_${it.id}" }) { preset ->
                val accent = runCatching { Color(android.graphics.Color.parseColor(preset.accentHex)) }.getOrDefault(GoldPrimary)
                val alreadyLinked = servers.any { it.presetId == preset.id && it.isConnected }
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(14.dp))
                        .background(ObsidianCard)
                        .border(1.dp, if (alreadyLinked) StatusGreen.copy(alpha = 0.4f) else ObsidianBorder, RoundedCornerShape(14.dp))
                        .clickable { editingPreset = preset }
                        .padding(12.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    Box(
                        modifier = Modifier
                            .size(40.dp)
                            .clip(RoundedCornerShape(10.dp))
                            .background(accent.copy(alpha = 0.14f)),
                        contentAlignment = Alignment.Center,
                    ) {
                        Text(preset.iconText, style = MaterialTheme.typography.labelMedium.copy(fontWeight = FontWeight.Bold), color = accent)
                    }
                    Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            Text(preset.name, style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.SemiBold), color = TextPrimary)
                            Box(
                                modifier = Modifier
                                    .clip(RoundedCornerShape(6.dp))
                                    .background(ObsidianRaised)
                                    .padding(horizontal = 6.dp, vertical = 1.dp),
                            ) {
                                Text(preset.badge, style = MaterialTheme.typography.labelSmall, color = GoldPrimary)
                            }
                        }
                        Text(preset.description, style = MaterialTheme.typography.bodySmall, color = TextSecondary, maxLines = 2, overflow = TextOverflow.Ellipsis)
                    }
                    if (alreadyLinked) {
                        Icon(Icons.Rounded.CheckCircle, "Connecté", tint = StatusGreen, modifier = Modifier.size(18.dp))
                    } else {
                        Icon(Icons.Rounded.Add, "Configurer", tint = GoldPrimary, modifier = Modifier.size(18.dp))
                    }
                }
            }
            item(key = "mcp_bottom") { Spacer(modifier = Modifier.height(20.dp)) }
        }
    }

    if (showCustomSheet || editingPreset != null) {
        McpSetupSheet(
            preset = editingPreset,
            mcpClient = mcpClient,
            onDismiss = {
                showCustomSheet = false
                editingPreset = null
            },
            onSaveConnected = { server, token ->
                showCustomSheet = false
                editingPreset = null
                scope.launch {
                    batch4Repository.upsertMcpServer(server, authTokenOverride = token)
                    expandedServerId = server.id
                }
            },
        )
    }
}

@Composable
private fun ConfiguredMcpServerCard(
    server: McpServerEntity,
    tools: List<McpToolInfo>,
    enabledToolNames: Set<String>,
    expanded: Boolean,
    onToggleExpand: () -> Unit,
    onToggleEnabled: (Boolean) -> Unit,
    onToggleTool: (String, Boolean) -> Unit,
    onRefresh: () -> Unit,
    onDelete: () -> Unit,
) {
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(14.dp))
            .background(ObsidianCard)
            .border(1.dp, if (server.isConnected) StatusGreen.copy(alpha = 0.35f) else ObsidianBorder, RoundedCornerShape(14.dp))
            .padding(12.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Row(
            modifier = Modifier.fillMaxWidth().clickable { onToggleExpand() },
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Box(
                modifier = Modifier
                    .size(9.dp)
                    .clip(CircleShape)
                    .background(if (server.isConnected && server.isEnabled) StatusGreen else if (server.isConnected) GoldPrimary else StatusRed),
            )
            Column(modifier = Modifier.weight(1f)) {
                Text(server.name, style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.SemiBold), color = TextPrimary)
                Text(
                    text = server.lastStatus.ifBlank { server.url },
                    style = MaterialTheme.typography.labelSmall,
                    color = if (server.isConnected) StatusGreen else TextSecondary,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }
            Switch(
                checked = server.isEnabled,
                onCheckedChange = onToggleEnabled,
                colors = SwitchDefaults.colors(checkedThumbColor = OnGold, checkedTrackColor = GoldPrimary),
            )
        }
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
            Text(
                text = "${tools.size} outil(s) · ${server.transportMode}",
                style = MaterialTheme.typography.labelSmall,
                color = TextTertiary,
                modifier = Modifier.weight(1f),
            )
            IconButton(onClick = onRefresh, modifier = Modifier.size(30.dp)) {
                Icon(Icons.Rounded.Refresh, "Re-scanner", tint = GoldPrimary, modifier = Modifier.size(16.dp))
            }
            IconButton(onClick = onDelete, modifier = Modifier.size(30.dp)) {
                Icon(Icons.Rounded.DeleteOutline, "Supprimer", tint = StatusRed, modifier = Modifier.size(16.dp))
            }
            IconButton(onClick = onToggleExpand, modifier = Modifier.size(30.dp)) {
                Icon(if (expanded) Icons.Rounded.ExpandLess else Icons.Rounded.ExpandMore, "Outils", tint = TextSecondary, modifier = Modifier.size(18.dp))
            }
        }
        AnimatedVisibility(visible = expanded && tools.isNotEmpty()) {
            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                HorizontalDivider(thickness = 0.5.dp, color = ObsidianBorder)
                tools.forEach { tool ->
                    val on = tool.name in enabledToolNames
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text(tool.name, style = MaterialTheme.typography.labelMedium, color = TextPrimary)
                            if (tool.description.isNotBlank()) {
                                Text(tool.description, style = MaterialTheme.typography.labelSmall, color = TextTertiary, maxLines = 1, overflow = TextOverflow.Ellipsis)
                            }
                        }
                        Switch(
                            checked = on,
                            onCheckedChange = { onToggleTool(tool.name, it) },
                            colors = SwitchDefaults.colors(checkedThumbColor = OnGold, checkedTrackColor = GoldPrimary),
                        )
                    }
                }
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun McpSetupSheet(
    preset: McpConnectorPreset?,
    mcpClient: McpClient,
    onDismiss: () -> Unit,
    onSaveConnected: (McpServerEntity, String) -> Unit,
) {
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = false)
    val scope = rememberCoroutineScope()
    var name by remember { mutableStateOf(preset?.name.orEmpty()) }
    var url by remember { mutableStateOf(preset?.defaultUrl.orEmpty()) }
    var authToken by remember { mutableStateOf("") }
    var showAdvanced by remember { mutableStateOf(false) }
    var transport by remember { mutableStateOf(preset?.transportHint ?: "streamable-http") }
    var customHeadersText by remember { mutableStateOf("") }
    var roleDesc by remember { mutableStateOf(preset?.roleDefault.orEmpty()) }
    var testing by remember { mutableStateOf(false) }
    var statusText by remember { mutableStateOf<String?>(null) }
    var statusError by remember { mutableStateOf(false) }
    var discoveredTools by remember { mutableStateOf<List<McpToolInfo>>(emptyList()) }

    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = sheetState,
        shape = YFShapes.Sheet,
        containerColor = SheetSurface,
        scrimColor = ScrimColor,
        dragHandle = { app.yfactory.nativeapp.ui.components.YFactoryDragHandle() },
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 18.dp, vertical = 8.dp)
                .verticalScroll(rememberScrollState()),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Icon(YFIcons.Puzzle, null, tint = TextSecondary, modifier = Modifier.size(20.dp))
                Text(
                    text = if (preset != null) "Configurer ${preset.name}" else "Serveur MCP personnalisé",
                    style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.SemiBold),
                    color = TextPrimary,
                )
            }
            OutlinedTextField(
                value = name,
                onValueChange = { name = it },
                label = { Text("Nom du serveur") },
                singleLine = true,
                modifier = Modifier.fillMaxWidth(),
            )
            OutlinedTextField(
                value = url,
                onValueChange = { url = it },
                label = { Text("URL HTTPS du serveur MCP") },
                placeholder = { Text(preset?.placeholderUrl ?: "https://votre-serveur/mcp") },
                singleLine = true,
                modifier = Modifier.fillMaxWidth(),
            )
            OutlinedTextField(
                value = authToken,
                onValueChange = { authToken = it },
                label = { Text(preset?.authHint ?: "Jeton d'authentification (chiffré localement)") },
                visualTransformation = PasswordVisualTransformation(),
                singleLine = true,
                modifier = Modifier.fillMaxWidth(),
            )

            // Expandable advanced options: Transport, Custom headers, Role
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clickable { showAdvanced = !showAdvanced }
                    .padding(vertical = 4.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text("Options avancées", style = MaterialTheme.typography.labelLarge, color = GoldPrimary, modifier = Modifier.weight(1f))
                Icon(if (showAdvanced) Icons.Rounded.ExpandLess else Icons.Rounded.ExpandMore, null, tint = GoldPrimary)
            }
            AnimatedVisibility(visible = showAdvanced) {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("Transport", style = MaterialTheme.typography.labelSmall, color = TextSecondary)
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        listOf("streamable-http" to "Streamable HTTP", "sse" to "SSE").forEach { (id, label) ->
                            val sel = transport == id
                            Box(
                                modifier = Modifier
                                    .clip(RoundedCornerShape(100.dp))
                                    .background(if (sel) GoldContainer else ObsidianCard)
                                    .border(1.dp, if (sel) GoldPrimary else ObsidianBorder, RoundedCornerShape(100.dp))
                                    .clickable { transport = id }
                                    .padding(horizontal = 12.dp, vertical = 6.dp),
                            ) {
                                Text(label, style = MaterialTheme.typography.labelSmall, color = if (sel) GoldPrimary else TextSecondary)
                            }
                        }
                    }
                    OutlinedTextField(
                        value = customHeadersText,
                        onValueChange = { customHeadersText = it },
                        label = { Text("En-têtes personnalisés (clé:valeur par ligne)") },
                        placeholder = { Text("X-API-Key: ...") },
                        minLines = 2,
                        modifier = Modifier.fillMaxWidth(),
                    )
                    OutlinedTextField(
                        value = roleDesc,
                        onValueChange = { roleDesc = it },
                        label = { Text("Rôle / Description") },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth(),
                    )
                }
            }

            if (!statusText.isNullOrBlank()) {
                Text(
                    text = statusText.orEmpty(),
                    style = MaterialTheme.typography.labelSmall,
                    color = if (statusError) StatusRed else StatusGreen,
                )
            }

            if (discoveredTools.isNotEmpty()) {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(12.dp))
                        .background(ObsidianCard)
                        .border(1.dp, StatusGreen.copy(alpha = 0.4f), RoundedCornerShape(12.dp))
                        .padding(10.dp),
                    verticalArrangement = Arrangement.spacedBy(4.dp),
                ) {
                    Text("${discoveredTools.size} outil(s) découvert(s) :", style = MaterialTheme.typography.labelMedium, color = StatusGreen)
                    discoveredTools.take(8).forEach { t ->
                        Text("• ${t.name}", style = MaterialTheme.typography.labelSmall, color = TextPrimary)
                    }
                }
            }

            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(46.dp)
                    .clip(RoundedCornerShape(12.dp))
                    .background(if (url.isBlank() || testing) GoldPrimary.copy(alpha = 0.5f) else GoldPrimary)
                    .clickable(enabled = url.isNotBlank() && !testing) {
                        testing = true
                        statusText = "Connexion & découverte JSON-RPC…"
                        statusError = false
                        val headersMap = customHeadersText.lines()
                            .mapNotNull { line ->
                                val idx = line.indexOf(':')
                                if (idx <= 0) null
                                else line.substring(0, idx).trim() to line.substring(idx + 1).trim()
                            }.toMap()
                        scope.launch {
                            val res = mcpClient.connectAndDiscover(
                                url = url.trim(),
                                authToken = authToken.trim().ifBlank { null },
                                customHeaders = headersMap,
                                transportMode = transport,
                            )
                            testing = false
                            if (res.success) {
                                discoveredTools = res.tools
                                val now = System.currentTimeMillis()
                                val server = McpServerEntity(
                                    id = "mcp_${UUID.randomUUID().toString().take(8)}",
                                    presetId = preset?.id,
                                    category = preset?.category?.id ?: "custom",
                                    name = name.trim().ifBlank { res.serverName.ifBlank { "Serveur MCP" } },
                                    url = url.trim(),
                                    transportMode = transport,
                                    customHeadersJson = mcpJson.encodeToString(headersMap),
                                    roleDescription = roleDesc.trim(),
                                    toolsJson = mcpJson.encodeToString(res.tools),
                                    enabledToolsJson = mcpJson.encodeToString(res.tools.map { it.name }),
                                    isConnected = true,
                                    lastStatus = "${res.tools.size} outil(s) prêt(s)",
                                    isEnabled = true,
                                    createdAt = now,
                                    updatedAt = now,
                                )
                                onSaveConnected(server, authToken.trim())
                            } else {
                                statusError = true
                                statusText = res.error ?: "Connexion impossible."
                            }
                        }
                    },
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.Center,
            ) {
                if (testing) {
                    CircularProgressIndicator(modifier = Modifier.size(16.dp), strokeWidth = 2.dp, color = OnGold)
                    Spacer(modifier = Modifier.width(8.dp))
                }
                Text("Tester & Connecter", style = MaterialTheme.typography.labelLarge, color = OnGold, fontWeight = FontWeight.SemiBold)
            }
            Spacer(modifier = Modifier.height(16.dp))
        }
    }
}
