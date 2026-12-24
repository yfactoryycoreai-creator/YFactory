package app.yfactory.nativeapp.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.Logout
import androidx.compose.material.icons.rounded.AutoAwesome
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.Language
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material.icons.rounded.Settings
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
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.graphics.vector.path
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import app.yfactory.nativeapp.data.local.AppLocalization
import app.yfactory.nativeapp.data.local.AppSettings
import app.yfactory.nativeapp.theme.GoldContainer
import app.yfactory.nativeapp.theme.GoldPrimary
import app.yfactory.nativeapp.theme.LocalUiStrings
import app.yfactory.nativeapp.theme.ObsidianBg
import app.yfactory.nativeapp.theme.ObsidianBorder
import app.yfactory.nativeapp.theme.ObsidianCard
import app.yfactory.nativeapp.theme.ObsidianRaised
import app.yfactory.nativeapp.theme.ObsidianSurface
import app.yfactory.nativeapp.theme.StatusRed
import app.yfactory.nativeapp.theme.TextPrimary
import app.yfactory.nativeapp.theme.TextSecondary
import app.yfactory.nativeapp.theme.TextTertiary

/** Exact Lucide `SquarePen` vector matching React's Agent top-bar New Chat icon. */
val LucideSquarePen: ImageVector by lazy {
    ImageVector.Builder(
        name = "LucideSquarePen",
        defaultWidth = 24.dp,
        defaultHeight = 24.dp,
        viewportWidth = 24f,
        viewportHeight = 24f,
    ).apply {
        path(
            stroke = SolidColor(Color.White),
            strokeLineWidth = 2f,
            strokeLineCap = StrokeCap.Round,
            strokeLineJoin = StrokeJoin.Round,
        ) {
            moveTo(12f, 3f)
            horizontalLineTo(5f)
            arcTo(2f, 2f, 0f, false, false, 3f, 5f)
            verticalLineTo(19f)
            arcTo(2f, 2f, 0f, false, false, 5f, 21f)
            horizontalLineTo(19f)
            arcTo(2f, 2f, 0f, false, false, 21f, 19f)
            verticalLineTo(12f)
        }
        path(
            stroke = SolidColor(Color.White),
            strokeLineWidth = 2f,
            strokeLineCap = StrokeCap.Round,
            strokeLineJoin = StrokeJoin.Round,
        ) {
            moveTo(18.375f, 2.625f)
            arcTo(2.121f, 2.121f, 0f, false, true, 21.375f, 5.625f)
            lineTo(12.362f, 14.638f)
            lineTo(8.5f, 15.5f)
            lineTo(9.362f, 11.638f)
            close()
        }
    }.build()
}

