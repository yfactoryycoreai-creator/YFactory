package app.yfactory.nativeapp.ui.components

import androidx.activity.BackEventCompat
import androidx.activity.compose.PredictiveBackHandler
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.spring
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.gestures.waitForUpOrCancellation
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.BottomSheetDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.PlainTooltip
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.composed
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.unit.dp
import app.yfactory.nativeapp.theme.ObsidianBg
import app.yfactory.nativeapp.theme.ObsidianBorder
import app.yfactory.nativeapp.theme.ObsidianCard
import app.yfactory.nativeapp.theme.TextPrimary
import app.yfactory.nativeapp.theme.TextTertiary
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.flow.Flow

/**
 * Pure-Kotlin transform math for Claude-style interactive predictive back gesture.
 * Given gesture progress in [0f, 1f], computes scale, corner radius (dp), horizontal shift factor,
 * and background scrim alpha so the previous screen peeks cleanly underneath without ghost bleed-through.
 */
data class PredictiveBackTransform(
    val scale: Float,
    val cornerRadiusDp: Float,
    val translationXFactor: Float,
    val scrimAlpha: Float,
)

object PredictiveBackMath {
    fun compute(progress: Float, swipeEdge: Int = BackEventCompat.EDGE_LEFT): PredictiveBackTransform {
        val p = progress.coerceIn(0f, 1f)
        val eased = 1f - (1f - p) * (1f - p)
        val scale = 1f - (0.10f * eased) // 1.00f -> 0.90f
        val cornerRadiusDp = 28f * eased // 0dp -> 28dp
        val dir = if (swipeEdge == BackEventCompat.EDGE_RIGHT) -1f else 1f
        val translationXFactor = dir * 0.14f * eased
        val scrimAlpha = (0.36f * (1f - eased)).coerceIn(0f, 0.36f)
        return PredictiveBackTransform(
            scale = scale,
            cornerRadiusDp = cornerRadiusDp,
            translationXFactor = translationXFactor,
            scrimAlpha = scrimAlpha,
        )
    }
}

/**
 * Rock-solid, full-screen opaque Android 14+ Predictive Back container.
 * - Always keyed by [screenKey] so progress resets to 0f on every new destination (eliminates half-offset ghost bug!).
 * - Keeps the foreground container 100% opaque (`background(surfaceColor)`) and absorbs touches so
 *   underlying screens never bleed through or intercept taps.
 */
@Composable
fun PredictiveBackContainer(
    enabled: Boolean,
    onBack: () -> Unit,
    modifier: Modifier = Modifier,
    screenKey: Any = Unit,
    surfaceColor: Color = ObsidianBg,
    content: @Composable BoxScope.() -> Unit,
) {
    val progressAnim = remember(screenKey) { Animatable(0f) }
    var swipeEdge by remember(screenKey) { mutableIntStateOf(BackEventCompat.EDGE_LEFT) }

    LaunchedEffect(screenKey, enabled) {
        if (progressAnim.value != 0f) {
            progressAnim.snapTo(0f)
        }
    }

    PredictiveBackHandler(enabled = enabled) { progressFlow: Flow<BackEventCompat> ->
        try {
            progressFlow.collect { event ->
                swipeEdge = event.swipeEdge
                progressAnim.snapTo(event.progress.coerceIn(0f, 1f))
            }
            onBack()
        } catch (_: CancellationException) {
            progressAnim.animateTo(
                targetValue = 0f,
                animationSpec = spring(
                    dampingRatio = Spring.DampingRatioNoBouncy,
                    stiffness = Spring.StiffnessMediumLow,
                ),
            )
        }
    }

    val p = progressAnim.value
    val transform = PredictiveBackMath.compute(p, swipeEdge)

    Box(
        modifier = modifier
            .fillMaxSize()
            .pointerInput(Unit) {
                // Consume background taps so underlying screens never respond while a sub-screen is active
                awaitPointerEventScope {
                    while (true) {
                        awaitFirstDown(requireUnconsumed = false)
                        waitForUpOrCancellation()
                    }
                }
            },
    ) {
        if (p > 0.001f) {
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .background(Color.Black.copy(alpha = transform.scrimAlpha)),
            )
        }
        Box(
            modifier = Modifier
                .fillMaxSize()
                .graphicsLayer {
                    scaleX = transform.scale
                    scaleY = transform.scale
                    translationX = size.width * transform.translationXFactor
                }
                .then(
                    if (transform.cornerRadiusDp > 0.5f) {
                        val shape = RoundedCornerShape(transform.cornerRadiusDp.dp)
                        Modifier
                            .shadow(20.dp, shape, clip = false)
                            .clip(shape)
                    } else {
                        Modifier
                    },
                )
                .background(surfaceColor),
            content = content,
        )
    }
}

