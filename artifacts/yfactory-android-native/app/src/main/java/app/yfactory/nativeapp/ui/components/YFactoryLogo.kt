package app.yfactory.nativeapp.ui.components

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import app.yfactory.nativeapp.theme.GoldDeep
import app.yfactory.nativeapp.theme.GoldPrimary
import app.yfactory.nativeapp.theme.ObsidianCard

@Composable
fun YFactoryLogoBadge(
    size: Dp = 36.dp,
    modifier: Modifier = Modifier,
) {
    val shape = RoundedCornerShape(size * 0.28f)
    Box(
        modifier = modifier
            .size(size)
            .clip(shape)
            .background(ObsidianCard)
            .border(1.dp, GoldPrimary.copy(alpha = 0.32f), shape),
        contentAlignment = Alignment.Center,
    ) {
        Canvas(modifier = Modifier.size(size * 0.62f)) {
            val w = this.size.width
            val h = this.size.height
            val stroke = w * 0.14f

            val yPath = Path().apply {
                moveTo(w * 0.16f, h * 0.16f)
                lineTo(w * 0.50f, h * 0.55f)
                lineTo(w * 0.84f, h * 0.16f)
            }
            drawPath(
                path = yPath,
                color = GoldPrimary,
                style = Stroke(width = stroke, cap = StrokeCap.Round, join = StrokeJoin.Round),
            )
            drawLine(
                color = GoldDeep,
                start = Offset(w * 0.50f, h * 0.55f),
                end = Offset(w * 0.50f, h * 0.88f),
                strokeWidth = stroke,
                cap = StrokeCap.Round,
            )
            // Small gold spark
            val cx = w * 0.82f
            val cy = h * 0.16f
            val r = w * 0.11f
            val spark = Path().apply {
                moveTo(cx, cy - r)
                lineTo(cx + r * 0.32f, cy - r * 0.32f)
                lineTo(cx + r, cy)
                lineTo(cx + r * 0.32f, cy + r * 0.32f)
                lineTo(cx, cy + r)
                lineTo(cx - r * 0.32f, cy + r * 0.32f)
                lineTo(cx - r, cy)
                lineTo(cx - r * 0.32f, cy - r * 0.32f)
                close()
            }
            drawPath(spark, color = GoldPrimary)
        }
    }
}
