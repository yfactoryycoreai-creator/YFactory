package app.yfactory.nativeapp.ui.components

import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import kotlinx.coroutines.delay

/**
 * Global auto-save lifecycle guard:
 * - Persists debounced changes while the user is editing.
 * - Immediately flushes any pending dirty state on `ON_PAUSE`, `ON_STOP`, or composable disposal (Back navigation).
 */
@Composable
fun <T> AutoSaveEffect(
    value: T,
    savedValue: T,
    debounceMs: Long = 550L,
    enabled: Boolean = true,
    onSave: (T) -> Unit,
) {
    val latestValue by rememberUpdatedState(value)
    val latestSaved by rememberUpdatedState(savedValue)
    val latestOnSave by rememberUpdatedState(onSave)
    val latestEnabled by rememberUpdatedState(enabled)
    var lastDispatched by remember { mutableStateOf(savedValue) }

    LaunchedEffect(savedValue) {
        lastDispatched = savedValue
    }

    LaunchedEffect(value, enabled) {
        if (!enabled) return@LaunchedEffect
        if (value == savedValue || value == lastDispatched) return@LaunchedEffect
        delay(debounceMs)
        if (latestEnabled && latestValue != latestSaved && latestValue != lastDispatched) {
            lastDispatched = latestValue
            latestOnSave(latestValue)
        }
    }

    val lifecycleOwner = LocalLifecycleOwner.current
    DisposableEffect(lifecycleOwner) {
        val observer = LifecycleEventObserver { _, event ->
            if (event == Lifecycle.Event.ON_PAUSE || event == Lifecycle.Event.ON_STOP) {
                if (latestEnabled && latestValue != latestSaved && latestValue != lastDispatched) {
                    lastDispatched = latestValue
                    latestOnSave(latestValue)
                }
            }
        }
        lifecycleOwner.lifecycle.addObserver(observer)
        onDispose {
            lifecycleOwner.lifecycle.removeObserver(observer)
            if (latestEnabled && latestValue != latestSaved && latestValue != lastDispatched) {
                lastDispatched = latestValue
                latestOnSave(latestValue)
            }
        }
    }
}
