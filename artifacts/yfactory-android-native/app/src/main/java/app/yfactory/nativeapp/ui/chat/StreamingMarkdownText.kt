package app.yfactory.nativeapp.ui.chat

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.ContentCopy
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.VerticalDivider
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.LinkAnnotation
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextLinkStyles
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.style.TextDirection
import androidx.compose.ui.text.withLink
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import app.yfactory.nativeapp.data.ysearch.CitationUtils
import app.yfactory.nativeapp.data.ysearch.TurnSource
import app.yfactory.nativeapp.theme.CodeBlockBg
import app.yfactory.nativeapp.theme.CodeHeaderBg
import app.yfactory.nativeapp.theme.GoldPrimary
import app.yfactory.nativeapp.theme.MonospaceStyle
import app.yfactory.nativeapp.theme.ObsidianBorder
import app.yfactory.nativeapp.theme.ObsidianCard
import app.yfactory.nativeapp.theme.ObsidianRaised
import app.yfactory.nativeapp.theme.TextPrimary
import app.yfactory.nativeapp.theme.TextSecondary
import kotlinx.coroutines.delay

private val CITATION_CLUSTER_REGEX = Regex("(?:\\[\\d{1,2}(?:\\s*,\\s*\\d{1,2})*\\])+")

private object FinalizedMarkdownCache {
    private val cache = android.util.LruCache<String, List<MarkdownBlock>>(96)
    fun get(key: String): List<MarkdownBlock>? = cache.get(key)
    fun put(key: String, value: List<MarkdownBlock>) {
        if (key.length <= 64_000) {
            cache.put(key, value)
        }
    }
}

@Composable
fun StreamingMarkdownText(
    markdown: String,
    modifier: Modifier = Modifier,
    sources: List<TurnSource> = emptyList(),
    onCitationClick: ((Int) -> Unit)? = null,
    isStreaming: Boolean = false,
) {
    val sourceByIndex = remember(sources) { sources.associateBy { it.index } }

    if (isStreaming) {
        // Zero-jank streaming mode: NEVER re-parse full Markdown AST on the Main thread per chunk.
        // Settled paragraphs are parsed off-main-thread (Dispatchers.Default) only when a paragraph/fence closes;
        // the active growing tail renders as lightweight plain text with native BiDi direction.
        val (settledRaw, tailRaw) = remember(markdown) { splitSettledPrefixForStreaming(markdown) }
        val settledBlocks by androidx.compose.runtime.produceState(
            initialValue = FinalizedMarkdownCache.get(settledRaw) ?: emptyList(),
            key1 = settledRaw,
        ) {
            if (settledRaw.isEmpty()) {
                value = emptyList()
            } else {
                val cached = FinalizedMarkdownCache.get(settledRaw)
                if (cached != null) {
                    value = cached
                } else {
                    val parsed = kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.Default) {
                        MarkdownParser.parseBlocks(settledRaw)
                    }
                    FinalizedMarkdownCache.put(settledRaw, parsed)
                    value = parsed
                }
            }
        }

        Column(
            modifier = modifier.fillMaxWidth(),
            verticalArrangement = Arrangement.spacedBy(9.dp),
        ) {
            settledBlocks.forEachIndexed { idx, block ->
                androidx.compose.runtime.key("s_$idx") {
                    RenderMarkdownBlock(block, sourceByIndex, onCitationClick)
                }
            }
            if (tailRaw.isNotEmpty()) {
                StreamingPlainTailBlock(tailRaw)
            }
        }
        return
    }

    // Finalized message mode: instant LRU cache hit, or parse full Markdown AST off-main-thread on Dispatchers.Default.
    val cachedFinal = remember(markdown) { FinalizedMarkdownCache.get(markdown) }
    val parsedBlocks by androidx.compose.runtime.produceState(
        initialValue = cachedFinal ?: emptyList(),
        key1 = markdown,
    ) {
        if (markdown.isEmpty()) {
            value = emptyList()
        } else {
            val cached = FinalizedMarkdownCache.get(markdown)
            if (cached != null) {
                value = cached
            } else {
                val parsed = kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.Default) {
                    MarkdownParser.parseBlocks(markdown)
                }
                FinalizedMarkdownCache.put(markdown, parsed)
                value = parsed
            }
        }
    }

    Column(
        modifier = modifier.fillMaxWidth(),
        verticalArrangement = Arrangement.spacedBy(9.dp),
    ) {
        if (parsedBlocks.isEmpty() && markdown.isNotEmpty()) {
            // Instant lightweight fallback during the ~1ms off-main-thread parse so layout never flashes blank
            StreamingPlainTailBlock(markdown)
        } else {
            parsedBlocks.forEachIndexed { idx, block ->
                androidx.compose.runtime.key("f_$idx") {
                    RenderMarkdownBlock(block, sourceByIndex, onCitationClick)
                }
            }
        }
    }
}

