package app.yfactory.nativeapp.ui.chat

import android.content.Intent
import android.net.Uri
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.expandVertically
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.shrinkVertically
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
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.AutoAwesome
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material.icons.rounded.ChevronRight
import androidx.compose.material.icons.rounded.Description
import androidx.compose.material.icons.rounded.ExpandLess
import androidx.compose.material.icons.rounded.ExpandMore
import androidx.compose.material.icons.rounded.Language
import androidx.compose.material.icons.rounded.OpenInNew
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material.icons.rounded.SubdirectoryArrowRight
import androidx.compose.material.icons.rounded.TravelExplore
import androidx.compose.material.icons.rounded.Verified
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import app.yfactory.nativeapp.data.ysearch.ActivitySummary
import app.yfactory.nativeapp.data.ysearch.SafeUrlUtils
import app.yfactory.nativeapp.data.ysearch.TurnSource
import app.yfactory.nativeapp.theme.GoldContainer
import app.yfactory.nativeapp.theme.GoldPrimary
import app.yfactory.nativeapp.theme.ObsidianBorder
import app.yfactory.nativeapp.theme.ObsidianCard
import app.yfactory.nativeapp.theme.ObsidianRaised
import app.yfactory.nativeapp.theme.ObsidianSurface
import app.yfactory.nativeapp.theme.StatusGreen
import app.yfactory.nativeapp.theme.TextPrimary
import app.yfactory.nativeapp.theme.TextSecondary
import app.yfactory.nativeapp.theme.TextTertiary

/**
 * Exact Compose port of React's `OrbitPairLoader` (`activity-loaders.css`):
 * Two counter-rotating warm-gold orbital stars pulsing smoothly along a subtle circular path.
 * Single infinite animation ticker + zero per-frame allocations for 60fps on low-end Android.
 */
@Composable
fun OrbitPairLoader(
    size: androidx.compose.ui.unit.Dp = 16.dp,
    color: Color = GoldPrimary,
    modifier: Modifier = Modifier,
) {
    val transition = androidx.compose.animation.core.rememberInfiniteTransition(label = "yf_orbit_pair")
    val phaseState = transition.animateFloat(
        initialValue = 0f,
        targetValue = 1f,
        animationSpec = androidx.compose.animation.core.infiniteRepeatable(
            animation = androidx.compose.animation.core.tween(
                durationMillis = 1400,
                easing = androidx.compose.animation.core.LinearEasing,
            ),
        ),
        label = "orbit_phase",
    )
    val trackColor = remember(color) { color.copy(alpha = 0.20f) }
    androidx.compose.foundation.Canvas(modifier = modifier.size(size)) {
        val phase = phaseState.value
        val cx = this.size.width / 2f
        val cy = this.size.height / 2f
        val orbitRadius = this.size.minDimension * 0.32f
        val trackStroke = (this.size.minDimension * 0.045f).coerceAtLeast(1.dp.toPx())
        val baseDotRadius = (this.size.minDimension * 0.115f).coerceAtLeast(1.4.dp.toPx())

        drawCircle(
            color = trackColor,
            radius = orbitRadius,
            center = androidx.compose.ui.geometry.Offset(cx, cy),
            style = androidx.compose.ui.graphics.drawscope.Stroke(width = trackStroke),
        )

        val radA = (phase * 2.0 * kotlin.math.PI) - (kotlin.math.PI / 2.0)
        val radB = (-phase * 2.0 * kotlin.math.PI) - (kotlin.math.PI / 2.0)

        val pulseA = (0.5 + 0.5 * kotlin.math.cos(phase * 2.0 * kotlin.math.PI)).toFloat()
        val pulseB = (0.5 + 0.5 * kotlin.math.cos((phase + 0.5) * 2.0 * kotlin.math.PI)).toFloat()

        val scaleA = 0.55f + 0.45f * pulseA
        val alphaA = 0.45f + 0.55f * pulseA
        val scaleB = 0.55f + 0.45f * pulseB
        val alphaB = 0.45f + 0.55f * pulseB

        drawCircle(
            color = color,
            alpha = alphaA,
            radius = baseDotRadius * scaleA,
            center = androidx.compose.ui.geometry.Offset(
                x = cx + (orbitRadius * kotlin.math.cos(radA)).toFloat(),
                y = cy + (orbitRadius * kotlin.math.sin(radA)).toFloat(),
            ),
        )
        drawCircle(
            color = color,
            alpha = alphaB,
            radius = baseDotRadius * scaleB,
            center = androidx.compose.ui.geometry.Offset(
                x = cx + (orbitRadius * kotlin.math.cos(radB)).toFloat(),
                y = cy + (orbitRadius * kotlin.math.sin(radB)).toFloat(),
            ),
        )
    }
}

