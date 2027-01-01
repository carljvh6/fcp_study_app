package scan

/** How the patients read compare with the right answers of a made-up example. */
data class Score(val right: Int, val total: Int, val wrong: List<String>, val missedPatients: Int, val extraPatients: Int, val unmarked: Int)

/** An example's right answers: one line per patient, as surname | first names | folder | birthdate | ward. */
fun answersIn(text: String): List<Patient> = text.lines().filter { it.isNotBlank() }
    .map { line -> line.split("|").map(String::trim).let { cells -> Patient(Field.entries.associateWith { cells[it.ordinal] }) } }

fun score(read: List<Patient>, answers: List<Patient>): Score {
    val left = read.toMutableList()
    val wrong = mutableListOf<String>()
    var right = 0
    var missed = 0
    var unmarked = 0
    for (answer in answers) {
        // The patient it's most like, so that one mistake in a folder number doesn't count as a patient missed.
        val match = left.maxByOrNull { p -> Field.entries.count { same(p, answer, it) } }?.takeIf { p -> Field.entries.count { same(p, answer, it) } >= 2 }
        if (match == null) { missed++; continue }
        left -= match
        for (field in Field.entries) {
            if (same(match, answer, field)) { right++; continue }
            if (field !in match.doubts) unmarked++
            wrong += "${answer[Field.SURNAME]}, ${field.label.lowercase()}: read \"${match[field]}\", should be \"${answer[field]}\""
        }
    }
    return Score(right, answers.size * Field.entries.size, wrong, missed, left.size, unmarked)
}

private fun same(a: Patient, b: Patient, field: Field) = a[field].equals(b[field], ignoreCase = true)