@Composable
private fun StreamingPlainTailBlock(text: String) {
    RtlAwareBlock(text) {
        Text(
            text = text,
            style = MaterialTheme.typography.bodyLarge.copy(
                lineHeight = 23.sp,
                textDirection = TextDirection.Content,
            ),
            color = TextPrimary,
            modifier = Modifier.fillMaxWidth(),
        )
    }
}

@Composable
private fun RenderMarkdownBlock(
    block: MarkdownBlock,
    sourceByIndex: Map<Int, TurnSource>,
    onCitationClick: ((Int) -> Unit)?,
) {
    when (block) {
        is MarkdownBlock.Heading -> HeadingBlock(block, sourceByIndex, onCitationClick)
        is MarkdownBlock.Paragraph -> ParagraphBlock(block.text, sourceByIndex, onCitationClick)
        is MarkdownBlock.CodeBlock -> CodeBlockCard(block)
        is MarkdownBlock.BulletItem -> BulletItemBlock(block, sourceByIndex, onCitationClick)
        is MarkdownBlock.NumberedItem -> NumberedItemBlock(block, sourceByIndex, onCitationClick)
        is MarkdownBlock.BlockQuote -> BlockQuoteCard(block, sourceByIndex, onCitationClick)
        is MarkdownBlock.Table -> MarkdownTableBlock(block, sourceByIndex, onCitationClick)
        MarkdownBlock.HorizontalRule -> HorizontalDivider(
            modifier = Modifier.padding(vertical = 6.dp),
            thickness = 0.8.dp,
            color = ObsidianBorder,
        )
    }
}

/**
 * Splits markdown at the last safe top-level double-newline boundary outside any open code fence
 * so settled blocks never re-parse or recompose while the active tail (e.g. a long code block) streams.
 */
private fun splitSettledPrefixForStreaming(raw: String): Pair<String, String> {
    if (raw.length < 240) return "" to raw
    var inFence = false
    var lastSafeBoundary = -1
    var i = 0
    val len = raw.length
    while (i < len) {
        val lineEnd = raw.indexOf('\n', i).let { if (it < 0) len else it }
        val trimmedStart = skipLeadingSpaces(raw, i, lineEnd)
        if (trimmedStart + 2 < lineEnd &&
            raw[trimmedStart] == '`' &&
            raw[trimmedStart + 1] == '`' &&
            raw[trimmedStart + 2] == '`'
        ) {
            inFence = !inFence
            if (!inFence && lineEnd < len) {
                lastSafeBoundary = lineEnd + 1
            }
        } else if (!inFence && trimmedStart == lineEnd && i > 0) {
            // Blank line outside fence = safe settled block boundary
            lastSafeBoundary = if (lineEnd < len) lineEnd + 1 else lineEnd
        }
        i = if (lineEnd < len) lineEnd + 1 else len
    }
    return if (lastSafeBoundary in 1 until len) {
        raw.substring(0, lastSafeBoundary) to raw.substring(lastSafeBoundary)
    } else {
        "" to raw
    }
}

private fun skipLeadingSpaces(s: String, start: Int, end: Int): Int {
    var idx = start
    while (idx < end && (s[idx] == ' ' || s[idx] == '\t' || s[idx] == '\r')) idx++
    return idx
}

