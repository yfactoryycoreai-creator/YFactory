package app.yfactory.nativeapp.ui.workspaces

import android.Manifest
import android.annotation.SuppressLint
import android.content.pm.PackageManager
import android.net.Uri
import android.widget.MediaController
import android.widget.VideoView
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.camera.core.Camera
import androidx.camera.core.CameraSelector
import androidx.camera.core.ImageCapture
import androidx.camera.core.ImageCaptureException
import androidx.camera.core.Preview
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.camera.video.FileOutputOptions
import androidx.camera.video.Quality
import androidx.camera.video.QualitySelector
import androidx.camera.video.Recorder
import androidx.camera.video.Recording
import androidx.camera.video.VideoCapture
import androidx.camera.video.VideoRecordEvent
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
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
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
import androidx.compose.material.icons.rounded.Stop
import androidx.compose.material.icons.rounded.Videocam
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
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.core.content.ContextCompat
import androidx.core.content.FileProvider
import androidx.lifecycle.compose.LocalLifecycleOwner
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
import kotlinx.coroutines.delay
import java.io.File

enum class CameraCaptureMode { PHOTO, VIDEO }

/**
 * YFactory In-App Camera (`Caméra YFactory`) using CameraX:
 * - Supports BOTH Photo (`ImageCapture`) and Video recording (`VideoCapture<Recorder>`) with live timer & stop button.
 * - Front/back lens switch, flash mode toggle (OFF / ON / AUTO), instant capture preview,
 *   runtime CAMERA + RECORD_AUDIO permission handling, and clean fallback to system camera intent.
 */
