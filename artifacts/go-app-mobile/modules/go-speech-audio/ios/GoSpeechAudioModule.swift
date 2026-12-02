import AVFoundation
import ExpoModulesCore

struct GoSpeechAudioOptions: Record {
  @Field var text: String = ""
  @Field var language: String = "es-ES"
  @Field var voice: String? = nil
}

private final class SpeechAudioJob {
  let id = UUID()
  let promise: Promise
  let url: URL
  var file: AVAudioFile?
  var frames: AVAudioFramePosition = 0
  var timeout: DispatchWorkItem?
  init(promise: Promise, url: URL) { self.promise = promise; self.url = url }
}

/** Produces actual PCM audio at natural speed. No microphone or remote API. */
public final class GoSpeechAudioModule: Module {
  private let synthesizer = AVSpeechSynthesizer()
  private let lock = NSLock()
  private var active: SpeechAudioJob?
  private var ownedURLs = Set<URL>()

  public func definition() -> ModuleDefinition {
    Name("GoSpeechAudio")
    Function("isAvailable") { !self.installedVoices().isEmpty }
    AsyncFunction("synthesize") { (options: GoSpeechAudioOptions, promise: Promise) in
      self.cancelPending()
      guard !options.text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty,
            options.text.utf16.count <= 100000 else {
        promise.reject("E_TEXT_LENGTH", "La respuesta supera el límite de voz del dispositivo. Puedes leerla en pantalla.")
        return
      }
      let voices = self.installedVoices()
      let normalized = options.language.replacingOccurrences(of: "_", with: "-").lowercased()
      let language = normalized.split(separator: "-").first.map(String.init) ?? normalized
      let voice: AVSpeechSynthesisVoice?
      if let identifier = options.voice {
        voice = voices.first { $0.identifier == identifier }
      } else {
        voice = voices.first { $0.language.replacingOccurrences(of: "_", with: "-").lowercased() == normalized }
          ?? voices.first { $0.language.lowercased().split(separator: "-").first.map(String.init) == language }
      }
      guard let voice else {
        promise.reject("E_OFFLINE_VOICE", "La voz elegida no está instalada en el dispositivo. Revisa los ajustes de voz.")
        return
      }
      do {
        let directory = try self.cacheDirectory()
        let url = directory.appendingPathComponent("go-" + UUID().uuidString + ".wav")
        let job = SpeechAudioJob(promise: promise, url: url)
        self.lock.lock(); self.active = job; self.lock.unlock()
        let timeout = DispatchWorkItem { [weak self, weak job] in
          guard let job else { return }
          self?.fail(job, "E_TIMEOUT", "El dispositivo ha tardado demasiado en preparar la voz.")
        }
        job.timeout = timeout
        DispatchQueue.main.asyncAfter(deadline: .now() + 180, execute: timeout)
        let utterance = AVSpeechUtterance(string: options.text)
        utterance.voice = voice
        utterance.rate = AVSpeechUtteranceDefaultSpeechRate
        utterance.pitchMultiplier = 1
        utterance.volume = 1
        self.synthesizer.write(utterance) { [weak self] buffer in self?.receive(buffer, for: job) }
      } catch {
        promise.reject("E_SYNTHESIS", "No se pudo preparar la voz del dispositivo.")
      }
    }.runOnQueue(.main)
    AsyncFunction("cancel") { self.cancelPending() }.runOnQueue(.main)
    AsyncFunction("dispose") { (uri: String, promise: Promise) in
      guard let url = URL(string: uri), url.isFileURL else { promise.resolve(nil); return }
      let normalized = url.standardizedFileURL
      self.lock.lock()
      let owned = self.ownedURLs.contains(normalized)
      self.lock.unlock()
      guard owned else { promise.resolve(nil); return }
      do {
        if FileManager.default.fileExists(atPath: normalized.path) { try FileManager.default.removeItem(at: normalized) }
        self.lock.lock(); self.ownedURLs.remove(normalized); self.lock.unlock()
        promise.resolve(nil)
      } catch { promise.reject("E_DISPOSE", "No se pudo eliminar el audio temporal.") }
    }.runOnQueue(.main)
    OnCreate {
      // Confined to this module's cache. Remove leftovers after an interrupted process.
      if let directory = try? self.cacheDirectory(), let files = try? FileManager.default.contentsOfDirectory(at: directory, includingPropertiesForKeys: nil) {
        for file in files where file.lastPathComponent.hasPrefix("go-") && file.pathExtension == "wav" { try? FileManager.default.removeItem(at: file) }
      }
    }
    OnDestroy {
      DispatchQueue.main.async {
        self.cancelPending()
        self.lock.lock(); let files = self.ownedURLs; self.ownedURLs.removeAll(); self.lock.unlock()
        for file in files { try? FileManager.default.removeItem(at: file) }
      }
    }
  }