@Composable
private fun RtlAwareBlock(
    sampleText: String,
    content: @Composable () -> Unit,
) {
    val isRtl = remember(sampleText) { MarkdownParser.isRtlText(sampleText) }
    val dir = if (isRtl) LayoutDirection.Rtl else LayoutDirection.Ltr
    CompositionLocalProvider(LocalLayoutDirection provides dir) {
        content()
    }
}

@Composable
private fun HeadingBlock(
    block: MarkdownBlock.Heading,
    sourceByIndex: Map<Int, TurnSource>,
    onCitationClick: ((Int) -> Unit)?,
) {
    val style = when (block.level) {
        1 -> MaterialTheme.typography.titleLarge.copy(
            fontSize = 20.sp,
            lineHeight = 27.sp,
            fontWeight = FontWeight.Bold,
            textDirection = TextDirection.Content,
        )
        2 -> MaterialTheme.typography.titleMedium.copy(
            fontSize = 17.5.sp,
            lineHeight = 24.sp,
            fontWeight = FontWeight.SemiBold,
            textDirection = TextDirection.Content,
        )
        else -> MaterialTheme.typography.titleSmall.copy(
            fontSize = 15.5.sp,
            lineHeight = 22.sp,
            fontWeight = FontWeight.SemiBold,
            textDirection = TextDirection.Content,
        )
    }
    RtlAwareBlock(block.text) {
        Text(
            text = buildInlineAnnotatedString(block.text, sourceByIndex, onCitationClick),
            style = style,
            color = TextPrimary,
            modifier = Modifier
                .fillMaxWidth()
                .padding(top = if (block.level <= 2) 8.dp else 4.dp, bottom = 1.dp),
        )
    }
}

@Composable
private fun ParagraphBlock(
    text: String,
    sourceByIndex: Map<Int, TurnSource>,
    onCitationClick: ((Int) -> Unit)?,
) {
    val lines = remember(text) { text.split('\n') }
    if (lines.size > 1 && lines.any { MarkdownParser.isRtlText(it) } != lines.all { MarkdownParser.isRtlText(it) }) {
        // Mixed RTL + LTR lines inside one paragraph: render each directional line cleanly with TextDirection.Content
        Column(
            modifier = Modifier.fillMaxWidth(),
            verticalArrangement = Arrangement.spacedBy(4.dp),
        ) {
            lines.forEach { line ->
                if (line.isNotBlank()) {
                    RtlAwareBlock(line) {
                        Text(
                            text = buildInlineAnnotatedString(line, sourceByIndex, onCitationClick),
                            style = MaterialTheme.typography.bodyLarge.copy(
                                lineHeight = 23.sp,
                                textDirection = TextDirection.Content,
                            ),
                            color = TextPrimary,
                            modifier = Modifier.fillMaxWidth(),
                        )
                    }
                }
            }
        }
    } else {
        RtlAwareBlock(text) {
            Text(
                text = buildInlineAnnotatedString(text, sourceByIndex, onCitationClick),
                style = MaterialTheme.typography.bodyLarge.copy(
                    lineHeight = 23.sp,
                    textDirection = TextDirection.Content,
                ),
                color = TextPrimary,
                modifier = Modifier.fillMaxWidth(),
            )
        }
    }
}

@Composable
private fun BulletItemBlock(
    block: MarkdownBlock.BulletItem,
    sourceByIndex: Map<Int, TurnSource>,
    onCitationClick: ((Int) -> Unit)?,
) {
    RtlAwareBlock(block.text) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(start = (block.indent * 16 + 2).dp, top = 1.dp, bottom = 1.dp),
            verticalAlignment = Alignment.Top,
        ) {
            Text(
                text = "•",
                style = MaterialTheme.typography.bodyLarge.copy(fontWeight = FontWeight.Bold, lineHeight = 23.sp),
                color = GoldPrimary,
                modifier = Modifier.padding(end = 9.dp),
            )
            Text(
                text = buildInlineAnnotatedString(block.text, sourceByIndex, onCitationClick),
                style = MaterialTheme.typography.bodyLarge.copy(
                    lineHeight = 23.sp,
                    textDirection = TextDirection.Content,
                ),
                color = TextPrimary,
                modifier = Modifier.weight(1f),
            )
        }
    }
}

