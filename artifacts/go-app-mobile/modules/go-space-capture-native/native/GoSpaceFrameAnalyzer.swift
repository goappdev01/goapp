import AVFoundation
import Foundation

/// A sampled analysis output on ExpoCamera's existing session. It never records another video.
/// Native implementation candidate: requires an actual iOS build and device validation.
final class GoSpaceFrameAnalyzer: NSObject, AVCaptureVideoDataOutputSampleBufferDelegate {
  private let output = AVCaptureVideoDataOutput()
  private let queue = DispatchQueue(label: "go.spaces.frame-quality", qos: .utility)
  private let emit: ([String: Any]) -> Void
  private weak var session: AVCaptureSession?
  private var lastTime = -Double.infinity
  private var sequence = 0
  private var previous: [Double]?

  init(emit: @escaping ([String: Any]) -> Void) {
    self.emit = emit
    super.init()
    output.videoSettings = [kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_420YpCbCr8BiPlanarVideoRange]
    output.alwaysDiscardsLateVideoFrames = true
    output.setSampleBufferDelegate(self, queue: queue)
  }

  /// Must run on ExpoCamera.sessionQueue, before recording starts.
  func attach(to session: AVCaptureSession) {
    session.beginConfiguration()
    defer { session.commitConfiguration() }
    guard session.canAddOutput(output) else {
      emit(["version": 1, "status": "unavailable", "reason": "unsupported_output_combination"])
      return
    }
    session.addOutput(output)
    self.session = session
  }

  /// Must run on ExpoCamera.sessionQueue after recording stops or the view is removed.
  func detach() {
    output.setSampleBufferDelegate(nil, queue: nil)
    if let session, session.outputs.contains(output) {
      session.beginConfiguration()
      session.removeOutput(output)
      session.commitConfiguration()
    }
    session = nil
  }

  func captureOutput(_ output: AVCaptureOutput, didOutput sampleBuffer: CMSampleBuffer,
                     from connection: AVCaptureConnection) {
    let time = CMSampleBufferGetPresentationTimeStamp(sampleBuffer).seconds
    guard time.isFinite, time - lastTime >= 0.5,
          let pixelBuffer = CMSampleBufferGetImageBuffer(sampleBuffer),
          CVPixelBufferGetPlaneCount(pixelBuffer) > 0 else { return }
    lastTime = time
    CVPixelBufferLockBaseAddress(pixelBuffer, .readOnly)
    defer { CVPixelBufferUnlockBaseAddress(pixelBuffer, .readOnly) }
    guard let base = CVPixelBufferGetBaseAddressOfPlane(pixelBuffer, 0) else { return }
    let width = CVPixelBufferGetWidthOfPlane(pixelBuffer, 0)
    let height = CVPixelBufferGetHeightOfPlane(pixelBuffer, 0)
    let stride = CVPixelBufferGetBytesPerRowOfPlane(pixelBuffer, 0)
    guard width >= 32, height >= 32 else { return }
    let bytes = base.assumingMemoryBound(to: UInt8.self)
    let sw = 128, sh = 72
    var luma = [Double](repeating: 0, count: sw * sh)
    for y in 0..<sh { for x in 0..<sw {
      let sx = min(width - 1, x * width / sw), sy = min(height - 1, y * height / sh)
      // The requested YUV format is video-range Y. No full-size RGB conversion or bridge transfer.
      luma[y * sw + x] = max(0, min(255, (Double(bytes[sy * stride + sx]) - 16) * 255 / 219))
    } }
    var light = 0.0, bright = 0, edges = 0, edgeSum = 0.0, count = 0
    for y in 2..<(sh - 2) { for x in 2..<(sw - 2) {
      let i = y * sw + x, value = luma[i]
      let edge = max(abs(luma[i - 1] - luma[i + 1]), abs(luma[i - sw] - luma[i + sw]))
      light += value; if value > 240 { bright += 1 }
      edgeSum += edge; if edge >= 20 { edges += 1 }; count += 1
    } }
    let mean = light / Double(count), detail = edgeSum / Double(count), coverage = Double(edges) / Double(count)
    let reason: String? = mean < 55 ? "dark" : mean > 220 || Double(bright) / Double(count) > 0.48
      ? "bright" : coverage < 0.03 || detail < 3 ? "detail" : nil
    var change: Double? = nil
    if let previous, previous.count == luma.count {
      change = zip(previous, luma).reduce(0.0) { $0 + abs($1.0 - $1.1) } / Double(luma.count) / 255
    }
    previous = luma; sequence += 1
    emit(["version": 1, "status": "sample", "sequence": sequence,
      "captureTimestampSeconds": time, "timestampBasis": "camera_monotonic",
      "sourceWidth": width, "sourceHeight": height, "light": mean, "detail": detail,
      "edgeCoverage": coverage, "valid": reason == nil, "reason": (reason as Any?) ?? NSNull(),
      "imageChange": (change as Any?) ?? NSNull(), "overlapVerified": false,
      "rotationDegrees": connection.videoOrientation == .portrait ? 90
        : connection.videoOrientation == .portraitUpsideDown ? 270
          : connection.videoOrientation == .landscapeLeft ? 180 : 0])
  }
}
