package app.yfactory.nativeapp.data.model

import kotlinx.serialization.Serializable

const val DEFAULT_NEGATIVE_PROMPT =
    "text, watermark, logo, blurry, distorted face, extra limbs, collage, split panels, low resolution"

const val MOTION_PROMPT_SUFFIX =
    "No distortion, no morphing face, no watermark, no text."

fun withMotionSuffix(value: String): String {
    val body = value.trim()
        .replace(MOTION_PROMPT_SUFFIX, "")
        .trim()
        .trimEnd('.', ' ')
    return if (body.isNotEmpty()) "$body $MOTION_PROMPT_SUFFIX" else MOTION_PROMPT_SUFFIX
}

@Serializable
data class StoryChapter(
    val index: Int,
    val title: String,
    val text: String,
    val imagePrompt: String = "",
    val negativePrompt: String = DEFAULT_NEGATIVE_PROMPT,
    val motionPrompt: String = "",
    val sceneOrder: Int = 0,
    val imagePath: String? = null,
) {
    val effectiveOrder: Int
        get() = if (sceneOrder > 0) sceneOrder else index
}

@Serializable
data class BookChapterData(
    val index: Int,
    val title: String,
    val subtitle: String = "",
    val quote: String = "",
    val body: String = "",
    val imagePath: String? = null,
    val layout: String = "chapter_opener",
)

enum class StoryGenre(val id: String, val label: String) {
    CONTE("conte", "Conte"),
    AVENTURE("aventure", "Aventure"),
    SCIFI("scifi", "Sci-Fi"),
    MYSTERE("mystere", "Mystère"),
    EDUCATIF("educatif", "Éducatif"),
    ENFANTS("enfants", "Enfants"),
    LIBRE("libre", "Libre"),
}

enum class StoryLanguage(val id: String, val label: String, val isRtl: Boolean) {
    FR("fr", "Français", false),
    AR("ar", "العربية", true),
    EN("en", "English", false);

    companion object {
        fun fromId(id: String?): StoryLanguage =
            entries.firstOrNull { it.id == id } ?: FR
    }
}

enum class HiggsfieldCameraPreset(val id: String, val label: String, val directive: String) {
    DOLLY_IN("dolly_in", "Dolly-in cinéma", "Slow dramatic dolly-in toward the subject, shallow depth of field, subtle ambient motion."),
    ORBIT("orbit", "Orbite 180°", "Smooth cinematic 180-degree orbit around the focal subject with natural lighting shifts."),
    PAN("pan", "Travelling doux", "Steady horizontal tracking shot revealing the environment, atmospheric dust and gentle wind."),
    CRASH_ZOOM("crash_zoom", "Zoom dramatique", "High-impact dramatic push-in zoom locking onto the subject with crisp cinematic focus."),
    LIVING_FRAME("living_frame", "Plan vivant calme", "Locked-off poetic shot with subtle breeze in hair and foliage, warm flickering ambient light."),
}

enum class BookLicenseType(val id: String, val label: String) {
    ALL_RIGHTS_RESERVED("all_rights", "Tous droits réservés"),
    CC_BY_4("cc_by_4", "CC BY 4.0"),
    CC_BY_NC_4("cc_by_nc_4", "CC BY-NC 4.0"),
    PUBLIC_DOMAIN("public_domain", "Domaine public");

    companion object {
        fun fromId(id: String?): BookLicenseType =
            entries.firstOrNull { it.id == id } ?: ALL_RIGHTS_RESERVED
    }
}

enum class BookPageSize(val id: String, val label: String, val cssSize: String) {
    A4("a4", "A4 (210 × 297 mm)", "210mm 297mm"),
    LETTER("letter", "Letter (8.5 × 11 in)", "8.5in 11in"),
    TRADE_6X9("trade_6x9", "Roman 6 × 9 in", "6in 9in"),
    A5("a5", "A5 (148 × 210 mm)", "148mm 210mm"),
    SQUARE_8X8("square_8x8", "Album 8 × 8 in", "8in 8in");

    companion object {
        fun fromId(id: String?): BookPageSize =
            entries.firstOrNull { it.id == id } ?: A4
    }
}

/**
 * 10 Editorial Book Templates ported for native PDF Book Publisher.
 * Each defines distinct colors, cover treatment, typography, border styling, and image framing.
 */