@Composable
private fun NumberedItemBlock(
    block: MarkdownBlock.NumberedItem,
    sourceByIndex: Map<Int, TurnSource>,
    onCitationClick: ((Int) -> Unit)?,
) {
    RtlAwareBlock(block.text) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(start = 2.dp, top = 1.dp, bottom = 1.dp),
            verticalAlignment = Alignment.Top,
        ) {
            Text(
                text = "${block.number}.",
                style = MaterialTheme.typography.bodyLarge.copy(
                    fontWeight = FontWeight.SemiBold,
                    lineHeight = 23.sp,
                ),
                color = GoldPrimary,
                modifier = Modifier.padding(end = 8.dp),
            )
            Text(
                text = buildInlineAnnotatedString(block.text, sourceByIndex, onCitationClick),
                style = MaterialTheme.typography.bodyLarge.copy(
                    lineHeight = 23.sp,
                    textDirection = TextDirection.Content,
                ),
                color = TextPrimary,
                modifier = Modifier.weight(1f),
            )
        }
    }
}

@Composable
private fun BlockQuoteCard(
    block: MarkdownBlock.BlockQuote,
    sourceByIndex: Map<Int, TurnSource>,
    onCitationClick: ((Int) -> Unit)?,
) {
    RtlAwareBlock(block.text) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .height(IntrinsicSize.Min)
                .clip(RoundedCornerShape(10.dp))
                .background(ObsidianCard)
                .border(0.5.dp, ObsidianBorder, RoundedCornerShape(10.dp))
                .padding(end = 12.dp, top = 9.dp, bottom = 9.dp),
        ) {
            Box(
                modifier = Modifier
                    .width(3.dp)
                    .fillMaxHeight()
                    .background(GoldPrimary),
            )
            Spacer(modifier = Modifier.width(10.dp))
            Text(
                text = buildInlineAnnotatedString(block.text, sourceByIndex, onCitationClick),
                style = MaterialTheme.typography.bodyMedium.copy(
                    fontStyle = FontStyle.Italic,
                    lineHeight = 21.sp,
                    textDirection = TextDirection.Content,
                ),
                color = TextSecondary,
                modifier = Modifier.weight(1f),
            )
        }
    }
}

@Composable
private fun CodeBlockCard(block: MarkdownBlock.CodeBlock) {
    val clipboard = LocalClipboardManager.current
    var copied by remember { mutableStateOf(false) }

    LaunchedEffect(copied) {
        if (copied) {
            delay(1800)
            copied = false
        }
    }

    CompositionLocalProvider(LocalLayoutDirection provides LayoutDirection.Ltr) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(14.dp))
                .background(CodeBlockBg)
                .border(1.dp, ObsidianBorder, RoundedCornerShape(14.dp)),
        ) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .background(CodeHeaderBg)
                    .padding(horizontal = 12.dp, vertical = 7.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween,
            ) {
                Text(
                    text = block.language.ifBlank { "code" }.lowercase(),
                    style = MaterialTheme.typography.labelMedium,
                    color = TextSecondary,
                    fontFamily = FontFamily.Monospace,
                )
                Row(
                    modifier = Modifier
                        .clip(RoundedCornerShape(8.dp))
                        .clickable {
                            clipboard.setText(AnnotatedString(block.code))
                            copied = true
                        }
                        .padding(horizontal = 8.dp, vertical = 3.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(4.dp),
                ) {
                    Icon(
                        imageVector = if (copied) Icons.Rounded.Check else Icons.Rounded.ContentCopy,
                        contentDescription = "Copier le code",
                        tint = if (copied) GoldPrimary else TextSecondary,
                        modifier = Modifier.size(14.dp),
                    )
                    Text(
                        text = if (copied) "Copié" else "Copier",
                        style = MaterialTheme.typography.labelSmall,
                        color = if (copied) GoldPrimary else TextSecondary,
                    )
                }
            }
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .horizontalScroll(rememberScrollState())
                    .padding(12.dp),
            ) {
                Text(
                    text = block.code,
                    style = MonospaceStyle.copy(textDirection = TextDirection.Ltr),
                    color = TextPrimary,
                    softWrap = false,
                )
            }
        }
    }
}

