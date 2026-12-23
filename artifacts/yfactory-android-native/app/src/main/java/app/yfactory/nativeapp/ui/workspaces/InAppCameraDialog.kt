package app.yfactory.nativeapp.ui.workspaces

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.camera.core.Camera
import androidx.camera.core.CameraSelector
import androidx.camera.core.ImageCapture
import androidx.camera.core.ImageCaptureException
import androidx.camera.core.Preview
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.camera.view.PreviewView
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.CameraAlt
import androidx.compose.material.icons.rounded.Cameraswitch
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.FlashAuto
import androidx.compose.material.icons.rounded.FlashOff
import androidx.compose.material.icons.rounded.FlashOn
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.core.content.ContextCompat
import androidx.core.content.FileProvider
import app.yfactory.nativeapp.data.local.LocalImageStorage
import app.yfactory.nativeapp.theme.GoldContainer
import app.yfactory.nativeapp.theme.GoldPrimary
import app.yfactory.nativeapp.theme.ObsidianBg
import app.yfactory.nativeapp.theme.ObsidianBorder
import app.yfactory.nativeapp.theme.ObsidianCard
import app.yfactory.nativeapp.theme.ObsidianRaised
import app.yfactory.nativeapp.theme.OnGold
import app.yfactory.nativeapp.theme.StatusRed
import app.yfactory.nativeapp.theme.TextPrimary
import app.yfactory.nativeapp.theme.TextSecondary
import java.io.File

/**
 * YFactory In-App Camera modal using CameraX with front/back lens switch,
 * flash mode toggle (OFF / ON / AUTO), instant capture preview, runtime CAMERA
 * permission handling, and clean fallback to system camera intent.
 */
