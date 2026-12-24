package app.yfactory.nativeapp.ui.components

import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.PathFillType
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.graphics.vector.PathBuilder
import androidx.compose.ui.graphics.vector.path
import androidx.compose.ui.unit.dp

/**
 * Crisp, thin 1.5dp-stroke Lucide-style outline vector icons matching React & Claude mobile.
 * Replaces thick filled Material icons everywhere across YFactory Android Native.
 */
object YFIcons {
    private const val STROKE = 1.5f

    private fun lucide(name: String, block: ImageVector.Builder.() -> Unit): ImageVector =
        ImageVector.Builder(
            name = name,
            defaultWidth = 24.dp,
            defaultHeight = 24.dp,
            viewportWidth = 24f,
            viewportHeight = 24f,
        ).apply(block).build()

    private fun ImageVector.Builder.strokePath(block: PathBuilder.() -> Unit) {
        path(
            fill = null,
            stroke = SolidColor(Color.White),
            strokeLineWidth = STROKE,
            strokeLineCap = StrokeCap.Round,
            strokeLineJoin = StrokeJoin.Round,
            pathFillType = PathFillType.NonZero,
            pathBuilder = block,
        )
    }

    val ArrowLeft: ImageVector by lazy {
        lucide("ArrowLeft") {
            strokePath {
                moveTo(19f, 12f)
                horizontalLineTo(5f)
                moveTo(12f, 19f)
                lineTo(5f, 12f)
                lineTo(12f, 5f)
            }
        }
    }

    val Menu: ImageVector by lazy {
        lucide("Menu") {
            strokePath {
                moveTo(4f, 7f)
                horizontalLineTo(20f)
                moveTo(4f, 12f)
                horizontalLineTo(16f)
                moveTo(4f, 17f)
                horizontalLineTo(20f)
            }
        }
    }

    val MoreVertical: ImageVector by lazy {
        lucide("MoreVertical") {
            strokePath {
                moveTo(12f, 5f)
                arcTo(0.8f, 0.8f, 0f, true, true, 11.99f, 5f)
                moveTo(12f, 12f)
                arcTo(0.8f, 0.8f, 0f, true, true, 11.99f, 12f)
                moveTo(12f, 19f)
                arcTo(0.8f, 0.8f, 0f, true, true, 11.99f, 19f)
            }
        }
    }

    val SquarePen: ImageVector by lazy {
        lucide("SquarePen") {
            strokePath {
                moveTo(12f, 3f)
                horizontalLineTo(5f)
                arcTo(2f, 2f, 0f, false, false, 3f, 5f)
                verticalLineTo(19f)
                arcTo(2f, 2f, 0f, false, false, 5f, 21f)
                horizontalLineTo(19f)
                arcTo(2f, 2f, 0f, false, false, 21f, 19f)
                verticalLineTo(12f)
            }
            strokePath {
                moveTo(18.375f, 2.625f)
                arcTo(2.121f, 2.121f, 0f, false, true, 21.375f, 5.625f)
                lineTo(12.362f, 14.638f)
                lineTo(8.5f, 15.5f)
                lineTo(9.362f, 11.638f)
                close()
            }
        }
    }

    val Plus: ImageVector by lazy {
        lucide("Plus") {
            strokePath {
                moveTo(12f, 5f)
                verticalLineTo(19f)
                moveTo(5f, 12f)
                horizontalLineTo(19f)
            }
        }
    }

    val Close: ImageVector by lazy {
        lucide("Close") {
            strokePath {
                moveTo(18f, 6f)
                lineTo(6f, 18f)
                moveTo(6f, 6f)
                lineTo(18f, 18f)
            }
        }
    }

    val Check: ImageVector by lazy {
        lucide("Check") {
            strokePath {
                moveTo(20f, 6f)
                lineTo(9f, 17f)
                lineTo(4f, 12f)
            }
        }
    }

    val ChevronDown: ImageVector by lazy {
        lucide("ChevronDown") {
            strokePath {
                moveTo(6f, 9f)
                lineTo(12f, 15f)
                lineTo(18f, 9f)
            }
        }
    }

    val ChevronRight: ImageVector by lazy {
        lucide("ChevronRight") {
            strokePath {
                moveTo(9f, 18f)
                lineTo(15f, 12f)
                lineTo(9f, 6f)
            }
        }
    }

    val Search: ImageVector by lazy {
        lucide("Search") {
            strokePath {
                moveTo(11f, 3f)
                arcTo(8f, 8f, 0f, true, true, 10.99f, 3f)
                moveTo(21f, 21f)
                lineTo(16.65f, 16.65f)
            }
        }
    }

    val ListChecks: ImageVector by lazy {
        lucide("ListChecks") {
            strokePath {
                moveTo(3f, 6f)
                lineTo(5f, 8f)
                lineTo(8f, 5f)
                moveTo(3f, 12f)
                lineTo(5f, 14f)
                lineTo(8f, 11f)
                moveTo(3f, 18f)
                lineTo(5f, 20f)
                lineTo(8f, 17f)
                moveTo(12f, 6f)
                horizontalLineTo(21f)
                moveTo(12f, 12f)
                horizontalLineTo(21f)
                moveTo(12f, 18f)
                horizontalLineTo(21f)
            }
        }
    }

