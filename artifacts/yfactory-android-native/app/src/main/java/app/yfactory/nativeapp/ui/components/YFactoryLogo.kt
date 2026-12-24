package app.yfactory.nativeapp.ui.components

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import app.yfactory.nativeapp.R
import app.yfactory.nativeapp.theme.GoldPrimary
import app.yfactory.nativeapp.theme.ObsidianBorder
import app.yfactory.nativeapp.theme.ObsidianCard
import app.yfactory.nativeapp.theme.ObsidianRaised
import app.yfactory.nativeapp.theme.TextSecondary
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.net.URL
import java.util.concurrent.ConcurrentHashMap

private object AvatarBitmapCache {
    private val cache = ConcurrentHashMap<String, Bitmap>()

    suspend fun load(url: String): Bitmap? {
        if (!url.startsWith("https://")) return null
        cache[url]?.let { return it }
        return withContext(Dispatchers.IO) {
            runCatching {
                val conn = URL(url).openConnection().apply {
                    connectTimeout = 4_000
                    readTimeout = 4_000
                }
                conn.getInputStream().use { stream ->
                    BitmapFactory.decodeStream(stream)
                }
            }.getOrNull()?.also { bmp ->
                cache[url] = bmp
            }
        }
    }
}

@Composable
fun YFactoryLogoBadge(
    size: Dp = 36.dp,
    modifier: Modifier = Modifier,
) {
    val shape = RoundedCornerShape(size * 0.28f)
    val borderWidth = if (size >= 40.dp) 0.8.dp else 0.5.dp
    Box(
        modifier = modifier
            .size(size)
            .clip(shape)
            .background(Color(0xFF141413))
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

/** Clean circular avatar: loads real Google profile photo when present, else renders the gold Y emblem. */
@Composable
fun UserAccountAvatar(
    photoUrl: String,
    size: Dp = 44.dp,
    modifier: Modifier = Modifier,
) {
    var bitmap by remember(photoUrl) { mutableStateOf<Bitmap?>(null) }
    LaunchedEffect(photoUrl) {
        bitmap = if (photoUrl.startsWith("https://")) AvatarBitmapCache.load(photoUrl) else null
    }
    Box(
        modifier = modifier
            .size(size)
            .clip(CircleShape)
            .background(Color(0xFF121211))
            .border(0.5.dp, ObsidianBorder, CircleShape),
        contentAlignment = Alignment.Center,
    ) {
        val loaded = bitmap
        if (loaded != null) {
            Image(
                bitmap = loaded.asImageBitmap(),
                contentDescription = "Avatar",
                contentScale = ContentScale.Crop,
                modifier = Modifier.fillMaxSize(),
            )
        } else {
            Image(
                painter = painterResource(id = R.drawable.ic_splash_logo),
                contentDescription = "YFactory",
                contentScale = ContentScale.Fit,
                modifier = Modifier
                    .fillMaxSize()
                    .padding(size * 0.14f),
            )
        }
    }
}

/** Refined medium rounded-square framed Y logo (~88.dp). */
@Composable
fun YFactoryFramedSplashLogo(
    size: Dp = 88.dp,
    modifier: Modifier = Modifier,
) {
    val shape = RoundedCornerShape(24.dp)
    Box(
        modifier = modifier
            .size(size)
            .clip(shape)
            .background(Color(0xFF141413))
            .border(0.8.dp, GoldPrimary.copy(alpha = 0.34f), shape)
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
 * Refined calm neutral icon badge (subtle container + crisp thin 1.5dp outline icon).
 * Reserves amber-gold strictly for active CTAs / active tabs rather than splashing yellow across menus.
 */
@Composable
fun GoldIconBadge(
    icon: ImageVector,
    contentDescription: String? = null,
    containerSize: Dp = 34.dp,
    iconSize: Dp = 18.dp,
    cornerRadius: Dp = 11.dp,
    iconTint: Color = TextSecondary,
    backgroundColor: Color = ObsidianRaised,
    modifier: Modifier = Modifier,
) {
    val shape = RoundedCornerShape(cornerRadius)
    Box(
        modifier = modifier
            .size(containerSize)
            .clip(shape)
            .background(backgroundColor)
            .border(0.5.dp, ObsidianBorder, shape),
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