/**
 * Native Material 3 Drag Handle (`Poignée de déplacement`) used on EVERY ModalBottomSheet.
 * Wrapped in Material 3 TooltipBox so long-pressing visibly displays "Poignée de déplacement".
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun YFactoryDragHandle() {
    val tooltipState = androidx.compose.material3.rememberTooltipState()
    androidx.compose.material3.TooltipBox(
        positionProvider = androidx.compose.material3.TooltipDefaults.rememberPlainTooltipPositionProvider(),
        tooltip = {
            PlainTooltip(
                containerColor = app.yfactory.nativeapp.theme.ObsidianRaised,
                contentColor = TextPrimary,
                shape = RoundedCornerShape(10.dp),
            ) {
                androidx.compose.material3.Text(
                    text = "Poignée de déplacement",
                    style = androidx.compose.material3.MaterialTheme.typography.labelMedium,
                )
            }
        },
        state = tooltipState,
    ) {
        BottomSheetDefaults.DragHandle(
            color = TextTertiary.copy(alpha = 0.52f),
        )
    }
}

/**
 * Concise Material 3 PlainTooltip wrapper for key icon buttons across the app.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun YFactoryTooltipBox(
    label: String,
    modifier: Modifier = Modifier,
    content: @Composable () -> Unit,
) {
    val tooltipState = androidx.compose.material3.rememberTooltipState()
    androidx.compose.material3.TooltipBox(
        positionProvider = androidx.compose.material3.TooltipDefaults.rememberPlainTooltipPositionProvider(),
        tooltip = {
            PlainTooltip(
                containerColor = app.yfactory.nativeapp.theme.ObsidianRaised,
                contentColor = TextPrimary,
                shape = RoundedCornerShape(10.dp),
            ) {
                androidx.compose.material3.Text(
                    text = label,
                    style = androidx.compose.material3.MaterialTheme.typography.labelSmall,
                )
            }
        },
        state = tooltipState,
        modifier = modifier,
        content = content,
    )
}

/**
 * Curved dark confirmation dialog required on EVERY delete action across YFactory.
 */
@Composable
fun YFactoryConfirmDeleteDialog(
    title: String,
    message: String,
    confirmLabel: String = "Supprimer",
    cancelLabel: String = "Annuler",
    onConfirm: () -> Unit,
    onDismiss: () -> Unit,
) {
    androidx.compose.material3.AlertDialog(
        onDismissRequest = onDismiss,
        shape = app.yfactory.nativeapp.theme.YFShapes.Dialog,
        containerColor = ObsidianCard,
        titleContentColor = TextPrimary,
        textContentColor = app.yfactory.nativeapp.theme.TextSecondary,
        title = {
            androidx.compose.material3.Text(
                text = title,
                style = androidx.compose.material3.MaterialTheme.typography.titleMedium.copy(
                    fontWeight = androidx.compose.ui.text.font.FontWeight.SemiBold,
                ),
                color = TextPrimary,
            )
        },
        text = {
            androidx.compose.material3.Text(
                text = message,
                style = androidx.compose.material3.MaterialTheme.typography.bodySmall,
                color = app.yfactory.nativeapp.theme.TextSecondary,
            )
        },
        dismissButton = {
            androidx.compose.material3.TextButton(onClick = onDismiss) {
                androidx.compose.material3.Text(
                    text = cancelLabel,
                    color = app.yfactory.nativeapp.theme.TextSecondary,
                )
            }
        },
        confirmButton = {
            androidx.compose.material3.Button(
                onClick = onConfirm,
                shape = RoundedCornerShape(12.dp),
                colors = androidx.compose.material3.ButtonDefaults.buttonColors(
                    containerColor = app.yfactory.nativeapp.theme.StatusRed,
                    contentColor = Color.White,
                ),
            ) {
                androidx.compose.material3.Text(
                    text = confirmLabel,
                    fontWeight = androidx.compose.ui.text.font.FontWeight.SemiBold,
                )
            }
        },
    )
}

/**
 * Crisp React-style rounded-square `<-` back button (matches attached React screenshot 1:1).
 */
@Composable
fun RoundedBackButton(
    contentDescription: String = "Retour",
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    Box(
        modifier = modifier
            .size(38.dp)
            .pressScale(0.95f)
            .clip(RoundedCornerShape(12.dp))
            .background(ObsidianCard)
            .border(0.5.dp, ObsidianBorder, RoundedCornerShape(12.dp))
            .clickable { onClick() },
        contentAlignment = Alignment.Center,
    ) {
        Icon(
            imageVector = YFIcons.ArrowLeft,
            contentDescription = contentDescription,
            tint = TextPrimary,
            modifier = Modifier.size(18.dp),
        )
    }
}

/**
 * Kimi-style tactile micro-press spring scale (`0.97f` with `Spring.StiffnessMediumLow`).
 * Does NOT consume click events so it composes cleanly alongside `.clickable { ... }`.
 */
fun Modifier.pressScale(pressedScale: Float = 0.97f): Modifier = composed {
    var pressed by remember { mutableStateOf(false) }
    val scale by animateFloatAsState(
        targetValue = if (pressed) pressedScale else 1f,
        animationSpec = spring(
            dampingRatio = Spring.DampingRatioNoBouncy,
            stiffness = Spring.StiffnessMediumLow,
        ),
        label = "press_scale",
    )
    this
        .graphicsLayer {
            scaleX = scale
            scaleY = scale
        }
        .pointerInput(Unit) {
            awaitPointerEventScope {
                while (true) {
                    awaitFirstDown(requireUnconsumed = false)
                    pressed = true
                    waitForUpOrCancellation()
                    pressed = false
                }
            }
        }
}