@Composable
fun InAppCameraDialog(
    onCaptured: (String) -> Unit,
    onDismiss: () -> Unit,
) {
    val context = LocalContext.current
    val lifecycleOwner = LocalLifecycleOwner.current

    var hasPermission by remember {
        mutableStateOf(
            ContextCompat.checkSelfPermission(context, Manifest.permission.CAMERA) ==
                PackageManager.PERMISSION_GRANTED,
        )
    }
    var permissionDenied by remember { mutableStateOf(false) }
    var useFrontCamera by remember { mutableStateOf(false) }
    var flashMode by remember { mutableIntStateOf(ImageCapture.FLASH_MODE_OFF) }
    var isCapturing by remember { mutableStateOf(false) }
    var cameraError by remember { mutableStateOf<String?>(null) }
    var capturedPath by remember { mutableStateOf<String?>(null) }
    var boundCamera by remember { mutableStateOf<Camera?>(null) }
    var imageCapture by remember { mutableStateOf<ImageCapture?>(null) }
    var systemCaptureFile by remember { mutableStateOf<File?>(null) }

    val systemCameraLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.TakePicture(),
    ) { success ->
        val file = systemCaptureFile
        if (success && file != null && file.exists() && file.length() > 0L) {
            capturedPath = file.absolutePath
            cameraError = null
        } else if (!success && file != null) {
            runCatching { file.delete() }
        }
    }

    val permissionLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.RequestPermission(),
    ) { granted ->
        hasPermission = granted
        permissionDenied = !granted
    }

    LaunchedEffect(Unit) {
        if (!hasPermission) {
            permissionLauncher.launch(Manifest.permission.CAMERA)
        }
    }

    fun launchSystemCameraFallback() {
        runCatching {
            val dir = File(context.filesDir, LocalImageStorage.IMAGES_DIR).apply { mkdirs() }
            val dest = File(dir, "cam_${System.currentTimeMillis()}.jpg")
            systemCaptureFile = dest
            val uri: Uri = FileProvider.getUriForFile(
                context,
                "${context.packageName}.fileprovider",
                dest,
            )
            systemCameraLauncher.launch(uri)
        }.onFailure { err ->
            cameraError = err.message ?: "Impossible d'ouvrir la caméra du téléphone."
        }
    }

    Dialog(
        onDismissRequest = onDismiss,
        properties = DialogProperties(usePlatformDefaultWidth = false),
    ) {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .background(ObsidianBg)
                .padding(14.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            // Top bar
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween,
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    Icon(Icons.Rounded.CameraAlt, null, tint = GoldPrimary, modifier = Modifier.size(20.dp))
                    Text(
                        text = "Caméra YFactory",
                        style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.SemiBold),
                        color = TextPrimary,
                    )
                }
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    if (capturedPath == null && hasPermission && cameraError == null) {
                        IconButton(
                            onClick = {
                                flashMode = when (flashMode) {
                                    ImageCapture.FLASH_MODE_OFF -> ImageCapture.FLASH_MODE_ON
                                    ImageCapture.FLASH_MODE_ON -> ImageCapture.FLASH_MODE_AUTO
                                    else -> ImageCapture.FLASH_MODE_OFF
                                }
                                imageCapture?.flashMode = flashMode
                            },
                            modifier = Modifier
                                .size(38.dp)
                                .clip(CircleShape)
                                .background(ObsidianRaised),
                        ) {
                            Icon(
                                imageVector = when (flashMode) {
                                    ImageCapture.FLASH_MODE_ON -> Icons.Rounded.FlashOn
                                    ImageCapture.FLASH_MODE_AUTO -> Icons.Rounded.FlashAuto
                                    else -> Icons.Rounded.FlashOff
                                },
                                contentDescription = "Flash",
                                tint = if (flashMode == ImageCapture.FLASH_MODE_OFF) TextSecondary else GoldPrimary,
                            )
                        }
                        IconButton(
                            onClick = { useFrontCamera = !useFrontCamera },
                            modifier = Modifier
                                .size(38.dp)
                                .clip(CircleShape)
                                .background(ObsidianRaised),
                        ) {
                            Icon(Icons.Rounded.Cameraswitch, "Changer de caméra", tint = TextPrimary)
                        }
                    }
                    IconButton(
                        onClick = onDismiss,
                        modifier = Modifier
                            .size(38.dp)
                            .clip(CircleShape)
                            .background(ObsidianRaised),
                    ) {
                        Icon(Icons.Rounded.Close, "Fermer", tint = TextPrimary)
                    }
                }
            }

            // Preview or Captured Review
            Box(
                modifier = Modifier
                    .weight(1f)
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(20.dp))
                    .background(ObsidianCard)
                    .border(1.dp, ObsidianBorder, RoundedCornerShape(20.dp)),
                contentAlignment = Alignment.Center,
            ) {
                when {
                    capturedPath != null -> {
                        LocalBitmapThumbnail(
                            filePath = capturedPath,
                            contentDescription = "Photo capturée",
                            contentScale = ContentScale.Fit,
                            maxDim = 1600,
                            modifier = Modifier.fillMaxSize(),
                        )
                    }

                    !hasPermission -> {
                        Column(
                            modifier = Modifier.padding(24.dp),
                            horizontalAlignment = Alignment.CenterHorizontally,
                            verticalArrangement = Arrangement.spacedBy(12.dp),
                        ) {
                            Icon(Icons.Rounded.CameraAlt, null, tint = GoldPrimary, modifier = Modifier.size(36.dp))
                            Text(
                                text = if (permissionDenied) {
                                    "L'accès à la caméra a été refusé. Autorisez-la ou ouvrez la caméra du téléphone."
                                } else {
                                    "Autorisez la caméra pour photographier directement un sujet à modifier."
                                },
                                style = MaterialTheme.typography.bodyMedium,
                                color = TextSecondary,
                                textAlign = TextAlign.Center,
                            )
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                Box(
                                    modifier = Modifier
                                        .clip(RoundedCornerShape(12.dp))
                                        .background(GoldPrimary)
                                        .clickable { permissionLauncher.launch(Manifest.permission.CAMERA) }
                                        .padding(horizontal = 14.dp, vertical = 10.dp),
                                ) {
                                    Text("Autoriser", color = OnGold, fontWeight = FontWeight.SemiBold)
                                }
                                Box(
                                    modifier = Modifier
                                        .clip(RoundedCornerShape(12.dp))
                                        .background(ObsidianRaised)
                                        .border(1.dp, ObsidianBorder, RoundedCornerShape(12.dp))
                                        .clickable { launchSystemCameraFallback() }
                                        .padding(horizontal = 14.dp, vertical = 10.dp),
                                ) {
                                    Text("Caméra système", color = TextPrimary)
                                }
                            }
                        }
                    }

                    cameraError != null -> {
                        Column(
                            modifier = Modifier.padding(24.dp),
                            horizontalAlignment = Alignment.CenterHorizontally,
                            verticalArrangement = Arrangement.spacedBy(12.dp),
                        ) {
                            Text(
                                text = cameraError.orEmpty(),
                                style = MaterialTheme.typography.bodyMedium,
                                color = StatusRed,
                                textAlign = TextAlign.Center,
                            )
                            Box(
                                modifier = Modifier
                                    .clip(RoundedCornerShape(12.dp))
                                    .background(GoldPrimary)
                                    .clickable { launchSystemCameraFallback() }
                                    .padding(horizontal = 16.dp, vertical = 10.dp),
                            ) {
                                Text("Ouvrir la caméra du téléphone", color = OnGold, fontWeight = FontWeight.SemiBold)
                            }
                        }
                    }

                    else -> {
                        CameraXPreviewSurface(
                            useFrontCamera = useFrontCamera,
                            flashMode = flashMode,
                            onCameraReady = { cam, cap ->
                                boundCamera = cam
                                imageCapture = cap
                                cameraError = null
                            },
                            onError = { msg -> cameraError = msg },
                        )
                        // Subtle framing corner guide
                        Box(
                            modifier = Modifier
                                .fillMaxSize()
                                .padding(26.dp)
                                .border(1.dp, Color.White.copy(alpha = 0.28f), RoundedCornerShape(16.dp)),
                        )
                    }
                }
            }

            // Bottom action bar
            if (capturedPath != null) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(vertical = 6.dp),
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    Row(
                        modifier = Modifier
                            .weight(1f)
                            .height(48.dp)
                            .clip(RoundedCornerShape(14.dp))
                            .background(ObsidianRaised)
                            .border(1.dp, ObsidianBorder, RoundedCornerShape(14.dp))
                            .clickable {
                                capturedPath?.let { LocalImageStorage.deleteFileSafely(it) }
                                capturedPath = null
                            },
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.Center,
                    ) {
                        Icon(Icons.Rounded.Refresh, null, tint = TextPrimary, modifier = Modifier.size(18.dp))
                        Spacer(modifier = Modifier.width(6.dp))
                        Text("Reprendre", color = TextPrimary, fontWeight = FontWeight.Medium)
                    }
                    Row(
                        modifier = Modifier
                            .weight(1f)
                            .height(48.dp)
                            .clip(RoundedCornerShape(14.dp))
                            .background(GoldPrimary)
                            .clickable {
                                capturedPath?.let(onCaptured)
                            },
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.Center,
                    ) {
                        Icon(Icons.Rounded.Check, null, tint = OnGold, modifier = Modifier.size(18.dp))
                        Spacer(modifier = Modifier.width(6.dp))
                        Text("Utiliser la photo", color = OnGold, fontWeight = FontWeight.SemiBold)
                    }
                }
            } else if (hasPermission && cameraError == null) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(vertical = 6.dp),
                    horizontalArrangement = Arrangement.SpaceEvenly,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Box(
                        modifier = Modifier
                            .clip(RoundedCornerShape(100.dp))
                            .background(GoldContainer)
                            .border(1.dp, GoldPrimary.copy(alpha = 0.4f), RoundedCornerShape(100.dp))
                            .clickable { launchSystemCameraFallback() }
                            .padding(horizontal = 12.dp, vertical = 8.dp),
                    ) {
                        Text("Caméra système", style = MaterialTheme.typography.labelSmall, color = GoldPrimary)
                    }

                    Box(
                        modifier = Modifier
                            .size(68.dp)
                            .clip(CircleShape)
                            .background(Color.White.copy(alpha = 0.2f))
                            .border(3.dp, GoldPrimary, CircleShape)
                            .clickable(enabled = !isCapturing && imageCapture != null) {
                                val cap = imageCapture ?: return@clickable
                                isCapturing = true
                                val dir = File(context.filesDir, LocalImageStorage.IMAGES_DIR).apply { mkdirs() }
                                val dest = File(dir, "cam_${System.currentTimeMillis()}.jpg")
                                val opts = ImageCapture.OutputFileOptions.Builder(dest).build()
                                cap.takePicture(
                                    opts,
                                    ContextCompat.getMainExecutor(context),
                                    object : ImageCapture.OnImageSavedCallback {
                                        override fun onImageSaved(outputFileResults: ImageCapture.OutputFileResults) {
                                            isCapturing = false
                                            capturedPath = dest.absolutePath
                                        }

                                        override fun onError(exception: ImageCaptureException) {
                                            isCapturing = false
                                            cameraError = exception.message ?: "Échec de la capture."
                                        }
                                    },
                                )
                            },
                        contentAlignment = Alignment.Center,
                    ) {
                        if (isCapturing) {
                            CircularProgressIndicator(modifier = Modifier.size(28.dp), color = GoldPrimary, strokeWidth = 2.5.dp)
                        } else {
                            Box(
                                modifier = Modifier
                                    .size(50.dp)
                                    .clip(CircleShape)
                                    .background(GoldPrimary),
                            )
                        }
                    }

                    Box(modifier = Modifier.width(96.dp)) // balanced spacer
                }
            }
        }
    }

    DisposableEffect(lifecycleOwner) {
        onDispose {
            boundCamera = null
            imageCapture = null
        }
    }
}