@SuppressLint("MissingPermission")
@Composable
fun InAppCameraDialog(
    onCaptured: (String) -> Unit,
    onDismiss: () -> Unit,
    initialMode: CameraCaptureMode = CameraCaptureMode.PHOTO,
    allowModeSwitch: Boolean = false,
    onVideoCaptured: ((String) -> Unit)? = null,
) {
    val context = LocalContext.current
    val lifecycleOwner = LocalLifecycleOwner.current

    var captureMode by remember(initialMode) { mutableStateOf(initialMode) }
    var hasPermission by remember {
        mutableStateOf(
            ContextCompat.checkSelfPermission(context, Manifest.permission.CAMERA) ==
                PackageManager.PERMISSION_GRANTED,
        )
    }
    var hasAudioPermission by remember {
        mutableStateOf(
            ContextCompat.checkSelfPermission(context, Manifest.permission.RECORD_AUDIO) ==
                PackageManager.PERMISSION_GRANTED,
        )
    }
    var permissionDenied by remember { mutableStateOf(false) }
    var useFrontCamera by remember { mutableStateOf(false) }
    var flashMode by remember { mutableIntStateOf(ImageCapture.FLASH_MODE_OFF) }
    var isCapturing by remember { mutableStateOf(false) }
    var isRecording by remember { mutableStateOf(false) }
    var recordingSeconds by remember { mutableLongStateOf(0L) }
    var activeRecording by remember { mutableStateOf<Recording?>(null) }
    var cameraError by remember { mutableStateOf<String?>(null) }
    var capturedPath by remember { mutableStateOf<String?>(null) }
    var capturedVideoPath by remember { mutableStateOf<String?>(null) }
    var boundCamera by remember { mutableStateOf<Camera?>(null) }
    var imageCapture by remember { mutableStateOf<ImageCapture?>(null) }
    var videoCapture by remember { mutableStateOf<VideoCapture<Recorder>?>(null) }
    var systemCaptureFile by remember { mutableStateOf<File?>(null) }
    var systemVideoFile by remember { mutableStateOf<File?>(null) }

    LaunchedEffect(isRecording) {
        if (isRecording) {
            recordingSeconds = 0L
            while (isRecording) {
                delay(1000L)
                recordingSeconds += 1L
            }
        }
    }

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

    val systemVideoLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.CaptureVideo(),
    ) { success ->
        val file = systemVideoFile
        if (success && file != null && file.exists() && file.length() > 0L) {
            capturedVideoPath = file.absolutePath
            cameraError = null
        } else if (!success && file != null) {
            runCatching { file.delete() }
        }
    }

    val permissionLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.RequestMultiplePermissions(),
    ) { results ->
        hasPermission = results[Manifest.permission.CAMERA] == true ||
            ContextCompat.checkSelfPermission(context, Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED
        hasAudioPermission = results[Manifest.permission.RECORD_AUDIO] == true ||
            ContextCompat.checkSelfPermission(context, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED
        permissionDenied = !hasPermission
    }

    LaunchedEffect(captureMode) {
        val needed = buildList {
            if (!hasPermission) add(Manifest.permission.CAMERA)
            if (captureMode == CameraCaptureMode.VIDEO && !hasAudioPermission) add(Manifest.permission.RECORD_AUDIO)
        }
        if (needed.isNotEmpty()) {
            permissionLauncher.launch(needed.toTypedArray())
        }
    }

    fun launchSystemCameraFallback() {
        runCatching {
            if (captureMode == CameraCaptureMode.VIDEO) {
                val dir = File(context.cacheDir, "camera").apply { mkdirs() }
                val dest = File(dir, "video_${System.currentTimeMillis()}.mp4")
                systemVideoFile = dest
                val uri: Uri = FileProvider.getUriForFile(context, "${context.packageName}.fileprovider", dest)
                systemVideoLauncher.launch(uri)
            } else {
                val dir = File(context.filesDir, LocalImageStorage.IMAGES_DIR).apply { mkdirs() }
                val dest = File(dir, "cam_${System.currentTimeMillis()}.jpg")
                systemCaptureFile = dest
                val uri: Uri = FileProvider.getUriForFile(context, "${context.packageName}.fileprovider", dest)
                systemCameraLauncher.launch(uri)
            }
        }.onFailure { err ->
            cameraError = err.message ?: "Impossible d'ouvrir la caméra du téléphone."
        }
    }

    fun startOrStopVideoRecording() {
        if (isRecording) {
            runCatching { activeRecording?.stop() }
            return
        }
        val vc = videoCapture ?: return
        val dir = File(context.cacheDir, "camera").apply { mkdirs() }
        val dest = File(dir, "yf_vid_${System.currentTimeMillis()}.mp4")
        val outputOptions = FileOutputOptions.Builder(dest).build()
        runCatching {
            var pending = vc.output.prepareRecording(context, outputOptions)
            if (hasAudioPermission) {
                pending = pending.withAudioEnabled()
            }
            activeRecording = pending.start(ContextCompat.getMainExecutor(context)) { event ->
                when (event) {
                    is VideoRecordEvent.Start -> {
                        isRecording = true
                        cameraError = null
                    }
                    is VideoRecordEvent.Finalize -> {
                        isRecording = false
                        activeRecording = null
                        if (!event.hasError() && dest.exists() && dest.length() > 0L) {
                            capturedVideoPath = dest.absolutePath
                        } else {
                            runCatching { dest.delete() }
                            cameraError = "Échec de l'enregistrement vidéo (code ${event.error})."
                        }
                    }
                }
            }
        }.onFailure { err ->
            isRecording = false
            cameraError = err.message ?: "Impossible de démarrer l'enregistrement vidéo."
        }
    }

    val isReviewing = capturedPath != null || capturedVideoPath != null

    Dialog(
        onDismissRequest = {
            runCatching { activeRecording?.stop() }
            onDismiss()
        },
        properties = DialogProperties(usePlatformDefaultWidth = false),
    ) {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .background(ObsidianBg)
                .statusBarsPadding()
                .navigationBarsPadding()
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
                    Icon(
                        imageVector = if (captureMode == CameraCaptureMode.VIDEO) Icons.Rounded.Videocam else Icons.Rounded.CameraAlt,
                        contentDescription = null,
                        tint = if (isRecording) StatusRed else GoldPrimary,
                        modifier = Modifier.size(20.dp),
                    )
                    Text(
                        text = if (captureMode == CameraCaptureMode.VIDEO) "Caméra YFactory · Vidéo" else "Caméra YFactory",
                        style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.SemiBold),
                        color = TextPrimary,
                    )
                }
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    if (!isReviewing && hasPermission && cameraError == null && !isRecording) {
                        if (captureMode == CameraCaptureMode.PHOTO) {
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
                        onClick = {
                            runCatching { activeRecording?.stop() }
                            onDismiss()
                        },
                        modifier = Modifier
                            .size(38.dp)
                            .clip(CircleShape)
                            .background(ObsidianRaised),
                    ) {
                        Icon(Icons.Rounded.Close, "Fermer", tint = TextPrimary)
                    }
                }
            }

            if (allowModeSwitch && !isReviewing && !isRecording && onVideoCaptured != null) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.Center,
                ) {
                    Row(
                        modifier = Modifier
                            .clip(RoundedCornerShape(100.dp))
                            .background(ObsidianCard)
                            .border(0.6.dp, ObsidianBorder, RoundedCornerShape(100.dp))
                            .padding(3.dp),
                        horizontalArrangement = Arrangement.spacedBy(4.dp),
                    ) {
                        listOf(
                            CameraCaptureMode.PHOTO to "Photo",
                            CameraCaptureMode.VIDEO to "Vidéo",
                        ).forEach { (mode, label) ->
                            val selected = captureMode == mode
                            Box(
                                modifier = Modifier
                                    .clip(RoundedCornerShape(100.dp))
                                    .background(if (selected) GoldPrimary else Color.Transparent)
                                    .clickable { captureMode = mode }
                                    .padding(horizontal = 16.dp, vertical = 6.dp),
                            ) {
                                Text(
                                    text = label,
                                    style = MaterialTheme.typography.labelMedium.copy(
                                        fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Medium,
                                    ),
                                    color = if (selected) OnGold else TextSecondary,
                                )
                            }
                        }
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

                    capturedVideoPath != null -> {
                        val vPath = capturedVideoPath!!
                        AndroidView(
                            factory = { ctx ->
                                VideoView(ctx).apply {
                                    val ctrl = MediaController(ctx)
                                    ctrl.setAnchorView(this)
                                    setMediaController(ctrl)
                                    setVideoPath(vPath)
                                    setOnPreparedListener { mp ->
                                        mp.isLooping = true
                                        start()
                                    }
                                }
                            },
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
                                    "Autorisez la caméra pour capturer directement photos et vidéos dans YFactory."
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
                                        .clickable {
                                            val req = if (captureMode == CameraCaptureMode.VIDEO) {
                                                arrayOf(Manifest.permission.CAMERA, Manifest.permission.RECORD_AUDIO)
                                            } else {
                                                arrayOf(Manifest.permission.CAMERA)
                                            }
                                            permissionLauncher.launch(req)
                                        }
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
                                Text("Caméra système", color = OnGold, fontWeight = FontWeight.SemiBold)
                            }
                        }
                    }

                    else -> {
                        CameraXPreviewSurface(
                            useFrontCamera = useFrontCamera,
                            flashMode = flashMode,
                            captureMode = captureMode,
                            onCameraReady = { cam, imgCap, vidCap ->
                                boundCamera = cam
                                imageCapture = imgCap
                                videoCapture = vidCap
                                cameraError = null
                            },
                            onError = { msg -> cameraError = msg },
                        )
                        if (isRecording) {
                            val mins = recordingSeconds / 60L
                            val secs = recordingSeconds % 60L
                            Row(
                                modifier = Modifier
                                    .align(Alignment.TopCenter)
                                    .padding(top = 14.dp)
                                    .clip(RoundedCornerShape(100.dp))
                                    .background(Color.Black.copy(alpha = 0.72f))
                                    .border(1.dp, StatusRed.copy(alpha = 0.75f), RoundedCornerShape(100.dp))
                                    .padding(horizontal = 12.dp, vertical = 6.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(7.dp),
                            ) {
                                Box(
                                    modifier = Modifier
                                        .size(9.dp)
                                        .clip(CircleShape)
                                        .background(StatusRed),
                                )
                                Text(
                                    text = String.format("REC %02d:%02d", mins, secs),
                                    style = MaterialTheme.typography.labelMedium.copy(
                                        fontFamily = FontFamily.Monospace,
                                        fontWeight = FontWeight.Bold,
                                    ),
                                    color = Color.White,
                                )
                            }
                        } else {
                            Box(
                                modifier = Modifier
                                    .fillMaxSize()
                                    .padding(26.dp)
                                    .border(1.dp, Color.White.copy(alpha = 0.25f), RoundedCornerShape(16.dp)),
                            )
                        }
                    }
                }
            }

            // Bottom action bar
            if (isReviewing) {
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
                                capturedVideoPath?.let { runCatching { File(it).delete() } }
                                capturedPath = null
                                capturedVideoPath = null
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
                                when {
                                    capturedPath != null -> onCaptured(capturedPath!!)
                                    capturedVideoPath != null -> (onVideoCaptured ?: onCaptured).invoke(capturedVideoPath!!)
                                }
                            },
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.Center,
                    ) {
                        Icon(Icons.Rounded.Check, null, tint = OnGold, modifier = Modifier.size(18.dp))
                        Spacer(modifier = Modifier.width(6.dp))
                        Text(
                            text = if (capturedVideoPath != null) "Utiliser la vidéo" else "Utiliser la photo",
                            color = OnGold,
                            fontWeight = FontWeight.SemiBold,
                        )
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
                            .clickable(enabled = !isRecording) { launchSystemCameraFallback() }
                            .padding(horizontal = 12.dp, vertical = 8.dp),
                    ) {
                        Text("Caméra système", style = MaterialTheme.typography.labelSmall, color = GoldPrimary)
                    }

                    if (captureMode == CameraCaptureMode.VIDEO) {
                        Box(
                            modifier = Modifier
                                .size(68.dp)
                                .clip(CircleShape)
                                .background(Color.White.copy(alpha = 0.16f))
                                .border(3.dp, if (isRecording) StatusRed else GoldPrimary, CircleShape)
                                .clickable(enabled = videoCapture != null) { startOrStopVideoRecording() },
                            contentAlignment = Alignment.Center,
                        ) {
                            if (isRecording) {
                                Box(
                                    modifier = Modifier
                                        .size(28.dp)
                                        .clip(RoundedCornerShape(7.dp))
                                        .background(StatusRed),
                                    contentAlignment = Alignment.Center,
                                ) {
                                    Icon(Icons.Rounded.Stop, "Arrêter", tint = Color.White, modifier = Modifier.size(18.dp))
                                }
                            } else {
                                Box(
                                    modifier = Modifier
                                        .size(48.dp)
                                        .clip(CircleShape)
                                        .background(StatusRed),
                                )
                            }
                        }
                    } else {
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
                    }

                    Box(modifier = Modifier.width(96.dp)) // balanced spacer
                }
            }
        }
    }

    DisposableEffect(lifecycleOwner) {
        onDispose {
            runCatching { activeRecording?.stop() }
            activeRecording = null
            boundCamera = null
            imageCapture = null
            videoCapture = null
        }
    }
}

