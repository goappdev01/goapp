package expo.modules.camera

import android.os.Bundle
import androidx.camera.core.ImageAnalysis
import androidx.camera.core.ImageProxy
import java.util.concurrent.Executors
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min

/** Processes at most two actual luma frames/s; ImageProxy always closes, even when skipped. */
internal class GoSpaceFrameAnalyzer(private val emit: (Bundle) -> Unit) : ImageAnalysis.Analyzer {
  val executor = Executors.newSingleThreadExecutor()
  private var lastTime = Double.NEGATIVE_INFINITY
  private var sequence = 0
  private var previous: DoubleArray? = null

  override fun analyze(image: ImageProxy) {
    try {
      val time = image.imageInfo.timestamp / 1e9
      if (!time.isFinite() || time - lastTime < 0.5 || image.planes.isEmpty()) return
      lastTime = time
      val plane = image.planes[0]
      val buffer = plane.buffer
      val offset = buffer.position()
      val width = image.width; val height = image.height
      if (width < 32 || height < 32) return
      val sw = 128; val sh = 72
      val luma = DoubleArray(sw * sh)
      for (y in 0 until sh) for (x in 0 until sw) {
        val sx = min(width - 1, x * width / sw); val sy = min(height - 1, y * height / sh)
        val index = offset + sy * plane.rowStride + sx * plane.pixelStride
        if (index >= buffer.limit()) return
        luma[y * sw + x] = (buffer.get(index).toInt() and 255).toDouble()
      }
      var light = 0.0; var bright = 0; var edges = 0; var edgeSum = 0.0; var count = 0
      for (y in 2 until sh - 2) for (x in 2 until sw - 2) {
        val i = y * sw + x; val value = luma[i]
        val edge = max(abs(luma[i - 1] - luma[i + 1]), abs(luma[i - sw] - luma[i + sw]))
        light += value; if (value > 240) bright++
        edgeSum += edge; if (edge >= 20) edges++; count++
      }
      val mean = light / count; val detail = edgeSum / count; val coverage = edges.toDouble() / count
      val reason = when {
        mean < 55 -> "dark"
        mean > 220 || bright.toDouble() / count > 0.48 -> "bright"
        coverage < 0.03 || detail < 3 -> "detail"
        else -> null
      }
      val old = previous
      val change = if (old != null && old.size == luma.size)
        luma.indices.sumOf { abs(old[it] - luma[it]) } / luma.size / 255 else null
      previous = luma; sequence++
      emit(Bundle().apply {
        putInt("version", 1); putString("status", "sample"); putInt("sequence", sequence)
        putDouble("captureTimestampSeconds", time); putString("timestampBasis", "camera_monotonic")
        putInt("sourceWidth", width); putInt("sourceHeight", height)
        putDouble("light", mean); putDouble("detail", detail); putDouble("edgeCoverage", coverage)
        putBoolean("valid", reason == null); putString("reason", reason)
        if (change != null) putDouble("imageChange", change)
        putBoolean("overlapVerified", false); putInt("rotationDegrees", image.imageInfo.rotationDegrees)
      })
    } catch (_: Exception) {
      emit(Bundle().apply { putInt("version", 1); putString("status", "unavailable"); putString("reason", "analysis_failed") })
    } finally { image.close() }
  }

  fun close() { executor.shutdown() }
}
