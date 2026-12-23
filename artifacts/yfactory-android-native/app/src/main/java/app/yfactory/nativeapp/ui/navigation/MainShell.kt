package app.yfactory.nativeapp.ui.navigation

import android.content.Intent
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.AutoAwesome
import androidx.compose.material.icons.rounded.AutoStories
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.DeleteOutline
import androidx.compose.material.icons.rounded.DriveFileRenameOutline
import androidx.compose.material.icons.rounded.Info
import androidx.compose.material.icons.rounded.Key
import androidx.compose.material.icons.rounded.KeyboardArrowDown
import androidx.compose.material.icons.rounded.Menu
import androidx.compose.material.icons.rounded.MoreVert
import androidx.compose.material.icons.rounded.PushPin
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material.icons.rounded.Settings
import androidx.compose.material.icons.rounded.Share
import androidx.compose.material.icons.rounded.SmartToy
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.DrawerValue
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalDrawerSheet
import androidx.compose.material3.ModalNavigationDrawer
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberDrawerState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import app.yfactory.nativeapp.data.local.ConversationEntity
import app.yfactory.nativeapp.data.model.WorkspaceTab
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
import app.yfactory.nativeapp.ui.chat.ChatScreen
import app.yfactory.nativeapp.ui.chat.ChatViewModel
import app.yfactory.nativeapp.ui.chat.ModelPickerSheet
import app.yfactory.nativeapp.ui.components.YFactoryLogoBadge
import app.yfactory.nativeapp.ui.keys.ApiKeysScreen
import app.yfactory.nativeapp.ui.settings.AboutScreen
import app.yfactory.nativeapp.ui.settings.SettingsScreen
import androidx.compose.material.icons.rounded.Apps
import androidx.compose.material.icons.rounded.Description
import app.yfactory.nativeapp.YFactoryApp
import app.yfactory.nativeapp.ui.tools.YAppsScreen
import app.yfactory.nativeapp.ui.tools.YNotesScreen
import app.yfactory.nativeapp.ui.workspaces.ImageWorkspaceScreen
import app.yfactory.nativeapp.ui.workspaces.StoriesWorkspaceScreen
import kotlinx.coroutines.launch

private enum class SubScreen {
    NONE,
    API_KEYS,
    SETTINGS,
    ABOUT,
    YNOTES,
    YAPPS,
}

