package go.modules.speechaudio

import android.net.Uri
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import expo.modules.kotlin.Promise
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.records.Field
import expo.modules.kotlin.records.Record
import java.io.File
import java.util.Locale
import java.util.UUID
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean

class GoSpeechAudioOptions : Record {
  @Field var text: String = ""
  @Field var language: String = "es-ES"
  @Field var voice: String? = null
}

/** Produces actual private WAV audio; expo-audio owns playback, position and duration. */
class GoSpeechAudioModule : Module() {
  private val handler = Handler(Looper.getMainLooper())
  private val fileWorker = Executors.newSingleThreadExecutor()
  private var engine: TextToSpeech? = null
  private var ready = false
  private var initializing = false
  private var destroyed = false
  private var active: Job? = null
  private val ownedFiles = mutableSetOf<String>()
  private data class Job(val id: String, val options: GoSpeechAudioOptions, val file: File,
    val chunks: List<String>, val promise: Promise, var timeout: Runnable? = null, var index: Int = 0,
    val parts: MutableList<File> = mutableListOf(), val cancelled: AtomicBoolean = AtomicBoolean(false)) {
    val utteranceId: String get() = id + ":" + index
    val part: File get() = File(file.parentFile, "go-" + id + "-" + index + ".wav")
  }

  override fun definition() = ModuleDefinition {
    Name("GoSpeechAudio")
    Function("isAvailable") { !destroyed }
    AsyncFunction("synthesize") { options: GoSpeechAudioOptions, promise: Promise ->
      if (destroyed) { promise.reject("E_CONTEXT", "La síntesis de voz no está disponible.", null); return@AsyncFunction }
      if (options.text.isBlank() || options.text.length > 100000) {
        promise.reject("E_TEXT_LENGTH", "La respuesta supera el límite de voz del dispositivo. Puedes leerla en pantalla.", null)
        return@AsyncFunction
      }
      cancelPending()
      try {
        val directory = cacheDirectory()
        val job = Job(UUID.randomUUID().toString(), options, File(directory, "go-" + UUID.randomUUID().toString() + ".wav"), SpeechTextChunks.split(options.text, TextToSpeech.getMaxSpeechInputLength() - 1), promise)
        active = job
        resetTimeout(job)
        if (ready) synthesizePending(job) else initializeEngine()
      } catch (_: Exception) {
        active?.let { fail(it, "E_SYNTHESIS", "No se pudo preparar la voz del dispositivo.") }
          ?: promise.reject("E_SYNTHESIS", "No se pudo preparar la voz del dispositivo.", null)
      }
    }.runOnQueue(Queues.MAIN)
    AsyncFunction("cancel") { promise: Promise -> cancelPending(); promise.resolve(null) }.runOnQueue(Queues.MAIN)
    AsyncFunction("dispose") { uri: String, promise: Promise ->
      try {
        val parsed = Uri.parse(uri)
        val file = if (parsed.scheme == "file") parsed.path?.let { File(it).canonicalFile } else null
        if (file != null && ownedFiles.contains(file.path) && file.parentFile == cacheDirectory().canonicalFile) {
          if (file.exists() && !file.delete()) throw IllegalStateException("delete failed")
          ownedFiles.remove(file.path)
        }
        promise.resolve(null)
      } catch (_: Exception) { promise.reject("E_DISPOSE", "No se pudo eliminar el audio temporal.", null) }
    }.runOnQueue(Queues.MAIN)
    OnCreate { handler.post {
      // Confined to this module's cache: remove only generated crash leftovers.
      try { cacheDirectory().listFiles()?.filter { it.isFile && it.name.startsWith("go-") && it.extension == "wav" }?.forEach { it.delete() } } catch (_: Exception) {}
    } }
    OnDestroy { handler.post {
      destroyed = true; cancelPending()
      engine?.shutdown(); engine = null; ready = false; initializing = false
      fileWorker.shutdownNow()
      ownedFiles.forEach { File(it).delete() }; ownedFiles.clear()
    } }
  }

