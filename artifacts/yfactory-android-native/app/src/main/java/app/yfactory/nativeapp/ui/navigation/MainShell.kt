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
import androidx.compose.material.icons.rounded.AccountCircle
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.Animation
import androidx.compose.material.icons.rounded.Apps
import androidx.compose.material.icons.rounded.AutoAwesome
import androidx.compose.material.icons.rounded.AutoStories
import androidx.compose.material.icons.rounded.ChatBubbleOutline
import androidx.compose.material.icons.rounded.Checklist
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.DeleteOutline
import androidx.compose.material.icons.rounded.Description
import androidx.compose.material.icons.rounded.DriveFileRenameOutline
import androidx.compose.material.icons.rounded.Folder
import androidx.compose.material.icons.rounded.Hub
import androidx.compose.material.icons.rounded.Image
import androidx.compose.material.icons.rounded.Key
import androidx.compose.material.icons.rounded.KeyboardArrowDown
import androidx.compose.material.icons.rounded.Menu
import androidx.compose.material.icons.rounded.Mic
import androidx.compose.material.icons.rounded.MoreVert
import androidx.compose.material.icons.rounded.PictureAsPdf
import androidx.compose.material.icons.rounded.Psychology
import androidx.compose.material.icons.rounded.PushPin
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material.icons.rounded.Settings
import androidx.compose.material.icons.rounded.Share
import androidx.compose.material.icons.rounded.Tune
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
import app.yfactory.nativeapp.YFactoryApp
import app.yfactory.nativeapp.data.local.ConversationEntity
import app.yfactory.nativeapp.data.model.WorkspaceTab
import app.yfactory.nativeapp.theme.GoldContainer
import app.yfactory.nativeapp.theme.GoldPrimary
import app.yfactory.nativeapp.theme.LocalUiStrings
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
import app.yfactory.nativeapp.ui.account.AccountScreen
import app.yfactory.nativeapp.ui.chat.AgentTasksBottomSheet
import app.yfactory.nativeapp.ui.chat.AssignProjectSheet
import app.yfactory.nativeapp.ui.chat.ChatScreen
import app.yfactory.nativeapp.ui.chat.ChatViewModel
import app.yfactory.nativeapp.ui.chat.DocxExporter
import app.yfactory.nativeapp.ui.chat.ModelPickerSheet
import app.yfactory.nativeapp.ui.chat.ReportExporter
import app.yfactory.nativeapp.ui.components.LucideSquarePen
import app.yfactory.nativeapp.ui.components.SharedAppHeader
import app.yfactory.nativeapp.ui.components.YFactoryLogoBadge
import app.yfactory.nativeapp.ui.connectors.ConnectorsScreen
import app.yfactory.nativeapp.ui.keys.ApiKeysScreen
import app.yfactory.nativeapp.ui.memory.LocalMemoryScreen
import app.yfactory.nativeapp.ui.projects.ProjectsScreen
import app.yfactory.nativeapp.ui.settings.AboutScreen
import app.yfactory.nativeapp.ui.settings.SettingsScreen
import app.yfactory.nativeapp.ui.skills.SkillsHubScreen
import app.yfactory.nativeapp.ui.tools.YAppsScreen
import app.yfactory.nativeapp.ui.tools.YMotionScreen
import app.yfactory.nativeapp.ui.tools.YNotesScreen
import app.yfactory.nativeapp.ui.workspaces.ImageWorkspaceScreen
import app.yfactory.nativeapp.ui.workspaces.StoriesWorkspaceScreen
import kotlinx.coroutines.launch

private enum class SubScreen {
    NONE,
    API_KEYS,
    SETTINGS,
    ABOUT,
    ACCOUNT,
    YNOTES,
    YAPPS,
    YMOTION,
    PROJECTS,
    CONNECTORS,
    SKILLS,
    MEMORY,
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
    val projects by viewModel.projects.collectAsState()
    val miniApps by yFactoryApp.studioRepository.observeMiniApps().collectAsState(initial = emptyList())
    val notes by yFactoryApp.studioRepository.observeNotes().collectAsState(initial = emptyList())
    val noteTasks by yFactoryApp.batch4Repository.observeYNoteTasks().collectAsState(initial = emptyList())
    val ymotions by yFactoryApp.batch4Repository.observeYMotions().collectAsState(initial = emptyList())
    val mcpServers by yFactoryApp.batch4Repository.observeMcpServers().collectAsState(initial = emptyList())
    val memories by yFactoryApp.batch4Repository.observeMemories().collectAsState(initial = emptyList())
    val skills by yFactoryApp.batch4Repository.observeSkills().collectAsState(initial = emptyList())
    val activeConversationId by viewModel.activeConversationId.collectAsState()
    val pendingProjectId by viewModel.pendingProjectId.collectAsState()
    val messages by viewModel.messages.collectAsState()
    val pendingAttachments by viewModel.pendingAttachments.collectAsState()
    val streamingState by viewModel.streamingState.collectAsState()
    val isStreaming by viewModel.isStreaming.collectAsState()
    val statusBanner by viewModel.statusBanner.collectAsState()
    val agentTaskLogs by viewModel.agentTaskLogs.collectAsState()

