package app.yfactory.nativeapp.ui.components

import androidx.activity.BackEventCompat
import androidx.activity.compose.PredictiveBackHandler
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.spring
import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.gestures.waitForUpOrCancellation
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.BottomSheetDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.composed
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.unit.dp
import app.yfactory.nativeapp.theme.GoldPrimary
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.flow.Flow

/**
 * Pure-Kotlin transform math for Claude-style interactive predictive back gesture.
 * Given gesture progress in [0f, 1f], computes scale, corner radius (dp), horizontal shift (px),
 * and background scrim alpha so the previous screen peeks smoothly underneath.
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
        // Smooth ease-out curve for tactile Claude-style edge peel
        val eased = 1f - (1f - p) * (1f - p)
        val scale = 1f - (0.10f * eased) // 1.00f -> 0.90f
        val cornerRadiusDp = 28f * eased // 0dp -> 28dp
        val dir = if (swipeEdge == BackEventCompat.EDGE_RIGHT) -1f else 1f
        val translationXFactor = dir * 0.14f * eased
        val scrimAlpha = (0.42f * (1f - eased)).coerceIn(0f, 0.42f)
        return PredictiveBackTransform(
            scale = scale,
            cornerRadiusDp = cornerRadiusDp,
            translationXFactor = translationXFactor,
            scrimAlpha = scrimAlpha,
        )
    }
}

/**
 * Interactive Android 14+ Predictive Back container (Claude-style).
 * Swiping from either screen edge progressively scales down, shifts, and rounds the foreground
 * screen while revealing the previous screen underneath. Releasing cancels with a fluid spring;
 * committing invokes [onBack].
 */
@Composable
fun PredictiveBackContainer(
    enabled: Boolean,
    onBack: () -> Unit,
    modifier: Modifier = Modifier,
    content: @Composable BoxScope.() -> Unit,
) {
    val progressAnim = remember { Animatable(0f) }
    var swipeEdge by remember { mutableIntStateOf(BackEventCompat.EDGE_LEFT) }

    PredictiveBackHandler(enabled = enabled) { progressFlow: Flow<BackEventCompat> ->
        try {
            progressFlow.collect { event ->
                swipeEdge = event.swipeEdge
                progressAnim.snapTo(event.progress.coerceIn(0f, 1f))
            }
            // User committed the back gesture
            progressAnim.animateTo(
                targetValue = 1f,
                animationSpec = spring(stiffness = Spring.StiffnessMediumLow),
            )
            onBack()
            progressAnim.snapTo(0f)
        } catch (_: CancellationException) {
            // User released before threshold — spring smoothly back to full screen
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

    Box(modifier = modifier.fillMaxSize()) {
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
                            .shadow(18.dp, shape, clip = false)
                            .clip(shape)
                    } else {
                        Modifier
                    },
                ),
            content = content,
        )
    }
}

/**
 * Native Material 3 Drag Handle (`Poignée de déplacement`) used on EVERY ModalBottomSheet.
 * Preserves Material3's built-in interactive drag handle semantics and long-press system tooltip.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun YFactoryDragHandle() {
    BottomSheetDefaults.DragHandle(
        color = GoldPrimary.copy(alpha = 0.42f),
    )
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
