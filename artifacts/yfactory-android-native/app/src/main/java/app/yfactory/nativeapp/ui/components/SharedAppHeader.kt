package app.yfactory.nativeapp.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import app.yfactory.nativeapp.data.local.AppLocalization
import app.yfactory.nativeapp.data.local.AppSettings
import app.yfactory.nativeapp.theme.GoldContainer
import app.yfactory.nativeapp.theme.GoldPrimary
import app.yfactory.nativeapp.theme.InputSurface
import app.yfactory.nativeapp.theme.LocalUiStrings
import app.yfactory.nativeapp.theme.MenuSurface
import app.yfactory.nativeapp.theme.ObsidianBg
import app.yfactory.nativeapp.theme.ObsidianBorder
import app.yfactory.nativeapp.theme.ObsidianCard
import app.yfactory.nativeapp.theme.ObsidianRaised
import app.yfactory.nativeapp.theme.StatusRed
import app.yfactory.nativeapp.theme.TextPrimary
import app.yfactory.nativeapp.theme.TextSecondary
import app.yfactory.nativeapp.theme.TextTertiary
import app.yfactory.nativeapp.theme.YFShapes

/** Exact thin 1.5dp Lucide `SquarePen` vector matching React's Agent top-bar New Chat icon. */
val LucideSquarePen: ImageVector get() = YFIcons.SquarePen

/**
 * Shared top bar mirrored 1:1 from React `App.tsx` `.topbar` for `Image` and `Mes histoires`:
 * Left: [Y icon + YFactory]
 * Right: 3 circular icon buttons — Language (Globe), Real User Avatar (Claude-curved dropdown), Settings Gear.
 */
@Composable
fun SharedAppHeader(
    settings: AppSettings,
    onSelectLanguage: (String) -> Unit,
    onOpenSettings: () -> Unit,
    onOpenSkills: () -> Unit,
    onOpenProfile: () -> Unit,
    onSignOutOrAccount: () -> Unit,
) {
    val strings = LocalUiStrings.current
    val isAr = settings.languageCode == "ar"
    val isEn = settings.languageCode == "en"

    var languageDialogOpen by remember { mutableStateOf(false) }
    var profileMenuOpen by remember { mutableStateOf(false) }

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .background(ObsidianBg)
            .statusBarsPadding(),
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .height(54.dp)
                .padding(horizontal = 14.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(9.dp),
                modifier = Modifier.weight(1f),
            ) {
                YFactoryLogoBadge(size = 28.dp)
                Text(
                    text = "YFactory",
                    style = MaterialTheme.typography.titleMedium.copy(
                        fontWeight = FontWeight.SemiBold,
                        letterSpacing = (-0.2).sp,
                    ),
                    color = TextPrimary,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }

            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                YFactoryTooltipBox(label = strings.languageTitle) {
                    Box(
                        modifier = Modifier
                            .size(36.dp)
                            .pressScale(0.95f)
                            .clip(CircleShape)
                            .background(ObsidianCard)
                            .border(0.5.dp, ObsidianBorder, CircleShape)
                            .clickable { languageDialogOpen = true },
                        contentAlignment = Alignment.Center,
                    ) {
                        Icon(
                            imageVector = YFIcons.Globe,
                            contentDescription = strings.languageTitle,
                            tint = TextPrimary,
                            modifier = Modifier.size(17.dp),
                        )
                    }
                }

                Box {
                    Box(
                        modifier = Modifier
                            .pressScale(0.95f)
                            .clip(CircleShape)
                            .clickable { profileMenuOpen = true },
                    ) {
                        UserAccountAvatar(
                            photoUrl = settings.profilePhotoUrl,
                            size = 36.dp,
                        )
                    }

                    DropdownMenu(
                        expanded = profileMenuOpen,
                        onDismissRequest = { profileMenuOpen = false },
                        shape = YFShapes.Menu,
                        containerColor = MenuSurface,
                        modifier = Modifier.border(0.5.dp, ObsidianBorder, YFShapes.Menu),
                    ) {
                        Column(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clickable {
                                    profileMenuOpen = false
                                    onOpenProfile()
                                }
                                .padding(horizontal = 16.dp, vertical = 12.dp),
                            verticalArrangement = Arrangement.spacedBy(2.dp),
                        ) {
                            Text(
                                text = settings.userDisplayName.ifBlank { strings.localProfile },
                                style = MaterialTheme.typography.labelLarge.copy(fontWeight = FontWeight.SemiBold),
                                color = TextPrimary,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                            Text(
                                text = settings.profileEmail.ifBlank { strings.localProfile },
                                style = MaterialTheme.typography.labelSmall,
                                color = TextSecondary,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                        }
                        HorizontalDivider(thickness = 0.5.dp, color = ObsidianBorder)
                        DropdownMenuItem(
                            text = { Text(strings.settings, style = MaterialTheme.typography.bodyMedium, color = TextPrimary) },
                            leadingIcon = { Icon(YFIcons.Settings, null, tint = TextSecondary, modifier = Modifier.size(18.dp)) },
                            onClick = {
                                profileMenuOpen = false
                                onOpenSettings()
                            },
                        )
                        DropdownMenuItem(
                            text = {
                                Text(
                                    text = if (isAr) "مركز المهارات (Skills)" else "Skills Center",
                                    style = MaterialTheme.typography.bodyMedium,
                                    color = TextPrimary,
                                )
                            },
                            leadingIcon = { Icon(YFIcons.Sparkles, null, tint = TextSecondary, modifier = Modifier.size(18.dp)) },
                            onClick = {
                                profileMenuOpen = false
                                onOpenSkills()
                            },
                        )
                        HorizontalDivider(thickness = 0.5.dp, color = ObsidianBorder)
                        DropdownMenuItem(
                            text = {
                                Text(
                                    text = if (isAr) "تسجيل الخروج" else if (isEn) "Sign out" else "Se déconnecter",
                                    style = MaterialTheme.typography.bodyMedium,
                                    color = StatusRed,
                                )
                            },
                            leadingIcon = { Icon(YFIcons.LogOut, null, tint = StatusRed, modifier = Modifier.size(18.dp)) },
                            onClick = {
                                profileMenuOpen = false
                                onSignOutOrAccount()
                            },
                        )
                    }
                }

                YFactoryTooltipBox(label = strings.settings) {
                    Box(
                        modifier = Modifier
                            .size(36.dp)
                            .pressScale(0.95f)
                            .clip(CircleShape)
                            .background(ObsidianCard)
                            .border(0.5.dp, ObsidianBorder, CircleShape)
                            .clickable { onOpenSettings() },
                        contentAlignment = Alignment.Center,
                    ) {
                        Icon(
                            imageVector = YFIcons.Settings,
                            contentDescription = strings.settings,
                            tint = TextPrimary,
                            modifier = Modifier.size(17.dp),
                        )
                    }
                }
            }
        }
        HorizontalDivider(thickness = 0.5.dp, color = ObsidianBorder)
    }

    if (languageDialogOpen) {
        LanguagePickerDialogModal(
            currentCode = settings.languageCode,
            onDismiss = { languageDialogOpen = false },
            onSelect = { code ->
                languageDialogOpen = false
                onSelectLanguage(code)
            },
        )
    }
}