@Composable
fun MainShell(viewModel: ChatViewModel) {
    val scope = rememberCoroutineScope()
    val context = LocalContext.current
    val yFactoryApp = remember(context) { context.applicationContext as YFactoryApp }
    val drawerState = rememberDrawerState(initialValue = DrawerValue.Closed)

    val settings by viewModel.settings.collectAsState()
    val configuredProviders by viewModel.configuredProviders.collectAsState()
    val conversations by viewModel.conversations.collectAsState()
    val activeConversationId by viewModel.activeConversationId.collectAsState()
    val messages by viewModel.messages.collectAsState()
    val streamingState by viewModel.streamingState.collectAsState()
    val isStreaming by viewModel.isStreaming.collectAsState()
    val statusBanner by viewModel.statusBanner.collectAsState()

    var activeTab by rememberSaveable { mutableStateOf(WorkspaceTab.AGENT) }
    var activeSubScreen by rememberSaveable { mutableStateOf(SubScreen.NONE) }
    var showModelPicker by remember { mutableStateOf(false) }
    var showTopMenu by remember { mutableStateOf(false) }
    var renameTarget by remember { mutableStateOf<ConversationEntity?>(null) }

    // Hoisted chat list scroll state so switching tabs restores exact position in 0ms
    val chatListState = rememberLazyListState()

    // Back handler closes drawer or subscreen cleanly — NO exit trap on Agent!
    BackHandler(enabled = drawerState.isOpen || activeSubScreen != SubScreen.NONE) {
        when {
            drawerState.isOpen -> scope.launch { drawerState.close() }
            activeSubScreen != SubScreen.NONE -> activeSubScreen = SubScreen.NONE
        }
    }

    val hasActiveKey = settings.activeProvider.id in configuredProviders

    // Sub-screens overlay seamlessly without touching ChatViewModel state
    when (activeSubScreen) {
        SubScreen.API_KEYS -> {
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .background(ObsidianSurface)
                    .statusBarsPadding()
                    .navigationBarsPadding(),
            ) {
                ApiKeysScreen(
                    settings = settings,
                    configuredProviders = configuredProviders,
                    vaultManager = viewModel.vaultManager,
                    onSaveKey = viewModel::saveApiKey,
                    onDeleteKey = viewModel::deleteApiKey,
                    onSaveBaseUrl = viewModel::saveCustomBaseUrl,
                    onAddCustomModel = { provider, model -> viewModel.addCustomModel(provider, model, true) },
                    onTestConnection = viewModel::testProviderConnection,
                    onLoadLiveModels = viewModel::loadLiveModels,
                    onBack = { activeSubScreen = SubScreen.NONE },
                )
            }
            return
        }

        SubScreen.SETTINGS -> {
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .background(ObsidianSurface)
                    .statusBarsPadding()
                    .navigationBarsPadding(),
            ) {
                SettingsScreen(
                    settings = settings,
                    onSaveSystemPrompt = viewModel::saveSystemPrompt,
                    onOpenApiKeys = { activeSubScreen = SubScreen.API_KEYS },
                    onBack = { activeSubScreen = SubScreen.NONE },
                )
            }
            return
        }

        SubScreen.ABOUT -> {
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .background(ObsidianSurface)
                    .statusBarsPadding()
                    .navigationBarsPadding(),
            ) {
                AboutScreen(onBack = { activeSubScreen = SubScreen.NONE })
            }
            return
        }

        SubScreen.YNOTES -> {
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .background(ObsidianSurface)
                    .statusBarsPadding()
                    .navigationBarsPadding(),
            ) {
                YNotesScreen(
                    settings = settings,
                    studioRepository = yFactoryApp.studioRepository,
                    providerRouter = yFactoryApp.providerRouter,
                    onBack = { activeSubScreen = SubScreen.NONE },
                )
            }
            return
        }

        SubScreen.YAPPS -> {
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .background(ObsidianSurface)
                    .statusBarsPadding()
                    .navigationBarsPadding(),
            ) {
                YAppsScreen(
                    settings = settings,
                    studioRepository = yFactoryApp.studioRepository,
                    providerRouter = yFactoryApp.providerRouter,
                    onBack = { activeSubScreen = SubScreen.NONE },
                )
            }
            return
        }

        SubScreen.NONE -> Unit
    }

    ModalNavigationDrawer(
        drawerState = drawerState,
        scrimColor = Color(0x99000000),
        drawerContent = {
            ConversationsDrawerContent(
                conversations = conversations,
                activeConversationId = activeConversationId,
                onNewChat = {
                    viewModel.startNewChat()
                    activeTab = WorkspaceTab.AGENT
                    scope.launch { drawerState.close() }
                },
                onSelectConversation = { convId ->
                    viewModel.selectConversation(convId)
                    activeTab = WorkspaceTab.AGENT
                    scope.launch { drawerState.close() }
                },
                onTogglePin = { viewModel.togglePin(it) },
                onRequestRename = { renameTarget = it },
                onDeleteConversation = { viewModel.deleteConversation(it.id) },
                onOpenYNotes = {
                    scope.launch { drawerState.close() }
                    activeSubScreen = SubScreen.YNOTES
                },
                onOpenYApps = {
                    scope.launch { drawerState.close() }
                    activeSubScreen = SubScreen.YAPPS
                },
                onOpenApiKeys = {
                    scope.launch { drawerState.close() }
                    activeSubScreen = SubScreen.API_KEYS
                },
                onOpenSettings = {
                    scope.launch { drawerState.close() }
                    activeSubScreen = SubScreen.SETTINGS
                },
                onOpenAbout = {
                    scope.launch { drawerState.close() }
                    activeSubScreen = SubScreen.ABOUT
                },
            )
        },
    ) {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .background(ObsidianBg),
        ) {
            // Single-row slim top header (52dp + status bar inset)
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .background(ObsidianSurface)
                    .statusBarsPadding(),
            ) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(52.dp)
                        .padding(horizontal = 6.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    IconButton(onClick = { scope.launch { drawerState.open() } }) {
                        Icon(
                            imageVector = Icons.Rounded.Menu,
                            contentDescription = "Menu",
                            tint = TextPrimary,
                        )
                    }

                    // Center: Clickable Model Selector Pill
                    Box(
                        modifier = Modifier.weight(1f),
                        contentAlignment = Alignment.Center,
                    ) {
                        Row(
                            modifier = Modifier
                                .clip(RoundedCornerShape(100.dp))
                                .background(ObsidianRaised)
                                .border(1.dp, ObsidianBorder, RoundedCornerShape(100.dp))
                                .clickable { showModelPicker = true }
                                .padding(horizontal = 12.dp, vertical = 7.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(6.dp),
                        ) {
                            Box(
                                modifier = Modifier
                                    .size(7.dp)
                                    .clip(CircleShape)
                                    .background(if (hasActiveKey) StatusGreen else TextTertiary),
                            )
                            Text(
                                text = settings.activeModelId.ifBlank { settings.activeProvider.shortName },
                                style = MaterialTheme.typography.labelLarge.copy(fontWeight = FontWeight.Medium),
                                color = TextPrimary,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                            Icon(
                                imageVector = Icons.Rounded.KeyboardArrowDown,
                                contentDescription = "Choisir le modèle",
                                tint = TextSecondary,
                                modifier = Modifier.size(16.dp),
                            )
                        }
                    }

                    IconButton(
                        onClick = {
                            viewModel.startNewChat()
                            activeTab = WorkspaceTab.AGENT
                        },
                    ) {
                        Icon(
                            imageVector = Icons.Rounded.Add,
                            contentDescription = "Nouvelle discussion",
                            tint = GoldPrimary,
                        )
                    }

                    Box {
                        IconButton(onClick = { showTopMenu = true }) {
                            Icon(
                                imageVector = Icons.Rounded.MoreVert,
                                contentDescription = "Options",
                                tint = TextSecondary,
                            )
                        }
                        DropdownMenu(
                            expanded = showTopMenu,
                            onDismissRequest = { showTopMenu = false },
                            containerColor = ObsidianRaised,
                        ) {
                            DropdownMenuItem(
                                text = { Text("Exporter en Markdown", color = TextPrimary) },
                                leadingIcon = {
                                    Icon(Icons.Rounded.Share, null, tint = TextSecondary)
                                },
                                enabled = activeConversationId != null && messages.isNotEmpty(),
                                onClick = {
                                    showTopMenu = false
                                    scope.launch {
                                        val md = viewModel.exportActiveConversationMarkdown()
                                        if (md.isNotBlank()) {
                                            val intent = Intent(Intent.ACTION_SEND).apply {
                                                type = "text/plain"
                                                putExtra(Intent.EXTRA_TEXT, md)
                                            }
                                            context.startActivity(Intent.createChooser(intent, "Exporter Markdown"))
                                        }
                                    }
                                },
                            )
                            DropdownMenuItem(
                                text = { Text("Effacer la discussion", color = StatusRed) },
                                leadingIcon = {
                                    Icon(Icons.Rounded.DeleteOutline, null, tint = StatusRed)
                                },
                                enabled = activeConversationId != null && messages.isNotEmpty(),
                                onClick = {
                                    showTopMenu = false
                                    viewModel.clearActiveConversation()
                                },
                            )
                            DropdownMenuItem(
                                text = { Text("Provider Center", color = TextPrimary) },
                                leadingIcon = {
                                    Icon(Icons.Rounded.Key, null, tint = GoldPrimary)
                                },
                                onClick = {
                                    showTopMenu = false
                                    activeSubScreen = SubScreen.API_KEYS
                                },
                            )
                            DropdownMenuItem(
                                text = { Text("Paramètres", color = TextPrimary) },
                                leadingIcon = {
                                    Icon(Icons.Rounded.Settings, null, tint = TextSecondary)
                                },
                                onClick = {
                                    showTopMenu = false
                                    activeSubScreen = SubScreen.SETTINGS
                                },
                            )
                        }
                    }
                }
            }
            HorizontalDivider(thickness = 0.5.dp, color = ObsidianBorder)

            // Main workspace content (weight 1f)
            val activeConversationTitle = remember(conversations, activeConversationId) {
                conversations.firstOrNull { it.id == activeConversationId }?.title.orEmpty()
            }
            Box(modifier = Modifier.weight(1f).fillMaxWidth()) {
                when (activeTab) {
                    WorkspaceTab.IMAGE -> ImageWorkspaceScreen(
                        settings = settings,
                        configuredProviders = configuredProviders,
                        studioRepository = yFactoryApp.studioRepository,
                        imageClient = yFactoryApp.imageClient,
                        providerRouter = yFactoryApp.providerRouter,
                        preferencesManager = yFactoryApp.preferencesManager,
                        onOpenApiKeys = { activeSubScreen = SubScreen.API_KEYS },
                        onSwitchToAgent = { activeTab = WorkspaceTab.AGENT },
                    )

                    WorkspaceTab.AGENT -> ChatScreen(
                        messages = messages,
                        streamingState = streamingState,
                        isStreaming = isStreaming,
                        settings = settings,
                        hasAnySavedKey = configuredProviders.isNotEmpty(),
                        conversationTitle = activeConversationTitle,
                        statusBanner = statusBanner,
                        listState = chatListState,
                        onDismissBanner = viewModel::clearBanner,
                        onSearchModeChange = viewModel::setSearchMode,
                        onSendMessage = viewModel::sendMessage,
                        onStopGeneration = viewModel::stopGeneration,
                        onRegenerateMessage = viewModel::regenerateFrom,
                        onOpenApiKeys = { activeSubScreen = SubScreen.API_KEYS },
                    )

                    WorkspaceTab.STORIES -> StoriesWorkspaceScreen(
                        settings = settings,
                        configuredProviders = configuredProviders,
                        studioRepository = yFactoryApp.studioRepository,
                        providerRouter = yFactoryApp.providerRouter,
                        imageClient = yFactoryApp.imageClient,
                        preferencesManager = yFactoryApp.preferencesManager,
                        onOpenApiKeys = { activeSubScreen = SubScreen.API_KEYS },
                        onSwitchToAgent = { activeTab = WorkspaceTab.AGENT },
                    )
                }
            }

            // Ultra-compact 3-tab bottom navigation bar (54dp + navigationBarsPadding())
            HorizontalDivider(thickness = 0.5.dp, color = ObsidianBorder)
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .background(ObsidianSurface)
                    .navigationBarsPadding(),
            ) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(54.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    BottomTabItem(
                        label = WorkspaceTab.IMAGE.label,
                        icon = Icons.Rounded.AutoAwesome,
                        selected = activeTab == WorkspaceTab.IMAGE,
                        onClick = { activeTab = WorkspaceTab.IMAGE },
                        modifier = Modifier.weight(1f),
                    )
                    BottomTabItem(
                        label = WorkspaceTab.AGENT.label,
                        icon = Icons.Rounded.SmartToy,
                        selected = activeTab == WorkspaceTab.AGENT,
                        onClick = { activeTab = WorkspaceTab.AGENT },
                        modifier = Modifier.weight(1f),
                    )
                    BottomTabItem(
                        label = WorkspaceTab.STORIES.label,
                        icon = Icons.Rounded.AutoStories,
                        selected = activeTab == WorkspaceTab.STORIES,
                        onClick = { activeTab = WorkspaceTab.STORIES },
                        modifier = Modifier.weight(1f),
                    )
                }
            }
        }
    }

    if (showModelPicker) {
        ModelPickerSheet(
            settings = settings,
            configuredProviders = configuredProviders,
            onSelectModel = viewModel::selectModel,
            onAddCustomModel = { provider, model -> viewModel.addCustomModel(provider, model, true) },
            onRemoveCustomModel = viewModel::removeCustomModel,
            onOpenApiKeys = { activeSubScreen = SubScreen.API_KEYS },
            onDismiss = { showModelPicker = false },
        )
    }

    renameTarget?.let { conv ->
        RenameConversationDialog(
            initialTitle = conv.title,
            onConfirm = { newTitle ->
                viewModel.renameConversation(conv.id, newTitle)
                renameTarget = null
            },
            onDismiss = { renameTarget = null },
        )
    }
}