@Composable
private fun CameraXPreviewSurface(
    useFrontCamera: Boolean,
    flashMode: Int,
    onCameraReady: (Camera, ImageCapture) -> Unit,
    onError: (String) -> Unit,
) {
    val context = LocalContext.current
    val lifecycleOwner = LocalLifecycleOwner.current
    val previewView = remember {
        PreviewView(context).apply {
            scaleType = PreviewView.ScaleType.FILL_CENTER
        }
    }

    LaunchedEffect(useFrontCamera, flashMode) {
        runCatching {
            val providerFuture = ProcessCameraProvider.getInstance(context)
            providerFuture.addListener(
                {
                    runCatching {
                        val cameraProvider = providerFuture.get()
                        val preview = Preview.Builder().build().also {
                            it.setSurfaceProvider(previewView.surfaceProvider)
                        }
                        val capture = ImageCapture.Builder()
                            .setFlashMode(flashMode)
                            .setCaptureMode(ImageCapture.CAPTURE_MODE_MINIMIZE_LATENCY)
                            .build()
                        val selector = if (useFrontCamera) {
                            CameraSelector.DEFAULT_FRONT_CAMERA
                        } else {
                            CameraSelector.DEFAULT_BACK_CAMERA
                        }
                        cameraProvider.unbindAll()
                        val cam = cameraProvider.bindToLifecycle(lifecycleOwner, selector, preview, capture)
                        onCameraReady(cam, capture)
                    }.onFailure { err ->
                        onError(err.message ?: "Caméra indisponible sur cet appareil.")
                    }
                },
                ContextCompat.getMainExecutor(context),
            )
        }.onFailure { err ->
            onError(err.message ?: "Impossible d'initialiser la caméra.")
        }
    }

    DisposableEffect(Unit) {
        onDispose {
            runCatching {
                val future = ProcessCameraProvider.getInstance(context)
                if (future.isDone) {
                    future.get().unbindAll()
                }
            }
        }
    }

    AndroidView(
        factory = { previewView },
        modifier = Modifier.fillMaxSize(),
    )
}
