package scan

/** A question for the phone's AI about a few patients, and the part of the photo they're on. */
data class Question(val prompt: String, val read: String, val patients: Int, val left: Float, val top: Float, val right: Float, val bottom: Float)

private const val LINES_AT_A_TIME = 8
private const val STICKERS_AT_A_TIME = 4

/**
 * The photo's text in parts that fit the model. Its answer is one line per patient, which takes fewer words than
 * JSON and is easier to check.
 */
fun questionsFor(words: List<Word>, kind: Kind): List<Question> {
    if (kind == Kind.STICKERS) {
        return stickersOf(words).chunked(STICKERS_AT_A_TIME).map { stickers ->
            val read = stickers.withIndex().joinToString("\n\n") { (i, s) -> "Sticker ${i + 1}:\n" + s.joinToString("\n") { it.spaced } }
            question("The text below was read from patient stickers.", read, stickers.size, stickers.flatten())
        }
    }
    val lines = linesOf(words)
    val headings = headingsOf(lines)
    val ward = wardAbove(lines, headings)
    val above = listOfNotNull(ward.takeIf { it.isNotEmpty() }?.let { "Ward for all: $it" }, headings?.let { "Headings: ${it.spaced}" })
    return patientLines(lines, headings).chunked(LINES_AT_A_TIME).map { some ->
        question("The text below was read from a hospital's patient list. Each line is one patient, with | between columns.",
            (above + some.map { it.spaced }).joinToString("\n"), some.size, some)
    }
}

private fun question(intro: String, read: String, patients: Int, lines: List<Line>) = Question(
    prompt = """$intro Copy each patient's details into this format, one line per patient, in the same order:
surname | first names | folder number | date of birth | ward

Rules:
- Copy exactly what is there. Never guess or correct anything. Write ? for what is missing.
- The folder number may be called folder, hospital number or MRN. It is not a bed, phone or ID number.
- The date of birth is not the admission date. Keep it as it is written.
- Write only the lines, with no headings and no other words.

Text:
$read""",
    read = read, patients = patients,
    left = lines.minOf { it.left }, top = lines.minOf { it.top }, right = lines.maxOf { it.right }, bottom = lines.maxOf { it.bottom },
)

/** The patients in the AI's answer, each checked against the text that was read. */
fun patientsIn(answer: String, question: Question): List<Patient> = answer.lines()
    .map { it.trim().trim('`').removePrefix("-").trim().trim('|') }
    .filter { line -> line.count { it == '|' } >= 3 && line.any(Char::isDigit) }
    .map { line ->
        val cells = line.split("|").map { it.trim().takeIf { c -> c != "?" }.orEmpty() }
        checked(Field.entries.associateWith { cells.getOrNull(it.ordinal).orEmpty() }, read = question.read)
    }
