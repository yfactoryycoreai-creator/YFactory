package app.yfactory.nativeapp.data.model

import kotlinx.serialization.Serializable

@Serializable
data class StoryChapter(
    val index: Int,
    val title: String,
    val text: String,
    val imagePrompt: String = "",
    val motionPrompt: String = "",
    val imagePath: String? = null,
)

enum class StoryGenre(val id: String, val label: String) {
    CONTE("conte", "Conte"),
    AVENTURE("aventure", "Aventure"),
    SCIFI("scifi", "Sci-Fi"),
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
