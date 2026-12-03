const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const marker = 'GO_SPACE_FRAME_ANALYSIS_V1';
const expectedVersion = '58.0.12';
function replaceOnce(source, anchor, replacement, label) {
  if (source.split(anchor).length !== 2) throw Error(`GO native capture: unsupported source at ${label}; no guessed patch applied`);
  return source.replace(anchor, replacement);
}
const files = {
  iosModule: 'ios/CameraViewModule.swift',
  iosView: 'ios/Current/CameraView.swift',
  androidModule: 'android/src/main/java/expo/modules/camera/CameraViewModule.kt',
  androidView: 'android/src/main/java/expo/modules/camera/ExpoCameraView.kt',
};

/** Prepare all edits in memory; fail without touching source on version/anchor mismatch. */
function planNativeCapturePatch(cameraRoot) {
  const version = JSON.parse(fs.readFileSync(path.join(cameraRoot, 'package.json'), 'utf8')).version;
  if (version !== expectedVersion) throw Error(`GO native capture supports expo-camera ${expectedVersion}; found ${version}`);
  const sources = Object.fromEntries(Object.entries(files).map(([name, file]) =>
    [name, fs.readFileSync(path.join(cameraRoot, file), 'utf8').replace(/\r\n/g, '\n')]));
  const marked = Object.values(sources).map(source => source.includes(marker));
  if (marked.every(Boolean)) {
    for (const [file, name] of [
      ['ios/Current/GoSpaceFrameAnalyzer.swift', 'GoSpaceFrameAnalyzer.swift'],
      ['android/src/main/java/expo/modules/camera/GoSpaceFrameAnalyzer.kt', 'GoSpaceFrameAnalyzer.kt'],
    ]) {
      const current = path.join(cameraRoot, file);
      if (!fs.existsSync(current) || fs.readFileSync(current, 'utf8') !== fs.readFileSync(path.join(__dirname, '../native', name), 'utf8'))
        throw Error('GO native capture: helper mismatch in a previously patched dependency; reinstall from lockfile');
    }
    return { alreadyPatched: true, files: [] };
  }
  if (marked.some(Boolean)) throw Error('GO native capture: partial patch detected; restore dependency from lockfile before rebuilding');
  let { iosModule, iosView, androidModule, androidView } = sources;
  iosModule = replaceOnce(iosModule, '"onRecordingProgress"]', `"onRecordingProgress", "onGoFrameQuality"] // ${marker}`, 'iOS events');
  iosModule = replaceOnce(iosModule, '    Name("ExpoCamera")', `    Name("ExpoCamera")
    Property("goFrameAnalysisVersion") { 1 }`, 'iOS capability');
  iosModule = replaceOnce(iosModule, '      Prop("facing")', `      Prop("goFrameAnalysisEnabled") { (view: CameraView, enabled: Bool?) in
        view.goFrameAnalysisEnabled = enabled ?? false
      }

      Prop("facing")`, 'iOS prop');
  iosView = replaceOnce(iosView, '  let onRecordingProgress = EventDispatcher()', `  let onRecordingProgress = EventDispatcher()
  // ${marker}: a sampled output on the same camera session, not a second camera.
  let onGoFrameQuality = EventDispatcher()
  private var goFrameAnalyzer: GoSpaceFrameAnalyzer?
  var goFrameAnalysisEnabled = false
  private func configureGoFrameAnalysis() {
    if goFrameAnalysisEnabled && mode == .video && sessionManager.currentVideoFileOutput != nil && goFrameAnalyzer == nil {
      let analyzer = GoSpaceFrameAnalyzer { [weak self] event in
        DispatchQueue.main.async { self?.onGoFrameQuality(event) }
      }
      goFrameAnalyzer = analyzer
      analyzer.attach(to: session)
    } else if !goFrameAnalysisEnabled || mode != .video {
      goFrameAnalyzer?.detach(); goFrameAnalyzer = nil
    }
  }`, 'iOS view output');
  iosView = replaceOnce(iosView, `      self.sessionManager.updateCameraIsActive()
      DispatchQueue.main.async {
        self.onCameraReady()`, `      // Finish the output graph before starting the session or announcing camera readiness.
      // The guide remounts CameraView for video mode, so this is never added during recordAsync.
      self.configureGoFrameAnalysis()
      self.sessionManager.updateCameraIsActive()
      DispatchQueue.main.async {
        self.onCameraReady()`, 'iOS readiness ordering');
  iosView = replaceOnce(iosView, '    lifecycleManager?.unregisterAppLifecycleListener(self)', `    sessionQueue.async { [self] in
      goFrameAnalyzer?.detach(); goFrameAnalyzer = nil
    }
    lifecycleManager?.unregisterAppLifecycleListener(self)`, 'iOS cleanup');

  androidModule = replaceOnce(androidModule, '  "onRecordingProgress"\n)', `  "onRecordingProgress", "onGoFrameQuality" // ${marker}
)`, 'Android events');
  androidModule = replaceOnce(androidModule, '    Name("ExpoCamera")', `    Name("ExpoCamera")
    Property("goFrameAnalysisVersion") { 1 }`, 'Android capability');
  androidModule = replaceOnce(androidModule, '      Prop("facing")', `      Prop("goFrameAnalysisEnabled") { view, enabled: Boolean? ->
        view.goFrameAnalysisEnabled = enabled ?: false
      }

      Prop("facing")`, 'Android prop');
  androidView = replaceOnce(androidView, '  private var shouldCreateCamera = false', `  // ${marker}
  var goFrameAnalysisEnabled = false
    set(value) { if (field != value) { field = value; shouldCreateCamera = true } }
  private var goFrameAnalyzer: GoSpaceFrameAnalyzer? = null
  private val onGoFrameQuality by EventDispatcher<Bundle>()
  private var shouldCreateCamera = false`, 'Android view');
  androidView = replaceOnce(androidView, '    imageAnalysisUseCase = if (shouldScanBarcodes) {', `    imageAnalysisUseCase = if (goFrameAnalysisEnabled) {
      val analyzer = GoSpaceFrameAnalyzer { event -> post { onGoFrameQuality(event) } }
      goFrameAnalyzer = analyzer
      ImageAnalysis.Builder()
        .setTargetResolution(Size(640, 480))
        .setBackpressureStrategy(ImageAnalysis.STRATEGY_KEEP_ONLY_LATEST)
        .build().also { it.setAnalyzer(analyzer.executor, analyzer) }
    } else if (shouldScanBarcodes) {`, 'Android analysis');
  androidView = replaceOnce(androidView, '        addUseCase(videoCapture)\n      }', `        addUseCase(videoCapture)
        if (goFrameAnalysisEnabled) imageAnalysisUseCase?.let { addUseCase(it) }
      }`, 'Android video');
  androidView = replaceOnce(androidView,
    '    camera = cameraProvider.bindToLifecycle(currentActivity, cameraSelector, useCases)',
    `    camera = try {
      cameraProvider.bindToLifecycle(currentActivity, cameraSelector, useCases)
    } catch (error: IllegalArgumentException) {
      if (!goFrameAnalysisEnabled || cameraMode != CameraMode.VIDEO) throw error
      // Preserve recorder quality. Unsupported devices get recording without analysis, never fake green.
      releaseBarcodeAnalyzer()
      imageAnalysisUseCase = null
      cameraProvider.unbindAll()
      onGoFrameQuality(Bundle().apply { putInt("version", 1); putString("status", "unavailable")
        putString("reason", "unsupported_output_combination") })
      cameraProvider.bindToLifecycle(currentActivity, cameraSelector,
        UseCaseGroup.Builder().addUseCase(preview).addUseCase(videoCapture).build())
    }`, 'Android fallback');
  androidView = replaceOnce(androidView, '    imageAnalysisUseCase?.clearAnalyzer()', `    imageAnalysisUseCase?.clearAnalyzer()
    goFrameAnalyzer?.close(); goFrameAnalyzer = null`, 'Android cleanup');
  const planned = Object.entries({ iosModule, iosView, androidModule, androidView }).map(([name, contents]) =>
    ({ file: path.join(cameraRoot, files[name]), contents }));
  for (const [file, name] of [
    ['ios/Current/GoSpaceFrameAnalyzer.swift', 'GoSpaceFrameAnalyzer.swift'],
    ['android/src/main/java/expo/modules/camera/GoSpaceFrameAnalyzer.kt', 'GoSpaceFrameAnalyzer.kt'],
  ]) planned.push({ file: path.join(cameraRoot, file), contents: fs.readFileSync(path.join(__dirname, '../native', name), 'utf8') });
  return { alreadyPatched: false, files: planned, version };
}
function applyNativeCapturePatch(cameraRoot) {
  const plan = planNativeCapturePatch(cameraRoot);
  for (const item of plan.files) { fs.mkdirSync(path.dirname(item.file), { recursive: true }); fs.writeFileSync(item.file, item.contents); }
  return { alreadyPatched: plan.alreadyPatched, version: plan.version ?? expectedVersion,
    files: plan.files.map(item => ({ file: item.file, sha256: crypto.createHash('sha256').update(item.contents).digest('hex') })) };
}
module.exports = { applyNativeCapturePatch, planNativeCapturePatch, expectedVersion };