    val Pin: ImageVector by lazy {
        lucide("Pin") {
            strokePath {
                moveTo(12f, 17f)
                verticalLineTo(22f)
                moveTo(9f, 10.76f)
                arcTo(2f, 2f, 0f, false, true, 7.89f, 12.55f)
                lineTo(5.17f, 14.11f)
                arcTo(2f, 2f, 0f, false, false, 4f, 15.92f)
                verticalLineTo(17f)
                horizontalLineTo(20f)
                verticalLineTo(15.92f)
                arcTo(2f, 2f, 0f, false, false, 18.83f, 14.11f)
                lineTo(16.11f, 12.55f)
                arcTo(2f, 2f, 0f, false, true, 15f, 10.76f)
                verticalLineTo(6f)
                lineTo(17f, 4f)
                verticalLineTo(3f)
                horizontalLineTo(7f)
                verticalLineTo(4f)
                lineTo(9f, 6f)
                close()
            }
        }
    }

    val Share: ImageVector by lazy {
        lucide("Share") {
            strokePath {
                moveTo(4f, 12f)
                verticalLineTo(19f)
                arcTo(2f, 2f, 0f, false, false, 6f, 21f)
                horizontalLineTo(18f)
                arcTo(2f, 2f, 0f, false, false, 20f, 19f)
                verticalLineTo(12f)
                moveTo(16f, 6f)
                lineTo(12f, 2f)
                lineTo(8f, 6f)
                moveTo(12f, 2f)
                verticalLineTo(15f)
            }
        }
    }

    val Pencil: ImageVector by lazy {
        lucide("Pencil") {
            strokePath {
                moveTo(17f, 3f)
                arcTo(2.83f, 2.83f, 0f, true, true, 21f, 7f)
                lineTo(7.5f, 20.5f)
                lineTo(2f, 22f)
                lineTo(3.5f, 16.5f)
                close()
            }
        }
    }

    val Folder: ImageVector by lazy {
        lucide("Folder") {
            strokePath {
                moveTo(3f, 7f)
                arcTo(2f, 2f, 0f, false, true, 5f, 5f)
                horizontalLineTo(9f)
                lineTo(11f, 7f)
                horizontalLineTo(19f)
                arcTo(2f, 2f, 0f, false, true, 21f, 9f)
                verticalLineTo(18f)
                arcTo(2f, 2f, 0f, false, true, 19f, 20f)
                horizontalLineTo(5f)
                arcTo(2f, 2f, 0f, false, true, 3f, 18f)
                close()
            }
        }
    }

    val FolderPlus: ImageVector by lazy {
        lucide("FolderPlus") {
            strokePath {
                moveTo(3f, 7f)
                arcTo(2f, 2f, 0f, false, true, 5f, 5f)
                horizontalLineTo(9f)
                lineTo(11f, 7f)
                horizontalLineTo(19f)
                arcTo(2f, 2f, 0f, false, true, 21f, 9f)
                verticalLineTo(18f)
                arcTo(2f, 2f, 0f, false, true, 19f, 20f)
                horizontalLineTo(5f)
                arcTo(2f, 2f, 0f, false, true, 3f, 18f)
                close()
                moveTo(12f, 11f)
                verticalLineTo(16f)
                moveTo(9.5f, 13.5f)
                horizontalLineTo(14.5f)
            }
        }
    }

    val LayoutGrid: ImageVector by lazy {
        lucide("LayoutGrid") {
            strokePath {
                moveTo(4f, 4f); horizontalLineTo(10f); verticalLineTo(10f); horizontalLineTo(4f); close()
                moveTo(14f, 4f); horizontalLineTo(20f); verticalLineTo(10f); horizontalLineTo(14f); close()
                moveTo(14f, 14f); horizontalLineTo(20f); verticalLineTo(20f); horizontalLineTo(14f); close()
                moveTo(4f, 14f); horizontalLineTo(10f); verticalLineTo(20f); horizontalLineTo(4f); close()
            }
        }
    }

    val Mic: ImageVector by lazy {
        lucide("Mic") {
            strokePath {
                moveTo(12f, 2f)
                arcTo(3f, 3f, 0f, false, false, 9f, 5f)
                verticalLineTo(11f)
                arcTo(3f, 3f, 0f, false, false, 15f, 11f)
                verticalLineTo(5f)
                arcTo(3f, 3f, 0f, false, false, 12f, 2f)
                close()
                moveTo(19f, 10f)
                verticalLineTo(11f)
                arcTo(7f, 7f, 0f, false, true, 5f, 11f)
                verticalLineTo(10f)
                moveTo(12f, 18f)
                verticalLineTo(22f)
                moveTo(8f, 22f)
                horizontalLineTo(16f)
            }
        }
    }

    val Clapperboard: ImageVector by lazy {
        lucide("Clapperboard") {
            strokePath {
                moveTo(4f, 11f)
                verticalLineTo(19f)
                arcTo(2f, 2f, 0f, false, false, 6f, 21f)
                horizontalLineTo(18f)
                arcTo(2f, 2f, 0f, false, false, 20f, 19f)
                verticalLineTo(11f)
                horizontalLineTo(4f)
                close()
                moveTo(4f, 11f)
                lineTo(20f, 6f)
                lineTo(18.8f, 3f)
                lineTo(3.2f, 7.6f)
                close()
                moveTo(9f, 6f)
                lineTo(11f, 9f)
                moveTo(14f, 4.5f)
                lineTo(16f, 7.5f)
            }
        }
    }

