package app.yfactory.nativeapp.theme

import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.ReadOnlyComposable
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp

/**
 * Full reactive palette powering all 3 YFactory themes:
 * - `obsidian_gold`: Warm matte charcoal-obsidian (#121211 / #1B1B1A) + refined warm amber-gold (#E5A93B)
 * - `amoled_black`: True pitch-black OLED (#000000) + warm obsidian cards + amber-gold
 * - `light`: Clean warm-ivory light surfaces (#F7F5F0 / #FFFFFF), deep warm ink text, refined gold accents
 */
@Immutable
data class YFactoryColorPalette(
    val isLight: Boolean,
    val bg: Color,
    val surface: Color,
    val card: Color,
    val cardDark: Color,
    val raised: Color,
    val menuSurface: Color,
    val sheetSurface: Color,
    val inputBg: Color,
    val border: Color,
    val borderStrong: Color,
    val goldPrimary: Color,
    val goldWarm: Color,
    val goldDeep: Color,
    val goldSatin: Color,
    val onGoldSatin: Color,
    val goldBadgeBg: Color,
    val goldBadgeBorder: Color,
    val goldContainer: Color,
    val onGold: Color,
    val textPrimary: Color,
    val textSecondary: Color,
    val textTertiary: Color,
    val statusGreen: Color,
    val statusRed: Color,
    val statusAmber: Color,
    val codeBlockBg: Color,
    val codeHeaderBg: Color,
    val scrim: Color,
)

val ObsidianGoldPalette = YFactoryColorPalette(
    isLight = false,
    bg = Color(0xFF111110),
    surface = Color(0xFF161615),
    card = Color(0xFF1B1B1A),
    cardDark = Color(0xFF141413),
    raised = Color(0xFF232321),
    menuSurface = Color(0xFF282826),
    sheetSurface = Color(0xFF1C1C1A),
    inputBg = Color(0xFF121211),
    border = Color(0x1CFFFFFF),
    borderStrong = Color(0x2EFFFFFF),
    goldPrimary = Color(0xFFE5A93B),
    goldWarm = Color(0xFFE5A93B),
    goldDeep = Color(0xFFD99B26),
    goldSatin = Color(0xFF967B43),
    onGoldSatin = Color(0xFF14110A),
    goldBadgeBg = Color(0xFF241F14),
    goldBadgeBorder = Color(0x38E5A93B),
    goldContainer = Color(0x22E5A93B),
    onGold = Color(0xFF14110A),
    textPrimary = Color(0xFFF5F4F0),
    textSecondary = Color(0xFFA6A5A0),
    textTertiary = Color(0xFF767570),
    statusGreen = Color(0xFF34D399),
    statusRed = Color(0xFFF05B5B),
    statusAmber = Color(0xFFE5A93B),
    codeBlockBg = Color(0xFF0E0E0D),
    codeHeaderBg = Color(0xFF191918),
    scrim = Color(0x99000000),
)

val AmoledPurePalette = YFactoryColorPalette(
    isLight = false,
    bg = Color(0xFF000000),
    surface = Color(0xFF050505),
    card = Color(0xFF0E0E0E),
    cardDark = Color(0xFF080808),
    raised = Color(0xFF171717),
    menuSurface = Color(0xFF1B1B1B),
    sheetSurface = Color(0xFF0F0F0F),
    inputBg = Color(0xFF070707),
    border = Color(0x1EFFFFFF),
    borderStrong = Color(0x30FFFFFF),
    goldPrimary = Color(0xFFE5A93B),
    goldWarm = Color(0xFFE5A93B),
    goldDeep = Color(0xFFD99B26),
    goldSatin = Color(0xFF967B43),
    onGoldSatin = Color(0xFF14110A),
    goldBadgeBg = Color(0xFF1E190E),
    goldBadgeBorder = Color(0x3AE5A93B),
    goldContainer = Color(0x24E5A93B),
    onGold = Color(0xFF14110A),
    textPrimary = Color(0xFFFAFAFA),
    textSecondary = Color(0xFFA1A1AA),
    textTertiary = Color(0xFF71717A),
    statusGreen = Color(0xFF34D399),
    statusRed = Color(0xFFF05B5B),
    statusAmber = Color(0xFFE5A93B),
    codeBlockBg = Color(0xFF060606),
    codeHeaderBg = Color(0xFF121212),
    scrim = Color(0xB3000000),
)