@Composable
private fun LanguagePickerDialogModal(
    currentCode: String,
    onDismiss: () -> Unit,
    onSelect: (String) -> Unit,
) {
    val strings = LocalUiStrings.current
    var query by remember { mutableStateOf("") }
    val filtered = remember(query) {
        val q = query.trim().lowercase()
        if (q.isEmpty()) AppLocalization.LANGUAGES
        else AppLocalization.LANGUAGES.filter {
            it.nativeName.lowercase().contains(q) ||
                it.englishName.lowercase().contains(q) ||
                it.code.lowercase().contains(q)
        }
    }

    Dialog(onDismissRequest = onDismiss) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .clip(YFShapes.Dialog)
                .background(ObsidianCard)
                .border(0.5.dp, ObsidianBorder, YFShapes.Dialog)
                .padding(18.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    text = strings.languageTitle,
                    style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.SemiBold),
                    color = TextPrimary,
                    modifier = Modifier.weight(1f),
                )
                Box(
                    modifier = Modifier
                        .size(32.dp)
                        .clip(CircleShape)
                        .background(ObsidianRaised)
                        .clickable { onDismiss() },
                    contentAlignment = Alignment.Center,
                ) {
                    Icon(YFIcons.Close, strings.cancel, tint = TextSecondary, modifier = Modifier.size(16.dp))
                }
            }

            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(42.dp)
                    .clip(YFShapes.Control)
                    .background(InputSurface)
                    .border(0.5.dp, ObsidianBorder, YFShapes.Control)
                    .padding(horizontal = 12.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Icon(YFIcons.Search, null, tint = TextTertiary, modifier = Modifier.size(16.dp))
                Box(modifier = Modifier.weight(1f)) {
                    if (query.isEmpty()) {
                        Text(strings.searchPlaceholder, style = MaterialTheme.typography.bodySmall, color = TextTertiary)
                    }
                    BasicTextField(
                        value = query,
                        onValueChange = { query = it },
                        singleLine = true,
                        textStyle = MaterialTheme.typography.bodySmall.copy(color = TextPrimary),
                        cursorBrush = SolidColor(GoldPrimary),
                        modifier = Modifier.fillMaxWidth(),
                    )
                }
            }

            LazyColumn(
                modifier = Modifier
                    .fillMaxWidth()
                    .heightIn(max = 340.dp),
                verticalArrangement = Arrangement.spacedBy(4.dp),
            ) {
                items(filtered, key = { it.code }) { lang ->
                    val active = lang.code.equals(currentCode, ignoreCase = true)
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(14.dp))
                            .background(if (active) GoldContainer else Color.Transparent)
                            .border(
                                0.5.dp,
                                if (active) GoldPrimary.copy(alpha = 0.45f) else Color.Transparent,
                                RoundedCornerShape(14.dp),
                            )
                            .clickable { onSelect(lang.code) }
                            .padding(horizontal = 12.dp, vertical = 11.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text(
                                text = lang.nativeName,
                                style = MaterialTheme.typography.bodyMedium.copy(
                                    fontWeight = if (active) FontWeight.SemiBold else FontWeight.Medium,
                                ),
                                color = if (active) GoldPrimary else TextPrimary,
                            )
                            Text(
                                text = lang.englishName,
                                style = MaterialTheme.typography.labelSmall,
                                color = TextTertiary,
                            )
                        }
                        if (active) {
                            Icon(YFIcons.Check, null, tint = GoldPrimary, modifier = Modifier.size(17.dp))
                        }
                    }
                }
            }
        }
    }
}
