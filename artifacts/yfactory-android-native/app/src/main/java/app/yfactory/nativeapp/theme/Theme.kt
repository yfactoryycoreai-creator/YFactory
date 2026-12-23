package app.yfactory.nativeapp.theme

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable

private val ColorElevated = androidx.compose.ui.graphics.Color(0xFF2D2D33)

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

@Composable
fun YFactoryTheme(content: @Composable () -> Unit) {
    MaterialTheme(
        colorScheme = YFactoryDarkColorScheme,
        typography = YFactoryTypography,
        content = content,
    )
}
