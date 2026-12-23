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
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import app.yfactory.nativeapp.theme.CodeBlockBg
import app.yfactory.nativeapp.theme.CodeHeaderBg
import app.yfactory.nativeapp.theme.GoldPrimary
import app.yfactory.nativeapp.theme.MonospaceStyle
import app.yfactory.nativeapp.theme.ObsidianBorder
import app.yfactory.nativeapp.theme.ObsidianCard
import app.yfactory.nativeapp.theme.ObsidianRaised
import app.yfactory.nativeapp.theme.TextPrimary
import app.yfactory.nativeapp.theme.TextSecondary
import app.yfactory.nativeapp.theme.TextTertiary
import kotlinx.coroutines.delay

@Composable
fun StreamingMarkdownText(
    markdown: String,
    modifier: Modifier = Modifier,
) {
    val blocks = remember(markdown) { MarkdownParser.parseBlocks(markdown) }

    Column(
        modifier = modifier.fillMaxWidth(),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        blocks.forEach { block ->
            when (block) {
                is MarkdownBlock.Heading -> HeadingBlock(block)
                is MarkdownBlock.Paragraph -> ParagraphBlock(block.text)
                is MarkdownBlock.CodeBlock -> CodeBlockCard(block)
                is MarkdownBlock.BulletItem -> BulletItemBlock(block)
                is MarkdownBlock.NumberedItem -> NumberedItemBlock(block)
                is MarkdownBlock.BlockQuote -> BlockQuoteCard(block)
                is MarkdownBlock.Table -> MarkdownTableBlock(block)
                MarkdownBlock.HorizontalRule -> HorizontalDivider(
                    modifier = Modifier.padding(vertical = 4.dp),
                    thickness = 1.dp,
                    color = ObsidianBorder,
                )
            }
        }
    }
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
private fun HeadingBlock(block: MarkdownBlock.Heading) {
    val style = when (block.level) {
        1 -> MaterialTheme.typography.titleLarge.copy(fontSize = 20.sp, lineHeight = 26.sp)
        2 -> MaterialTheme.typography.titleMedium.copy(fontSize = 17.5.sp, lineHeight = 23.sp)
        else -> MaterialTheme.typography.titleSmall.copy(fontSize = 15.5.sp, fontWeight = FontWeight.SemiBold)
    }
    RtlAwareBlock(block.text) {
        Text(
            text = buildInlineAnnotatedString(block.text),
            style = style,
            color = TextPrimary,
            modifier = Modifier
                .fillMaxWidth()
                .padding(top = 4.dp),
        )
    }
}

@Composable
private fun ParagraphBlock(text: String) {
    RtlAwareBlock(text) {
        Text(
            text = buildInlineAnnotatedString(text),
            style = MaterialTheme.typography.bodyLarge,
            color = TextPrimary,
            modifier = Modifier.fillMaxWidth(),
        )
    }
}

@Composable
private fun BulletItemBlock(block: MarkdownBlock.BulletItem) {
    RtlAwareBlock(block.text) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(start = (block.indent * 14).dp),
            verticalAlignment = Alignment.Top,
        ) {
            Text(
                text = "•",
                style = MaterialTheme.typography.bodyLarge.copy(fontWeight = FontWeight.Bold),
                color = GoldPrimary,
                modifier = Modifier.padding(end = 8.dp),
            )
            Text(
                text = buildInlineAnnotatedString(block.text),
                style = MaterialTheme.typography.bodyLarge,
                color = TextPrimary,
                modifier = Modifier.weight(1f),
            )
        }
    }
}

@Composable
private fun NumberedItemBlock(block: MarkdownBlock.NumberedItem) {
    RtlAwareBlock(block.text) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.Top,
        ) {
            Text(
                text = "${block.number}.",
                style = MaterialTheme.typography.bodyLarge.copy(fontWeight = FontWeight.SemiBold),
                color = GoldPrimary,
                modifier = Modifier.padding(end = 8.dp),
            )
            Text(
                text = buildInlineAnnotatedString(block.text),
                style = MaterialTheme.typography.bodyLarge,
                color = TextPrimary,
                modifier = Modifier.weight(1f),
            )
        }
    }
}