    val uiStrings = LocalUiStrings.current
    var appliedDefaultScreen by rememberSaveable { mutableStateOf(false) }
    var activeTab by rememberSaveable { mutableStateOf(WorkspaceTab.AGENT) }
    androidx.compose.runtime.LaunchedEffect(settings.defaultStartScreen) {
        if (!appliedDefaultScreen) {
            activeTab = when (settings.defaultStartScreen) {
                "images" -> WorkspaceTab.IMAGE
                "stories" -> WorkspaceTab.STORIES
                else -> WorkspaceTab.AGENT
            }
            appliedDefaultScreen = true
        }
    }
    var activeSubScreen by rememberSaveable { mutableStateOf(SubScreen.NONE) }
    var showModelPicker by remember { mutableStateOf(false) }
    var showTopMenu by remember { mutableStateOf(false) }
    var showAgentTasksSheet by remember { mutableStateOf(false) }
    var assignProjectTargetId by remember { mutableStateOf<String?>(null) }
    var renameTarget by remember { mutableStateOf<ConversationEntity?>(null) }

    val chatListState = rememberLazyListState()

    BackHandler(enabled = drawerState.isOpen || activeSubScreen != SubScreen.NONE) {
        when {
            drawerState.isOpen -> scope.launch { drawerState.close() }
            activeSubScreen != SubScreen.NONE -> activeSubScreen = SubScreen.NONE
        }
    }

    val hasActiveKey = settings.activeProvider.id in configuredProviders
    val activeConversation = remember(conversations, activeConversationId) {
        conversations.firstOrNull { it.id == activeConversationId }
    }
    val activeProject = remember(projects, activeConversation, pendingProjectId) {
        val pid = activeConversation?.projectId ?: pendingProjectId
        projects.firstOrNull { it.id == pid }
    }

    fun exportConversation(convId: String, title: String, format: String) {
        scope.launch {
            val md = viewModel.exportConversationMarkdownById(convId)
            if (md.isBlank()) return@launch
            when (format) {
                "md" -> ReportExporter.shareMarkdownFile(context, title, md, emptyList())
                "pdf" -> ReportExporter.printAsPdf(context, title, md, emptyList())
                "docx" -> DocxExporter.shareDocxFile(context, title, md, emptyList())
                "share" -> {
                    val intent = Intent(Intent.ACTION_SEND).apply {
                        type = "text/plain"
                        putExtra(Intent.EXTRA_TEXT, md)
                    }
                    context.startActivity(Intent.createChooser(intent, "Partager la discussion"))
                }
            }
        }
    }

