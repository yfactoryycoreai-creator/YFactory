package app.yfactory.nativeapp.theme

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Shapes
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.sp
import app.yfactory.nativeapp.data.local.AppLocalization

private val YFactoryDarkColorScheme = darkColorScheme(
    primary = ObsidianGoldPalette.goldPrimary,
    onPrimary = ObsidianGoldPalette.onGold,
    primaryContainer = ObsidianGoldPalette.goldContainer,
    onPrimaryContainer = ObsidianGoldPalette.goldWarm,
    secondary = ObsidianGoldPalette.goldDeep,
    onSecondary = ObsidianGoldPalette.onGold,
    secondaryContainer = ObsidianGoldPalette.raised,
    onSecondaryContainer = ObsidianGoldPalette.textPrimary,
    tertiary = ObsidianGoldPalette.goldWarm,
    onTertiary = ObsidianGoldPalette.onGold,
    background = ObsidianGoldPalette.bg,
    onBackground = ObsidianGoldPalette.textPrimary,
    surface = ObsidianGoldPalette.surface,
    onSurface = ObsidianGoldPalette.textPrimary,
    surfaceVariant = ObsidianGoldPalette.card,
    onSurfaceVariant = ObsidianGoldPalette.textSecondary,
    surfaceContainerLowest = ObsidianGoldPalette.bg,
    surfaceContainerLow = ObsidianGoldPalette.surface,
    surfaceContainer = ObsidianGoldPalette.card,
    surfaceContainerHigh = ObsidianGoldPalette.raised,
    surfaceContainerHighest = ObsidianGoldPalette.menuSurface,
    outline = ObsidianGoldPalette.borderStrong,
    outlineVariant = ObsidianGoldPalette.border,
    error = ObsidianGoldPalette.statusRed,
    onError = ObsidianGoldPalette.bg,
)

private val YFactoryAmoledColorScheme = darkColorScheme(
    primary = AmoledPurePalette.goldPrimary,
    onPrimary = AmoledPurePalette.onGold,
    primaryContainer = AmoledPurePalette.goldContainer,
    onPrimaryContainer = AmoledPurePalette.goldWarm,
    secondary = AmoledPurePalette.goldDeep,
    onSecondary = AmoledPurePalette.onGold,
    secondaryContainer = AmoledPurePalette.raised,
    onSecondaryContainer = AmoledPurePalette.textPrimary,
    tertiary = AmoledPurePalette.goldWarm,
    onTertiary = AmoledPurePalette.onGold,
    background = AmoledPurePalette.bg,
    onBackground = AmoledPurePalette.textPrimary,
    surface = AmoledPurePalette.surface,
    onSurface = AmoledPurePalette.textPrimary,
    surfaceVariant = AmoledPurePalette.card,
    onSurfaceVariant = AmoledPurePalette.textSecondary,
    surfaceContainerLowest = AmoledPurePalette.bg,
    surfaceContainerLow = AmoledPurePalette.surface,
    surfaceContainer = AmoledPurePalette.card,
    surfaceContainerHigh = AmoledPurePalette.raised,
    surfaceContainerHighest = AmoledPurePalette.menuSurface,
    outline = AmoledPurePalette.borderStrong,
    outlineVariant = AmoledPurePalette.border,
    error = AmoledPurePalette.statusRed,
    onError = AmoledPurePalette.bg,
)

private val YFactoryLightColorScheme = lightColorScheme(
    primary = WarmIvoryLightPalette.goldPrimary,
    onPrimary = Color.White,
    primaryContainer = Color(0xFFF5E6C4),
    onPrimaryContainer = Color(0xFF4D3405),
    secondary = WarmIvoryLightPalette.goldDeep,
    onSecondary = Color.White,
    secondaryContainer = WarmIvoryLightPalette.raised,
    onSecondaryContainer = WarmIvoryLightPalette.textPrimary,
    tertiary = WarmIvoryLightPalette.goldWarm,
    onTertiary = Color.White,
    background = WarmIvoryLightPalette.bg,
    onBackground = WarmIvoryLightPalette.textPrimary,
    surface = WarmIvoryLightPalette.surface,
    onSurface = WarmIvoryLightPalette.textPrimary,
    surfaceVariant = WarmIvoryLightPalette.raised,
    onSurfaceVariant = WarmIvoryLightPalette.textSecondary,
    surfaceContainerLowest = Color.White,
    surfaceContainerLow = WarmIvoryLightPalette.surface,
    surfaceContainer = WarmIvoryLightPalette.card,
    surfaceContainerHigh = WarmIvoryLightPalette.raised,
    surfaceContainerHighest = WarmIvoryLightPalette.cardDark,
    outline = WarmIvoryLightPalette.borderStrong,
    outlineVariant = WarmIvoryLightPalette.border,
    error = WarmIvoryLightPalette.statusRed,
    onError = Color.White,
)

private val YFactoryShapes = Shapes(
    extraSmall = YFShapes.Control,
    small = YFShapes.Control,
    medium = YFShapes.CardCompact,
    large = YFShapes.Card,
    extraLarge = YFShapes.Dialog,
)

val LocalUiStrings = staticCompositionLocalOf { AppLocalization.strings("fr") }
val LocalChatTextSizeSp = staticCompositionLocalOf { 14.5f }

@Composable
fun YFactoryTheme(
    themeMode: String = "obsidian_gold",
    chatFontSizeSp: Float = 14.5f,
    languageCode: String = "fr",
    content: @Composable () -> Unit,
) {
    val palette = paletteForThemeMode(themeMode)
    val scheme = when (themeMode) {
        "amoled_black" -> YFactoryAmoledColorScheme
        "light" -> YFactoryLightColorScheme
        else -> YFactoryDarkColorScheme
    }
    val scale = (chatFontSizeSp / 14.5f).coerceIn(0.85f, 1.38f)
    val scaledTypography = YFactoryTypography.copy(
        bodyLarge = YFactoryTypography.bodyLarge.copy(
            fontSize = chatFontSizeSp.sp,
            lineHeight = (chatFontSizeSp * 1.48f).sp,
        ),
        bodyMedium = YFactoryTypography.bodyMedium.copy(
            fontSize = (13.5f * scale).sp,
            lineHeight = (20f * scale).sp,
        ),
        titleLarge = YFactoryTypography.titleLarge.copy(
            fontSize = (20f * scale).sp,
            lineHeight = (26f * scale).sp,
        ),
        titleMedium = YFactoryTypography.titleMedium.copy(
            fontSize = (16f * scale).sp,
            lineHeight = (22f * scale).sp,
        ),
    )
    val strings = AppLocalization.strings(languageCode)
    val layoutDirection = if (strings.isRtl) LayoutDirection.Rtl else LayoutDirection.Ltr

    CompositionLocalProvider(
        LocalYFactoryColors provides palette,
        LocalLayoutDirection provides layoutDirection,
        LocalUiStrings provides strings,
        LocalChatTextSizeSp provides chatFontSizeSp,
    ) {
        MaterialTheme(
            colorScheme = scheme,
            shapes = YFactoryShapes,
            typography = scaledTypography,
            content = content,
        )
    }
}