@Composable
private fun BottomTabItem(
    label: String,
    icon: ImageVector,
    selected: Boolean,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val tint = if (selected) GoldPrimary else TextTertiary
    Column(
        modifier = modifier
            .fillMaxHeight()
            .clickable { onClick() },
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.Center,
    ) {
        Icon(
            imageVector = icon,
            contentDescription = label,
            tint = tint,
            modifier = Modifier.size(21.dp),
        )
        Spacer(modifier = Modifier.height(2.dp))
        Text(
            text = label,
            style = MaterialTheme.typography.labelSmall.copy(
                fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Medium,
            ),
            color = tint,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
        )
    }
}

@Composable
private fun ConversationsDrawerContent(
    conversations: List<ConversationEntity>,
    activeConversationId: String?,
    onNewChat: () -> Unit,
    onSelectConversation: (String) -> Unit,
    onTogglePin: (ConversationEntity) -> Unit,
    onRequestRename: (ConversationEntity) -> Unit,
    onDeleteConversation: (ConversationEntity) -> Unit,
    onOpenYNotes: () -> Unit,
    onOpenYApps: () -> Unit,
    onOpenApiKeys: () -> Unit,
    onOpenSettings: () -> Unit,
    onOpenAbout: () -> Unit,
) {
    var searchQuery by remember { mutableStateOf("") }

    val filtered = remember(conversations, searchQuery) {
        val q = searchQuery.trim().lowercase()
        if (q.isEmpty()) conversations
        else conversations.filter { it.title.lowercase().contains(q) }
    }
    val pinned = remember(filtered) { filtered.filter { it.isPinned } }
    val recents = remember(filtered) { filtered.filterNot { it.isPinned } }

    ModalDrawerSheet(
        drawerContainerColor = ObsidianSurface,
        drawerContentColor = TextPrimary,
        modifier = Modifier.width(304.dp),
    ) {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .statusBarsPadding()
                .navigationBarsPadding(),
        ) {
            // Brand header
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 16.dp, vertical = 14.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                YFactoryLogoBadge(size = 32.dp)
                Column {
                    Text(
                        text = "YFactory",
                        style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.SemiBold),
                        color = TextPrimary,
                    )
                    Text(
                        text = "BYOK · Local",
                        style = MaterialTheme.typography.labelSmall,
                        color = GoldPrimary,
                    )
                }
            }

            // Live search box
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 14.dp)
                    .height(40.dp)
                    .clip(RoundedCornerShape(12.dp))
                    .background(ObsidianCard)
                    .border(1.dp, ObsidianBorder, RoundedCornerShape(12.dp))
                    .padding(horizontal = 12.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Icon(
                    imageVector = Icons.Rounded.Search,
                    contentDescription = null,
                    tint = TextTertiary,
                    modifier = Modifier.size(18.dp),
                )
                Box(modifier = Modifier.weight(1f)) {
                    if (searchQuery.isEmpty()) {
                        Text(
                            text = "Rechercher...",
                            style = MaterialTheme.typography.bodySmall,
                            color = TextTertiary,
                        )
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
                        imageVector = Icons.Rounded.Close,
                        contentDescription = "Effacer",
                        tint = TextTertiary,
                        modifier = Modifier
                            .size(16.dp)
                            .clickable { searchQuery = "" },
                    )
                }
            }

            Spacer(modifier = Modifier.height(10.dp))

            // New chat button
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 14.dp)
                    .height(42.dp)
                    .clip(RoundedCornerShape(12.dp))
                    .background(GoldPrimary)
                    .clickable { onNewChat() }
                    .padding(horizontal = 14.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.Center,
            ) {
                Icon(
                    imageVector = Icons.Rounded.Add,
                    contentDescription = null,
                    tint = OnGold,
                    modifier = Modifier.size(18.dp),
                )
                Spacer(modifier = Modifier.width(6.dp))
                Text(
                    text = "Nouvelle discussion",
                    style = MaterialTheme.typography.labelLarge.copy(fontWeight = FontWeight.SemiBold),
                    color = OnGold,
                )
            }

            Spacer(modifier = Modifier.height(10.dp))
            HorizontalDivider(thickness = 0.5.dp, color = ObsidianBorder)

            // Outils section: YNotes & YApps
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 10.dp, vertical = 6.dp),
                verticalArrangement = Arrangement.spacedBy(4.dp),
            ) {
                DrawerSectionHeader("Outils")
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 4.dp),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    Row(
                        modifier = Modifier
                            .weight(1f)
                            .height(38.dp)
                            .clip(RoundedCornerShape(10.dp))
                            .background(ObsidianCard)
                            .border(1.dp, ObsidianBorder, RoundedCornerShape(10.dp))
                            .clickable { onOpenYNotes() }
                            .padding(horizontal = 10.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.Center,
                    ) {
                        Icon(Icons.Rounded.Description, null, tint = GoldPrimary, modifier = Modifier.size(16.dp))
                        Spacer(modifier = Modifier.width(6.dp))
                        Text(
                            text = "YNotes",
                            style = MaterialTheme.typography.labelMedium.copy(fontWeight = FontWeight.SemiBold),
                            color = TextPrimary,
                        )
                    }
                    Row(
                        modifier = Modifier
                            .weight(1f)
                            .height(38.dp)
                            .clip(RoundedCornerShape(10.dp))
                            .background(ObsidianCard)
                            .border(1.dp, ObsidianBorder, RoundedCornerShape(10.dp))
                            .clickable { onOpenYApps() }
                            .padding(horizontal = 10.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.Center,
                    ) {
                        Icon(Icons.Rounded.Apps, null, tint = GoldPrimary, modifier = Modifier.size(16.dp))
                        Spacer(modifier = Modifier.width(6.dp))
                        Text(
                            text = "YApps",
                            style = MaterialTheme.typography.labelMedium.copy(fontWeight = FontWeight.SemiBold),
                            color = TextPrimary,
                        )
                    }
                }
            }

            HorizontalDivider(thickness = 0.5.dp, color = ObsidianBorder)

            // Conversations list
            LazyColumn(
                modifier = Modifier
                    .weight(1f)
                    .fillMaxWidth(),
                contentPadding = PaddingValues(horizontal = 10.dp, vertical = 10.dp),
                verticalArrangement = Arrangement.spacedBy(2.dp),
            ) {
                if (pinned.isNotEmpty()) {
                    item(key = "header_pinned") {
                        DrawerSectionHeader("Épinglés")
                    }
                    items(pinned, key = { "pin_${it.id}" }) { conv ->
                        DrawerConversationRow(
                            conversation = conv,
                            isActive = conv.id == activeConversationId,
                            onSelect = { onSelectConversation(conv.id) },
                            onTogglePin = { onTogglePin(conv) },
                            onRename = { onRequestRename(conv) },
                            onDelete = { onDeleteConversation(conv) },
                        )
                    }
                    item(key = "spacer_groups") { Spacer(modifier = Modifier.height(8.dp)) }
                }

                if (recents.isNotEmpty()) {
                    item(key = "header_recents") {
                        DrawerSectionHeader("Récents")
                    }
                    items(recents, key = { "rec_${it.id}" }) { conv ->
                        DrawerConversationRow(
                            conversation = conv,
                            isActive = conv.id == activeConversationId,
                            onSelect = { onSelectConversation(conv.id) },
                            onTogglePin = { onTogglePin(conv) },
                            onRename = { onRequestRename(conv) },
                            onDelete = { onDeleteConversation(conv) },
                        )
                    }
                }

                if (pinned.isEmpty() && recents.isEmpty()) {
                    item(key = "empty_list") {
                        Text(
                            text = if (searchQuery.isBlank()) {
                                "Aucune discussion enregistrée."
                            } else {
                                "Aucun résultat pour « $searchQuery »."
                            },
                            style = MaterialTheme.typography.bodySmall,
                            color = TextTertiary,
                            modifier = Modifier.padding(horizontal = 12.dp, vertical = 20.dp),
                        )
                    }
                }
            }

            // Bottom pinned footer: 3 crisp equal buttons (zero truncation!)
            HorizontalDivider(thickness = 0.5.dp, color = ObsidianBorder)
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 6.dp, vertical = 8.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                DrawerFooterButton(
                    icon = Icons.Rounded.Key,
                    label = "Clés API",
                    tint = GoldPrimary,
                    onClick = onOpenApiKeys,
                    modifier = Modifier.weight(1f),
                )
                DrawerFooterButton(
                    icon = Icons.Rounded.Settings,
                    label = "Paramètres",
                    tint = TextSecondary,
                    onClick = onOpenSettings,
                    modifier = Modifier.weight(1f),
                )
                DrawerFooterButton(
                    icon = Icons.Rounded.Info,
                    label = "À propos",
                    tint = TextSecondary,
                    onClick = onOpenAbout,
                    modifier = Modifier.weight(1f),
                )
            }
        }
    }
}