    if (activeSubScreen != SubScreen.NONE) {
        Box(
            modifier = Modifier
                .fillMaxSize()
                .background(ObsidianBg)
                .statusBarsPadding()
                .navigationBarsPadding(),
        ) {
            when (activeSubScreen) {
                SubScreen.API_KEYS -> ApiKeysScreen(
                    settings = settings,
                    configuredProviders = configuredProviders,
                    vaultManager = viewModel.vaultManager,
                    providerRepository = yFactoryApp.providerRepository,
                    providerRouter = yFactoryApp.providerRouter,
                    onSaveKey = viewModel::saveApiKey,
                    onDeleteKey = viewModel::deleteApiKey,
                    onSaveBaseUrl = viewModel::saveCustomBaseUrl,
                    onAddCustomModel = { provider, model -> viewModel.addCustomModel(provider, model, true) },
                    onSaveRoutingConfig = viewModel::saveRoutingConfig,
                    onActivateModel = { provider, modelId ->
                        viewModel.selectModel(provider, modelId)
                        activeTab = WorkspaceTab.AGENT
                        activeSubScreen = SubScreen.NONE
                    },
                    onTestConnection = viewModel::testProviderConnection,
                    onLoadLiveModels = viewModel::loadLiveModels,
                    onBack = { activeSubScreen = SubScreen.NONE },
                )

                SubScreen.SETTINGS -> SettingsScreen(
                    settings = settings,
                    vaultManager = viewModel.vaultManager,
                    database = yFactoryApp.database,
                    preferencesManager = yFactoryApp.preferencesManager,
                    activeSkillCount = skills.count { it.isActive },
                    onSaveSystemPrompt = viewModel::saveSystemPrompt,
                    onOpenSkills = { activeSubScreen = SubScreen.SKILLS },
                    onOpenApiKeys = { activeSubScreen = SubScreen.API_KEYS },
                    onOpenMemory = { activeSubScreen = SubScreen.MEMORY },
                    onOpenProfile = { activeSubScreen = SubScreen.ACCOUNT },
                    onOpenAbout = { activeSubScreen = SubScreen.ABOUT },
                    onBack = { activeSubScreen = SubScreen.NONE },
                )

                SubScreen.ACCOUNT -> AccountScreen(
                    settings = settings,
                    preferencesManager = yFactoryApp.preferencesManager,
                    vaultManager = viewModel.vaultManager,
                    googleAuthClient = yFactoryApp.googleAuthClient,
                    onBack = { activeSubScreen = SubScreen.NONE },
                )

                SubScreen.ABOUT -> AboutScreen(onBack = { activeSubScreen = SubScreen.NONE })

                SubScreen.YNOTES -> YNotesScreen(
                    settings = settings,
                    studioRepository = yFactoryApp.studioRepository,
                    batch4Repository = yFactoryApp.batch4Repository,
                    providerRouter = yFactoryApp.providerRouter,
                    onBack = { activeSubScreen = SubScreen.NONE },
                )

                SubScreen.YAPPS -> YAppsScreen(
                    settings = settings,
                    studioRepository = yFactoryApp.studioRepository,
                    providerRouter = yFactoryApp.providerRouter,
                    onBack = { activeSubScreen = SubScreen.NONE },
                )

                SubScreen.YMOTION -> YMotionScreen(
                    settings = settings,
                    batch4Repository = yFactoryApp.batch4Repository,
                    vaultManager = viewModel.vaultManager,
                    providerRouter = yFactoryApp.providerRouter,
                    freeMediaClient = yFactoryApp.freeMediaClient,
                    onOpenConnectors = { activeSubScreen = SubScreen.CONNECTORS },
                    onBack = { activeSubScreen = SubScreen.NONE },
                )

                SubScreen.PROJECTS -> ProjectsScreen(
                    batch4Repository = yFactoryApp.batch4Repository,
                    chatRepository = yFactoryApp.repository,
                    conversations = conversations,
                    onStartChatInProject = { projectId ->
                        viewModel.startNewChat(projectId = projectId)
                        activeTab = WorkspaceTab.AGENT
                        activeSubScreen = SubScreen.NONE
                    },
                    onOpenConversation = { convId ->
                        viewModel.selectConversation(convId)
                        activeTab = WorkspaceTab.AGENT
                        activeSubScreen = SubScreen.NONE
                    },
                    onBack = { activeSubScreen = SubScreen.NONE },
                )

                SubScreen.CONNECTORS -> ConnectorsScreen(
                    batch4Repository = yFactoryApp.batch4Repository,
                    mcpClient = yFactoryApp.mcpClient,
                    onBack = { activeSubScreen = SubScreen.NONE },
                )

                SubScreen.SKILLS -> SkillsHubScreen(
                    batch4Repository = yFactoryApp.batch4Repository,
                    onBack = { activeSubScreen = SubScreen.NONE },
                )

                SubScreen.MEMORY -> LocalMemoryScreen(
                    settings = settings,
                    batch4Repository = yFactoryApp.batch4Repository,
                    onToggleAutoMemory = viewModel::setAutoMemoryEnabled,
                    onBack = { activeSubScreen = SubScreen.NONE },
                )

                SubScreen.NONE -> Unit
            }
        }
        return
    }