    val Home: ImageVector by lazy {
        lucide("Home") {
            strokePath {
                moveTo(3f, 10.5f)
                lineTo(12f, 3f)
                lineTo(21f, 10.5f)
                verticalLineTo(19f)
                arcTo(2f, 2f, 0f, false, true, 19f, 21f)
                horizontalLineTo(5f)
                arcTo(2f, 2f, 0f, false, true, 3f, 19f)
                close()
                moveTo(9f, 21f)
                verticalLineTo(13f)
                horizontalLineTo(15f)
                verticalLineTo(21f)
            }
        }
    }

    val FileText: ImageVector by lazy {
        lucide("FileText") {
            strokePath {
                moveTo(14f, 2f)
                horizontalLineTo(6f)
                arcTo(2f, 2f, 0f, false, false, 4f, 4f)
                verticalLineTo(20f)
                arcTo(2f, 2f, 0f, false, false, 6f, 22f)
                horizontalLineTo(18f)
                arcTo(2f, 2f, 0f, false, false, 20f, 20f)
                verticalLineTo(8f)
                close()
                moveTo(14f, 2f)
                verticalLineTo(8f)
                horizontalLineTo(20f)
                moveTo(8f, 13f)
                horizontalLineTo(16f)
                moveTo(8f, 17f)
                horizontalLineTo(13f)
            }
        }
    }

    val Code2: ImageVector by lazy {
        lucide("Code2") {
            strokePath {
                moveTo(8f, 7f)
                lineTo(3f, 12f)
                lineTo(8f, 17f)
                moveTo(16f, 7f)
                lineTo(21f, 12f)
                lineTo(16f, 17f)
                moveTo(13.5f, 5f)
                lineTo(10.5f, 19f)
            }
        }
    }

    val FileCode2: ImageVector by lazy {
        lucide("FileCode2") {
            strokePath {
                moveTo(14f, 2f)
                horizontalLineTo(6f)
                arcTo(2f, 2f, 0f, false, false, 4f, 4f)
                verticalLineTo(20f)
                arcTo(2f, 2f, 0f, false, false, 6f, 22f)
                horizontalLineTo(18f)
                arcTo(2f, 2f, 0f, false, false, 20f, 20f)
                verticalLineTo(8f)
                close()
                moveTo(14f, 2f)
                verticalLineTo(8f)
                horizontalLineTo(20f)
                moveTo(10f, 13f)
                lineTo(8f, 15f)
                lineTo(10f, 17f)
                moveTo(14f, 13f)
                lineTo(16f, 15f)
                lineTo(14f, 17f)
            }
        }
    }

    val Trash2: ImageVector by lazy {
        lucide("Trash2") {
            strokePath {
                moveTo(3f, 6f)
                horizontalLineTo(21f)
                moveTo(19f, 6f)
                verticalLineTo(20f)
                arcTo(2f, 2f, 0f, false, true, 17f, 22f)
                horizontalLineTo(7f)
                arcTo(2f, 2f, 0f, false, true, 5f, 20f)
                verticalLineTo(6f)
                moveTo(8f, 6f)
                verticalLineTo(4f)
                arcTo(2f, 2f, 0f, false, true, 10f, 2f)
                horizontalLineTo(14f)
                arcTo(2f, 2f, 0f, false, true, 16f, 4f)
                verticalLineTo(6f)
                moveTo(10f, 11f)
                verticalLineTo(17f)
                moveTo(14f, 11f)
                verticalLineTo(17f)
            }
        }
    }

    val Wand2: ImageVector by lazy {
        lucide("Wand2") {
            strokePath {
                moveTo(15f, 4f)
                verticalLineTo(2f)
                moveTo(15f, 16f)
                verticalLineTo(14f)
                moveTo(8f, 9f)
                horizontalLineTo(10f)
                moveTo(20f, 9f)
                horizontalLineTo(22f)
                moveTo(17.8f, 6.2f)
                lineTo(19.2f, 4.8f)
                moveTo(12.2f, 6.2f)
                lineTo(10.8f, 4.8f)
                moveTo(3f, 21f)
                lineTo(13f, 11f)
                lineTo(15f, 13f)
                lineTo(5f, 23f)
                close()
            }
        }
    }

    val ImageIcon: ImageVector by lazy {
        lucide("Image") {
            strokePath {
                moveTo(5f, 3f)
                horizontalLineTo(19f)
                arcTo(2f, 2f, 0f, false, true, 21f, 5f)
                verticalLineTo(19f)
                arcTo(2f, 2f, 0f, false, true, 19f, 21f)
                horizontalLineTo(5f)
                arcTo(2f, 2f, 0f, false, true, 3f, 19f)
                verticalLineTo(5f)
                arcTo(2f, 2f, 0f, false, true, 5f, 3f)
                close()
                moveTo(9f, 8.5f)
                arcTo(1.5f, 1.5f, 0f, true, true, 8.99f, 8.5f)
                moveTo(21f, 15f)
                lineTo(16f, 10f)
                lineTo(6f, 20f)
            }
        }
    }