@Composable
private fun DrawerSectionHeader(title: String) {
    Text(
        text = title.uppercase(),
        style = MaterialTheme.typography.labelSmall.copy(
            fontWeight = FontWeight.SemiBold,
            letterSpacing = 0.6.sp,
        ),
        color = TextTertiary,
        modifier = Modifier.padding(horizontal = 10.dp, vertical = 6.dp),
    )
}

@Composable
private fun DrawerConversationRow(
    conversation: ConversationEntity,
    isActive: Boolean,
    onSelect: () -> Unit,
    onTogglePin: () -> Unit,
    onRename: () -> Unit,
    onDelete: () -> Unit,
) {
    var menuOpen by remember { mutableStateOf(false) }

    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(12.dp))
            .background(if (isActive) GoldContainer else Color.Transparent)
            .clickable { onSelect() }
            .padding(start = 10.dp, end = 2.dp, top = 6.dp, bottom = 6.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        if (conversation.isPinned) {
            Icon(
                imageVector = Icons.Rounded.PushPin,
                contentDescription = null,
                tint = GoldPrimary,
                modifier = Modifier
                    .size(13.dp)
                    .padding(end = 2.dp),
            )
            Spacer(modifier = Modifier.width(4.dp))
        }
        Text(
            text = conversation.title,
            style = MaterialTheme.typography.bodyMedium.copy(
                fontWeight = if (isActive) FontWeight.SemiBold else FontWeight.Normal,
            ),
            color = if (isActive) GoldPrimary else TextPrimary,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
            modifier = Modifier.weight(1f),
        )
        Box {
            IconButton(
                onClick = { menuOpen = true },
                modifier = Modifier.size(30.dp),
            ) {
                Icon(
                    imageVector = Icons.Rounded.MoreVert,
                    contentDescription = "Actions",
                    tint = TextTertiary,
                    modifier = Modifier.size(16.dp),
                )
            }
            DropdownMenu(
                expanded = menuOpen,
                onDismissRequest = { menuOpen = false },
                containerColor = ObsidianRaised,
            ) {
                DropdownMenuItem(
                    text = { Text(if (conversation.isPinned) "Désépingler" else "Épingler", color = TextPrimary) },
                    leadingIcon = { Icon(Icons.Rounded.PushPin, null, tint = GoldPrimary) },
                    onClick = {
                        menuOpen = false
                        onTogglePin()
                    },
                )
                DropdownMenuItem(
                    text = { Text("Renommer", color = TextPrimary) },
                    leadingIcon = { Icon(Icons.Rounded.DriveFileRenameOutline, null, tint = TextSecondary) },
                    onClick = {
                        menuOpen = false
                        onRename()
                    },
                )
                DropdownMenuItem(
                    text = { Text("Supprimer", color = StatusRed) },
                    leadingIcon = { Icon(Icons.Rounded.DeleteOutline, null, tint = StatusRed) },
                    onClick = {
                        menuOpen = false
                        onDelete()
                    },
                )
            }
        }
    }
}