enum class BookTemplate(
    val id: String,
    val label: String,
    val subtitle: String,
    val accentHex: String,
    val paperHex: String,
    val textHex: String,
    val coverBgHex: String,
    val coverBgEndHex: String,
    val coverTextHex: String,
    val fontRtl: String,
    val fontLtr: String,
    val borderStyle: String, // ornate | editorial | storybook | gold | magazine | children | monograph | storyboard | anthology | collector
    val twoColumn: Boolean = false,
) {
    CLASSIC_LITERARY(
        id = "classic_literary",
        label = "Classique littéraire",
        subtitle = "Papier ivoire, sérif intemporel, filets fins",
        accentHex = "#8B5E34",
        paperHex = "#FBF8F1",
        textHex = "#231E18",
        coverBgHex = "#1A1612",
        coverBgEndHex = "#2E251D",
        coverTextHex = "#F5E9D3",
        fontRtl = "\"Noto Naskh Arabic\", \"Amiri\", serif",
        fontLtr = "Georgia, \"Times New Roman\", serif",
        borderStyle = "ornate",
    ),
    MODERN_EDITORIAL(
        id = "modern_editorial",
        label = "Éditorial moderne",
        subtitle = "Grille nette, grands titres, contrastes francs",
        accentHex = "#0F766E",
        paperHex = "#FFFFFF",
        textHex = "#111827",
        coverBgHex = "#0D1518",
        coverBgEndHex = "#133133",
        coverTextHex = "#ECFEFF",
        fontRtl = "\"Noto Sans Arabic\", \"Cairo\", sans-serif",
        fontLtr = "-apple-system, Roboto, sans-serif",
        borderStyle = "editorial",
    ),
    ILLUSTRATED_STORYBOOK(
        id = "illustrated_storybook",
        label = "Conte illustré",
        subtitle = "Grandes planches artistiques, parchemin doux",
        accentHex = "#B45309",
        paperHex = "#FCF7EC",
        textHex = "#272017",
        coverBgHex = "#1E1915",
        coverBgEndHex = "#3A2818",
        coverTextHex = "#FDE68A",
        fontRtl = "\"Noto Naskh Arabic\", \"Amiri\", serif",
        fontLtr = "Georgia, serif",
        borderStyle = "storybook",
    ),
    MINIMALIST_GOLD(
        id = "minimalist_gold",
        label = "Minimaliste Or",
        subtitle = "Noir profond, lignes dorées, respiration luxueuse",
        accentHex = "#C9A227",
        paperHex = "#FAF9F6",
        textHex = "#18181B",
        coverBgHex = "#0B0B0E",
        coverBgEndHex = "#1F1A10",
        coverTextHex = "#F3E5B5",
        fontRtl = "\"Noto Naskh Arabic\", \"Amiri\", serif",
        fontLtr = "Georgia, serif",
        borderStyle = "gold",
    ),
    MAGAZINE_FEATURE(
        id = "magazine_feature",
        label = "Magazine Feature",
        subtitle = "Colonnes éditoriales, citations encadrées",
        accentHex = "#9F1239",
        paperHex = "#F8F7F4",
        textHex = "#18181B",
        coverBgHex = "#141115",
        coverBgEndHex = "#36121F",
        coverTextHex = "#FFE4E6",
        fontRtl = "\"Noto Sans Arabic\", \"Cairo\", sans-serif",
        fontLtr = "-apple-system, Roboto, sans-serif",
        borderStyle = "magazine",
        twoColumn = true,
    ),
    CHILDRENS_PICTURE_BOOK(
        id = "childrens_picture_book",
        label = "Album jeunesse",
        subtitle = "Typo ample et lisible, cadre ludique coloré",
        accentHex = "#0284C7",
        paperHex = "#FFFDF6",
        textHex = "#1E293B",
        coverBgHex = "#0C3B5E",
        coverBgEndHex = "#0E5A8A",
        coverTextHex = "#FEF08A",
        fontRtl = "\"Noto Sans Arabic\", \"Tajawal\", sans-serif",
        fontLtr = "Verdana, Roboto, sans-serif",
        borderStyle = "children",
    ),
    MONOGRAPH(
        id = "monograph",
        label = "Monographie",
        subtitle = "Mise en page muséale, légendes précises",
        accentHex = "#334155",
        paperHex = "#F8FAFC",
        textHex = "#0F172A",
        coverBgHex = "#0F172A",
        coverBgEndHex = "#1E293B",
        coverTextHex = "#F1F5F9",
        fontRtl = "\"Noto Sans Arabic\", \"Cairo\", sans-serif",
        fontLtr = "-apple-system, Roboto, sans-serif",
        borderStyle = "monograph",
    ),
    GRAPHIC_STORYBOARD(
        id = "graphic_storyboard",
        label = "Storyboard graphique",
        subtitle = "Cadres cinéma, numérotation séquentielle",
        accentHex = "#0891B2",
        paperHex = "#F5F9FB",
        textHex = "#0F172A",
        coverBgHex = "#091322",
        coverBgEndHex = "#0F2942",
        coverTextHex = "#BAE6FD",
        fontRtl = "\"Noto Sans Arabic\", \"Cairo\", sans-serif",
        fontLtr = "-apple-system, Roboto, sans-serif",
        borderStyle = "storyboard",
    ),
    ANTHOLOGY(
        id = "anthology",
        label = "Anthologie",
        subtitle = "Ouvertures de chapitres sobres, style recueil",
        accentHex = "#4D7C0F",
        paperHex = "#F9FAF5",
        textHex = "#1F2418",
        coverBgHex = "#1A2316",
        coverBgEndHex = "#2D3D24",
        coverTextHex = "#ECFCCB",
        fontRtl = "\"Noto Naskh Arabic\", \"Amiri\", serif",
        fontLtr = "Georgia, \"Times New Roman\", serif",
        borderStyle = "anthology",
    ),
    LUXURY_COLLECTOR(
        id = "luxury_collector",
        label = "Édition Collector",
        subtitle = "Double filet royal, couverture sombre prestige",
        accentHex = "#B8860B",
        paperHex = "#FDFBF5",
        textHex = "#1C1917",
        coverBgHex = "#120F17",
        coverBgEndHex = "#241D14",
        coverTextHex = "#F8E5B0",
        fontRtl = "\"Noto Naskh Arabic\", \"Amiri\", serif",
        fontLtr = "Georgia, \"Times New Roman\", serif",
        borderStyle = "collector",
    );

    companion object {
        fun fromId(id: String?): BookTemplate =
            entries.firstOrNull { it.id == id } ?: MINIMALIST_GOLD
    }
}