  private func installedVoices() -> [AVSpeechSynthesisVoice] {
    AVSpeechSynthesisVoice.speechVoices().filter { voice in
      // Only Apple's available system voices. Third-party providers can have a network policy.
      guard voice.identifier.hasPrefix("com.apple.") else { return false }
      if #available(iOS 17.0, *), voice.voiceTraits.contains(.isPersonalVoice) { return false }
      return true
    }
  }
  private func cacheDirectory() throws -> URL {
    let root = try FileManager.default.url(for: .cachesDirectory, in: .userDomainMask, appropriateFor: nil, create: true)
    let directory = root.appendingPathComponent("go-speech-audio", isDirectory: true)
    try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
    return directory.standardizedFileURL
  }
  private func receive(_ buffer: AVAudioBuffer, for job: SpeechAudioJob) {
    self.lock.lock()
    guard self.active === job else { self.lock.unlock(); return }
    guard let pcm = buffer as? AVAudioPCMBuffer else {
      self.lock.unlock(); self.fail(job, "E_AUDIO_FORMAT", "La voz del dispositivo ha devuelto un audio no compatible."); return
    }
    if pcm.frameLength == 0 {
      self.active = nil; job.file = nil; job.timeout?.cancel()
      let hasAudio = job.frames > 0
      if hasAudio { self.ownedURLs.insert(job.url.standardizedFileURL) }
      self.lock.unlock()
      if hasAudio { job.promise.resolve(["uri": job.url.absoluteString]) }
      else {
        try? FileManager.default.removeItem(at: job.url)
        job.promise.reject("E_EMPTY_AUDIO", "La voz del dispositivo no ha producido audio.")
      }
      return
    }
    do {
      if job.file == nil {
        job.file = try AVAudioFile(forWriting: job.url, settings: pcm.format.settings,
                                  commonFormat: pcm.format.commonFormat, interleaved: pcm.format.isInterleaved)
      }
      try job.file?.write(from: pcm)
      job.frames += AVAudioFramePosition(pcm.frameLength)
      self.lock.unlock()
    } catch {
      self.lock.unlock(); self.fail(job, "E_SYNTHESIS", "No se pudo guardar el audio temporal de la respuesta.")
    }
  }
  private func cancelPending() {
    self.lock.lock(); let job = self.active; self.active = nil; job?.file = nil; job?.timeout?.cancel(); self.lock.unlock()
    self.synthesizer.stopSpeaking(at: .immediate)
    if let job {
      try? FileManager.default.removeItem(at: job.url)
      job.promise.reject("E_CANCELLED", "Se ha cancelado la preparación de voz.")
    }
  }
  private func fail(_ job: SpeechAudioJob, _ code: String, _ message: String) {
    self.lock.lock()
    guard self.active === job else { self.lock.unlock(); return }
    self.active = nil; job.file = nil; job.timeout?.cancel(); self.lock.unlock()
    try? FileManager.default.removeItem(at: job.url)
    DispatchQueue.main.async {
      self.lock.lock(); let newerJobExists = self.active != nil; self.lock.unlock()
      if !newerJobExists { self.synthesizer.stopSpeaking(at: .immediate) }
      job.promise.reject(code, message)
    }
  }
}
