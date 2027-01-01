package scan.app

import android.app.AlertDialog
import android.content.ClipData
import android.content.ClipboardManager
import android.graphics.Bitmap
import android.graphics.Color
import android.graphics.ImageDecoder
import android.graphics.Typeface
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.SystemClock
import android.text.InputType
import android.view.View
import android.view.Window
import android.view.WindowInsets
import android.widget.ArrayAdapter
import android.widget.Button
import android.widget.CheckBox
import android.widget.EditText
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.RadioButton
import android.widget.RadioGroup
import android.widget.ScrollView
import android.widget.Spinner
import android.widget.TextView
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts.PickVisualMedia
import androidx.activity.result.contract.ActivityResultContracts.TakePicture
import androidx.core.content.FileProvider
import androidx.core.widget.addTextChangedListener
import androidx.lifecycle.lifecycleScope
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import scan.Field
import scan.Kind
import scan.Patient
import scan.Score
import scan.answersIn
import scan.linesOf
import scan.readByRules
import scan.score
import java.io.File

/** The made-up lists in assets/examples, which come with their right answers. */
private enum class Example(val label: String, val file: String, val kind: Kind) {
    ONE_WARD("List of one ward", "list-one-ward", Kind.LIST),
    ALL_WARDS("List of all wards", "list-all-wards", Kind.LIST),
    STICKERS("Stickers", "stickers", Kind.STICKERS),
}

/** One way of reading the photo, and how it went. */
private class Reading(val name: String, val patients: List<Patient>, val seconds: Double, val expected: Int? = null, val error: String? = null, val answers: List<String> = emptyList())

/** Reads a photo of a patient list in three ways next to each other, to see which works. It saves and sends nothing. */
class MainActivity : ComponentActivity() {
    private val photoFile by lazy { File(cacheDir, "photos/photo.jpg") }
    private val takePhoto = registerForActivityResult(TakePicture()) { taken -> if (taken) read(Uri.fromFile(photoFile)) else photoFile.delete() }
    private val pickPhoto = registerForActivityResult(PickVisualMedia()) { uri -> if (uri != null) read(uri) }

    private lateinit var nanoText: TextView
    private lateinit var nanoButton: Button
    private lateinit var kinds: RadioGroup
    private lateinit var which: Spinner
    private lateinit var status: TextView
    private lateinit var picture: ImageView
    private lateinit var results: LinearLayout

    private var reading: Job? = null
    private var readings = listOf<Reading>()
    private var textRead = ""

    private val kind get() = if (kinds.checkedRadioButtonId == STICKERS_ID) Kind.STICKERS else Kind.LIST
    private val example get() = Example.entries.getOrNull(which.selectedItemPosition - 1)

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        requestWindowFeature(Window.FEATURE_NO_TITLE)
        val page = column().apply { setPadding(dp(16), dp(8), dp(16), dp(32)) }
        setContentView(ScrollView(this).apply {
            addView(page)
            setOnApplyWindowInsetsListener { view, insets ->
                val bars = insets.getInsets(WindowInsets.Type.systemBars() or WindowInsets.Type.displayCutout() or WindowInsets.Type.ime())
                view.setPadding(bars.left, bars.top, bars.right, bars.bottom)
                insets
            }
        })

        page.addView(text("Scan test", 24f, bold = true))
        page.addView(text("Use made-up lists only. Everything is read on this phone, and nothing is saved or sent.", 14f))
        nanoText = text("Checking for Gemini Nano…", 14f).also(page::addView)
        nanoButton = button("Download Gemini Nano") { downloadNano() }.also(page::addView)
        nanoButton.visibility = View.GONE

        page.addView(text("What is in the photo?", 16f, bold = true))
        kinds = RadioGroup(this).apply {
            addView(RadioButton(context).apply { id = LIST_ID; text = "A list on a computer screen" })
            addView(RadioButton(context).apply { id = STICKERS_ID; text = "Patient stickers" })
            check(LIST_ID)
        }.also(page::addView)
        page.addView(text("Is it one of the made-up examples? Then it's checked against the right answers.", 14f))
        which = Spinner(this).apply {
            adapter = ArrayAdapter(context, android.R.layout.simple_spinner_dropdown_item, listOf("No, something else") + Example.entries.map { it.label })
            minimumHeight = dp(48)
        }.also(page::addView)

        page.addView(button("Take a photo") { takePhoto() })
        page.addView(button("Choose a picture") { pickPhoto.launch(PickVisualMediaRequest(PickVisualMedia.ImageOnly)) })
        page.addView(button("Use a built-in example") { chooseExample() })