  private fun cacheDirectory(): File {
    val context = appContext.reactContext ?: throw IllegalStateException("context lost")
    val directory = File(context.cacheDir, "go-speech-audio")
    if (!directory.exists() && !directory.mkdirs()) throw IllegalStateException("cache unavailable")
    return directory.canonicalFile
  }
  private fun initializeEngine() {
    if (initializing || ready) return
    val context = appContext.reactContext ?: throw IllegalStateException("context lost")
    initializing = true
    engine = TextToSpeech(context.applicationContext) { status -> handler.post {
      if (destroyed) return@post
      initializing = false; ready = status == TextToSpeech.SUCCESS
      if (!ready) {
        active?.let { fail(it, "E_ENGINE", "Activa una voz sin conexión en los ajustes de texto a voz del dispositivo.") }
        engine?.shutdown(); engine = null; return@post
      }
      engine?.setOnUtteranceProgressListener(object : UtteranceProgressListener() {
        override fun onStart(utteranceId: String) {}
        override fun onDone(utteranceId: String) { handler.post {
          val job = active?.takeIf { it.utteranceId == utteranceId } ?: return@post
          if (!job.part.isFile || job.part.length() <= 44L) { fail(job, "E_EMPTY_AUDIO", "La voz del dispositivo no ha producido audio."); return@post }
          job.parts.add(job.part); job.index++
          resetTimeout(job)
          if (job.index < job.chunks.size) synthesizePending(job) else assemble(job)
        } }
        override fun onError(utteranceId: String) { handler.post {
          active?.takeIf { it.utteranceId == utteranceId }?.let { fail(it, "E_SYNTHESIS", "No se pudo generar la voz sin conexión.") }
        } }
        override fun onError(utteranceId: String, errorCode: Int) { onError(utteranceId) }
        override fun onStop(utteranceId: String, interrupted: Boolean) { handler.post {
          active?.takeIf { it.utteranceId == utteranceId }?.let { fail(it, "E_CANCELLED", "Se ha cancelado la preparación de voz.") }
        } }
      })
      active?.let { synthesizePending(it) }
    } }
  }
  private fun synthesizePending(job: Job) {
    if (active !== job) return
    val tts = engine ?: return
    try {
      val locale = Locale.forLanguageTag(job.options.language)
      val offline = tts.voices.orEmpty().filter { !it.isNetworkConnectionRequired && !it.features.orEmpty().contains(TextToSpeech.Engine.KEY_FEATURE_NOT_INSTALLED) }
      val voice = if (job.options.voice != null) offline.firstOrNull { it.name == job.options.voice }
        else offline.firstOrNull { it.locale.toLanguageTag().equals(locale.toLanguageTag(), true) }
          ?: offline.firstOrNull { it.locale.language == locale.language }
      if (voice == null || tts.isLanguageAvailable(voice.locale) < TextToSpeech.LANG_AVAILABLE || tts.setVoice(voice) != TextToSpeech.SUCCESS) {
        fail(job, "E_OFFLINE_VOICE", "La voz elegida no está instalada sin conexión. Revisa los ajustes de texto a voz del dispositivo."); return
      }
      if (tts.setSpeechRate(1f) != TextToSpeech.SUCCESS || tts.setPitch(1f) != TextToSpeech.SUCCESS) {
        fail(job, "E_RATE", "El dispositivo no ha aceptado la velocidad natural de voz."); return
      }
      if (tts.synthesizeToFile(job.chunks[job.index], Bundle(), job.part, job.utteranceId) != TextToSpeech.SUCCESS) {
        fail(job, "E_SYNTHESIS", "El dispositivo no ha aceptado la preparación de voz.")
      }
    } catch (_: Exception) { fail(job, "E_SYNTHESIS", "No se pudo generar la voz sin conexión.") }
  }
  private fun assemble(job: Job) {
    fileWorker.execute {
      try {
        WavAssembler.assemble(job.parts.toList(), job.file) { job.cancelled.get() }
        handler.post {
          if (active !== job) { deleteFiles(job); return@post }
          active = null; job.timeout?.let { handler.removeCallbacks(it) }
          job.parts.forEach { it.delete() }; ownedFiles.add(job.file.canonicalPath)
          job.promise.resolve(mapOf("uri" to Uri.fromFile(job.file).toString()))
        }
      } catch (_: Exception) { handler.post {
        if (active === job) fail(job, "E_AUDIO_FORMAT", "No se pudo preparar un archivo de voz completo en este dispositivo.") else deleteFiles(job)
      } }
    }
  }
  private fun resetTimeout(job: Job) {
    job.timeout?.let { handler.removeCallbacks(it) }
    job.timeout = Runnable { if (active === job) fail(job, "E_TIMEOUT", "El dispositivo ha tardado demasiado en preparar la voz.") }
    handler.postDelayed(job.timeout!!, 90000)
  }
  private fun deleteFiles(job: Job) { job.file.delete(); job.part.delete(); job.parts.forEach { it.delete() } }
  private fun cancelPending() {
    val job = active; active = null; engine?.stop()
    if (job != null) {
      job.cancelled.set(true); job.timeout?.let { handler.removeCallbacks(it) }; deleteFiles(job)
      job.promise.reject("E_CANCELLED", "Se ha cancelado la preparación de voz.", null)
    }
  }
  private fun fail(job: Job, code: String, message: String) {
    if (active !== job) return
    active = null; job.cancelled.set(true); job.timeout?.let { handler.removeCallbacks(it) }
    engine?.stop(); deleteFiles(job); job.promise.reject(code, message, null)
  }
}