    val BookOpen: ImageVector by lazy {
        lucide("BookOpen") {
            strokePath {
                moveTo(2f, 4f)
                horizontalLineTo(8f)
                arcTo(4f, 4f, 0f, false, true, 12f, 8f)
                verticalLineTo(20f)
                arcTo(3f, 3f, 0f, false, false, 9f, 17f)
                horizontalLineTo(2f)
                close()
                moveTo(22f, 4f)
                horizontalLineTo(16f)
                arcTo(4f, 4f, 0f, false, false, 12f, 8f)
                verticalLineTo(20f)
                arcTo(3f, 3f, 0f, false, true, 15f, 17f)
                horizontalLineTo(22f)
                close()
            }
        }
    }

    val Puzzle: ImageVector by lazy {
        lucide("Puzzle") {
            strokePath {
                moveTo(19f, 13f)
                horizontalLineTo(20f)
                arcTo(2f, 2f, 0f, false, true, 20f, 17f)
                horizontalLineTo(19f)
                verticalLineTo(19f)
                arcTo(2f, 2f, 0f, false, true, 17f, 21f)
                horizontalLineTo(5f)
                arcTo(2f, 2f, 0f, false, true, 3f, 19f)
                verticalLineTo(7f)
                arcTo(2f, 2f, 0f, false, true, 5f, 5f)
                horizontalLineTo(9f)
                verticalLineTo(4f)
                arcTo(2f, 2f, 0f, false, true, 13f, 4f)
                verticalLineTo(5f)
                horizontalLineTo(17f)
                arcTo(2f, 2f, 0f, false, true, 19f, 7f)
                close()
            }
        }
    }

    val Scissors: ImageVector by lazy {
        lucide("Scissors") {
            strokePath {
                moveTo(6f, 6f)
                arcTo(2.5f, 2.5f, 0f, true, true, 5.99f, 6f)
                moveTo(6f, 18f)
                arcTo(2.5f, 2.5f, 0f, true, true, 5.99f, 18f)
                moveTo(8.2f, 8.2f)
                lineTo(20f, 20f)
                moveTo(8.2f, 15.8f)
                lineTo(20f, 4f)
            }
        }
    }

    val Globe: ImageVector by lazy {
        lucide("Globe") {
            strokePath {
                moveTo(12f, 2f)
                arcTo(10f, 10f, 0f, true, true, 11.99f, 2f)
                moveTo(2f, 12f)
                horizontalLineTo(22f)
                moveTo(12f, 2f)
                arcTo(14f, 14f, 0f, false, true, 16f, 12f)
                arcTo(14f, 14f, 0f, false, true, 12f, 22f)
                arcTo(14f, 14f, 0f, false, true, 8f, 12f)
                arcTo(14f, 14f, 0f, false, true, 12f, 2f)
            }
        }
    }

    val ShieldCheck: ImageVector by lazy {
        lucide("ShieldCheck") {
            strokePath {
                moveTo(12f, 2.5f)
                lineTo(19f, 5.5f)
                verticalLineTo(11.5f)
                curveTo(19f, 16.5f, 15.8f, 20f, 12f, 21.5f)
                curveTo(8.2f, 20f, 5f, 16.5f, 5f, 11.5f)
                verticalLineTo(5.5f)
                close()
                moveTo(9.2f, 12.2f)
                lineTo(11.2f, 14.2f)
                lineTo(15f, 10.2f)
            }
        }
    }

    val Save: ImageVector by lazy {
        lucide("Save") {
            strokePath {
                moveTo(19f, 21f)
                horizontalLineTo(5f)
                arcTo(2f, 2f, 0f, false, true, 3f, 19f)
                verticalLineTo(5f)
                arcTo(2f, 2f, 0f, false, true, 5f, 3f)
                horizontalLineTo(16f)
                lineTo(21f, 8f)
                verticalLineTo(19f)
                arcTo(2f, 2f, 0f, false, true, 19f, 21f)
                close()
                moveTo(17f, 21f)
                verticalLineTo(13f)
                horizontalLineTo(7f)
                verticalLineTo(21f)
                moveTo(7f, 3f)
                verticalLineTo(8f)
                horizontalLineTo(15f)
            }
        }
    }

    val LogOut: ImageVector by lazy {
        lucide("LogOut") {
            strokePath {
                moveTo(9f, 21f)
                horizontalLineTo(5f)
                arcTo(2f, 2f, 0f, false, true, 3f, 19f)
                verticalLineTo(5f)
                arcTo(2f, 2f, 0f, false, true, 5f, 3f)
                horizontalLineTo(9f)
                moveTo(16f, 17f)
                lineTo(21f, 12f)
                lineTo(16f, 7f)
                moveTo(21f, 12f)
                horizontalLineTo(9f)
            }
        }
    }

    val MessageSquare: ImageVector by lazy {
        lucide("MessageSquare") {
            strokePath {
                moveTo(21f, 15f)
                arcTo(2f, 2f, 0f, false, true, 19f, 17f)
                horizontalLineTo(7f)
                lineTo(3f, 21f)
                verticalLineTo(5f)
                arcTo(2f, 2f, 0f, false, true, 5f, 3f)
                horizontalLineTo(19f)
                arcTo(2f, 2f, 0f, false, true, 21f, 5f)
                close()
            }
        }
    }