@Composable
private fun MarkdownTableBlock(
    block: MarkdownBlock.Table,
    sourceByIndex: Map<Int, TurnSource>,
    onCitationClick: ((Int) -> Unit)?,
) {
    val sample = (block.headers + block.rows.flatten()).joinToString(" ")
    val colCount = maxOf(block.headers.size, block.rows.maxOfOrNull { it.size } ?: 0)
    if (colCount == 0) return

    // Compute balanced fixed column widths per column so cells never overlap across rows
    val colWidths = remember(block) {
        List(colCount) { colIdx ->
            val headerLen = block.headers.getOrNull(colIdx)?.length ?: 0
            val maxCellLen = block.rows.maxOfOrNull { it.getOrNull(colIdx)?.length ?: 0 } ?: 0
            val maxChars = maxOf(headerLen, maxCellLen)
            when {
                maxChars <= 8 -> 92.dp
                maxChars <= 18 -> 136.dp
                maxChars <= 34 -> 182.dp
                else -> 228.dp
            }
        }
    }

    RtlAwareBlock(sample) {
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(12.dp))
                .background(CodeBlockBg)
                .border(0.8.dp, ObsidianBorder, RoundedCornerShape(12.dp))
                .horizontalScroll(rememberScrollState()),
        ) {
            Column(modifier = Modifier.width(IntrinsicSize.Max)) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(IntrinsicSize.Max)
                        .background(ObsidianRaised),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    for (c in 0 until colCount) {
                        val header = block.headers.getOrNull(c).orEmpty()
                        Box(
                            modifier = Modifier
                                .width(colWidths[c])
                                .fillMaxHeight()
                                .padding(horizontal = 12.dp, vertical = 9.dp),
                            contentAlignment = Alignment.CenterStart,
                        ) {
                            Text(
                                text = buildInlineAnnotatedString(header, sourceByIndex, onCitationClick),
                                style = MaterialTheme.typography.labelLarge.copy(
                                    fontWeight = FontWeight.SemiBold,
                                    textDirection = TextDirection.Content,
                                ),
                                color = GoldPrimary,
                            )
                        }
                        if (c < colCount - 1) {
                            VerticalDivider(thickness = 0.5.dp, color = ObsidianBorder)
                        }
                    }
                }
                HorizontalDivider(thickness = 0.8.dp, color = ObsidianBorder)
                block.rows.forEachIndexed { idx, row ->
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(IntrinsicSize.Max)
                            .background(if (idx % 2 == 0) CodeBlockBg else ObsidianCard),
                        verticalAlignment = Alignment.Top,
                    ) {
                        for (c in 0 until colCount) {
                            val cell = row.getOrNull(c).orEmpty()
                            Box(
                                modifier = Modifier
                                    .width(colWidths[c])
                                    .fillMaxHeight()
                                    .padding(horizontal = 12.dp, vertical = 8.dp),
                                contentAlignment = Alignment.CenterStart,
                            ) {
                                Text(
                                    text = buildInlineAnnotatedString(cell, sourceByIndex, onCitationClick),
                                    style = MaterialTheme.typography.bodyMedium.copy(
                                        lineHeight = 20.sp,
                                        textDirection = TextDirection.Content,
                                    ),
                                    color = TextPrimary,
                                )
                            }
                            if (c < colCount - 1) {
                                VerticalDivider(thickness = 0.5.dp, color = ObsidianBorder)
                            }
                        }
                    }
                    if (idx < block.rows.lastIndex) {
                        HorizontalDivider(thickness = 0.5.dp, color = ObsidianBorder)
                    }
                }
            }
        }
    }
}