    ModalNavigationDrawer(
        drawerState = drawerState,
        scrimColor = Color(0x99000000),
        drawerContent = {
            ConversationsDrawerContent(
                conversations = conversations,
                projectsCount = projects.size,
                yappsCount = miniApps.size,
                ynotesCount = notes.size + noteTasks.count { !it.isDone },
                ymotionCount = ymotions.size,
                connectorsCount = mcpServers.count { it.isEnabled },
                memoryCount = memories.size,
                activeConversationId = activeConversationId,
                activeTab = activeTab,
                userDisplayName = settings.userDisplayName,
                onClose = { scope.launch { drawerState.close() } },
                onNewChat = {
                    viewModel.startNewChat()
                    activeTab = WorkspaceTab.AGENT
                    scope.launch { drawerState.close() }
                },
                onOpenConversations = {
                    activeTab = WorkspaceTab.AGENT
                    scope.launch { drawerState.close() }
                },
                onOpenProjects = {
                    scope.launch { drawerState.close() }
                    activeSubScreen = SubScreen.PROJECTS
                },
                onSelectConversation = { convId ->
                    viewModel.selectConversation(convId)
                    activeTab = WorkspaceTab.AGENT
                    scope.launch { drawerState.close() }
                },
                onTogglePin = { viewModel.togglePin(it) },
                onRequestRename = { renameTarget = it },
                onRequestAssignProject = { assignProjectTargetId = it.id },
                onExportConversation = { conv, fmt -> exportConversation(conv.id, conv.title, fmt) },
                onDeleteConversation = { viewModel.deleteConversation(it.id) },
                onOpenYApps = {
                    scope.launch { drawerState.close() }
                    activeSubScreen = SubScreen.YAPPS
                },
                onOpenYNotes = {
                    scope.launch { drawerState.close() }
                    activeSubScreen = SubScreen.YNOTES
                },
                onOpenYMotion = {
                    scope.launch { drawerState.close() }
                    activeSubScreen = SubScreen.YMOTION
                },
                onOpenConnectors = {
                    scope.launch { drawerState.close() }
                    activeSubScreen = SubScreen.CONNECTORS
                },
                onOpenMemory = {
                    scope.launch { drawerState.close() }
                    activeSubScreen = SubScreen.MEMORY
                },
                onOpenSettings = {
                    scope.launch { drawerState.close() }
                    activeSubScreen = SubScreen.SETTINGS
                },
                onOpenApiKeys = {
                    scope.launch { drawerState.close() }
                    activeSubScreen = SubScreen.API_KEYS
                },
                onOpenSkills = {
                    scope.launch { drawerState.close() }
                    activeSubScreen = SubScreen.SKILLS
                },
                onOpenAbout = {
                    scope.launch { drawerState.close() }
                    activeSubScreen = SubScreen.ABOUT
                },
                onOpenAccount = {
                    scope.launch { drawerState.close() }
                    activeSubScreen = SubScreen.ACCOUNT
                },
                authBadge = if (settings.authMode == "google") {
                    settings.profileEmail.ifBlank { "Compte Google" }
                } else {
                    uiStrings.localProfile
                },
            )
        },
    ) {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .background(ObsidianBg),
        ) {
            // Exact React top bar: Agent gets [≡ | ● model ⌄ | SquarePen + ⋮]; Image & Mes histoires share [Y YFactory | 🌐 Avatar ⚙️]
            if (activeTab == WorkspaceTab.AGENT) {
                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .background(ObsidianBg)
                        .statusBarsPadding(),
                ) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(54.dp)
                            .padding(horizontal = 6.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        IconButton(onClick = { scope.launch { drawerState.open() } }) {
                            Icon(Icons.Rounded.Menu, "Menu", tint = TextPrimary)
                        }

                        Box(modifier = Modifier.weight(1f), contentAlignment = Alignment.Center) {
                            Row(
                                modifier = Modifier
                                    .clip(RoundedCornerShape(100.dp))
                                    .background(ObsidianCard)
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
                                Icon(Icons.Rounded.KeyboardArrowDown, "Choisir le modèle", tint = TextSecondary, modifier = Modifier.size(16.dp))
                            }
                        }

                        IconButton(
                            onClick = {
                                viewModel.startNewChat()
                                activeTab = WorkspaceTab.AGENT
                            },
                        ) {
                            Icon(
                                imageVector = LucideSquarePen,
                                contentDescription = "Nouvelle discussion",
                                tint = TextPrimary,
                                modifier = Modifier.size(19.dp),
                            )
                        }

                        // Complete top ⋮ Chat Menu
                        Box {
                            IconButton(onClick = { showTopMenu = true }) {
                                Icon(Icons.Rounded.MoreVert, "Options", tint = TextSecondary)
                            }
                            val hasChat = activeConversationId != null && messages.isNotEmpty()
                            val convTitle = activeConversation?.title.orEmpty()
                            DropdownMenu(
                                expanded = showTopMenu,
                                onDismissRequest = { showTopMenu = false },
                                containerColor = ObsidianRaised,
                            ) {
                                DropdownMenuItem(
                                    text = { Text("Tâches de l'agent", color = TextPrimary) },
                                    leadingIcon = { Icon(Icons.Rounded.Checklist, null, tint = GoldPrimary) },
                                    onClick = {
                                        showTopMenu = false
                                        showAgentTasksSheet = true
                                    },
                                )
                                DropdownMenuItem(
                                    text = { Text("Partager", color = TextPrimary) },
                                    leadingIcon = { Icon(Icons.Rounded.Share, null, tint = TextSecondary) },
                                    enabled = hasChat,
                                    onClick = {
                                        showTopMenu = false
                                        activeConversationId?.let { exportConversation(it, convTitle, "share") }
                                    },
                                )
                                DropdownMenuItem(
                                    text = { Text("Ajouter au projet", color = TextPrimary) },
                                    leadingIcon = { Icon(Icons.Rounded.Folder, null, tint = GoldPrimary) },
                                    enabled = activeConversationId != null,
                                    onClick = {
                                        showTopMenu = false
                                        assignProjectTargetId = activeConversationId
                                    },
                                )
                                DropdownMenuItem(
                                    text = { Text("Exporter PDF", color = TextPrimary) },
                                    leadingIcon = { Icon(Icons.Rounded.PictureAsPdf, null, tint = TextSecondary) },
                                    enabled = hasChat,
                                    onClick = {
                                        showTopMenu = false
                                        activeConversationId?.let { exportConversation(it, convTitle, "pdf") }
                                    },
                                )
                                DropdownMenuItem(
                                    text = { Text("Exporter Markdown", color = TextPrimary) },
                                    leadingIcon = { Icon(Icons.Rounded.Description, null, tint = TextSecondary) },
                                    enabled = hasChat,
                                    onClick = {
                                        showTopMenu = false
                                        activeConversationId?.let { exportConversation(it, convTitle, "md") }
                                    },
                                )
                                DropdownMenuItem(
                                    text = { Text("Exporter DOCX", color = TextPrimary) },
                                    leadingIcon = { Icon(Icons.Rounded.Description, null, tint = GoldPrimary) },
                                    enabled = hasChat,
                                    onClick = {
                                        showTopMenu = false
                                        activeConversationId?.let { exportConversation(it, convTitle, "docx") }
                                    },
                                )
                                DropdownMenuItem(
                                    text = { Text("Effacer la discussion", color = StatusRed) },
                                    leadingIcon = { Icon(Icons.Rounded.DeleteOutline, null, tint = StatusRed) },
                                    enabled = hasChat,
                                    onClick = {
                                        showTopMenu = false
                                        viewModel.clearActiveConversation()
                                    },
                                )
                            }
                        }
                    }
                }
                HorizontalDivider(thickness = 1.dp, color = ObsidianBorder)
            } else {
                SharedAppHeader(
                    settings = settings,
                    onSelectLanguage = { code ->
                        scope.launch { yFactoryApp.preferencesManager.setLanguageCode(code) }
                    },
                    onOpenSettings = { activeSubScreen = SubScreen.SETTINGS },
                    onOpenSkills = { activeSubScreen = SubScreen.SKILLS },
                    onOpenProfile = { activeSubScreen = SubScreen.ACCOUNT },
                    onSignOutOrAccount = {
                        if (settings.authMode == "google") {
                            scope.launch {
                                viewModel.vaultManager.clearAuthToken()
                                yFactoryApp.preferencesManager.signOutAccount()
                            }
                        } else {
                            activeSubScreen = SubScreen.ACCOUNT
                        }
                    },
                )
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
                        onOpenDrawer = { scope.launch { drawerState.open() } },
                    )

                    WorkspaceTab.AGENT -> ChatScreen(
                        messages = messages,
                        streamingState = streamingState,
                        isStreaming = isStreaming,
                        settings = settings,
                        hasAnySavedKey = configuredProviders.isNotEmpty(),
                        conversationTitle = activeConversation?.title.orEmpty(),
                        activeProject = activeProject,
                        pendingAttachments = pendingAttachments,
                        statusBanner = statusBanner,
                        listState = chatListState,
                        onDismissBanner = viewModel::clearBanner,
                        onShowBanner = viewModel::showBanner,
                        onSearchModeChange = viewModel::setSearchMode,
                        onToggleAgentEnabled = viewModel::setAgentEnabled,
                        onToggleAgentFullAccess = viewModel::setAgentFullAccess,
                        onToggleAgentStories = viewModel::setAgentConnectStories,
                        onSendMessage = viewModel::sendMessage,
                        onStopGeneration = viewModel::stopGeneration,
                        onRegenerateMessage = viewModel::regenerateFrom,
                        onAddAttachment = viewModel::addAttachment,
                        onRemoveAttachment = viewModel::removeAttachment,
                        onOpenApiKeys = { activeSubScreen = SubScreen.API_KEYS },
                        onOpenYApps = { activeSubScreen = SubScreen.YAPPS },
                        onOpenYNotes = { activeSubScreen = SubScreen.YNOTES },
                        onOpenYMotion = { activeSubScreen = SubScreen.YMOTION },
                        onOpenImageTab = { activeTab = WorkspaceTab.IMAGE },
                        onOpenStoriesTab = { activeTab = WorkspaceTab.STORIES },
                        onOpenConnectors = { activeSubScreen = SubScreen.CONNECTORS },
                        onOpenAssignProject = {
                            if (activeConversationId != null) {
                                assignProjectTargetId = activeConversationId
                            } else {
                                activeSubScreen = SubScreen.PROJECTS
                            }
                        },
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
                        onOpenDrawer = { scope.launch { drawerState.open() } },
                    )
                }
            }

            // Exact 3-tab bottom navigation bar matching React: Image | Agent | Mes histoires
            HorizontalDivider(thickness = 1.dp, color = ObsidianBorder)
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .background(ObsidianSurface)
                    .navigationBarsPadding(),
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth().height(56.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    BottomTabItem(uiStrings.tabImages, Icons.Rounded.Image, activeTab == WorkspaceTab.IMAGE, { activeTab = WorkspaceTab.IMAGE }, Modifier.weight(1f))
                    BottomTabItem(uiStrings.tabAgent, Icons.Rounded.ChatBubbleOutline, activeTab == WorkspaceTab.AGENT, { activeTab = WorkspaceTab.AGENT }, Modifier.weight(1f))
                    BottomTabItem(uiStrings.tabStories, Icons.Rounded.AutoStories, activeTab == WorkspaceTab.STORIES, { activeTab = WorkspaceTab.STORIES }, Modifier.weight(1f))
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

    if (showAgentTasksSheet) {
        AgentTasksBottomSheet(
            logs = agentTaskLogs,
            onClear = { yFactoryApp.agentOrchestrator.clearTaskLogs() },
            onDismiss = { showAgentTasksSheet = false },
        )
    }

    assignProjectTargetId?.let { targetConvId ->
        val currentProjId = conversations.firstOrNull { it.id == targetConvId }?.projectId
        AssignProjectSheet(
            projects = projects,
            currentProjectId = currentProjId,
            onSelect = { projId ->
                viewModel.assignConversationToProject(targetConvId, projId)
                assignProjectTargetId = null
            },
            onCreateProjectClick = {
                assignProjectTargetId = null
                activeSubScreen = SubScreen.PROJECTS
            },
            onDismiss = { assignProjectTargetId = null },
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
    val tint = if (selected) GoldPrimary else TextSecondary
    Column(
        modifier = modifier
            .fillMaxHeight()
            .clickable { onClick() },
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.Center,
    ) {
        Icon(icon, label, tint = tint, modifier = Modifier.size(19.dp))
        Spacer(modifier = Modifier.height(3.dp))
        Text(
            text = label,
            style = MaterialTheme.typography.labelSmall.copy(
                fontSize = 11.sp,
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
    projectsCount: Int,
    yappsCount: Int,
    ynotesCount: Int,
    ymotionCount: Int,
    connectorsCount: Int,
    memoryCount: Int,
    activeConversationId: String?,
    activeTab: WorkspaceTab,
    userDisplayName: String,
    onClose: () -> Unit,
    onNewChat: () -> Unit,
    onOpenConversations: () -> Unit,
    onOpenProjects: () -> Unit,
    onSelectConversation: (String) -> Unit,
    onTogglePin: (ConversationEntity) -> Unit,
    onRequestRename: (ConversationEntity) -> Unit,
    onRequestAssignProject: (ConversationEntity) -> Unit,
    onExportConversation: (ConversationEntity, String) -> Unit,
    onDeleteConversation: (ConversationEntity) -> Unit,
    onOpenYApps: () -> Unit,
    onOpenYNotes: () -> Unit,
    onOpenYMotion: () -> Unit,
    onOpenConnectors: () -> Unit,
    onOpenMemory: () -> Unit,
    onOpenSettings: () -> Unit,
    onOpenApiKeys: () -> Unit,
    onOpenSkills: () -> Unit,
    onOpenAbout: () -> Unit,
    onOpenAccount: () -> Unit = onOpenAbout,
    authBadge: String = "Profil local",
) {
    val uiStrings = LocalUiStrings.current
    var searchQuery by remember { mutableStateOf("") }

    val filtered = remember(conversations, searchQuery) {
        val q = searchQuery.trim().lowercase()
        if (q.isEmpty()) conversations else conversations.filter { it.title.lowercase().contains(q) }
    }
    val pinned = remember(filtered) { filtered.filter { it.isPinned } }
    val recents = remember(filtered) { filtered.filterNot { it.isPinned } }

    ModalDrawerSheet(
        drawerContainerColor = ObsidianSurface,
        drawerContentColor = TextPrimary,
        modifier = Modifier.width(308.dp),
    ) {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .statusBarsPadding()
                .navigationBarsPadding(),
        ) {
            // 1. Top brand header with close button
            Row(
                modifier = Modifier.fillMaxWidth().padding(start = 14.dp, end = 6.dp, top = 12.dp, bottom = 8.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                YFactoryLogoBadge(size = 30.dp)
                Text(
                    text = "YFactory",
                    style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.SemiBold),
                    color = TextPrimary,
                    modifier = Modifier.weight(1f),
                )
                IconButton(onClick = onClose, modifier = Modifier.size(36.dp)) {
                    Icon(Icons.Rounded.Close, "Fermer", tint = TextSecondary, modifier = Modifier.size(19.dp))
                }
            }

            // Full-width primary CTA: + Nouvelle discussion
            Box(modifier = Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 4.dp)) {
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
                    Text(
                        text = "Nouvelle discussion",
                        style = MaterialTheme.typography.labelLarge.copy(fontWeight = FontWeight.SemiBold),
                        color = OnGold,
                        maxLines = 1,
                    )
                }
            }

            Spacer(modifier = Modifier.height(6.dp))

            // 2. Clean 1:1 vertical navigation list with right-aligned live DB counters
            Column(
                modifier = Modifier.fillMaxWidth().padding(horizontal = 10.dp),
                verticalArrangement = Arrangement.spacedBy(2.dp),
            ) {
                DrawerNavRow(
                    label = "Conversations",
                    icon = Icons.Rounded.ChatBubbleOutline,
                    isActive = activeTab == WorkspaceTab.AGENT,
                    onClick = onOpenConversations,
                )
                DrawerNavRow(
                    label = "Projets",
                    icon = Icons.Rounded.Folder,
                    badge = "$projectsCount",
                    onClick = onOpenProjects,
                )
                DrawerNavRow(
                    label = "YApps",
                    icon = Icons.Rounded.Apps,
                    badge = "$yappsCount",
                    onClick = onOpenYApps,
                )
                DrawerNavRow(
                    label = "YNotes",
                    icon = Icons.Rounded.Mic,
                    badge = "$ynotesCount",
                    onClick = onOpenYNotes,
                )
                DrawerNavRow(
                    label = "YMotion",
                    icon = Icons.Rounded.Animation,
                    badge = "$ymotionCount",
                    onClick = onOpenYMotion,
                )
                DrawerNavRow(
                    label = "Connecteurs",
                    icon = Icons.Rounded.Hub,
                    badge = "$connectorsCount",
                    onClick = onOpenConnectors,
                )
                DrawerNavRow(
                    label = "Mémoire locale",
                    icon = Icons.Rounded.Psychology,
                    badge = "$memoryCount",
                    onClick = onOpenMemory,
                )
            }

            Spacer(modifier = Modifier.height(8.dp))

            // 3. Live search bar
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 12.dp)
                    .height(38.dp)
                    .clip(RoundedCornerShape(10.dp))
                    .background(ObsidianCard)
                    .border(1.dp, ObsidianBorder, RoundedCornerShape(10.dp))
                    .padding(horizontal = 10.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                Icon(Icons.Rounded.Search, null, tint = TextTertiary, modifier = Modifier.size(16.dp))
                Box(modifier = Modifier.weight(1f)) {
                    if (searchQuery.isEmpty()) Text("Rechercher...", style = MaterialTheme.typography.bodySmall, color = TextTertiary)
                    BasicTextField(
                        value = searchQuery,
                        onValueChange = { searchQuery = it },
                        singleLine = true,
                        textStyle = MaterialTheme.typography.bodySmall.copy(color = TextPrimary),
                        cursorBrush = SolidColor(GoldPrimary),
                        modifier = Modifier.fillMaxWidth(),
                    )
                }
                if (searchQuery.isNotEmpty()) {
                    Icon(Icons.Rounded.Close, "Effacer", tint = TextTertiary, modifier = Modifier.size(15.dp).clickable { searchQuery = "" })
                }
            }

            Spacer(modifier = Modifier.height(6.dp))
            HorizontalDivider(thickness = 0.5.dp, color = ObsidianBorder)

            // Conversations list: ÉPINGLÉS & RÉCENTS
            LazyColumn(
                modifier = Modifier.weight(1f).fillMaxWidth(),
                contentPadding = PaddingValues(horizontal = 10.dp, vertical = 8.dp),
                verticalArrangement = Arrangement.spacedBy(2.dp),
            ) {
                if (pinned.isNotEmpty()) {
                    item(key = "hdr_pin") { DrawerSectionHeader("ÉPINGLÉS") }
                    items(pinned, key = { "pin_${it.id}" }) { conv ->
                        DrawerConversationRow(
                            conversation = conv,
                            isActive = conv.id == activeConversationId,
                            onSelect = { onSelectConversation(conv.id) },
                            onTogglePin = { onTogglePin(conv) },
                            onRename = { onRequestRename(conv) },
                            onAssignProject = { onRequestAssignProject(conv) },
                            onExport = { fmt -> onExportConversation(conv, fmt) },
                            onDelete = { onDeleteConversation(conv) },
                        )
                    }
                    item(key = "sp_pin") { Spacer(modifier = Modifier.height(6.dp)) }
                }
                if (recents.isNotEmpty()) {
                    item(key = "hdr_rec") { DrawerSectionHeader("RÉCENTS") }
                    items(recents, key = { "rec_${it.id}" }) { conv ->
                        DrawerConversationRow(
                            conversation = conv,
                            isActive = conv.id == activeConversationId,
                            onSelect = { onSelectConversation(conv.id) },
                            onTogglePin = { onTogglePin(conv) },
                            onRename = { onRequestRename(conv) },
                            onAssignProject = { onRequestAssignProject(conv) },
                            onExport = { fmt -> onExportConversation(conv, fmt) },
                            onDelete = { onDeleteConversation(conv) },
                        )
                    }
                }
                if (pinned.isEmpty() && recents.isEmpty()) {
                    item(key = "empty_convs") {
                        Text(
                            text = if (searchQuery.isBlank()) "Aucune discussion enregistrée." else "Aucun résultat.",
                            style = MaterialTheme.typography.bodySmall,
                            color = TextTertiary,
                            modifier = Modifier.padding(12.dp),
                        )
                    }
                }
            }

            // 4. Pinned bottom footer: Paramètres | Clés API | Skills + compact Account bar
            HorizontalDivider(thickness = 0.5.dp, color = ObsidianBorder)
            Row(
                modifier = Modifier.fillMaxWidth().padding(horizontal = 6.dp, vertical = 6.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                DrawerFooterButton(Icons.Rounded.Settings, uiStrings.settings, TextSecondary, onOpenSettings, Modifier.weight(1f))
                DrawerFooterButton(Icons.Rounded.Key, uiStrings.providerCenter, GoldPrimary, onOpenApiKeys, Modifier.weight(1f))
                DrawerFooterButton(Icons.Rounded.Tune, uiStrings.skills, TextSecondary, onOpenSkills, Modifier.weight(1f))
            }
            HorizontalDivider(thickness = 0.5.dp, color = ObsidianBorder)
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clickable { onOpenAccount() }
                    .padding(horizontal = 14.dp, vertical = 10.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Icon(Icons.Rounded.AccountCircle, null, tint = GoldPrimary, modifier = Modifier.size(22.dp))
                Column(modifier = Modifier.weight(1f)) {
                    Text(userDisplayName, style = MaterialTheme.typography.labelLarge, color = TextPrimary, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    Text(authBadge, style = MaterialTheme.typography.labelSmall, color = GoldPrimary)
                }
            }
        }
    }
}

@Composable
private fun DrawerNavRow(
    label: String,
    icon: ImageVector,
    badge: String? = null,
    isActive: Boolean = false,
    onClick: () -> Unit,
) {
    val showZeroMuted = badge == "0"
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .height(40.dp)
            .clip(RoundedCornerShape(10.dp))
            .background(if (isActive) GoldContainer else Color.Transparent)
            .clickable { onClick() }
            .padding(horizontal = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Icon(icon, null, tint = if (isActive) GoldPrimary else GoldPrimary.copy(alpha = 0.85f), modifier = Modifier.size(18.dp))
        Text(
            text = label,
            style = MaterialTheme.typography.bodyMedium.copy(fontWeight = if (isActive) FontWeight.SemiBold else FontWeight.Medium),
            color = if (isActive) GoldPrimary else TextPrimary,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
            modifier = Modifier.weight(1f),
        )
        if (!badge.isNullOrBlank()) {
            Box(
                modifier = Modifier
                    .clip(RoundedCornerShape(100.dp))
                    .background(if (showZeroMuted) ObsidianCard else GoldContainer)
                    .padding(horizontal = 8.dp, vertical = 2.dp),
                contentAlignment = Alignment.Center,
            ) {
                Text(
                    text = badge,
                    style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.SemiBold),
                    color = if (showZeroMuted) TextTertiary else GoldPrimary,
                    maxLines = 1,
                )
            }
        }
    }
}

@Composable
private fun DrawerSectionHeader(title: String) {
    Text(
        text = title,
        style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.SemiBold, letterSpacing = 0.6.sp),
        color = TextTertiary,
        modifier = Modifier.padding(horizontal = 10.dp, vertical = 5.dp),
    )
}

@Composable
private fun DrawerConversationRow(
    conversation: ConversationEntity,
    isActive: Boolean,
    onSelect: () -> Unit,
    onTogglePin: () -> Unit,
    onRename: () -> Unit,
    onAssignProject: () -> Unit,
    onExport: (String) -> Unit,
    onDelete: () -> Unit,
) {
    var menuOpen by remember { mutableStateOf(false) }

    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(10.dp))
            .background(if (isActive) GoldContainer else Color.Transparent)
            .clickable { onSelect() }
            .padding(start = 10.dp, end = 2.dp, top = 5.dp, bottom = 5.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        if (conversation.isPinned) {
            Icon(Icons.Rounded.PushPin, null, tint = GoldPrimary, modifier = Modifier.size(12.dp))
            Spacer(modifier = Modifier.width(5.dp))
        }
        Text(
            text = conversation.title,
            style = MaterialTheme.typography.bodySmall.copy(fontWeight = if (isActive) FontWeight.SemiBold else FontWeight.Normal),
            color = if (isActive) GoldPrimary else TextPrimary,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
            modifier = Modifier.weight(1f),
        )
        Box {
            IconButton(onClick = { menuOpen = true }, modifier = Modifier.size(28.dp)) {
                Icon(Icons.Rounded.MoreVert, "Actions", tint = TextTertiary, modifier = Modifier.size(15.dp))
            }
            DropdownMenu(
                expanded = menuOpen,
                onDismissRequest = { menuOpen = false },
                containerColor = ObsidianRaised,
            ) {
                DropdownMenuItem(
                    text = { Text(if (conversation.isPinned) "Désépingler" else "Épingler", color = TextPrimary) },
                    leadingIcon = { Icon(Icons.Rounded.PushPin, null, tint = GoldPrimary) },
                    onClick = { menuOpen = false; onTogglePin() },
                )
                DropdownMenuItem(
                    text = { Text("Renommer", color = TextPrimary) },
                    leadingIcon = { Icon(Icons.Rounded.DriveFileRenameOutline, null, tint = TextSecondary) },
                    onClick = { menuOpen = false; onRename() },
                )
                DropdownMenuItem(
                    text = { Text("Ajouter au projet", color = TextPrimary) },
                    leadingIcon = { Icon(Icons.Rounded.Folder, null, tint = GoldPrimary) },
                    onClick = { menuOpen = false; onAssignProject() },
                )
                DropdownMenuItem(
                    text = { Text("Exporter PDF", color = TextPrimary) },
                    leadingIcon = { Icon(Icons.Rounded.PictureAsPdf, null, tint = TextSecondary) },
                    onClick = { menuOpen = false; onExport("pdf") },
                )
                DropdownMenuItem(
                    text = { Text("Exporter Markdown", color = TextPrimary) },
                    leadingIcon = { Icon(Icons.Rounded.Description, null, tint = TextSecondary) },
                    onClick = { menuOpen = false; onExport("md") },
                )
                DropdownMenuItem(
                    text = { Text("Exporter DOCX", color = TextPrimary) },
                    leadingIcon = { Icon(Icons.Rounded.Description, null, tint = GoldPrimary) },
                    onClick = { menuOpen = false; onExport("docx") },
                )
                DropdownMenuItem(
                    text = { Text("Supprimer", color = StatusRed) },
                    leadingIcon = { Icon(Icons.Rounded.DeleteOutline, null, tint = StatusRed) },
                    onClick = { menuOpen = false; onDelete() },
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
            .padding(vertical = 7.dp, horizontal = 2.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(2.dp),
    ) {
        Icon(icon, label, tint = tint, modifier = Modifier.size(19.dp))
        Text(
            text = label,
            style = MaterialTheme.typography.labelSmall.copy(fontSize = 10.5.sp),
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
            TextButton(onClick = { onConfirm(titleDraft) }, enabled = titleDraft.isNotBlank()) {
                Text("Enregistrer", color = GoldPrimary)
            }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) { Text("Annuler", color = TextSecondary) }
        },
    )
}
