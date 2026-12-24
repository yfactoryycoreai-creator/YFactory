package app.yfactory.nativeapp.ui.components

import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import app.yfactory.nativeapp.R
import app.yfactory.nativeapp.theme.GoldBadgeBg
import app.yfactory.nativeapp.theme.GoldBadgeBorder
import app.yfactory.nativeapp.theme.GoldPrimary
import app.yfactory.nativeapp.theme.ObsidianCard

@Composable
fun YFactoryLogoBadge(
    size: Dp = 36.dp,
    modifier: Modifier = Modifier,
) {
    val shape = RoundedCornerShape(size * 0.26f)
    val borderWidth = if (size >= 40.dp) 1.dp else 0.75.dp
    Box(
        modifier = modifier
            .size(size)
            .clip(shape)
            .background(ObsidianCard)
            .border(borderWidth, GoldPrimary.copy(alpha = 0.34f), shape)
            .padding(size * 0.12f),
        contentAlignment = Alignment.Center,
    ) {
        Image(
            painter = painterResource(id = R.drawable.ic_splash_logo),
            contentDescription = "YFactory",
            contentScale = ContentScale.Fit,
            modifier = Modifier.fillMaxSize(),
        )
    }
}

/** Refined medium rounded-square framed Y logo (~88.dp) on warm obsidian (#0E0E11). */
@Composable
fun YFactoryFramedSplashLogo(
    size: Dp = 88.dp,
    modifier: Modifier = Modifier,
) {
    val shape = RoundedCornerShape(22.dp)
    Box(
        modifier = modifier
            .size(size)
            .clip(shape)
            .background(ObsidianCard)
            .border(1.2.dp, GoldPrimary.copy(alpha = 0.38f), shape)
            .padding(14.dp),
        contentAlignment = Alignment.Center,
    ) {
        Image(
            painter = painterResource(id = R.drawable.ic_splash_logo),
            contentDescription = "YFactory",
            contentScale = ContentScale.Fit,
            modifier = Modifier.fillMaxSize(),
        )
    }
}

/**
 * Exact React golden-tinted icon badge: rich amber-gold icon (#E5A93B) inside warm dark gold
 * rounded square (#241F14) with hairline amber border.
 */
@Composable
fun GoldIconBadge(
    icon: ImageVector,
    contentDescription: String? = null,
    containerSize: Dp = 34.dp,
    iconSize: Dp = 18.dp,
    cornerRadius: Dp = 10.dp,
    iconTint: Color = GoldPrimary,
    backgroundColor: Color = GoldBadgeBg,
    modifier: Modifier = Modifier,
) {
    val shape = RoundedCornerShape(cornerRadius)
    Box(
        modifier = modifier
            .size(containerSize)
            .clip(shape)
            .background(backgroundColor)
            .border(0.6.dp, GoldBadgeBorder, shape),
        contentAlignment = Alignment.Center,
    ) {
        Icon(
            imageVector = icon,
            contentDescription = contentDescription,
            tint = iconTint,
            modifier = Modifier.size(iconSize),
        )
    }
}