    val Brain: ImageVector by lazy {
        lucide("Brain") {
            strokePath {
                moveTo(12f, 4f)
                verticalLineTo(20f)
                moveTo(12f, 6f)
                arcTo(3.5f, 3.5f, 0f, false, false, 6f, 8.5f)
                arcTo(3.5f, 3.5f, 0f, false, false, 6f, 15.5f)
                arcTo(3.5f, 3.5f, 0f, false, false, 12f, 18f)
                moveTo(12f, 6f)
                arcTo(3.5f, 3.5f, 0f, false, true, 18f, 8.5f)
                arcTo(3.5f, 3.5f, 0f, false, true, 18f, 15.5f)
                arcTo(3.5f, 3.5f, 0f, false, true, 12f, 18f)
            }
        }
    }

    val Settings: ImageVector by lazy {
        lucide("Settings") {
            strokePath {
                moveTo(12.22f, 2f)
                horizontalLineTo(11.78f)
                arcTo(2f, 2f, 0f, false, false, 9.78f, 3.82f)
                lineTo(9.63f, 4.91f)
                arcTo(7.4f, 7.4f, 0f, false, false, 7.93f, 5.62f)
                lineTo(7.05f, 4.96f)
                arcTo(2f, 2f, 0f, false, false, 4.44f, 5.15f)
                lineTo(4.13f, 5.46f)
                arcTo(2f, 2f, 0f, false, false, 3.94f, 8.07f)
                lineTo(4.6f, 8.95f)
                arcTo(7.4f, 7.4f, 0f, false, false, 3.89f, 10.65f)
                lineTo(2.8f, 10.8f)
                arcTo(2f, 2f, 0f, false, false, 1f, 12.78f)
                verticalLineTo(13.22f)
                arcTo(2f, 2f, 0f, false, false, 2.82f, 15.22f)
                lineTo(3.91f, 15.37f)
                arcTo(7.4f, 7.4f, 0f, false, false, 4.62f, 17.07f)
                lineTo(3.96f, 17.95f)
                arcTo(2f, 2f, 0f, false, false, 4.15f, 20.56f)
                lineTo(4.46f, 20.87f)
                arcTo(2f, 2f, 0f, false, false, 7.07f, 21.06f)
                lineTo(7.95f, 20.4f)
                arcTo(7.4f, 7.4f, 0f, false, false, 9.65f, 21.11f)
                lineTo(9.8f, 22.2f)
                arcTo(2f, 2f, 0f, false, false, 11.78f, 24f)
                horizontalLineTo(12.22f)
                arcTo(2f, 2f, 0f, false, false, 14.22f, 22.18f)
                lineTo(14.37f, 21.09f)
                arcTo(7.4f, 7.4f, 0f, false, false, 16.07f, 20.38f)
                lineTo(16.95f, 21.04f)
                arcTo(2f, 2f, 0f, false, false, 19.56f, 20.85f)
                lineTo(19.87f, 20.54f)
                arcTo(2f, 2f, 0f, false, false, 20.06f, 17.93f)
                lineTo(19.4f, 17.05f)
                arcTo(7.4f, 7.4f, 0f, false, false, 20.11f, 15.35f)
                lineTo(21.2f, 15.2f)
                arcTo(2f, 2f, 0f, false, false, 23f, 13.22f)
                verticalLineTo(12.78f)
                arcTo(2f, 2f, 0f, false, false, 21.18f, 10.78f)
                lineTo(20.09f, 10.63f)
                arcTo(7.4f, 7.4f, 0f, false, false, 19.38f, 8.93f)
                lineTo(20.04f, 8.05f)
                arcTo(2f, 2f, 0f, false, false, 19.85f, 5.44f)
                lineTo(19.54f, 5.13f)
                arcTo(2f, 2f, 0f, false, false, 16.93f, 4.94f)
                lineTo(16.05f, 5.6f)
                arcTo(7.4f, 7.4f, 0f, false, false, 14.35f, 4.89f)
                lineTo(14.2f, 3.8f)
                arcTo(2f, 2f, 0f, false, false, 12.22f, 2f)
                close()
                moveTo(12f, 10f)
                arcTo(3f, 3f, 0f, true, true, 11.99f, 10f)
            }
        }
    }

    val Key: ImageVector by lazy {
        lucide("Key") {
            strokePath {
                moveTo(7.5f, 10.5f)
                arcTo(4.5f, 4.5f, 0f, true, true, 7.49f, 10.5f)
                moveTo(11.5f, 12f)
                horizontalLineTo(21f)
                moveTo(18f, 12f)
                verticalLineTo(15.5f)
                moveTo(15f, 12f)
                verticalLineTo(14.5f)
            }
        }
    }

    val Sparkles: ImageVector by lazy {
        lucide("Sparkles") {
            strokePath {
                moveTo(12f, 3f)
                lineTo(13.9f, 8.6f)
                lineTo(19.5f, 10.5f)
                lineTo(13.9f, 12.4f)
                lineTo(12f, 18f)
                lineTo(10.1f, 12.4f)
                lineTo(4.5f, 10.5f)
                lineTo(10.1f, 8.6f)
                close()
                moveTo(19f, 17f)
                verticalLineTo(21f)
                moveTo(17f, 19f)
                horizontalLineTo(21f)
            }
        }
    }

    val Sliders: ImageVector by lazy {
        lucide("Sliders") {
            strokePath {
                moveTo(4f, 6f); horizontalLineTo(20f)
                moveTo(4f, 12f); horizontalLineTo(20f)
                moveTo(4f, 18f); horizontalLineTo(20f)
                moveTo(8f, 4f); verticalLineTo(8f)
                moveTo(15f, 10f); verticalLineTo(14f)
                moveTo(10f, 16f); verticalLineTo(20f)
            }
        }
    }