@Composable
private fun DrawerFooterButton(
    icon: ImageVector,
    label: String,
    tint: Color,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    Column(
        modifier = modifier
            .clip(RoundedCornerShape(10.dp))
            .clickable { onClick() }
            .padding(vertical = 8.dp, horizontal = 2.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(3.dp),
    ) {
        Icon(
            imageVector = icon,
            contentDescription = label,
            tint = tint,
            modifier = Modifier.size(19.dp),
        )
        Text(
            text = label,
            style = MaterialTheme.typography.labelSmall.copy(fontSize = 11.sp),
            color = if (tint == GoldPrimary) GoldPrimary else TextPrimary,
            maxLines = 1,
            textAlign = TextAlign.Center,
            softWrap = false,
        )
    }
}

@Composable
private fun RenameConversationDialog(
    initialTitle: String,
    onConfirm: (String) -> Unit,
    onDismiss: () -> Unit,
) {
    var titleDraft by remember(initialTitle) { mutableStateOf(initialTitle) }

    AlertDialog(
        onDismissRequest = onDismiss,
        containerColor = ObsidianSurface,
        titleContentColor = TextPrimary,
        textContentColor = TextSecondary,
        title = { Text("Renommer la discussion") },
        text = {
            OutlinedTextField(
                value = titleDraft,
                onValueChange = { titleDraft = it },
                singleLine = true,
                modifier = Modifier.fillMaxWidth(),
            )
        },
        confirmButton = {
            TextButton(
                onClick = { onConfirm(titleDraft) },
                enabled = titleDraft.isNotBlank(),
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