@Composable
private fun BlockQuoteCard(block: MarkdownBlock.BlockQuote) {
    RtlAwareBlock(block.text) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .height(IntrinsicSize.Min)
                .clip(RoundedCornerShape(10.dp))
                .background(ObsidianCard)
                .padding(end = 12.dp, top = 8.dp, bottom = 8.dp),
        ) {
            Box(
                modifier = Modifier
                    .width(3.dp)
                    .fillMaxHeight()
                    .background(GoldPrimary),
            )
            Spacer(modifier = Modifier.width(10.dp))
            Text(
                text = buildInlineAnnotatedString(block.text),
                style = MaterialTheme.typography.bodyMedium.copy(fontStyle = FontStyle.Italic),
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

    // Code blocks always render LTR for readability even inside RTL Arabic responses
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
                    style = MonospaceStyle,
                    color = TextPrimary,
                )
            }
        }
    }
}

@Composable
private fun MarkdownTableBlock(block: MarkdownBlock.Table) {
    val sample = block.headers.joinToString(" ")
    RtlAwareBlock(sample) {
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(12.dp))
                .border(1.dp, ObsidianBorder, RoundedCornerShape(12.dp))
                .horizontalScroll(rememberScrollState()),
        ) {
            Column {
                // Header row
                Row(
                    modifier = Modifier
                        .background(ObsidianRaised)
                        .padding(vertical = 8.dp),
                ) {
                    block.headers.forEach { header ->
                        Text(
                            text = buildInlineAnnotatedString(header),
                            style = MaterialTheme.typography.labelLarge.copy(fontWeight = FontWeight.SemiBold),
                            color = GoldPrimary,
                            modifier = Modifier
                                .widthIn(min = 96.dp, max = 220.dp)
                                .padding(horizontal = 12.dp),
                        )
                    }
                }
                HorizontalDivider(thickness = 1.dp, color = ObsidianBorder)
                block.rows.forEachIndexed { idx, row ->
                    Row(
                        modifier = Modifier
                            .background(if (idx % 2 == 0) CodeBlockBg else ObsidianCard)
                            .padding(vertical = 7.dp),
                    ) {
                        row.forEach { cell ->
                            Text(
                                text = buildInlineAnnotatedString(cell),
                                style = MaterialTheme.typography.bodyMedium,
                                color = TextPrimary,
                                modifier = Modifier
                                    .widthIn(min = 96.dp, max = 220.dp)
                                    .padding(horizontal = 12.dp),
                            )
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

@Composable
private fun buildInlineAnnotatedString(text: String): AnnotatedString {
    return remember(text) {
        val spans = MarkdownParser.parseInline(text)
        buildAnnotatedString {
            spans.forEach { span ->
                when (span) {
                    is InlineSpan.Plain -> append(span.text)
                    is InlineSpan.Bold -> withStyle(SpanStyle(fontWeight = FontWeight.SemiBold, color = TextPrimary)) {
                        append(span.text)
                    }
                    is InlineSpan.Italic -> withStyle(SpanStyle(fontStyle = FontStyle.Italic)) {
                        append(span.text)
                    }
                    is InlineSpan.BoldItalic -> withStyle(
                        SpanStyle(fontWeight = FontWeight.SemiBold, fontStyle = FontStyle.Italic),
                    ) {
                        append(span.text)
                    }
                    is InlineSpan.Code -> withStyle(
                        SpanStyle(
                            fontFamily = FontFamily.Monospace,
                            fontSize = 13.5.sp,
                            background = ObsidianRaised,
                            color = GoldPrimary,
                        ),
                    ) {
                        append(" ${span.text} ")
                    }
                    is InlineSpan.Strike -> withStyle(
                        SpanStyle(textDecoration = TextDecoration.LineThrough, color = TextTertiary),
                    ) {
                        append(span.text)
                    }
                    is InlineSpan.Link -> withStyle(
                        SpanStyle(
                            color = GoldPrimary,
                            textDecoration = TextDecoration.Underline,
                        ),
                    ) {
                        append(span.label)
                    }
                }
            }
        }
    }
}