    val Lock: ImageVector by lazy {
        lucide("Lock") {
            strokePath {
                moveTo(5f, 11f)
                horizontalLineTo(19f)
                arcTo(2f, 2f, 0f, false, true, 21f, 13f)
                verticalLineTo(19f)
                arcTo(2f, 2f, 0f, false, true, 19f, 21f)
                horizontalLineTo(5f)
                arcTo(2f, 2f, 0f, false, true, 3f, 19f)
                verticalLineTo(13f)
                arcTo(2f, 2f, 0f, false, true, 5f, 11f)
                close()
                moveTo(7f, 11f)
                verticalLineTo(7f)
                arcTo(5f, 5f, 0f, false, true, 17f, 7f)
                verticalLineTo(11f)
            }
        }
    }

    val HardDrive: ImageVector by lazy {
        lucide("HardDrive") {
            strokePath {
                moveTo(22f, 12f)
                horizontalLineTo(2f)
                moveTo(5.45f, 5.11f)
                lineTo(2f, 12f)
                verticalLineTo(18f)
                arcTo(2f, 2f, 0f, false, false, 4f, 20f)
                horizontalLineTo(20f)
                arcTo(2f, 2f, 0f, false, false, 22f, 18f)
                verticalLineTo(12f)
                lineTo(18.55f, 5.11f)
                arcTo(2f, 2f, 0f, false, false, 16.76f, 4f)
                horizontalLineTo(7.24f)
                arcTo(2f, 2f, 0f, false, false, 5.45f, 5.11f)
                close()
                moveTo(6f, 16f)
                horizontalLineTo(6.01f)
                moveTo(10f, 16f)
                horizontalLineTo(10.01f)
            }
        }
    }

    val TypeIcon: ImageVector by lazy {
        lucide("Type") {
            strokePath {
                moveTo(4f, 7f)
                verticalLineTo(4f)
                horizontalLineTo(20f)
                verticalLineTo(7f)
                moveTo(9f, 20f)
                horizontalLineTo(15f)
                moveTo(12f, 4f)
                verticalLineTo(20f)
            }
        }
    }

    val Camera: ImageVector by lazy {
        lucide("Camera") {
            strokePath {
                moveTo(23f, 19f)
                arcTo(2f, 2f, 0f, false, true, 21f, 21f)
                horizontalLineTo(3f)
                arcTo(2f, 2f, 0f, false, true, 1f, 19f)
                verticalLineTo(8f)
                arcTo(2f, 2f, 0f, false, true, 3f, 6f)
                horizontalLineTo(7f)
                lineTo(9f, 3f)
                horizontalLineTo(15f)
                lineTo(17f, 6f)
                horizontalLineTo(21f)
                arcTo(2f, 2f, 0f, false, true, 23f, 8f)
                close()
                moveTo(12f, 10f)
                arcTo(3.5f, 3.5f, 0f, true, true, 11.99f, 10f)
            }
        }
    }

    val Paperclip: ImageVector by lazy {
        lucide("Paperclip") {
            strokePath {
                moveTo(21.44f, 11.05f)
                lineTo(12.25f, 20.24f)
                arcTo(6f, 6f, 0f, false, true, 3.76f, 11.75f)
                lineTo(12.95f, 2.56f)
                arcTo(4f, 4f, 0f, false, true, 18.61f, 8.22f)
                lineTo(9.41f, 17.41f)
                arcTo(2f, 2f, 0f, false, true, 6.59f, 14.59f)
                lineTo(15.07f, 6.1f)
            }
        }
    }

    val Clipboard: ImageVector by lazy {
        lucide("Clipboard") {
            strokePath {
                moveTo(9f, 2f)
                horizontalLineTo(15f)
                arcTo(1f, 1f, 0f, false, true, 16f, 3f)
                verticalLineTo(5f)
                arcTo(1f, 1f, 0f, false, true, 15f, 6f)
                horizontalLineTo(9f)
                arcTo(1f, 1f, 0f, false, true, 8f, 5f)
                verticalLineTo(3f)
                arcTo(1f, 1f, 0f, false, true, 9f, 2f)
                close()
                moveTo(16f, 4f)
                horizontalLineTo(18f)
                arcTo(2f, 2f, 0f, false, true, 20f, 6f)
                verticalLineTo(20f)
                arcTo(2f, 2f, 0f, false, true, 18f, 22f)
                horizontalLineTo(6f)
                arcTo(2f, 2f, 0f, false, true, 4f, 20f)
                verticalLineTo(6f)
                arcTo(2f, 2f, 0f, false, true, 6f, 4f)
                horizontalLineTo(8f)
            }
        }
    }

    val Video: ImageVector by lazy {
        lucide("Video") {
            strokePath {
                moveTo(23f, 7f)
                lineTo(16f, 12f)
                lineTo(23f, 17f)
                close()
                moveTo(3f, 5f)
                horizontalLineTo(14f)
                arcTo(2f, 2f, 0f, false, true, 16f, 7f)
                verticalLineTo(17f)
                arcTo(2f, 2f, 0f, false, true, 14f, 19f)
                horizontalLineTo(3f)
                arcTo(2f, 2f, 0f, false, true, 1f, 17f)
                verticalLineTo(7f)
                arcTo(2f, 2f, 0f, false, true, 3f, 5f)
                close()
            }
        }
    }

