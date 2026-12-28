package app.yfactory.nativeapp.ui.navigation

import android.content.Intent
import androidx.activity.compose.BackHandler
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.Crossfade
import androidx.compose.animation.core.tween
import androidx.compose.animation.expandVertically
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.shrinkVertically
import androidx.compose.animation.slideInHorizontally
import androidx.compose.animation.slideOutHorizontally
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.ime
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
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
import androidx.compose.runtime.LaunchedEffect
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
import androidx.core.content.pm.ShortcutInfoCompat
import androidx.core.content.pm.ShortcutManagerCompat
import androidx.core.graphics.drawable.IconCompat
import app.yfactory.nativeapp.MainActivity
import app.yfactory.nativeapp.R
import app.yfactory.nativeapp.YFactoryApp
import app.yfactory.nativeapp.data.local.ConversationEntity
import app.yfactory.nativeapp.data.model.WorkspaceTab
import app.yfactory.nativeapp.theme.GoldBadgeBg
import app.yfactory.nativeapp.theme.GoldContainer
import app.yfactory.nativeapp.theme.GoldPrimary
import app.yfactory.nativeapp.theme.InputSurface
import app.yfactory.nativeapp.theme.LocalUiStrings
import app.yfactory.nativeapp.theme.MenuSurface
import app.yfactory.nativeapp.theme.ObsidianBg
import app.yfactory.nativeapp.theme.ObsidianBorder
import app.yfactory.nativeapp.theme.ObsidianCard
import app.yfactory.nativeapp.theme.ObsidianSurface
import app.yfactory.nativeapp.theme.OnGold
import app.yfactory.nativeapp.theme.ScrimColor
import app.yfactory.nativeapp.theme.StatusGreen
import app.yfactory.nativeapp.theme.StatusRed
import app.yfactory.nativeapp.theme.TextPrimary
import app.yfactory.nativeapp.theme.TextSecondary
import app.yfactory.nativeapp.theme.TextTertiary
import app.yfactory.nativeapp.theme.YFShapes
import app.yfactory.nativeapp.ui.account.AccountScreen
import app.yfactory.nativeapp.ui.chat.AgentTasksBottomSheet
import app.yfactory.nativeapp.ui.chat.AssignProjectSheet
import app.yfactory.nativeapp.ui.chat.ChatScreen
import app.yfactory.nativeapp.ui.chat.ChatViewModel
import app.yfactory.nativeapp.ui.chat.DocxExporter
import app.yfactory.nativeapp.ui.chat.ModelPickerSheet
import app.yfactory.nativeapp.ui.chat.ReportExporter
import app.yfactory.nativeapp.ui.components.PredictiveBackContainer
import app.yfactory.nativeapp.ui.components.SharedAppHeader
import app.yfactory.nativeapp.ui.components.UserAccountAvatar
import app.yfactory.nativeapp.ui.components.YFIcons
import app.yfactory.nativeapp.ui.components.YFactoryLogoBadge
import app.yfactory.nativeapp.ui.components.pressScale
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
    val stories by yFactoryApp.studioRepository.observeStories().collectAsState(initial = emptyList())
    val linkedStory by viewModel.linkedStory.collectAsState()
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
    val isStreaming by viewModel.isStreaming.collectAsState()
    val statusBanner by viewModel.statusBanner.collectAsState()
    val agentTaskLogs by viewModel.agentTaskLogs.collectAsState()

    val uiStrings = LocalUiStrings.current
    var appliedDefaultScreen by rememberSaveable { mutableStateOf(false) }
    var activeTab by rememberSaveable { mutableStateOf(WorkspaceTab.AGENT) }
    LaunchedEffect(settings.defaultStartScreen) {
        if (!appliedDefaultScreen) {
            activeTab = when (settings.defaultStartScreen) {
                "images" -> WorkspaceTab.IMAGE
                "stories" -> WorkspaceTab.STORIES
                else -> WorkspaceTab.AGENT
            }
            appliedDefaultScreen = true
        }
    }

    // Proper navigation stack for sub-screens (eliminates ghost overlap & supports multi-level back!)
    var subScreenStackNames by rememberSaveable { mutableStateOf<List<String>>(emptyList()) }
    val currentSubScreen: SubScreen? = remember(subScreenStackNames) {
        subScreenStackNames.lastOrNull()?.let { name -> runCatching { SubScreen.valueOf(name) }.getOrNull() }
    }
    fun pushSubScreen(screen: SubScreen) {
        viewModel.clearBanner()
        subScreenStackNames = if (subScreenStackNames.lastOrNull() == screen.name) {
            subScreenStackNames
        } else {
            subScreenStackNames + screen.name
        }
    }
    fun popSubScreen() {
        subScreenStackNames = if (subScreenStackNames.size > 1) subScreenStackNames.dropLast(1) else emptyList()
    }
    fun clearSubScreens() {
        subScreenStackNames = emptyList()
    }

    // Clear transient chat banners when switching main tabs
    LaunchedEffect(activeTab) {
        viewModel.clearBanner()
    }

    var showModelPicker by remember { mutableStateOf(false) }
    var showTopMenu by remember { mutableStateOf(false) }
    var showAgentTasksSheet by remember { mutableStateOf(false) }
    var assignProjectTargetId by remember { mutableStateOf<String?>(null) }
    var renameTarget by remember { mutableStateOf<ConversationEntity?>(null) }
    var pendingDeleteConversation by remember { mutableStateOf<ConversationEntity?>(null) }
    var pendingDeleteBatchIds by remember { mutableStateOf<Set<String>>(emptySet()) }

    val density = androidx.compose.ui.platform.LocalDensity.current
    val imeInsets = WindowInsets.ime
    val isImeVisible by remember(density, imeInsets) {
        androidx.compose.runtime.derivedStateOf { imeInsets.getBottom(density) > 0 }
    }

    val chatListState = rememberLazyListState()

    // Only intercept back when Drawer is open on root workspace (sub-screens use PredictiveBackContainer; root exits natively)
    BackHandler(enabled = drawerState.isOpen && currentSubScreen == null) {
        scope.launch { drawerState.close() }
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
                    context.startActivity(Intent.createChooser(intent, uiStrings.share))
                }
            }
        }
    }

    fun pinShortcutToHomeScreen() {
        runCatching {
            if (ShortcutManagerCompat.isRequestPinShortcutSupported(context)) {
                val launchIntent = Intent(context, MainActivity::class.java).apply {
                    action = Intent.ACTION_VIEW
                }
                val shortcut = ShortcutInfoCompat.Builder(context, "yfactory_home_shortcut")
                    .setShortLabel("YFactory")
                    .setLongLabel("YFactory Studio")
                    .setIcon(IconCompat.createWithResource(context, R.mipmap.ic_launcher))
                    .setIntent(launchIntent)
                    .build()
                ShortcutManagerCompat.requestPinShortcut(context, shortcut, null)
                viewModel.showBanner("Raccourci YFactory envoyé vers l'écran d'accueil.")
            } else {
                viewModel.showBanner("Votre lanceur ne prend pas en charge l'épinglage de raccourci.")
            }
        }.onFailure {
            viewModel.showBanner("Impossible d'ajouter le raccourci à l'accueil.")
        }
    }

    Box(modifier = Modifier.fillMaxSize().background(ObsidianBg)) {
        // Base layer: Main 3-tab Workspace + Drawer (Drawer swipe strictly scoped to root Agent screen!)
        ModalNavigationDrawer(
            drawerState = drawerState,
            scrimColor = ScrimColor,
            gesturesEnabled = currentSubScreen == null && activeTab == WorkspaceTab.AGENT,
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
                    profilePhotoUrl = settings.profilePhotoUrl,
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
                        pushSubScreen(SubScreen.PROJECTS)
                    },
                    onSelectConversation = { convId ->
                        viewModel.selectConversation(convId)
                        activeTab = WorkspaceTab.AGENT
                        scope.launch { drawerState.close() }
                    },
                    onTogglePin = { viewModel.togglePin(it) },
                    onPinBatch = { ids, pin -> viewModel.pinConversations(ids, pin) },
                    onDeleteBatch = { ids -> if (ids.isNotEmpty()) pendingDeleteBatchIds = ids },
                    onRequestRename = { renameTarget = it },
                    onRequestAssignProject = { assignProjectTargetId = it.id },
                    onExportConversation = { conv, fmt -> exportConversation(conv.id, conv.title, fmt) },
                    onDeleteConversation = { conv -> pendingDeleteConversation = conv },
                    onOpenYApps = {
                        scope.launch { drawerState.close() }
                        pushSubScreen(SubScreen.YAPPS)
                    },
                    onOpenYNotes = {
                        scope.launch { drawerState.close() }
                        pushSubScreen(SubScreen.YNOTES)
                    },
                    onOpenYMotion = {
                        scope.launch { drawerState.close() }
                        pushSubScreen(SubScreen.YMOTION)
                    },
                    onOpenConnectors = {
                        scope.launch { drawerState.close() }
                        pushSubScreen(SubScreen.CONNECTORS)
                    },
                    onOpenMemory = {
                        scope.launch { drawerState.close() }
                        pushSubScreen(SubScreen.MEMORY)
                    },
                    onOpenSettings = {
                        scope.launch { drawerState.close() }
                        pushSubScreen(SubScreen.SETTINGS)
                    },
                    onOpenApiKeys = {
                        scope.launch { drawerState.close() }
                        pushSubScreen(SubScreen.API_KEYS)
                    },
                    onOpenSkills = {
                        scope.launch { drawerState.close() }
                        pushSubScreen(SubScreen.SKILLS)
                    },
                    onOpenAccount = {
                        scope.launch { drawerState.close() }
                        pushSubScreen(SubScreen.ACCOUNT)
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
                                .padding(horizontal = 8.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            app.yfactory.nativeapp.ui.components.YFactoryTooltipBox(label = "Menu") {
                                IconButton(onClick = { scope.launch { drawerState.open() } }) {
                                    Icon(YFIcons.Menu, "Menu", tint = TextPrimary, modifier = Modifier.size(21.dp))
                                }
                            }

                            Box(modifier = Modifier.weight(1f), contentAlignment = Alignment.Center) {
                                Row(
                                    modifier = Modifier
                                        .pressScale(0.97f)
                                        .clip(YFShapes.Pill)
                                        .background(ObsidianCard)
                                        .border(0.5.dp, ObsidianBorder, YFShapes.Pill)
                                        .clickable { showModelPicker = true }
                                        .padding(horizontal = 13.dp, vertical = 7.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(7.dp),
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
                                    Icon(YFIcons.ChevronDown, "Choisir le modèle", tint = TextSecondary, modifier = Modifier.size(15.dp))
                                }
                            }

                            app.yfactory.nativeapp.ui.components.YFactoryTooltipBox(label = uiStrings.newConversationCta) {
                                IconButton(
                                    onClick = {
                                        viewModel.startNewChat()
                                        activeTab = WorkspaceTab.AGENT
                                    },
                                ) {
                                    Icon(
                                        imageVector = YFIcons.SquarePen,
                                        contentDescription = uiStrings.newConversationCta,
                                        tint = TextPrimary,
                                        modifier = Modifier.size(19.dp),
                                    )
                                }
                            }

                            // Claude-curved 24dp Contextual ⋮ Overflow Menu (strict empty vs active conversation visibility!)
                            Box {
                                app.yfactory.nativeapp.ui.components.YFactoryTooltipBox(label = "Options") {
                                    IconButton(onClick = { showTopMenu = true }) {
                                        Icon(YFIcons.MoreVertical, "Options", tint = TextSecondary, modifier = Modifier.size(20.dp))
                                    }
                                }
                                val hasMessages = activeConversationId != null && messages.isNotEmpty()
                                val convTitle = activeConversation?.title.orEmpty()
                                DropdownMenu(
                                    expanded = showTopMenu,
                                    onDismissRequest = { showTopMenu = false },
                                    shape = YFShapes.Menu,
                                    containerColor = MenuSurface,
                                    modifier = Modifier
                                        .widthIn(min = 248.dp)
                                        .border(0.5.dp, ObsidianBorder, YFShapes.Menu),
                                ) {
                                    if (hasMessages) {
                                        if (convTitle.isNotBlank()) {
                                            Text(
                                                text = convTitle,
                                                style = MaterialTheme.typography.labelMedium,
                                                color = TextTertiary,
                                                maxLines = 1,
                                                overflow = TextOverflow.Ellipsis,
                                                modifier = Modifier.padding(horizontal = 18.dp, vertical = 10.dp),
                                            )
                                            HorizontalDivider(thickness = 0.5.dp, color = ObsidianBorder)
                                        }
                                        ClaudeMenuItem(
                                            label = if (activeConversation?.isPinned == true) uiStrings.unpin else uiStrings.pin,
                                            icon = YFIcons.Pin,
                                            onClick = {
                                                showTopMenu = false
                                                activeConversation?.let { viewModel.togglePin(it) }
                                            },
                                        )
                                        ClaudeMenuItem(
                                            label = uiStrings.share,
                                            icon = YFIcons.Share,
                                            onClick = {
                                                showTopMenu = false
                                                activeConversationId?.let { exportConversation(it, convTitle, "share") }
                                            },
                                        )
                                        ClaudeMenuItem(
                                            label = uiStrings.rename,
                                            icon = YFIcons.Pencil,
                                            onClick = {
                                                showTopMenu = false
                                                activeConversation?.let { renameTarget = it }
                                            },
                                        )
                                        HorizontalDivider(
                                            thickness = 0.5.dp,
                                            color = ObsidianBorder,
                                            modifier = Modifier.padding(vertical = 4.dp),
                                        )
                                    }

                                    // App-level actions (always shown on empty new chat AND active chat)
                                    ClaudeMenuItem(
                                        label = uiStrings.agentTasks,
                                        icon = YFIcons.ListChecks,
                                        onClick = {
                                            showTopMenu = false
                                            showAgentTasksSheet = true
                                        },
                                    )
                                    ClaudeMenuItem(
                                        label = uiStrings.addToProject,
                                        icon = YFIcons.FolderPlus,
                                        onClick = {
                                            showTopMenu = false
                                            if (activeConversationId != null) {
                                                assignProjectTargetId = activeConversationId
                                            } else {
                                                pushSubScreen(SubScreen.PROJECTS)
                                            }
                                        },
                                    )
                                    HorizontalDivider(
                                        thickness = 0.5.dp,
                                        color = ObsidianBorder,
                                        modifier = Modifier.padding(vertical = 4.dp),
                                    )
                                    ClaudeMenuItem(
                                        label = uiStrings.myMiniApps,
                                        icon = YFIcons.LayoutGrid,
                                        onClick = {
                                            showTopMenu = false
                                            pushSubScreen(SubScreen.YAPPS)
                                        },
                                    )
                                    ClaudeMenuItem(
                                        label = uiStrings.voiceNotes,
                                        icon = YFIcons.Mic,
                                        onClick = {
                                            showTopMenu = false
                                            pushSubScreen(SubScreen.YNOTES)
                                        },
                                    )
                                    ClaudeMenuItem(
                                        label = uiStrings.videoStudio,
                                        icon = YFIcons.Clapperboard,
                                        onClick = {
                                            showTopMenu = false
                                            pushSubScreen(SubScreen.YMOTION)
                                        },
                                    )
                                    ClaudeMenuItem(
                                        label = uiStrings.addToHome,
                                        icon = YFIcons.Home,
                                        onClick = {
                                            showTopMenu = false
                                            pinShortcutToHomeScreen()
                                        },
                                    )

                                    // Export & Delete ONLY shown when inside an active conversation with messages!
                                    if (hasMessages) {
                                        HorizontalDivider(
                                            thickness = 0.5.dp,
                                            color = ObsidianBorder,
                                            modifier = Modifier.padding(vertical = 4.dp),
                                        )
                                        ClaudeMenuItem(
                                            label = uiStrings.exportPdf,
                                            icon = YFIcons.FileText,
                                            onClick = {
                                                showTopMenu = false
                                                activeConversationId?.let { exportConversation(it, convTitle, "pdf") }
                                            },
                                        )
                                        ClaudeMenuItem(
                                            label = uiStrings.exportMarkdown,
                                            icon = YFIcons.Code2,
                                            onClick = {
                                                showTopMenu = false
                                                activeConversationId?.let { exportConversation(it, convTitle, "md") }
                                            },
                                        )
                                        ClaudeMenuItem(
                                            label = uiStrings.exportDocx,
                                            icon = YFIcons.FileCode2,
                                            onClick = {
                                                showTopMenu = false
                                                activeConversationId?.let { exportConversation(it, convTitle, "docx") }
                                            },
                                        )
                                        HorizontalDivider(
                                            thickness = 0.5.dp,
                                            color = ObsidianBorder,
                                            modifier = Modifier.padding(vertical = 4.dp),
                                        )
                                        ClaudeMenuItem(
                                            label = uiStrings.delete,
                                            icon = YFIcons.Trash2,
                                            isDanger = true,
                                            onClick = {
                                                showTopMenu = false
                                                activeConversation?.let { pendingDeleteConversation = it }
                                            },
                                        )
                                    }
                                }
                            }
                        }
                    }
                    HorizontalDivider(thickness = 0.5.dp, color = ObsidianBorder)
                } else {
                    SharedAppHeader(
                        settings = settings,
                        onSelectLanguage = { code ->
                            scope.launch { yFactoryApp.preferencesManager.setLanguageCode(code) }
                        },
                        onOpenSettings = { pushSubScreen(SubScreen.SETTINGS) },
                        onOpenSkills = { pushSubScreen(SubScreen.SKILLS) },
                        onOpenProfile = { pushSubScreen(SubScreen.ACCOUNT) },
                        onSignOutOrAccount = {
                            if (settings.authMode == "google") {
                                scope.launch {
                                    viewModel.vaultManager.clearAuthToken()
                                    yFactoryApp.preferencesManager.signOutAccount()
                                }
                            } else {
                                pushSubScreen(SubScreen.ACCOUNT)
                            }
                        },
                    )
                }

                // Kimi-style silky 220ms Crossfade between Image / Agent / Mes histoires tabs
                Box(modifier = Modifier.weight(1f).fillMaxWidth()) {
                    Crossfade(
                        targetState = activeTab,
                        animationSpec = tween(durationMillis = 220),
                        label = "main_tab_crossfade",
                    ) { tab ->
                        when (tab) {
                            WorkspaceTab.IMAGE -> ImageWorkspaceScreen(
                                settings = settings,
                                configuredProviders = configuredProviders,
                                studioRepository = yFactoryApp.studioRepository,
                                imageClient = yFactoryApp.imageClient,
                                providerRouter = yFactoryApp.providerRouter,
                                preferencesManager = yFactoryApp.preferencesManager,
                                onOpenApiKeys = { pushSubScreen(SubScreen.API_KEYS) },
                                onSwitchToAgent = { activeTab = WorkspaceTab.AGENT },
                                onOpenDrawer = { scope.launch { drawerState.open() } },
                            )

                            WorkspaceTab.AGENT -> ChatScreen(
                                messages = messages,
                                activeStreamUiStateFlow = viewModel.activeStreamUiState,
                                isStreaming = isStreaming,
                                settings = settings,
                                hasAnySavedKey = configuredProviders.isNotEmpty(),
                                conversationTitle = activeConversation?.title.orEmpty(),
                                activeConversationId = activeConversationId,
                                activeProject = activeProject,
                                stories = stories,
                                linkedStory = linkedStory,
                                connectedConnectorsCount = mcpServers.count { it.isEnabled },
                                pendingAttachments = pendingAttachments,
                                statusBanner = statusBanner,
                                listState = chatListState,
                                onDismissBanner = viewModel::clearBanner,
                                onShowBanner = viewModel::showBanner,
                                onSearchModeChange = viewModel::setSearchMode,
                                onToggleAgentEnabled = viewModel::setAgentEnabled,
                                onToggleAgentFullAccess = viewModel::setAgentFullAccess,
                                onToggleAgentImage = viewModel::setAgentAllowImage,
                                onToggleAgentStories = viewModel::setAgentConnectStories,
                                onToggleAgentVideo = viewModel::setAgentAllowVideo,
                                onToggleAgentSearch = viewModel::setAgentAllowSearch,
                                onToggleAgentYApps = viewModel::setAgentAllowYApps,
                                onToggleAgentYNotes = viewModel::setAgentAllowYNotes,
                                onToggleAgentConnectors = viewModel::setAgentAllowConnectors,
                                onToggleComposerImageMode = viewModel::setComposerImageMode,
                                onToggleComposerStoriesMode = viewModel::setComposerStoriesMode,
                                onToggleComposerConnectorsMode = viewModel::setComposerConnectorsMode,
                                onSaveScrollPosition = viewModel::saveScrollPosition,
                                onSelectLinkedStory = viewModel::selectLinkedStory,
                                onSaveDraft = viewModel::saveChatDraft,
                                onSendMessage = viewModel::sendMessage,
                                onStopGeneration = viewModel::stopGeneration,
                                onRegenerateMessage = viewModel::regenerateFrom,
                                onEditUserMessage = viewModel::editUserMessageAndRegenerate,
                                onDeleteMessage = viewModel::deleteMessage,
                                onAddAttachment = viewModel::addAttachment,
                                onRemoveAttachment = viewModel::removeAttachment,
                                onOpenApiKeys = { pushSubScreen(SubScreen.API_KEYS) },
                                onOpenYApps = { pushSubScreen(SubScreen.YAPPS) },
                                onOpenYNotes = { pushSubScreen(SubScreen.YNOTES) },
                                onOpenYMotion = { pushSubScreen(SubScreen.YMOTION) },
                                onOpenImageTab = { activeTab = WorkspaceTab.IMAGE },
                                onOpenStoriesTab = { activeTab = WorkspaceTab.STORIES },
                                onOpenConnectors = { pushSubScreen(SubScreen.CONNECTORS) },
                                onOpenAssignProject = {
                                    if (activeConversationId != null) {
                                        assignProjectTargetId = activeConversationId
                                    } else {
                                        pushSubScreen(SubScreen.PROJECTS)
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
                                onOpenApiKeys = { pushSubScreen(SubScreen.API_KEYS) },
                                onSwitchToAgent = { activeTab = WorkspaceTab.AGENT },
                                onOpenDrawer = { scope.launch { drawerState.open() } },
                            )
                        }
                    }
                }

                // Clean 3-tab bottom navigation bar — collapses cleanly while soft keyboard is open on Agent
                // so ChatScreen's imePadding() sits 100% flush directly above the keyboard with zero black void!
                if (!(activeTab == WorkspaceTab.AGENT && isImeVisible)) {
                    HorizontalDivider(thickness = 0.5.dp, color = ObsidianBorder)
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
                            BottomTabItem(uiStrings.tabImages, YFIcons.ImageIcon, activeTab == WorkspaceTab.IMAGE, { activeTab = WorkspaceTab.IMAGE }, Modifier.weight(1f))
                            BottomTabItem(uiStrings.tabAgent, YFIcons.MessageSquare, activeTab == WorkspaceTab.AGENT, { activeTab = WorkspaceTab.AGENT }, Modifier.weight(1f))
                            BottomTabItem(uiStrings.tabStories, YFIcons.BookOpen, activeTab == WorkspaceTab.STORIES, { activeTab = WorkspaceTab.STORIES }, Modifier.weight(1f))
                        }
                    }
                }
            }
        }

        // Mandatory delete confirmation dialogs for individual & batch conversation deletion
        pendingDeleteConversation?.let { target ->
            app.yfactory.nativeapp.ui.components.YFactoryConfirmDeleteDialog(
                title = "Supprimer cette conversation ?",
                message = "La conversation « ${target.title.ifBlank { "Sans titre" }} » et tous ses messages seront définitivement supprimés.",
                onConfirm = {
                    pendingDeleteConversation = null
                    viewModel.deleteConversation(target.id)
                },
                onDismiss = { pendingDeleteConversation = null },
            )
        }

        if (pendingDeleteBatchIds.isNotEmpty()) {
            val count = pendingDeleteBatchIds.size
            app.yfactory.nativeapp.ui.components.YFactoryConfirmDeleteDialog(
                title = "Supprimer $count conversation${if (count > 1) "s" else ""} ?",
                message = "Les conversations sélectionnées et tous leurs messages seront définitivement supprimés.",
                onConfirm = {
                    val toDelete = pendingDeleteBatchIds
                    pendingDeleteBatchIds = emptySet()
                    viewModel.deleteConversations(toDelete)
                },
                onDismiss = { pendingDeleteBatchIds = emptySet() },
            )
        }

        // Full-Screen 100% Opaque Foreground Sub-Screen Layer with clean Predictive Back & zero bleed-through!
        AnimatedContent(
            targetState = currentSubScreen,
            transitionSpec = {
                if (targetState != null && initialState == null) {
                    slideInHorizontally(tween(240)) { it } togetherWith fadeOut(tween(1))
                } else if (targetState == null && initialState != null) {
                    fadeIn(tween(1)) togetherWith slideOutHorizontally(tween(220)) { it }
                } else {
                    slideInHorizontally(tween(220)) { it / 3 } togetherWith slideOutHorizontally(tween(200)) { -it / 4 }
                }
            },
            label = "opaque_subscreen_host",
        ) { screen ->
            if (screen != null) {
                PredictiveBackContainer(
                    enabled = true,
                    screenKey = screen,
                    surfaceColor = ObsidianBg,
                    onBack = { popSubScreen() },
                ) {
                    Box(
                        modifier = Modifier
                            .fillMaxSize()
                            .background(ObsidianBg)
                            .statusBarsPadding()
                            .navigationBarsPadding(),
                    ) {
                        when (screen) {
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
                                    clearSubScreens()
                                },
                                onTestConnection = viewModel::testProviderConnection,
                                onLoadLiveModels = viewModel::loadLiveModels,
                                onBack = { popSubScreen() },
                            )

                            SubScreen.SETTINGS -> SettingsScreen(
                                settings = settings,
                                vaultManager = viewModel.vaultManager,
                                database = yFactoryApp.database,
                                preferencesManager = yFactoryApp.preferencesManager,
                                activeSkillCount = skills.count { it.isActive },
                                onSaveSystemPrompt = viewModel::saveSystemPrompt,
                                onOpenSkills = { pushSubScreen(SubScreen.SKILLS) },
                                onOpenApiKeys = { pushSubScreen(SubScreen.API_KEYS) },
                                onOpenMemory = { pushSubScreen(SubScreen.MEMORY) },
                                onOpenProfile = { pushSubScreen(SubScreen.ACCOUNT) },
                                onOpenAbout = { pushSubScreen(SubScreen.ABOUT) },
                                onBack = { popSubScreen() },
                            )

                            SubScreen.ACCOUNT -> AccountScreen(
                                settings = settings,
                                preferencesManager = yFactoryApp.preferencesManager,
                                vaultManager = viewModel.vaultManager,
                                googleAuthClient = yFactoryApp.googleAuthClient,
                                onBack = { popSubScreen() },
                            )

                            SubScreen.ABOUT -> AboutScreen(onBack = { popSubScreen() })

                            SubScreen.YNOTES -> YNotesScreen(
                                settings = settings,
                                studioRepository = yFactoryApp.studioRepository,
                                batch4Repository = yFactoryApp.batch4Repository,
                                providerRouter = yFactoryApp.providerRouter,
                                onBack = { popSubScreen() },
                            )

                            SubScreen.YAPPS -> YAppsScreen(
                                settings = settings,
                                studioRepository = yFactoryApp.studioRepository,
                                providerRouter = yFactoryApp.providerRouter,
                                onBack = { popSubScreen() },
                            )

                            SubScreen.YMOTION -> YMotionScreen(
                                settings = settings,
                                batch4Repository = yFactoryApp.batch4Repository,
                                vaultManager = viewModel.vaultManager,
                                providerRouter = yFactoryApp.providerRouter,
                                freeMediaClient = yFactoryApp.freeMediaClient,
                                onOpenConnectors = { pushSubScreen(SubScreen.CONNECTORS) },
                                onBack = { popSubScreen() },
                                stories = stories,
                            )

                            SubScreen.PROJECTS -> ProjectsScreen(
                                batch4Repository = yFactoryApp.batch4Repository,
                                chatRepository = yFactoryApp.repository,
                                conversations = conversations,
                                onStartChatInProject = { projectId ->
                                    viewModel.startNewChat(projectId = projectId)
                                    activeTab = WorkspaceTab.AGENT
                                    clearSubScreens()
                                },
                                onOpenConversation = { convId ->
                                    viewModel.selectConversation(convId)
                                    activeTab = WorkspaceTab.AGENT
                                    clearSubScreens()
                                },
                                onBack = { popSubScreen() },
                            )

                            SubScreen.CONNECTORS -> ConnectorsScreen(
                                batch4Repository = yFactoryApp.batch4Repository,
                                mcpClient = yFactoryApp.mcpClient,
                                onBack = { popSubScreen() },
                            )

                            SubScreen.SKILLS -> SkillsHubScreen(
                                batch4Repository = yFactoryApp.batch4Repository,
                                onBack = { popSubScreen() },
                            )

                            SubScreen.MEMORY -> LocalMemoryScreen(
                                settings = settings,
                                batch4Repository = yFactoryApp.batch4Repository,
                                onToggleAutoMemory = viewModel::setAutoMemoryEnabled,
                                onBack = { popSubScreen() },
                            )
                        }
                    }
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
            onOpenApiKeys = { pushSubScreen(SubScreen.API_KEYS) },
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
                pushSubScreen(SubScreen.PROJECTS)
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
private fun ClaudeMenuItem(
    label: String,
    icon: ImageVector,
    isDanger: Boolean = false,
    onClick: () -> Unit,
) {
    val tint = if (isDanger) StatusRed else TextPrimary
    val iconTint = if (isDanger) StatusRed else TextSecondary
    DropdownMenuItem(
        text = {
            Text(
                text = label,
                style = MaterialTheme.typography.bodyMedium.copy(
                    fontWeight = FontWeight.Normal,
                    fontSize = 15.sp,
                ),
                color = tint,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
        },
        leadingIcon = {
            Icon(
                imageVector = icon,
                contentDescription = null,
                tint = iconTint,
                modifier = Modifier.size(18.dp),
            )
        },
        contentPadding = PaddingValues(horizontal = 18.dp, vertical = 12.dp),
        onClick = onClick,
    )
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
            .pressScale(0.95f)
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
    profilePhotoUrl: String,
    onClose: () -> Unit,
    onNewChat: () -> Unit,
    onOpenConversations: () -> Unit,
    onOpenProjects: () -> Unit,
    onSelectConversation: (String) -> Unit,
    onTogglePin: (ConversationEntity) -> Unit,
    onPinBatch: (Set<String>, Boolean) -> Unit,
    onDeleteBatch: (Set<String>) -> Unit,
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
    onOpenAccount: () -> Unit,
    authBadge: String = "Profil local",
) {
    val uiStrings = LocalUiStrings.current
    var searchQuery by remember { mutableStateOf("") }
    var selectedIds by remember { mutableStateOf<Set<String>>(emptySet()) }
    var selectionOverflowOpen by remember { mutableStateOf(false) }
    val inSelectionMode = selectedIds.isNotEmpty()

    val filtered = remember(conversations, searchQuery) {
        val q = searchQuery.trim().lowercase()
        if (q.isEmpty()) conversations else conversations.filter { it.title.lowercase().contains(q) }
    }
    val pinned = remember(filtered) { filtered.filter { it.isPinned } }
    val recents = remember(filtered) { filtered.filterNot { it.isPinned } }

    fun toggleSelect(id: String) {
        selectedIds = if (id in selectedIds) selectedIds - id else selectedIds + id
    }

    ModalDrawerSheet(
        drawerContainerColor = ObsidianSurface,
        drawerContentColor = TextPrimary,
        drawerShape = RoundedCornerShape(topEnd = 28.dp, bottomEnd = 28.dp),
        modifier = Modifier.width(312.dp),
    ) {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .statusBarsPadding()
                .navigationBarsPadding(),
        ) {
            AnimatedVisibility(
                visible = inSelectionMode,
                enter = expandVertically() + fadeIn(),
                exit = shrinkVertically() + fadeOut(),
            ) {
                val selectedConvs = remember(selectedIds, conversations) {
                    conversations.filter { it.id in selectedIds }
                }
                val allPinned = selectedConvs.isNotEmpty() && selectedConvs.all { it.isPinned }
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .background(GoldBadgeBg)
                        .border(0.5.dp, GoldPrimary.copy(alpha = 0.35f))
                        .padding(horizontal = 6.dp, vertical = 8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    IconButton(onClick = { selectedIds = emptySet() }, modifier = Modifier.size(34.dp)) {
                        Icon(YFIcons.Close, uiStrings.cancel, tint = TextPrimary, modifier = Modifier.size(17.dp))
                    }
                    Text(
                        text = "${selectedIds.size}",
                        style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.Bold),
                        color = GoldPrimary,
                        modifier = Modifier.weight(1f).padding(start = 4.dp),
                    )
                    IconButton(
                        onClick = {
                            onPinBatch(selectedIds, !allPinned)
                            selectedIds = emptySet()
                        },
                        modifier = Modifier.size(34.dp),
                    ) {
                        Icon(YFIcons.Pin, uiStrings.pin, tint = TextPrimary, modifier = Modifier.size(17.dp))
                    }
                    if (selectedIds.size == 1) {
                        val single = selectedConvs.firstOrNull()
                        if (single != null) {
                            IconButton(
                                onClick = {
                                    onRequestRename(single)
                                    selectedIds = emptySet()
                                },
                                modifier = Modifier.size(34.dp),
                            ) {
                                Icon(YFIcons.Pencil, uiStrings.rename, tint = TextPrimary, modifier = Modifier.size(17.dp))
                            }
                        }
                    }
                    IconButton(
                        onClick = {
                            onDeleteBatch(selectedIds)
                            selectedIds = emptySet()
                        },
                        modifier = Modifier.size(34.dp),
                    ) {
                        Icon(YFIcons.Trash2, uiStrings.delete, tint = StatusRed, modifier = Modifier.size(17.dp))
                    }
                    Box {
                        IconButton(onClick = { selectionOverflowOpen = true }, modifier = Modifier.size(34.dp)) {
                            Icon(YFIcons.MoreVertical, "Plus", tint = TextPrimary, modifier = Modifier.size(17.dp))
                        }
                        DropdownMenu(
                            expanded = selectionOverflowOpen,
                            onDismissRequest = { selectionOverflowOpen = false },
                            shape = YFShapes.Menu,
                            containerColor = MenuSurface,
                            modifier = Modifier.border(0.5.dp, ObsidianBorder, YFShapes.Menu),
                        ) {
                            ClaudeMenuItem(uiStrings.selectAll, YFIcons.ListChecks) {
                                selectionOverflowOpen = false
                                selectedIds = filtered.map { it.id }.toSet()
                            }
                            ClaudeMenuItem(uiStrings.deselectAll, YFIcons.Close) {
                                selectionOverflowOpen = false
                                selectedIds = emptySet()
                            }
                        }
                    }
                }
            }

            if (!inSelectionMode) {
                Row(
                    modifier = Modifier.fillMaxWidth().padding(start = 16.dp, end = 8.dp, top = 12.dp, bottom = 8.dp),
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
                        Icon(YFIcons.Close, uiStrings.cancel, tint = TextSecondary, modifier = Modifier.size(18.dp))
                    }
                }
            }

            Box(modifier = Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 4.dp)) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(44.dp)
                        .pressScale(0.97f)
                        .clip(YFShapes.Control)
                        .background(GoldPrimary)
                        .clickable { onNewChat() },
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.Center,
                ) {
                    Icon(YFIcons.Plus, null, tint = OnGold, modifier = Modifier.size(17.dp))
                    Spacer(modifier = Modifier.width(6.dp))
                    Text(
                        text = uiStrings.newConversationCta,
                        style = MaterialTheme.typography.labelLarge.copy(fontWeight = FontWeight.SemiBold),
                        color = OnGold,
                        maxLines = 1,
                    )
                }
            }

            Spacer(modifier = Modifier.height(6.dp))

            Column(
                modifier = Modifier.fillMaxWidth().padding(horizontal = 10.dp),
                verticalArrangement = Arrangement.spacedBy(2.dp),
            ) {
                DrawerNavRow(
                    label = uiStrings.conversations,
                    icon = YFIcons.MessageSquare,
                    isActive = activeTab == WorkspaceTab.AGENT,
                    onClick = onOpenConversations,
                )
                DrawerNavRow(
                    label = uiStrings.projects,
                    icon = YFIcons.Folder,
                    badge = "$projectsCount",
                    onClick = onOpenProjects,
                )
                DrawerNavRow(
                    label = "YApps",
                    icon = YFIcons.LayoutGrid,
                    badge = "$yappsCount",
                    onClick = onOpenYApps,
                )
                DrawerNavRow(
                    label = "YNotes",
                    icon = YFIcons.Mic,
                    badge = "$ynotesCount",
                    onClick = onOpenYNotes,
                )
                DrawerNavRow(
                    label = "YMotion",
                    icon = YFIcons.Clapperboard,
                    badge = "$ymotionCount",
                    onClick = onOpenYMotion,
                )
                DrawerNavRow(
                    label = uiStrings.connectors,
                    icon = YFIcons.Puzzle,
                    badge = "$connectorsCount",
                    onClick = onOpenConnectors,
                )
                DrawerNavRow(
                    label = uiStrings.localMemory,
                    icon = YFIcons.Brain,
                    badge = "$memoryCount",
                    onClick = onOpenMemory,
                )
            }

            Spacer(modifier = Modifier.height(8.dp))

            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 14.dp)
                    .height(40.dp)
                    .clip(YFShapes.Control)
                    .background(InputSurface)
                    .border(0.5.dp, ObsidianBorder, YFShapes.Control)
                    .padding(horizontal = 12.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(7.dp),
            ) {
                Icon(YFIcons.Search, null, tint = TextTertiary, modifier = Modifier.size(15.dp))
                Box(modifier = Modifier.weight(1f)) {
                    if (searchQuery.isEmpty()) Text(uiStrings.searchPlaceholder, style = MaterialTheme.typography.bodySmall, color = TextTertiary)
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
                    Icon(YFIcons.Close, uiStrings.cancel, tint = TextTertiary, modifier = Modifier.size(14.dp).clickable { searchQuery = "" })
                }
            }

            Spacer(modifier = Modifier.height(8.dp))
            HorizontalDivider(thickness = 0.5.dp, color = ObsidianBorder)

            LazyColumn(
                modifier = Modifier.weight(1f).fillMaxWidth(),
                contentPadding = PaddingValues(horizontal = 10.dp, vertical = 8.dp),
                verticalArrangement = Arrangement.spacedBy(2.dp),
            ) {
                if (pinned.isNotEmpty()) {
                    item(key = "hdr_pin") { DrawerSectionHeader(uiStrings.pinned) }
                    items(pinned, key = { "pin_${it.id}" }) { conv ->
                        DrawerConversationRow(
                            conversation = conv,
                            isActive = conv.id == activeConversationId,
                            inSelectionMode = inSelectionMode,
                            isSelected = conv.id in selectedIds,
                            onSelect = { if (inSelectionMode) toggleSelect(conv.id) else onSelectConversation(conv.id) },
                            onLongPress = { toggleSelect(conv.id) },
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
                    item(key = "hdr_rec") { DrawerSectionHeader(uiStrings.recents) }
                    items(recents, key = { "rec_${it.id}" }) { conv ->
                        DrawerConversationRow(
                            conversation = conv,
                            isActive = conv.id == activeConversationId,
                            inSelectionMode = inSelectionMode,
                            isSelected = conv.id in selectedIds,
                            onSelect = { if (inSelectionMode) toggleSelect(conv.id) else onSelectConversation(conv.id) },
                            onLongPress = { toggleSelect(conv.id) },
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

            HorizontalDivider(thickness = 0.5.dp, color = ObsidianBorder)
            Row(
                modifier = Modifier.fillMaxWidth().padding(horizontal = 8.dp, vertical = 6.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                DrawerFooterButton(YFIcons.Settings, uiStrings.settings, onOpenSettings, Modifier.weight(1f))
                DrawerFooterButton(YFIcons.Key, uiStrings.providerCenter, onOpenApiKeys, Modifier.weight(1f))
                DrawerFooterButton(YFIcons.Sparkles, uiStrings.skills, onOpenSkills, Modifier.weight(1f))
            }
            HorizontalDivider(thickness = 0.5.dp, color = ObsidianBorder)
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .pressScale(0.98f)
                    .clickable { onOpenAccount() }
                    .padding(horizontal = 14.dp, vertical = 11.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                UserAccountAvatar(photoUrl = profilePhotoUrl, size = 34.dp)
                Column(modifier = Modifier.weight(1f)) {
                    Text(userDisplayName, style = MaterialTheme.typography.labelLarge, color = TextPrimary, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    Text(authBadge, style = MaterialTheme.typography.labelSmall, color = TextSecondary, maxLines = 1, overflow = TextOverflow.Ellipsis)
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
            .height(44.dp)
            .pressScale(0.98f)
            .clip(YFShapes.Control)
            .background(if (isActive) GoldContainer else Color.Transparent)
            .clickable { onClick() }
            .padding(horizontal = 12.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Icon(
            imageVector = icon,
            contentDescription = null,
            tint = if (isActive) GoldPrimary else TextSecondary,
            modifier = Modifier.size(18.dp),
        )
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
                    .clip(YFShapes.Pill)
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
        modifier = Modifier.padding(horizontal = 12.dp, vertical = 5.dp),
    )
}

@OptIn(ExperimentalFoundationApi::class)
@Composable
private fun DrawerConversationRow(
    conversation: ConversationEntity,
    isActive: Boolean,
    inSelectionMode: Boolean,
    isSelected: Boolean,
    onSelect: () -> Unit,
    onLongPress: () -> Unit,
    onTogglePin: () -> Unit,
    onRename: () -> Unit,
    onAssignProject: () -> Unit,
    onExport: (String) -> Unit,
    onDelete: () -> Unit,
) {
    val uiStrings = LocalUiStrings.current
    var menuOpen by remember { mutableStateOf(false) }

    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(12.dp))
            .background(
                when {
                    isSelected -> GoldContainer
                    isActive -> GoldContainer.copy(alpha = 0.7f)
                    else -> Color.Transparent
                },
            )
            .combinedClickable(
                onClick = onSelect,
                onLongClick = onLongPress,
            )
            .padding(start = 12.dp, end = 4.dp, top = 7.dp, bottom = 7.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        AnimatedVisibility(visible = inSelectionMode) {
            Box(
                modifier = Modifier
                    .padding(end = 8.dp)
                    .size(20.dp)
                    .clip(RoundedCornerShape(6.dp))
                    .background(if (isSelected) GoldPrimary else ObsidianCard)
                    .border(1.dp, if (isSelected) GoldPrimary else ObsidianBorder, RoundedCornerShape(6.dp)),
                contentAlignment = Alignment.Center,
            ) {
                if (isSelected) {
                    Icon(YFIcons.Check, null, tint = OnGold, modifier = Modifier.size(13.dp))
                }
            }
        }
        if (conversation.isPinned) {
            Icon(YFIcons.Pin, null, tint = GoldPrimary, modifier = Modifier.size(12.dp))
            Spacer(modifier = Modifier.width(6.dp))
        }
        Text(
            text = conversation.title,
            style = MaterialTheme.typography.bodySmall.copy(fontWeight = if (isActive || isSelected) FontWeight.SemiBold else FontWeight.Normal),
            color = if (isActive || isSelected) GoldPrimary else TextPrimary,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
            modifier = Modifier.weight(1f),
        )
        if (!inSelectionMode) {
            Box {
                IconButton(onClick = { menuOpen = true }, modifier = Modifier.size(28.dp)) {
                    Icon(YFIcons.MoreVertical, "Actions", tint = TextTertiary, modifier = Modifier.size(15.dp))
                }
                DropdownMenu(
                    expanded = menuOpen,
                    onDismissRequest = { menuOpen = false },
                    shape = YFShapes.Menu,
                    containerColor = MenuSurface,
                    modifier = Modifier.border(0.5.dp, ObsidianBorder, YFShapes.Menu),
                ) {
                    ClaudeMenuItem(if (conversation.isPinned) uiStrings.unpin else uiStrings.pin, YFIcons.Pin) {
                        menuOpen = false; onTogglePin()
                    }
                    ClaudeMenuItem(uiStrings.rename, YFIcons.Pencil) {
                        menuOpen = false; onRename()
                    }
                    ClaudeMenuItem(uiStrings.addToProject, YFIcons.FolderPlus) {
                        menuOpen = false; onAssignProject()
                    }
                    HorizontalDivider(thickness = 0.5.dp, color = ObsidianBorder, modifier = Modifier.padding(vertical = 3.dp))
                    ClaudeMenuItem(uiStrings.exportPdf, YFIcons.FileText) {
                        menuOpen = false; onExport("pdf")
                    }
                    ClaudeMenuItem(uiStrings.exportMarkdown, YFIcons.Code2) {
                        menuOpen = false; onExport("md")
                    }
                    ClaudeMenuItem(uiStrings.exportDocx, YFIcons.FileCode2) {
                        menuOpen = false; onExport("docx")
                    }
                    HorizontalDivider(thickness = 0.5.dp, color = ObsidianBorder, modifier = Modifier.padding(vertical = 3.dp))
                    ClaudeMenuItem(uiStrings.delete, YFIcons.Trash2, isDanger = true) {
                        menuOpen = false; onDelete()
                    }
                }
            }
        }
    }
}

@Composable
private fun DrawerFooterButton(
    icon: ImageVector,
    label: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    Column(
        modifier = modifier
            .pressScale(0.95f)
            .clip(RoundedCornerShape(12.dp))
            .clickable { onClick() }
            .padding(vertical = 7.dp, horizontal = 2.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        Icon(
            imageVector = icon,
            contentDescription = label,
            tint = TextSecondary,
            modifier = Modifier.size(18.dp),
        )
        Text(
            text = label,
            style = MaterialTheme.typography.labelSmall.copy(fontSize = 10.5.sp),
            color = TextPrimary,
            maxLines = 1,
            textAlign = TextAlign.Center,
            softWrap = false,
            overflow = TextOverflow.Ellipsis,
        )
    }
}

@Composable
private fun RenameConversationDialog(
    initialTitle: String,
    onConfirm: (String) -> Unit,
    onDismiss: () -> Unit,
) {
    val uiStrings = LocalUiStrings.current
    var titleDraft by remember(initialTitle) { mutableStateOf(initialTitle) }
    AlertDialog(
        onDismissRequest = onDismiss,
        shape = YFShapes.Dialog,
        containerColor = ObsidianCard,
        titleContentColor = TextPrimary,
        textContentColor = TextSecondary,
        title = { Text(uiStrings.rename) },
        text = {
            OutlinedTextField(
                value = titleDraft,
                onValueChange = { titleDraft = it },
                singleLine = true,
                shape = YFShapes.Control,
                modifier = Modifier.fillMaxWidth(),
            )
        },
        confirmButton = {
            TextButton(onClick = { onConfirm(titleDraft) }, enabled = titleDraft.isNotBlank()) {
                Text(uiStrings.save, color = GoldPrimary)
            }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) { Text(uiStrings.cancel, color = TextSecondary) }
        },
    )
}
