package scan.app

import android.graphics.Bitmap
import com.google.mlkit.genai.common.DownloadStatus
import com.google.mlkit.genai.common.FeatureStatus
import com.google.mlkit.genai.prompt.Generation
import com.google.mlkit.genai.prompt.ImagePart
import com.google.mlkit.genai.prompt.TextPart
import com.google.mlkit.genai.prompt.generateContentRequest
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.text.TextRecognition
import com.google.mlkit.vision.text.latin.TextRecognizerOptions
import kotlinx.coroutines.tasks.await
import scan.Kind
import scan.Patient
import scan.Question
import scan.Word
import scan.checkedTogether
import scan.patientsIn
import scan.questionsFor

/** Reads the words on a photo, on the phone. */
suspend fun wordsOn(photo: Bitmap): List<Word> {
    val reader = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS)
    try {
        return reader.process(InputImage.fromBitmap(photo, 0)).await().textBlocks.flatMap { it.lines }.flatMap { it.elements }.mapNotNull { e ->
            e.boundingBox?.let { Word(e.text, it.left.toFloat(), it.top.toFloat(), it.right.toFloat(), it.bottom.toFloat()) }
        }
    } finally {
        reader.close()
    }
}

/** Gemini Nano, the phone's own AI. */
object Nano {
    enum class State { READY, TO_DOWNLOAD, DOWNLOADING, MISSING }

    private val model by lazy { Generation.getClient() }

    suspend fun state() = when (model.checkStatus()) {
        FeatureStatus.AVAILABLE -> State.READY
        FeatureStatus.DOWNLOADABLE -> State.TO_DOWNLOAD
        FeatureStatus.DOWNLOADING -> State.DOWNLOADING
        else -> State.MISSING
    }

    /** The phone downloads it, not this app. */
    suspend fun download(progress: (megabytes: Long) -> Unit) = model.download().collect { status ->
        when (status) {
            is DownloadStatus.DownloadProgress -> progress(status.totalBytesDownloaded / 1_000_000)
            is DownloadStatus.DownloadFailed -> throw status.e
            else -> {}
        }
    }

    suspend fun name(): String = runCatching { model.getBaseModelName() }.getOrDefault("unknown")

    /** Has it sort the words into patients, a few at a time. With `photo` it also looks at that part of it. */
    suspend fun read(words: List<Word>, kind: Kind, photo: Bitmap?, progress: (done: Int, of: Int) -> Unit): NanoReading {
        val questions = questionsFor(words, kind)
        val answers = mutableListOf<String>()
        val patients = questions.flatMapIndexed { i, question ->
            progress(i, questions.size)
            val parts = TextPart(question.prompt)
            val response = model.generateContent(
                if (photo == null) generateContentRequest(parts) { precise() } else generateContentRequest(ImagePart(photo.part(question)), parts) { precise() },
            )
            val answer = response.candidates.firstOrNull()?.text.orEmpty()
            answers += answer
            patientsIn(answer, question)
        }
        return NanoReading(checkedTogether(patients), questions.sumOf { it.patients }, answers)
    }

    private fun com.google.mlkit.genai.prompt.GenerateContentRequest.Builder.precise() {
        temperature = 0f
        topK = 1
    }
}

/** `expected`: how many patients the text has, to notice any the AI left out. */
class NanoReading(val patients: List<Patient>, val expected: Int, val answers: List<String>)

private fun Bitmap.part(q: Question): Bitmap {
    val margin = (q.bottom - q.top) * 0.04f + 20
    val left = (q.left - margin).toInt().coerceIn(0, width - 1)
    val top = (q.top - margin).toInt().coerceIn(0, height - 1)
    val right = (q.right + margin).toInt().coerceIn(left + 1, width)
    val bottom = (q.bottom + margin).toInt().coerceIn(top + 1, height)
    return Bitmap.createBitmap(this, left, top, right - left, bottom - top)
}