    val Copy: ImageVector by lazy {
        lucide("Copy") {
            strokePath {
                moveTo(9f, 9f)
                horizontalLineTo(19f)
                arcTo(2f, 2f, 0f, false, true, 21f, 11f)
                verticalLineTo(19f)
                arcTo(2f, 2f, 0f, false, true, 19f, 21f)
                horizontalLineTo(9f)
                arcTo(2f, 2f, 0f, false, true, 7f, 19f)
                verticalLineTo(11f)
                arcTo(2f, 2f, 0f, false, true, 9f, 9f)
                close()
                moveTo(5f, 15f)
                horizontalLineTo(4f)
                arcTo(2f, 2f, 0f, false, true, 2f, 13f)
                verticalLineTo(5f)
                arcTo(2f, 2f, 0f, false, true, 4f, 3f)
                horizontalLineTo(12f)
                arcTo(2f, 2f, 0f, false, true, 14f, 5f)
                verticalLineTo(6f)
            }
        }
    }

    val RefreshCw: ImageVector by lazy {
        lucide("RefreshCw") {
            strokePath {
                moveTo(21f, 4f)
                verticalLineTo(10f)
                horizontalLineTo(15f)
                moveTo(3f, 20f)
                verticalLineTo(14f)
                horizontalLineTo(9f)
                moveTo(20.49f, 9f)
                arcTo(9f, 9f, 0f, false, false, 5.64f, 5.64f)
                lineTo(3f, 8f)
                moveTo(3.51f, 15f)
                arcTo(9f, 9f, 0f, false, false, 18.36f, 18.36f)
                lineTo(21f, 16f)
            }
        }
    }

    val Volume2: ImageVector by lazy {
        lucide("Volume2") {
            strokePath {
                moveTo(11f, 5f)
                lineTo(6f, 9f)
                horizontalLineTo(2f)
                verticalLineTo(15f)
                horizontalLineTo(6f)
                lineTo(11f, 19f)
                close()
                moveTo(15.54f, 8.46f)
                arcTo(5f, 5f, 0f, false, true, 15.54f, 15.54f)
                moveTo(19.07f, 4.93f)
                arcTo(10f, 10f, 0f, false, true, 19.07f, 19.07f)
            }
        }
    }

    val AudioLines: ImageVector by lazy {
        lucide("AudioLines") {
            strokePath {
                moveTo(3f, 10f); verticalLineTo(14f)
                moveTo(7.5f, 6f); verticalLineTo(18f)
                moveTo(12f, 3f); verticalLineTo(21f)
                moveTo(16.5f, 7f); verticalLineTo(17f)
                moveTo(21f, 10f); verticalLineTo(14f)
            }
        }
    }

    val ArrowUp: ImageVector by lazy {
        lucide("ArrowUp") {
            strokePath {
                moveTo(12f, 19f)
                verticalLineTo(5f)
                moveTo(5f, 12f)
                lineTo(12f, 5f)
                lineTo(19f, 12f)
            }
        }
    }

    val Square: ImageVector by lazy {
        lucide("Square") {
            strokePath {
                moveTo(6f, 6f)
                horizontalLineTo(18f)
                verticalLineTo(18f)
                horizontalLineTo(6f)
                close()
            }
        }
    }

    val User: ImageVector by lazy {
        lucide("User") {
            strokePath {
                moveTo(20f, 21f)
                verticalLineTo(19f)
                arcTo(4f, 4f, 0f, false, false, 16f, 15f)
                horizontalLineTo(8f)
                arcTo(4f, 4f, 0f, false, false, 4f, 19f)
                verticalLineTo(21f)
                moveTo(12f, 3f)
                arcTo(4f, 4f, 0f, true, true, 11.99f, 3f)
            }
        }
    }

    val Smartphone: ImageVector by lazy {
        lucide("Smartphone") {
            strokePath {
                moveTo(7f, 2f)
                horizontalLineTo(17f)
                arcTo(2f, 2f, 0f, false, true, 19f, 4f)
                verticalLineTo(20f)
                arcTo(2f, 2f, 0f, false, true, 17f, 22f)
                horizontalLineTo(7f)
                arcTo(2f, 2f, 0f, false, true, 5f, 20f)
                verticalLineTo(4f)
                arcTo(2f, 2f, 0f, false, true, 7f, 2f)
                close()
                moveTo(12f, 18f)
                horizontalLineTo(12.01f)
            }
        }
    }

    val Bookmark: ImageVector by lazy {
        lucide("Bookmark") {
            strokePath {
                moveTo(19f, 21f)
                lineTo(12f, 16f)
                lineTo(5f, 21f)
                verticalLineTo(5f)
                arcTo(2f, 2f, 0f, false, true, 7f, 3f)
                horizontalLineTo(17f)
                arcTo(2f, 2f, 0f, false, true, 19f, 5f)
                close()
            }
        }
    }

    val BookmarkCheck: ImageVector by lazy {
        lucide("BookmarkCheck") {
            strokePath {
                moveTo(19f, 21f)
                lineTo(12f, 16f)
                lineTo(5f, 21f)
                verticalLineTo(5f)
                arcTo(2f, 2f, 0f, false, true, 7f, 3f)
                horizontalLineTo(17f)
                arcTo(2f, 2f, 0f, false, true, 19f, 5f)
                close()
                moveTo(9f, 10f)
                lineTo(11f, 12f)
                lineTo(15f, 8f)
            }
        }
    }