/**
 * GPU-only BrokenRingLoader: static arc Canvas driven exclusively by graphicsLayer transforms
 * (rotationZ / scaleX / scaleY / alpha) for 120Hz smoothness with zero recomposition or CPU redraws.
 */
@Composable
fun BrokenRingLoader(
    size: androidx.compose.ui.unit.Dp = 16.dp,
    color: Color = GoldPrimary,
    modifier: Modifier = Modifier,
) {
    val transition = androidx.compose.animation.core.rememberInfiniteTransition(label = "yf_broken_ring")
    val angleState = transition.animateFloat(
        initialValue = 0f,
        targetValue = 360f,
        animationSpec = androidx.compose.animation.core.infiniteRepeatable(
            animation = androidx.compose.animation.core.tween(
                durationMillis = 1300,
                easing = androidx.compose.animation.core.LinearEasing,
            ),
        ),
        label = "ring_angle",
    )
    val breatheState = transition.animateFloat(
        initialValue = 0f,
        targetValue = 1f,
        animationSpec = androidx.compose.animation.core.infiniteRepeatable(
            animation = androidx.compose.animation.core.tween(
                durationMillis = 910,
                easing = androidx.compose.animation.core.FastOutSlowInEasing,
            ),
            repeatMode = androidx.compose.animation.core.RepeatMode.Reverse,
        ),
        label = "ring_breathe",
    )
    androidx.compose.foundation.Canvas(
        modifier = modifier
            .size(size)
            .graphicsLayer {
                val b = breatheState.value
                val s = 0.88f + 0.12f * b
                rotationZ = angleState.value
                scaleX = s
                scaleY = s
                alpha = 0.55f + 0.40f * b
            },
    ) {
        val strokePx = (this.size.minDimension * 0.085f).coerceAtLeast(1.4.dp.toPx())
        val radius = this.size.minDimension * 0.36f
        val cx = this.size.width / 2f
        val cy = this.size.height / 2f
        val topLeft = androidx.compose.ui.geometry.Offset(cx - radius, cy - radius)
        val arcSize = androidx.compose.ui.geometry.Size(radius * 2f, radius * 2f)
        val stroke = androidx.compose.ui.graphics.drawscope.Stroke(
            width = strokePx,
            cap = androidx.compose.ui.graphics.StrokeCap.Round,
        )
        for (i in 0 until 6) {
            drawArc(
                color = color,
                startAngle = i * 60f,
                sweepAngle = 36f,
                useCenter = false,
                topLeft = topLeft,
                size = arcSize,
                style = stroke,
            )
        }
    }
}

/**
 * Backwards-compatible alias delegating to [BrokenRingLoader].
 */
@Composable
fun ThinWorkingRingSpinner(
    size: androidx.compose.ui.unit.Dp = 15.dp,
    color: Color = GoldPrimary,
    modifier: Modifier = Modifier,
) {
    BrokenRingLoader(size = size, color = color, modifier = modifier)
}

/**
 * Stable fixed-height inline Thinking / Working indicator matching React `.yf-kimi-step-trigger`.
 * Fixed 28.dp row height guarantees zero vertical layout jump; pulse uses GPU-only graphicsLayer alpha.
 */