val WarmIvoryLightPalette = YFactoryColorPalette(
    isLight = true,
    bg = Color(0xFFF6F4EE),
    surface = Color(0xFFFAF9F5),
    card = Color(0xFFFFFFFF),
    cardDark = Color(0xFFEEEAE1),
    raised = Color(0xFFECE8DF),
    menuSurface = Color(0xFFFFFFFF),
    sheetSurface = Color(0xFFFAF9F6),
    inputBg = Color(0xFFF2EFE8),
    border = Color(0x1A181612),
    borderStrong = Color(0x2E181612),
    goldPrimary = Color(0xFFC98718),
    goldWarm = Color(0xFFD6941E),
    goldDeep = Color(0xFFB3740D),
    goldSatin = Color(0xFFA88542),
    onGoldSatin = Color(0xFFFFFFFF),
    goldBadgeBg = Color(0x1AC98718),
    goldBadgeBorder = Color(0x3BC98718),
    goldContainer = Color(0x1EC98718),
    onGold = Color(0xFFFFFFFF),
    textPrimary = Color(0xFF181715),
    textSecondary = Color(0xFF5D5B55),
    textTertiary = Color(0xFF8A877F),
    statusGreen = Color(0xFF15803D),
    statusRed = Color(0xFFD03838),
    statusAmber = Color(0xFFC98718),
    codeBlockBg = Color(0xFF18181A),
    codeHeaderBg = Color(0xFF232326),
    scrim = Color(0x66000000),
)

fun paletteForThemeMode(themeMode: String): YFactoryColorPalette = when (themeMode) {
    "amoled_black" -> AmoledPurePalette
    "light" -> WarmIvoryLightPalette
    else -> ObsidianGoldPalette
}

val LocalYFactoryColors = staticCompositionLocalOf { ObsidianGoldPalette }

/** Claude-style plump, soft curved geometry tokens used globally across 100% of screens. */
object YFShapes {
    val Sheet = RoundedCornerShape(topStart = 28.dp, topEnd = 28.dp)
    val Menu = RoundedCornerShape(24.dp)
    val Dialog = RoundedCornerShape(26.dp)
    val Card = RoundedCornerShape(20.dp)
    val CardCompact = RoundedCornerShape(18.dp)
    val Control = RoundedCornerShape(14.dp)
    val Pill = RoundedCornerShape(100.dp)
}

// Reactive theme-aware color accessors: automatically adapt every screen to Obsidian Gold, AMOLED Pure, and Clair!
val ObsidianBg: Color @Composable @ReadOnlyComposable get() = LocalYFactoryColors.current.bg
val ObsidianSurface: Color @Composable @ReadOnlyComposable get() = LocalYFactoryColors.current.surface
val ObsidianCard: Color @Composable @ReadOnlyComposable get() = LocalYFactoryColors.current.card
val ObsidianCardDark: Color @Composable @ReadOnlyComposable get() = LocalYFactoryColors.current.cardDark
val ObsidianRaised: Color @Composable @ReadOnlyComposable get() = LocalYFactoryColors.current.raised
val MenuSurface: Color @Composable @ReadOnlyComposable get() = LocalYFactoryColors.current.menuSurface
val SheetSurface: Color @Composable @ReadOnlyComposable get() = LocalYFactoryColors.current.sheetSurface
val InputSurface: Color @Composable @ReadOnlyComposable get() = LocalYFactoryColors.current.inputBg
val ObsidianBorder: Color @Composable @ReadOnlyComposable get() = LocalYFactoryColors.current.border
val ObsidianBorderStrong: Color @Composable @ReadOnlyComposable get() = LocalYFactoryColors.current.borderStrong

val GoldPrimary: Color @Composable @ReadOnlyComposable get() = LocalYFactoryColors.current.goldPrimary
val GoldWarm: Color @Composable @ReadOnlyComposable get() = LocalYFactoryColors.current.goldWarm
val GoldDeep: Color @Composable @ReadOnlyComposable get() = LocalYFactoryColors.current.goldDeep
val GoldSatin: Color @Composable @ReadOnlyComposable get() = LocalYFactoryColors.current.goldSatin
val OnGoldSatin: Color @Composable @ReadOnlyComposable get() = LocalYFactoryColors.current.onGoldSatin
val GoldBadgeBg: Color @Composable @ReadOnlyComposable get() = LocalYFactoryColors.current.goldBadgeBg
val GoldBadgeBorder: Color @Composable @ReadOnlyComposable get() = LocalYFactoryColors.current.goldBadgeBorder
val GoldContainer: Color @Composable @ReadOnlyComposable get() = LocalYFactoryColors.current.goldContainer
val OnGold: Color @Composable @ReadOnlyComposable get() = LocalYFactoryColors.current.onGold

val TextPrimary: Color @Composable @ReadOnlyComposable get() = LocalYFactoryColors.current.textPrimary
val TextSecondary: Color @Composable @ReadOnlyComposable get() = LocalYFactoryColors.current.textSecondary
val TextTertiary: Color @Composable @ReadOnlyComposable get() = LocalYFactoryColors.current.textTertiary

val StatusGreen: Color @Composable @ReadOnlyComposable get() = LocalYFactoryColors.current.statusGreen
val StatusRed: Color @Composable @ReadOnlyComposable get() = LocalYFactoryColors.current.statusRed
val StatusAmber: Color @Composable @ReadOnlyComposable get() = LocalYFactoryColors.current.statusAmber

val CodeBlockBg: Color @Composable @ReadOnlyComposable get() = LocalYFactoryColors.current.codeBlockBg
val CodeHeaderBg: Color @Composable @ReadOnlyComposable get() = LocalYFactoryColors.current.codeHeaderBg
val ScrimColor: Color @Composable @ReadOnlyComposable get() = LocalYFactoryColors.current.scrim