    val ThumbsUp: ImageVector by lazy {
        lucide("ThumbsUp") {
            strokePath {
                moveTo(7f, 10f)
                verticalLineTo(22f)
                moveTo(15f, 5.88f)
                lineTo(14f, 10f)
                horizontalLineTo(19.83f)
                arcTo(2f, 2f, 0f, false, true, 21.75f, 12.56f)
                lineTo(19.42f, 20.56f)
                arcTo(2f, 2f, 0f, false, true, 17.5f, 22f)
                horizontalLineTo(4f)
                arcTo(2f, 2f, 0f, false, true, 2f, 20f)
                verticalLineTo(12f)
                arcTo(2f, 2f, 0f, false, true, 4f, 10f)
                horizontalLineTo(6.76f)
                arcTo(2f, 2f, 0f, false, false, 8.55f, 8.89f)
                lineTo(11.17f, 3.66f)
                arcTo(2f, 2f, 0f, false, true, 15f, 4.55f)
                close()
            }
        }
    }

    val ThumbsDown: ImageVector by lazy {
        lucide("ThumbsDown") {
            strokePath {
                moveTo(17f, 14f)
                verticalLineTo(2f)
                moveTo(9f, 18.12f)
                lineTo(10f, 14f)
                horizontalLineTo(4.17f)
                arcTo(2f, 2f, 0f, false, true, 2.25f, 11.44f)
                lineTo(4.58f, 3.44f)
                arcTo(2f, 2f, 0f, false, true, 6.5f, 2f)
                horizontalLineTo(20f)
                arcTo(2f, 2f, 0f, false, true, 22f, 4f)
                verticalLineTo(12f)
                arcTo(2f, 2f, 0f, false, true, 20f, 14f)
                horizontalLineTo(17.24f)
                arcTo(2f, 2f, 0f, false, false, 15.45f, 15.11f)
                lineTo(12.83f, 20.34f)
                arcTo(2f, 2f, 0f, false, true, 9f, 19.45f)
                close()
            }
        }
    }

    val Download: ImageVector by lazy {
        lucide("Download") {
            strokePath {
                moveTo(21f, 15f)
                verticalLineTo(19f)
                arcTo(2f, 2f, 0f, false, true, 19f, 21f)
                horizontalLineTo(5f)
                arcTo(2f, 2f, 0f, false, true, 3f, 19f)
                verticalLineTo(15f)
                moveTo(7f, 10f)
                lineTo(12f, 15f)
                lineTo(17f, 10f)
                moveTo(12f, 15f)
                verticalLineTo(3f)
            }
        }
    }

    val Printer: ImageVector by lazy {
        lucide("Printer") {
            strokePath {
                moveTo(6f, 9f)
                verticalLineTo(2f)
                horizontalLineTo(18f)
                verticalLineTo(9f)
                moveTo(6f, 18f)
                horizontalLineTo(4f)
                arcTo(2f, 2f, 0f, false, true, 2f, 16f)
                verticalLineTo(11f)
                arcTo(2f, 2f, 0f, false, true, 4f, 9f)
                horizontalLineTo(20f)
                arcTo(2f, 2f, 0f, false, true, 22f, 11f)
                verticalLineTo(16f)
                arcTo(2f, 2f, 0f, false, true, 20f, 18f)
                horizontalLineTo(18f)
                moveTo(6f, 14f)
                horizontalLineTo(18f)
                verticalLineTo(22f)
                horizontalLineTo(6f)
                close()
            }
        }
    }

    val ChevronUp: ImageVector by lazy {
        lucide("ChevronUp") {
            strokePath {
                moveTo(18f, 15f)
                lineTo(12f, 9f)
                lineTo(6f, 15f)
            }
        }
    }

    val Play: ImageVector by lazy {
        lucide("Play") {
            strokePath {
                moveTo(6f, 4f)
                lineTo(20f, 12f)
                lineTo(6f, 20f)
                close()
            }
        }
    }

    val Clock: ImageVector by lazy {
        lucide("Clock") {
            strokePath {
                moveTo(12f, 2f)
                arcTo(10f, 10f, 0f, true, true, 11.99f, 2f)
                moveTo(12f, 6f)
                verticalLineTo(12f)
                lineTo(16f, 14f)
            }
        }
    }

    val TextSelect: ImageVector by lazy {
        lucide("TextSelect") {
            strokePath {
                moveTo(5f, 3f); horizontalLineTo(7f)
                moveTo(11f, 3f); horizontalLineTo(13f)
                moveTo(17f, 3f); horizontalLineTo(19f)
                moveTo(5f, 21f); horizontalLineTo(7f)
                moveTo(11f, 21f); horizontalLineTo(13f)
                moveTo(17f, 21f); horizontalLineTo(19f)
                moveTo(3f, 7f); verticalLineTo(9f)
                moveTo(3f, 15f); verticalLineTo(17f)
                moveTo(21f, 7f); verticalLineTo(9f)
                moveTo(21f, 15f); verticalLineTo(17f)
                moveTo(8f, 10f); horizontalLineTo(16f)
                moveTo(8f, 14f); horizontalLineTo(14f)
            }
        }
    }
}