@Composable
fun ThinkingStatusRow(
    label: String,
    useBrokenRing: Boolean = false,
    modifier: Modifier = Modifier,
) {
    val transition = androidx.compose.animation.core.rememberInfiniteTransition(label = "thinking_row_pulse")
    val pulseAlphaState = transition.animateFloat(
        initialValue = 0.58f,
        targetValue = 1.0f,
        animationSpec = androidx.compose.animation.core.infiniteRepeatable(
            animation = androidx.compose.animation.core.tween(900, easing = androidx.compose.animation.core.FastOutSlowInEasing),
            repeatMode = androidx.compose.animation.core.RepeatMode.Reverse,
        ),
        label = "thinking_row_alpha",
    )
    Row(
        modifier = modifier
            .fillMaxWidth()
            .height(28.dp)
            .padding(horizontal = 2.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        if (useBrokenRing) {
            BrokenRingLoader(size = 16.dp, color = GoldPrimary)
        } else {
            OrbitPairLoader(size = 16.dp, color = GoldPrimary)
        }
        Text(
            text = label,
            style = MaterialTheme.typography.bodySmall.copy(
                fontSize = 13.sp,
                fontWeight = FontWeight.Medium,
            ),
            color = TextSecondary,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
            modifier = Modifier.graphicsLayer {
                alpha = pulseAlphaState.value
            },
        )
    }
}

/**
 * Driftgrav-grade Claude-style inline `Summary` trigger row (`Summary` / `ملخص` / `Résumé`).
 * Strict Truth Rule: hidden completely if there are 0 real thinking/tool steps.
 * Uses GPU-only graphicsLayer alpha for the active running shimmer (zero composition invalidations).
 */
@Composable
fun TimelineSummaryTriggerRow(
    steps: List<app.yfactory.nativeapp.data.remote.TimelineStep>,
    isRunning: Boolean,
    languageCode: String = "fr",
    onOpenSheet: () -> Unit,
    modifier: Modifier = Modifier,
) {
    if (steps.isEmpty()) return

    val activeRunningStep = remember(steps, isRunning) {
        if (isRunning) steps.lastOrNull { it.status == "running" } ?: steps.lastOrNull() else null
    }
    val summaryTitle = when (languageCode.lowercase()) {
        "ar" -> "ملخص"
        "en" -> "Summary"
        else -> "Résumé"
    }
    val displayLabel = remember(activeRunningStep, steps, isRunning, summaryTitle) {
        if (isRunning) {
            activeRunningStep?.title?.takeIf { it.isNotBlank() } ?: summaryTitle
        } else {
            val latestTool = steps.lastOrNull { !it.isThinking }
            val latestStep = latestTool ?: steps.lastOrNull()
            latestStep?.title?.takeIf { it.isNotBlank() } ?: summaryTitle
        }
    }
    val useOrbit = activeRunningStep?.isThinking == true
    val shimmerAlphaState = if (isRunning) {
        val t = androidx.compose.animation.core.rememberInfiniteTransition(label = "summary_shimmer")
        t.animateFloat(
            initialValue = 0.58f,
            targetValue = 1.0f,
            animationSpec = androidx.compose.animation.core.infiniteRepeatable(
                animation = androidx.compose.animation.core.tween(900, easing = androidx.compose.animation.core.FastOutSlowInEasing),
                repeatMode = androidx.compose.animation.core.RepeatMode.Reverse,
            ),
            label = "summary_shimmer_alpha",
        )
    } else null

    Row(
        modifier = modifier
            .fillMaxWidth()
            .padding(bottom = 6.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Row(
            modifier = Modifier
                .height(30.dp)
                .clip(RoundedCornerShape(9.dp))
                .clickable(onClick = onOpenSheet)
                .padding(horizontal = 2.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(7.dp),
        ) {
            Box(
                modifier = Modifier.size(16.dp),
                contentAlignment = Alignment.Center,
            ) {
                if (isRunning) {
                    if (useOrbit) {
                        OrbitPairLoader(size = 15.dp, color = GoldPrimary)
                    } else {
                        BrokenRingLoader(size = 15.dp, color = GoldPrimary)
                    }
                } else {
                    Icon(
                        imageVector = app.yfactory.nativeapp.ui.components.YFIcons.Clock,
                        contentDescription = null,
                        tint = TextTertiary,
                        modifier = Modifier.size(13.5.dp),
                    )
                }
            }
            Text(
                text = displayLabel,
                style = MaterialTheme.typography.bodySmall.copy(
                    fontSize = 13.sp,
                    fontWeight = FontWeight.Medium,
                ),
                color = if (isRunning) TextPrimary else TextSecondary,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier
                    .weight(1f, fill = false)
                    .graphicsLayer {
                        alpha = shimmerAlphaState?.value ?: 1f
                    },
            )
            Icon(
                imageVector = Icons.Rounded.ChevronRight,
                contentDescription = summaryTitle,
                tint = TextTertiary,
                modifier = Modifier.size(15.dp),
            )
        }
    }
}

/**
 * Backwards-compatible wrapper that renders [TimelineSummaryTriggerRow] only when real steps exist.
 */
@Composable
fun ActivitySummaryCard(
    summary: ActivitySummary,
    isRunning: Boolean,
    onOpenSheet: (() -> Unit)? = null,
    modifier: Modifier = Modifier,
) {
    val mapped = remember(summary) {
        summary.steps.map { s ->
            app.yfactory.nativeapp.data.remote.TimelineStep(
                id = s.id,
                kind = when (s.type) {
                    "thinking", "planning" -> "thinking"
                    "web_search" -> "search"
                    "page_read" -> "file"
                    else -> app.yfactory.nativeapp.data.remote.TimelineAccumulator.normalizeCategory(s.type, s.label)
                },
                title = s.label,
                status = s.status,
                outputSummary = s.detail,
            )
        }
    }
    if (mapped.isEmpty()) return
    TimelineSummaryTriggerRow(
        steps = mapped,
        isRunning = isRunning,
        onOpenSheet = { onOpenSheet?.invoke() },
        modifier = modifier,
    )
}

/**
 * Driftgrav-grade Claude-style dark Summary Bottom Sheet (`Summary` / `ملخص` / `Résumé`):
 * - Drag handle, localized title, close `X` button.
 * - Vertical timeline connected by a thin subtle line:
 *   - Thinking steps: subtle grey dot + one concise deduplicated sentence.
 *   - Tool/Search/Creation steps: category icon + bold title + chevron; tapping expands structured input & output.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun TimelineSummaryBottomSheet(
    steps: List<app.yfactory.nativeapp.data.remote.TimelineStep>,
    sources: List<TurnSource>,
    languageCode: String = "fr",
    onDismiss: () -> Unit,
) {
    val context = LocalContext.current
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = false)
    val sheetTitle = when (languageCode.lowercase()) {
        "ar" -> "ملخص"
        "en" -> "Summary"
        else -> "Résumé"
    }
    var expandedIds by remember { mutableStateOf<Set<String>>(emptySet()) }

    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = sheetState,
        shape = app.yfactory.nativeapp.theme.YFShapes.Sheet,
        containerColor = app.yfactory.nativeapp.theme.SheetSurface,
        contentColor = TextPrimary,
        scrimColor = app.yfactory.nativeapp.theme.ScrimColor,
        dragHandle = { app.yfactory.nativeapp.ui.components.YFactoryDragHandle() },
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .navigationBarsPadding()
                .padding(bottom = 20.dp),
        ) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 20.dp, vertical = 4.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween,
            ) {
                Text(
                    text = sheetTitle,
                    style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.SemiBold),
                    color = TextPrimary,
                )
                Box(
                    modifier = Modifier
                        .size(34.dp)
                        .clip(CircleShape)
                        .background(ObsidianCard)
                        .border(0.6.dp, ObsidianBorder, CircleShape)
                        .clickable { onDismiss() },
                    contentAlignment = Alignment.Center,
                ) {
                    Icon(
                        imageVector = app.yfactory.nativeapp.ui.components.YFIcons.Close,
                        contentDescription = "Fermer",
                        tint = TextSecondary,
                        modifier = Modifier.size(16.dp),
                    )
                }
            }

            Spacer(modifier = Modifier.height(8.dp))
            HorizontalDivider(thickness = 0.5.dp, color = ObsidianBorder)

            LazyColumn(
                modifier = Modifier
                    .fillMaxWidth()
                    .heightIn(max = 500.dp)
                    .padding(horizontal = 18.dp, vertical = 14.dp),
                verticalArrangement = Arrangement.spacedBy(0.dp),
            ) {
                items(
                    count = steps.size,
                    key = { idx -> "${steps[idx].id}_$idx" },
                ) { idx ->
                    val step = steps[idx]
                    val isLast = idx == steps.lastIndex
                    val isExpanded = step.id in expandedIds
                    TimelineVerticalRow(
                        step = step,
                        isLast = isLast,
                        isExpanded = isExpanded,
                        languageCode = languageCode,
                        onToggleExpand = {
                            if (step.isExpandable) {
                                expandedIds = if (isExpanded) expandedIds - step.id else expandedIds + step.id
                            }
                        },
                    )
                }

                if (sources.isNotEmpty()) {
                    item(key = "timeline_sources_hdr") {
                        Text(
                            text = when (languageCode.lowercase()) {
                                "ar" -> "المصادر (${sources.size})"
                                else -> "Sources (${sources.size})"
                            },
                            style = MaterialTheme.typography.labelMedium.copy(fontWeight = FontWeight.SemiBold),
                            color = GoldPrimary,
                            modifier = Modifier.padding(top = 14.dp, bottom = 8.dp),
                        )
                    }
                    items(sources, key = { "act_src_${it.id}" }) { src ->
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(bottom = 8.dp)
                                .clip(app.yfactory.nativeapp.theme.YFShapes.CardCompact)
                                .background(ObsidianCard)
                                .border(0.5.dp, ObsidianBorder, app.yfactory.nativeapp.theme.YFShapes.CardCompact)
                                .clickable {
                                    val safe = SafeUrlUtils.sanitizePublicSearchUrl(src.url) ?: return@clickable
                                    runCatching {
                                        context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(safe)))
                                    }
                                }
                                .padding(12.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(10.dp),
                        ) {
                            Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                                Text(src.domain, style = MaterialTheme.typography.labelSmall, color = GoldPrimary, maxLines = 1)
                                Text(src.title, style = MaterialTheme.typography.bodySmall, color = TextPrimary, maxLines = 2, overflow = TextOverflow.Ellipsis)
                            }
                            Icon(Icons.Rounded.OpenInNew, null, tint = TextTertiary, modifier = Modifier.size(15.dp))
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun TimelineVerticalRow(
    step: app.yfactory.nativeapp.data.remote.TimelineStep,
    isLast: Boolean,
    isExpanded: Boolean,
    languageCode: String,
    onToggleExpand: () -> Unit,
) {
    val isAr = languageCode.equals("ar", ignoreCase = true)
    val isEn = languageCode.equals("en", ignoreCase = true)
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .then(
                if (step.isExpandable) {
                    Modifier
                        .clip(RoundedCornerShape(10.dp))
                        .clickable(onClick = onToggleExpand)
                } else Modifier,
            )
            .padding(vertical = 2.dp),
        verticalAlignment = Alignment.Top,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        // Left timeline rail: dot/icon + thin vertical connecting line
        Column(
            horizontalAlignment = Alignment.CenterHorizontally,
            modifier = Modifier.width(20.dp),
        ) {
            Box(
                modifier = Modifier.size(20.dp),
                contentAlignment = Alignment.Center,
            ) {
                when {
                    step.status == "running" -> {
                        if (step.isThinking) {
                            OrbitPairLoader(size = 14.dp, color = GoldPrimary)
                        } else {
                            BrokenRingLoader(size = 14.dp, color = GoldPrimary)
                        }
                    }
                    step.isThinking -> {
                        Box(
                            modifier = Modifier
                                .size(6.dp)
                                .clip(CircleShape)
                                .background(TextTertiary.copy(alpha = 0.72f)),
                        )
                    }
                    else -> {
                        val icon = when (step.kind) {
                            "search" -> Icons.Rounded.Search
                            "file" -> Icons.Rounded.Description
                            "video" -> app.yfactory.nativeapp.ui.components.YFIcons.Clapperboard
                            "book" -> app.yfactory.nativeapp.ui.components.YFIcons.BookOpen
                            "notes" -> app.yfactory.nativeapp.ui.components.YFIcons.Mic
                            "image" -> app.yfactory.nativeapp.ui.components.YFIcons.ImageIcon
                            else -> Icons.Rounded.AutoAwesome
                        }
                        Icon(
                            imageVector = icon,
                            contentDescription = null,
                            tint = if (step.status == "error") app.yfactory.nativeapp.theme.StatusRed else TextSecondary,
                            modifier = Modifier.size(15.dp),
                        )
                    }
                }
            }
            if (!isLast) {
                Box(
                    modifier = Modifier
                        .width(1.dp)
                        .height(if (isExpanded) 52.dp else 22.dp)
                        .background(ObsidianBorder.copy(alpha = 0.85f)),
                )
            }
        }

        // Right step content
        Column(
            modifier = Modifier
                .weight(1f)
                .padding(bottom = if (isLast) 4.dp else 10.dp),
            verticalArrangement = Arrangement.spacedBy(5.dp),
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                Text(
                    text = step.title,
                    style = if (step.isThinking) {
                        MaterialTheme.typography.bodySmall.copy(
                            fontSize = 13.sp,
                            lineHeight = 19.sp,
                            fontWeight = FontWeight.Normal,
                            textDirection = androidx.compose.ui.text.style.TextDirection.Content,
                        )
                    } else {
                        MaterialTheme.typography.bodySmall.copy(
                            fontSize = 13.5.sp,
                            lineHeight = 19.sp,
                            fontWeight = FontWeight.SemiBold,
                            textDirection = androidx.compose.ui.text.style.TextDirection.Content,
                        )
                    },
                    color = when {
                        step.status == "error" -> app.yfactory.nativeapp.theme.StatusRed
                        step.isThinking -> TextSecondary
                        else -> TextPrimary
                    },
                    modifier = Modifier.weight(1f),
                )
                if (step.isExpandable) {
                    Icon(
                        imageVector = if (isExpanded) Icons.Rounded.ExpandLess else Icons.Rounded.ChevronRight,
                        contentDescription = null,
                        tint = TextTertiary,
                        modifier = Modifier.size(16.dp),
                    )
                }
            }

            AnimatedVisibility(
                visible = isExpanded && step.isExpandable,
                enter = expandVertically() + fadeIn(),
                exit = shrinkVertically() + fadeOut(),
            ) {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(10.dp))
                        .background(ObsidianCard)
                        .border(0.6.dp, ObsidianBorder, RoundedCornerShape(10.dp))
                        .padding(10.dp),
                    verticalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    if (!step.inputSummary.isNullOrBlank()) {
                        Text(
                            text = if (isAr) "المدخلات" else if (isEn) "Input" else "Entrée",
                            style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.SemiBold),
                            color = TextTertiary,
                        )
                        Text(
                            text = step.inputSummary,
                            style = MaterialTheme.typography.labelSmall.copy(
                                fontFamily = androidx.compose.ui.text.font.FontFamily.Monospace,
                                lineHeight = 16.sp,
                            ),
                            color = TextSecondary,
                        )
                    }
                    if (!step.outputSummary.isNullOrBlank()) {
                        Text(
                            text = if (isAr) "النتيجة" else if (isEn) "Output" else "Résultat",
                            style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.SemiBold),
                            color = if (step.status == "error") app.yfactory.nativeapp.theme.StatusRed else GoldPrimary,
                        )
                        Text(
                            text = step.outputSummary,
                            style = MaterialTheme.typography.bodySmall.copy(
                                fontSize = 12.sp,
                                lineHeight = 17.sp,
                                textDirection = androidx.compose.ui.text.style.TextDirection.Content,
                            ),
                            color = TextPrimary,
                        )
                    }
                }
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ActivitySummaryBottomSheet(
    summary: ActivitySummary,
    sources: List<TurnSource>,
    onDismiss: () -> Unit,
) {
    val mapped = remember(summary) {
        summary.steps.map { s ->
            app.yfactory.nativeapp.data.remote.TimelineStep(
                id = s.id,
                kind = when (s.type) {
                    "thinking", "planning" -> "thinking"
                    "web_search" -> "search"
                    "page_read" -> "file"
                    else -> app.yfactory.nativeapp.data.remote.TimelineAccumulator.normalizeCategory(s.type, s.label)
                },
                title = s.label,
                status = s.status,
                outputSummary = s.detail,
            )
        }
    }
    TimelineSummaryBottomSheet(
        steps = mapped,
        sources = sources,
        onDismiss = onDismiss,
    )
}

@Composable
fun SourcesPillButton(
    sourcesCount: Int,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    sources: List<TurnSource> = emptyList(),
) {
    val distinctDomains = remember(sources) {
        sources.map { it.domain.removePrefix("www.").lowercase() }
            .filter { it.isNotBlank() }
            .distinct()
            .take(3)
    }
    val badgeColors = remember {
        listOf(
            Color(0xFF3B82F6),
            Color(0xFF10B981),
            Color(0xFFE5A93B),
        )
    }

    Row(
        modifier = modifier
            .clip(RoundedCornerShape(100.dp))
            .background(ObsidianCard)
            .border(0.6.dp, ObsidianBorder, RoundedCornerShape(100.dp))
            .clickable { onClick() }
            .padding(horizontal = 11.dp, vertical = 6.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(7.dp),
    ) {
        if (distinctDomains.isNotEmpty()) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy((-5).dp),
            ) {
                distinctDomains.forEachIndexed { idx, domain ->
                    val letter = domain.firstOrNull()?.uppercaseChar()?.toString() ?: "W"
                    val tint = badgeColors[idx % badgeColors.size]
                    Box(
                        modifier = Modifier
                            .size(18.dp)
                            .clip(CircleShape)
                            .background(tint.copy(alpha = 0.22f))
                            .border(1.dp, ObsidianCard, CircleShape),
                        contentAlignment = Alignment.Center,
                    ) {
                        Text(
                            text = letter,
                            style = MaterialTheme.typography.labelSmall.copy(
                                fontSize = 9.sp,
                                fontWeight = FontWeight.Bold,
                            ),
                            color = tint,
                            maxLines = 1,
                        )
                    }
                }
            }
        } else {
            Icon(
                imageVector = Icons.Rounded.Language,
                contentDescription = null,
                tint = GoldPrimary,
                modifier = Modifier.size(14.dp),
            )
        }
        Text(
            text = "$sourcesCount source${if (sourcesCount > 1) "s" else ""}",
            style = MaterialTheme.typography.labelMedium.copy(fontWeight = FontWeight.Medium),
            color = TextPrimary,
        )
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun SourcesBottomSheet(
    sources: List<TurnSource>,
    highlightedIndex: Int?,
    onDismiss: () -> Unit,
) {
    val context = LocalContext.current
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = false)

    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = sheetState,
        shape = app.yfactory.nativeapp.theme.YFShapes.Sheet,
        containerColor = app.yfactory.nativeapp.theme.SheetSurface,
        contentColor = TextPrimary,
        scrimColor = app.yfactory.nativeapp.theme.ScrimColor,
        dragHandle = { app.yfactory.nativeapp.ui.components.YFactoryDragHandle() },
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .navigationBarsPadding()
                .padding(bottom = 14.dp),
        ) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 20.dp, vertical = 4.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween,
            ) {
                Text(
                    text = "Sources (${sources.size})",
                    style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.SemiBold),
                    color = TextPrimary,
                )
                val officialCount = sources.count { it.isOfficial }
                if (officialCount > 0) {
                    Box(
                        modifier = Modifier
                            .clip(RoundedCornerShape(100.dp))
                            .background(StatusGreen.copy(alpha = 0.14f))
                            .padding(horizontal = 9.dp, vertical = 3.dp),
                    ) {
                        Text(
                            text = "$officialCount officielle${if (officialCount > 1) "s" else ""}",
                            style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.SemiBold),
                            color = StatusGreen,
                        )
                    }
                }
            }

            Spacer(modifier = Modifier.height(8.dp))
            HorizontalDivider(thickness = 0.5.dp, color = ObsidianBorder)

            LazyColumn(
                modifier = Modifier
                    .fillMaxWidth()
                    .heightIn(max = 460.dp)
                    .padding(horizontal = 14.dp, vertical = 10.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                items(sources, key = { it.id }) { src ->
                    val isHighlighted = highlightedIndex != null && src.index == highlightedIndex
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(14.dp))
                            .background(if (isHighlighted) GoldContainer else ObsidianCard)
                            .border(
                                1.dp,
                                if (isHighlighted) GoldPrimary else ObsidianBorder,
                                RoundedCornerShape(14.dp),
                            )
                            .clickable {
                                val safe = SafeUrlUtils.sanitizePublicSearchUrl(src.url) ?: return@clickable
                                runCatching {
                                    context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(safe)))
                                }
                            }
                            .padding(12.dp),
                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                        verticalAlignment = Alignment.Top,
                    ) {
                        // Number index badge
                        Box(
                            modifier = Modifier
                                .size(24.dp)
                                .clip(CircleShape)
                                .background(if (isHighlighted || src.citedInText) GoldContainer else ObsidianRaised),
                            contentAlignment = Alignment.Center,
                        ) {
                            Text(
                                text = "${src.index}",
                                style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.Bold),
                                color = if (isHighlighted || src.citedInText) GoldPrimary else TextSecondary,
                            )
                        }

                        Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(6.dp),
                            ) {
                                Text(
                                    text = src.domain,
                                    style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.Medium),
                                    color = GoldPrimary,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                )
                                if (src.isOfficial) {
                                    Box(
                                        modifier = Modifier
                                            .clip(RoundedCornerShape(6.dp))
                                            .background(StatusGreen.copy(alpha = 0.14f))
                                            .padding(horizontal = 5.dp, vertical = 1.dp),
                                    ) {
                                        Text(
                                            text = "Officiel",
                                            style = MaterialTheme.typography.labelSmall.copy(
                                                fontSize = 9.5.sp,
                                                fontWeight = FontWeight.SemiBold,
                                            ),
                                            color = StatusGreen,
                                        )
                                    }
                                }
                                val date = src.updatedDate ?: src.publishedDate
                                if (!date.isNullOrBlank()) {
                                    Text(
                                        text = date,
                                        style = MaterialTheme.typography.labelSmall.copy(fontSize = 10.sp),
                                        color = TextTertiary,
                                    )
                                }
                            }
                            Text(
                                text = src.title,
                                style = MaterialTheme.typography.bodyMedium.copy(fontWeight = FontWeight.Medium),
                                color = TextPrimary,
                                maxLines = 2,
                                overflow = TextOverflow.Ellipsis,
                            )
                            if (!src.snippet.isNullOrBlank()) {
                                Text(
                                    text = src.snippet,
                                    style = MaterialTheme.typography.bodySmall,
                                    color = TextSecondary,
                                    maxLines = 2,
                                    overflow = TextOverflow.Ellipsis,
                                )
                            }
                        }

                        Icon(
                            imageVector = Icons.Rounded.OpenInNew,
                            contentDescription = "Ouvrir",
                            tint = TextTertiary,
                            modifier = Modifier.size(15.dp),
                        )
                    }
                }
            }
        }
    }
}

@Composable
fun FollowUpCardsColumn(
    followUps: List<String>,
    onSelectFollowUp: (String) -> Unit,
    modifier: Modifier = Modifier,
) {
    if (followUps.isEmpty()) return
    Column(
        modifier = modifier
            .fillMaxWidth()
            .padding(top = 8.dp),
        verticalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        followUps.take(3).forEach { question ->
            val isRtl = remember(question) { MarkdownParser.isRtlText(question) }
            CompositionLocalProvider(
                LocalLayoutDirection provides if (isRtl) LayoutDirection.Rtl else LayoutDirection.Ltr,
            ) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(12.dp))
                        .background(ObsidianCard)
                        .border(1.dp, ObsidianBorder, RoundedCornerShape(12.dp))
                        .clickable { onSelectFollowUp(question) }
                        .padding(horizontal = 12.dp, vertical = 10.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    Icon(
                        imageVector = Icons.Rounded.SubdirectoryArrowRight,
                        contentDescription = null,
                        tint = GoldPrimary,
                        modifier = Modifier.size(15.dp),
                    )
                    Text(
                        text = question,
                        style = MaterialTheme.typography.bodySmall.copy(
                            color = TextPrimary,
                            fontWeight = FontWeight.Medium,
                        ),
                        maxLines = 2,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.weight(1f),
                    )
                }
            }
        }
    }
}