/**
 * Shared top bar mirrored 1:1 from React `App.tsx` `.topbar` for `Image` and `Mes histoires`:
 * Left: [Y icon + YFactory]
 * Right: 3 circular icon buttons — Language (Globe), User Profile Avatar (compact dropdown menu), Settings Gear.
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

    val initials = remember(settings.userDisplayName) {
        settings.userDisplayName
            .split(" ")
            .mapNotNull { it.firstOrNull()?.uppercaseChar() }
            .take(2)
            .joinToString("")
            .ifEmpty { "YF" }
    }
    val avatarColor = remember(settings.profileAvatarColorHex) {
        runCatching { Color(android.graphics.Color.parseColor(settings.profileAvatarColorHex)) }
            .getOrDefault(GoldPrimary)
    }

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
            // Left: Y icon + YFactory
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

            // Right: 3 circular icon buttons matching React's header
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                // 1. Language Globe circle
                Box(
                    modifier = Modifier
                        .size(36.dp)
                        .clip(CircleShape)
                        .background(ObsidianCard)
                        .border(1.dp, ObsidianBorder, CircleShape)
                        .clickable { languageDialogOpen = true },
                    contentAlignment = Alignment.Center,
                ) {
                    Icon(
                        imageVector = Icons.Rounded.Language,
                        contentDescription = strings.languageTitle,
                        tint = TextPrimary,
                        modifier = Modifier.size(18.dp),
                    )
                }

                // 2. Profile Avatar circle + compact dropdown menu
                Box {
                    Box(
                        modifier = Modifier
                            .size(36.dp)
                            .clip(CircleShape)
                            .background(ObsidianRaised)
                            .border(1.dp, ObsidianBorder, CircleShape)
                            .clickable { profileMenuOpen = true },
                        contentAlignment = Alignment.Center,
                    ) {
                        Text(
                            text = initials,
                            style = MaterialTheme.typography.labelMedium.copy(
                                fontWeight = FontWeight.SemiBold,
                                fontSize = 12.sp,
                            ),
                            color = avatarColor,
                            maxLines = 1,
                        )
                    }

                    DropdownMenu(
                        expanded = profileMenuOpen,
                        onDismissRequest = { profileMenuOpen = false },
                        containerColor = ObsidianCard,
                        modifier = Modifier
                            .border(1.dp, ObsidianBorder, RoundedCornerShape(14.dp)),
                    ) {
                        // User summary header (tappable to open Profile)
                        Column(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clickable {
                                    profileMenuOpen = false
                                    onOpenProfile()
                                }
                                .padding(horizontal = 14.dp, vertical = 10.dp),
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
                            text = {
                                Text(
                                    text = strings.settings,
                                    style = MaterialTheme.typography.bodyMedium,
                                    color = TextPrimary,
                                )
                            },
                            leadingIcon = {
                                Icon(
                                    imageVector = Icons.Rounded.Settings,
                                    contentDescription = null,
                                    tint = TextSecondary,
                                    modifier = Modifier.size(18.dp),
                                )
                            },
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
                            leadingIcon = {
                                Icon(
                                    imageVector = Icons.Rounded.AutoAwesome,
                                    contentDescription = null,
                                    tint = TextSecondary,
                                    modifier = Modifier.size(18.dp),
                                )
                            },
                            onClick = {
                                profileMenuOpen = false
                                onOpenSkills()
                            },
                        )
                        DropdownMenuItem(
                            text = {
                                Text(
                                    text = if (settings.authMode == "google") {
                                        if (isAr) "تسجيل الخروج" else if (isEn) "Sign out" else "Se déconnecter"
                                    } else {
                                        if (isAr) "الحساب / تسجيل الدخول" else if (isEn) "Sign out / Account" else "Se déconnecter"
                                    },
                                    style = MaterialTheme.typography.bodyMedium,
                                    color = if (settings.authMode == "google") StatusRed else TextSecondary,
                                )
                            },
                            leadingIcon = {
                                Icon(
                                    imageVector = Icons.AutoMirrored.Rounded.Logout,
                                    contentDescription = null,
                                    tint = if (settings.authMode == "google") StatusRed else TextSecondary,
                                    modifier = Modifier.size(18.dp),
                                )
                            },
                            onClick = {
                                profileMenuOpen = false
                                onSignOutOrAccount()
                            },
                        )
                    }
                }

                // 3. Settings Gear circle
                Box(
                    modifier = Modifier
                        .size(36.dp)
                        .clip(CircleShape)
                        .background(ObsidianCard)
                        .border(1.dp, ObsidianBorder, CircleShape)
                        .clickable { onOpenSettings() },
                    contentAlignment = Alignment.Center,
                ) {
                    Icon(
                        imageVector = Icons.Rounded.Settings,
                        contentDescription = strings.settings,
                        tint = TextPrimary,
                        modifier = Modifier.size(18.dp),
                    )
                }
            }
        }
        HorizontalDivider(thickness = 1.dp, color = ObsidianBorder)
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
                .clip(RoundedCornerShape(18.dp))
                .background(ObsidianCard)
                .border(1.dp, ObsidianBorder, RoundedCornerShape(18.dp))
                .padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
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
                    Icon(Icons.Rounded.Close, strings.cancel, tint = TextSecondary, modifier = Modifier.size(16.dp))
                }
            }

            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(40.dp)
                    .clip(RoundedCornerShape(10.dp))
                    .background(ObsidianSurface)
                    .border(1.dp, ObsidianBorder, RoundedCornerShape(10.dp))
                    .padding(horizontal = 10.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Icon(Icons.Rounded.Search, null, tint = TextTertiary, modifier = Modifier.size(16.dp))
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
                            .clip(RoundedCornerShape(10.dp))
                            .background(if (active) GoldContainer else Color.Transparent)
                            .border(
                                1.dp,
                                if (active) GoldPrimary.copy(alpha = 0.45f) else Color.Transparent,
                                RoundedCornerShape(10.dp),
                            )
                            .clickable { onSelect(lang.code) }
                            .padding(horizontal = 12.dp, vertical = 10.dp),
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
                            Icon(Icons.Rounded.Check, null, tint = GoldPrimary, modifier = Modifier.size(18.dp))
                        }
                    }
                }
            }
        }
    }
}
