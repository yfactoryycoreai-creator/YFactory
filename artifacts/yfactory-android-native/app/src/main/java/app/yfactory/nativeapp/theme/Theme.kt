package app.yfactory.nativeapp.theme

import androidx.compose.material3.MaterialTheme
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
import app.yfactory.nativeapp.data.local.UiStrings

private val ColorElevated = Color(0xFF2D2D33)

private val YFactoryDarkColorScheme = darkColorScheme(
    primary = GoldPrimary,
    onPrimary = OnGold,
    primaryContainer = GoldContainer,
    onPrimaryContainer = GoldWarm,
    secondary = GoldDeep,
    onSecondary = OnGold,
    secondaryContainer = ObsidianRaised,
    onSecondaryContainer = TextPrimary,
    tertiary = GoldWarm,
    onTertiary = OnGold,
    background = ObsidianBg,
    onBackground = TextPrimary,
    surface = ObsidianSurface,
    onSurface = TextPrimary,
    surfaceVariant = ObsidianCard,
    onSurfaceVariant = TextSecondary,
    surfaceContainerLowest = ObsidianBg,
    surfaceContainerLow = ObsidianSurface,
    surfaceContainer = ObsidianCard,
    surfaceContainerHigh = ObsidianRaised,
    surfaceContainerHighest = ColorElevated,
    outline = ObsidianBorderStrong,
    outlineVariant = ObsidianBorder,
    error = StatusRed,
    onError = ObsidianBg,
)

private val YFactoryAmoledColorScheme = YFactoryDarkColorScheme.copy(
    background = Color(0xFF000000),
    surface = Color(0xFF050506),
    surfaceContainerLowest = Color(0xFF000000),
    surfaceContainerLow = Color(0xFF050506),
    surfaceContainer = Color(0xFF0C0C0E),
    surfaceContainerHigh = Color(0xFF141417),
    surfaceVariant = Color(0xFF0C0C0E),
)

private val YFactoryLightColorScheme = lightColorScheme(
    primary = Color(0xFF9C7B16),
    onPrimary = Color.White,
    primaryContainer = Color(0xFFF7ECCC),
    onPrimaryContainer = Color(0xFF4C3A05),
    secondary = Color(0xFF7B6112),
    onSecondary = Color.White,
    background = Color(0xFFF7F7F5),
    onBackground = Color(0xFF171717),
    surface = Color(0xFFFFFFFF),
    onSurface = Color(0xFF171717),
    surfaceVariant = Color(0xFFEEEEEC),
    onSurfaceVariant = Color(0xFF525252),
    outline = Color(0xFFD4D4D4),
    outlineVariant = Color(0xFFE5E5E5),
    error = Color(0xFFC53030),
    onError = Color.White,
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
        LocalLayoutDirection provides layoutDirection,
        LocalUiStrings provides strings,
        LocalChatTextSizeSp provides chatFontSizeSp,
    ) {
        MaterialTheme(
            colorScheme = scheme,
            typography = scaledTypography,
            content = content,
        )
    }
}