        status = text("", 16f).also(page::addView)
        status.accessibilityLiveRegion = View.ACCESSIBILITY_LIVE_REGION_POLITE
        picture = ImageView(this).apply { adjustViewBounds = true; contentDescription = "The photo that was read"; setPadding(0, dp(8), 0, dp(8)) }.also(page::addView)
        results = column().also(page::addView)
        checkNano()
    }

    private fun checkNano() = lifecycleScope.launch {
        val state = try { Nano.state() } catch (e: CancellationException) { throw e } catch (e: Exception) {
            nanoText.text = "Gemini Nano can't be reached: ${e.message}"
            return@launch
        }
        nanoButton.visibility = if (state == Nano.State.TO_DOWNLOAD || state == Nano.State.DOWNLOADING) View.VISIBLE else View.GONE
        nanoText.text = when (state) {
            Nano.State.READY -> "Gemini Nano is ready (${Nano.name()})."
            Nano.State.TO_DOWNLOAD -> "Gemini Nano still has to be downloaded to this phone. It's large, so use Wi-Fi."
            Nano.State.DOWNLOADING -> "This phone is already downloading Gemini Nano."
            Nano.State.MISSING -> "This phone doesn't offer Gemini Nano to apps (yet). Reading without AI still works."
        }
    }

    private fun downloadNano() {
        nanoButton.isEnabled = false
        lifecycleScope.launch {
            try {
                Nano.download { nanoText.text = "Downloading Gemini Nano: $it MB so far." }
                checkNano()
            } catch (e: CancellationException) { throw e } catch (e: Exception) {
                nanoText.text = "The download failed: ${e.message}"
            } finally {
                nanoButton.isEnabled = true
            }
        }
    }

    private fun takePhoto() {
        photoFile.parentFile?.mkdirs()
        try {
            takePhoto.launch(FileProvider.getUriForFile(this, "$packageName.photos", photoFile))
        } catch (_: android.content.ActivityNotFoundException) {
            status.text = "There's no camera app to take the photo with."
        }
    }

    private fun chooseExample() {
        val choices = Example.entries.flatMap { listOf(it to "", it to "-photo") }
        AlertDialog.Builder(this).setTitle("Which example?")
            .setItems(choices.map { (e, photo) -> e.label + if (photo.isEmpty()) ", straight" else ", as if photographed" }.toTypedArray()) { _, i ->
                val (example, photo) = choices[i]
                kinds.check(if (example.kind == Kind.STICKERS) STICKERS_ID else LIST_ID)
                which.setSelection(example.ordinal + 1)
                read(ImageDecoder.createSource(assets, "examples/${example.file}$photo.jpg"), example.kind, example)
            }.show()
    }

    private fun read(uri: Uri) = read(
        if (uri.scheme == "file") ImageDecoder.createSource(photoFile) else ImageDecoder.createSource(contentResolver, uri), kind, example,
    )

    private fun read(source: ImageDecoder.Source, kind: Kind, example: Example?) {
        reading?.cancel()
        results.removeAllViews()
        picture.setImageDrawable(null)
        readings = emptyList()
        textRead = ""
        reading = lifecycleScope.launch {
            try {
                status.text = "Reading the text…"
                val photo = withContext(Dispatchers.IO) { try { decode(source) } finally { photoFile.delete() } }
                picture.setImageBitmap(photo)
                val answers = example?.let { e -> withContext(Dispatchers.IO) { answersIn(assets.open("examples/${e.file}.txt").bufferedReader().use { it.readText() }) } }

                val start = SystemClock.elapsedRealtime()
                val words = wordsOn(photo)
                val reader = SystemClock.elapsedRealtime() - start
                val (found, patients) = withContext(Dispatchers.Default) { linesOf(words).joinToString("\n") { it.spaced } to readByRules(words, kind) }
                textRead = found
                fun since(from: Long) = (SystemClock.elapsedRealtime() - from) / 1000.0
                add(Reading("Without AI", patients, since(start)), answers)

                val state = runCatching { Nano.state() }.getOrDefault(Nano.State.MISSING)
                if (state != Nano.State.READY) { status.text = "Done, without Gemini Nano: it isn't ready on this phone."; return@launch }
                for ((name, image) in listOf("Gemini Nano, from the text" to null, "Gemini Nano, from text and photo" to photo)) {
                    val from = SystemClock.elapsedRealtime()
                    val result = try {
                        val nano = Nano.read(words, kind, image) { done, of -> status.text = "$name: part ${done + 1} of $of…" }
                        Reading(name, nano.patients, since(from) + reader / 1000.0, nano.expected, answers = nano.answers)
                    } catch (e: CancellationException) { throw e } catch (e: Exception) {
                        Reading(name, emptyList(), since(from), error = e.message ?: e.javaClass.simpleName)
                    }
                    add(result, answers)
                }
                status.text = "Done. Nothing is saved: this is only a test."
            } catch (e: CancellationException) { throw e } catch (e: Exception) {
                status.text = "That didn't work: ${e.message ?: e.javaClass.simpleName}"
            }
        }
    }

    private fun decode(source: ImageDecoder.Source): Bitmap = ImageDecoder.decodeBitmap(source) { decoder, info, _ ->
        decoder.allocator = ImageDecoder.ALLOCATOR_SOFTWARE
        val long = maxOf(info.size.width, info.size.height)
        if (long > MAX_PIXELS) decoder.setTargetSize(info.size.width * MAX_PIXELS / long, info.size.height * MAX_PIXELS / long)
    }

    /** Adds a way of reading to the results, and shows it if it's the first. */
    private fun add(reading: Reading, answers: List<Patient>?) {
        readings = readings + reading
        if (readings.size == 1) {
            results.addView(button("Copy a report of this test") { copyReport(answers) })
            results.addView(text("Tap a way of reading to see its patients.", 14f))
        }
        val table = column().apply { visibility = if (readings.size == 1) View.VISIBLE else View.GONE }
        val score = answers?.let { score(reading.patients, it) }
        results.addView(button("${reading.name}\n${summary(reading, score)}") { table.visibility = if (table.visibility == View.VISIBLE) View.GONE else View.VISIBLE })
        results.addView(table)
        reading.error?.let { table.addView(text("It failed: $it", 14f, color = WARN)) }
        if (reading.expected != null && reading.error == null && reading.expected != reading.patients.size) {
            table.addView(text("The text has ${reading.expected} patients, but it gave ${reading.patients.size}. Check who is missing.", 14f, color = WARN))
        }
        reading.patients.forEachIndexed { i, patient -> table.addView(card(i + 1, patient)) }
    }

    private fun summary(reading: Reading, score: Score?): String {
        val doubtful = reading.patients.sumOf { it.doubts.size }
        val time = "%.1f s".format(reading.seconds)
        if (reading.error != null) return "failed after $time"
        return "${reading.patients.size} patients, $doubtful to check, $time" + if (score == null) "" else "\n${score.right} of ${score.total} details right"
    }

    /** A patient as it would be added, to correct first. */
    private fun card(number: Int, patient: Patient) = column().apply {
        setPadding(0, dp(12), 0, dp(12))
        addView(CheckBox(context).apply { text = "Patient $number"; isChecked = true; setTypeface(null, Typeface.BOLD) })
        for (field in Field.entries) {
            val doubt = patient.doubts[field]
            val label = text(field.label + if (doubt == null) "" else ": check this. $doubt", 13f, color = if (doubt == null) null else WARN)
            val box = EditText(context).apply {
                id = View.generateViewId()
                setText(patient[field])
                setSingleLine()
                inputType = if (field == Field.BIRTH) InputType.TYPE_CLASS_DATETIME or InputType.TYPE_DATETIME_VARIATION_DATE else InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS
                // Once it's corrected there's nothing left to check.
                addTextChangedListener { label.text = field.label; label.setTextColor(currentTextColor) }
            }
            label.labelFor = box.id
            addView(label)
            addView(box)
        }
    }

    /** What to send back about this test. Without the patients, unless it's a made-up example. */
    private fun copyReport(answers: List<Patient>?) {
        val report = buildString {
            appendLine("Scan test 0.1 on ${Build.MANUFACTURER} ${Build.MODEL}, Android ${Build.VERSION.RELEASE}")
            appendLine(nanoText.text)
            for (reading in readings) {
                val score = answers?.let { score(reading.patients, it) }
                appendLine("\n${reading.name}: ${summary(reading, score).replace("\n", ", ")}")
                reading.error?.let { appendLine("Error: $it") }
                if (score != null) {
                    appendLine("Patients missed: ${score.missedPatients}, extra: ${score.extraPatients}, wrong but not marked: ${score.unmarked}")
                    score.wrong.forEach { appendLine("- $it") }
                    if (score.wrong.isNotEmpty() || score.missedPatients > 0) reading.answers.forEach { appendLine("AI answer:\n$it") }
                }
            }
            if (answers != null) appendLine("\nText read:\n$textRead")
        }
        getSystemService(ClipboardManager::class.java).setPrimaryClip(ClipData.newPlainText("Scan test report", report))
        Toast.makeText(this, "Report copied", Toast.LENGTH_SHORT).show()
    }

    private fun column() = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
    private fun dp(size: Int) = (size * resources.displayMetrics.density).toInt()
    private fun text(words: String, size: Float, bold: Boolean = false, color: Int? = null) = TextView(this).apply {
        text = words
        textSize = size
        if (bold) setTypeface(null, Typeface.BOLD)
        if (color != null) setTextColor(color)
        setPadding(0, dp(8), 0, 0)
    }
    private fun button(words: String, click: () -> Unit) = Button(this).apply { text = words; isAllCaps = false; setOnClickListener { click() } }

    private companion object {
        const val LIST_ID = 1001
        const val STICKERS_ID = 1002
        /** Enough for small text on a photo of a whole screen, and fits in memory. */
        const val MAX_PIXELS = 4000
        val WARN = Color.rgb(217, 119, 6)
    }
}
