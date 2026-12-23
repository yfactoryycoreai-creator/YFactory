package app.yfactory.nativeapp.ui.components

import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import app.yfactory.nativeapp.R
import app.yfactory.nativeapp.theme.GoldPrimary

@Composable
fun YFactoryLogoBadge(
    size: Dp = 36.dp,
    modifier: Modifier = Modifier,
) {
    val shape = RoundedCornerShape(size * 0.26f)
    val borderWidth = if (size >= 40.dp) 1.dp else 0.6.dp
    Box(
        modifier = modifier
            .size(size)
            .clip(shape)
            .background(Color.Black)
            .border(borderWidth, GoldPrimary.copy(alpha = 0.28f), shape),
        contentAlignment = Alignment.Center,
    ) {
        Image(
            painter = painterResource(id = R.drawable.ic_yfactory_logo),
            contentDescription = "YFactory",
            contentScale = ContentScale.Crop,
            modifier = Modifier.fillMaxSize(),
        )
    }
}