private fun AnnotatedString.Builder.appendPlainWithCitations(
    text: String,
    sourceByIndex: Map<Int, TurnSource>,
    palette: app.yfactory.nativeapp.theme.YFactoryColorPalette,
    onCitationClick: ((Int) -> Unit)?,
) {
    if (sourceByIndex.isEmpty() || !text.contains('[')) {
        append(text)
        return
    }
    var lastEnd = 0
    CITATION_CLUSTER_REGEX.findAll(text).forEach { match ->
        if (match.range.first > lastEnd) {
            append(text.substring(lastEnd, match.range.first))
        }
        val indices = CitationUtils.parseCitationCluster(match.value)
        val firstSource = indices.firstNotNullOfOrNull { sourceByIndex[it] }
        if (firstSource == null) {
            append(match.value)
        } else {
            val extraCount = indices.count { it in sourceByIndex } - 1
            val domainLabel = firstSource.publisherLabel.ifBlank { firstSource.domain }.take(22)
            val badgeLabel = if (extraCount > 0) "\u00A0$domainLabel +$extraCount\u00A0" else "\u00A0$domainLabel\u00A0"
            val pillStyle = SpanStyle(
                color = palette.goldPrimary,
                background = palette.goldContainer,
                fontSize = 11.sp,
                fontWeight = FontWeight.Medium,
            )
            append(" ")
            if (onCitationClick != null) {
                val clickIndex = firstSource.index
                withLink(
                    LinkAnnotation.Clickable(
                        tag = "cite_$clickIndex",
                        styles = TextLinkStyles(style = pillStyle),
                        linkInteractionListener = { onCitationClick(clickIndex) },
                    ),
                ) {
                    append(badgeLabel)
                }
            } else {
                withStyle(pillStyle) {
                    append(badgeLabel)
                }
            }
            append(" ")
        }
        lastEnd = match.range.last + 1
    }
    if (lastEnd < text.length) {
        append(text.substring(lastEnd))
    }
}

@Composable
private fun buildInlineAnnotatedString(
    text: String,
    sourceByIndex: Map<Int, TurnSource>,
    onCitationClick: ((Int) -> Unit)?,
): AnnotatedString {
    val palette = app.yfactory.nativeapp.theme.LocalYFactoryColors.current
    return remember(text, sourceByIndex, palette) {
        val spans = MarkdownParser.parseInline(text)
        buildAnnotatedString {
            spans.forEach { span ->
                when (span) {
                    is InlineSpan.Plain -> appendPlainWithCitations(span.text, sourceByIndex, palette, onCitationClick)
                    is InlineSpan.Bold -> withStyle(SpanStyle(fontWeight = FontWeight.SemiBold, color = palette.textPrimary)) {
                        appendPlainWithCitations(span.text, sourceByIndex, palette, onCitationClick)
                    }
                    is InlineSpan.Italic -> withStyle(SpanStyle(fontStyle = FontStyle.Italic)) {
                        appendPlainWithCitations(span.text, sourceByIndex, palette, onCitationClick)
                    }
                    is InlineSpan.BoldItalic -> withStyle(
                        SpanStyle(fontWeight = FontWeight.SemiBold, fontStyle = FontStyle.Italic),
                    ) {
                        appendPlainWithCitations(span.text, sourceByIndex, palette, onCitationClick)
                    }
                    is InlineSpan.Code -> withStyle(
                        SpanStyle(
                            fontFamily = FontFamily.Monospace,
                            fontSize = 13.5.sp,
                            background = palette.raised,
                            color = palette.goldPrimary,
                        ),
                    ) {
                        append("\u00A0${span.text}\u00A0")
                    }
                    is InlineSpan.Strike -> withStyle(
                        SpanStyle(textDecoration = TextDecoration.LineThrough, color = palette.textTertiary),
                    ) {
                        append(span.text)
                    }
                    is InlineSpan.Link -> withLink(
                        LinkAnnotation.Url(
                            url = span.url,
                            styles = TextLinkStyles(
                                style = SpanStyle(
                                    color = palette.goldPrimary,
                                    textDecoration = TextDecoration.Underline,
                                ),
                            ),
                        ),
                    ) {
                        append(span.label)
                    }
                }
            }
        }
    }
}