@Composable
private fun CameraXPreviewSurface(
    useFrontCamera: Boolean,
    flashMode: Int,
    captureMode: CameraCaptureMode,
    onCameraReady: (Camera, ImageCapture?, VideoCapture<Recorder>?) -> Unit,
    onError: (String) -> Unit,
) {
    val context = LocalContext.current
    val lifecycleOwner = LocalLifecycleOwner.current
    val previewView = remember {
        PreviewView(context).apply {
            scaleType = PreviewView.ScaleType.FILL_CENTER
        }
    }

    LaunchedEffect(useFrontCamera, flashMode, captureMode) {
        runCatching {
            val providerFuture = ProcessCameraProvider.getInstance(context)
            providerFuture.addListener(
                {
                    runCatching {
                        val cameraProvider = providerFuture.get()
                        val preview = Preview.Builder().build().also {
                            it.setSurfaceProvider(previewView.surfaceProvider)
                        }
                        val selector = if (useFrontCamera) {
                            CameraSelector.DEFAULT_FRONT_CAMERA
                        } else {
                            CameraSelector.DEFAULT_BACK_CAMERA
                        }
                        cameraProvider.unbindAll()
                        if (captureMode == CameraCaptureMode.VIDEO) {
                            val recorder = Recorder.Builder()
                                .setQualitySelector(QualitySelector.from(Quality.HD))
                                .build()
                            val vidCap = VideoCapture.withOutput(recorder)
                            val cam = cameraProvider.bindToLifecycle(lifecycleOwner, selector, preview, vidCap)
                            onCameraReady(cam, null, vidCap)
                        } else {
                            val capture = ImageCapture.Builder()
                                .setFlashMode(flashMode)
                                .setCaptureMode(ImageCapture.CAPTURE_MODE_MINIMIZE_LATENCY)
                                .build()
                            val cam = cameraProvider.bindToLifecycle(lifecycleOwner, selector, preview, capture)
                            onCameraReady(cam, capture, null)
                        }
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
