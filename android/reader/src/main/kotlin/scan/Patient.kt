package scan

import java.time.DateTimeException
import java.time.LocalDate

enum class Field(val label: String) {
    SURNAME("Surname"), FIRST_NAME("First name"), FOLDER("Folder number"), BIRTH("Birthdate"), WARD("Ward")
}

/** One patient as read. `doubts` says, by field, why to look at it again. Birthdates are YYYY-MM-DD; "" is nothing found. */
data class Patient(val fields: Map<Field, String>, val doubts: Map<Field, String> = emptyMap()) {
    operator fun get(field: Field) = fields[field].orEmpty()
}

private val MONTHS = listOf("jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec")
private val YEAR_FIRST = Regex("""(?<!\d)(\d{4})\s*[-/.]\s*(\d{1,2})\s*[-/.]\s*(\d{1,2})(?!\d)""")
private val DAY_FIRST = Regex("""(?<!\d)(\d{1,2})\s*[-/. ]\s*(\d{1,2}|[A-Za-z]{3,9})\s*[-/. ]\s*(\d{4})(?!\d)""")

/** The first date in the text, as YYYY-MM-DD; the day comes before the month, as is usual here. Two-digit years are left out. */
fun dateIn(text: String): String? {
    fun date(year: String, month: String, day: String): String? {
        val m = month.toIntOrNull() ?: (MONTHS.indexOf(month.take(3).lowercase()) + 1)
        return try { LocalDate.of(year.toInt(), m, day.toInt()).toString() } catch (_: DateTimeException) { null }
    }
    YEAR_FIRST.find(text)?.destructured?.let { (y, m, d) -> return date(y, m, d) }
    DAY_FIRST.find(text)?.destructured?.let { (d, m, y) -> return date(y, m, d) }
    return null
}

private val SMALL = setOf("van", "der", "den", "de", "du", "la", "le", "von", "ter", "bin", "ibn")

/** "VAN DER MERWE" as "Van der Merwe". Names that aren't all capitals stay as they are. */
fun tidyName(text: String): String {
    val clean = text.trim(' ', ',', '.', ':', '|', ';', '-').replace(Regex("\\s+"), " ").replace('’', '\'')
    if (clean.any { it.isLowerCase() }) return clean
    return clean.lowercase().split(" ").withIndex().joinToString(" ") { (i, word) ->
        if (i > 0 && word in SMALL) word else word.replace(Regex("(^|[-'])(\\p{L})")) { it.groupValues[1] + it.groupValues[2].uppercase() }
    }
}

private val LOOKALIKES = mapOf('O' to '0', 'o' to '0', 'Q' to '0', 'D' to '0', 'I' to '1', 'l' to '1', '|' to '1', 'S' to '5', 's' to '5', 'B' to '8', 'Z' to '2', 'z' to '2')

/** A folder number without spaces, and whether letters that look like digits had to be changed into them. */
fun tidyFolder(text: String): Pair<String, Boolean> {
    val joined = text.replace(Regex("[\\s:]"), "").trim('.', ',', '|', '-')
    if (joined.count { it.isDigit() } < joined.length * 0.6) return joined to false
    // A letter at the start can belong there ("A123456").
    val fixed = joined.mapIndexed { i, c -> if (i == 0 && c.isLetter()) c else LOOKALIKES[c] ?: c }.joinToString("")
    return fixed to (fixed != joined)
}

/** Splits "SURNAME, First names", or "SURNAME First names" when only the surname is in capitals. Null if it can't tell. */
fun splitName(text: String): Pair<String, String>? {
    val clean = text.trim(' ', ':', '|')
    Regex("^([^,]+),\\s*(.*)$").find(clean)?.destructured?.let { (surname, first) -> return surname to first }
    val words = clean.split(Regex("\\s+"))
    val capitals = words.takeWhile { w -> w.length > 1 && w.none { it.isLowerCase() } }
    return if (capitals.isNotEmpty() && capitals.size < words.size) capitals.joinToString(" ") to words.drop(capitals.size).joinToString(" ") else null
}

/** Tidies what was read and marks what to check; `read` is all the text it came from, if the AI sorted it. */
fun checked(raw: Map<Field, String>, doubts: Map<Field, String> = emptyMap(), read: String? = null): Patient {
    val found = doubts.toMutableMap()
    fun doubt(field: Field, why: String) { found.putIfAbsent(field, why) }

    val (folder, changed) = tidyFolder(raw[Field.FOLDER].orEmpty())
    if (changed) doubt(Field.FOLDER, "Letters read as digits")
    val birthText = raw[Field.BIRTH].orEmpty()
    val birth = dateIn(birthText).orEmpty()
    if (birth.isEmpty() && birthText.isNotBlank()) doubt(Field.BIRTH, "Not a date: $birthText")
    if (birth.isNotEmpty() && (birth > LocalDate.now().toString() || birth < LocalDate.now().minusYears(115).toString())) doubt(Field.BIRTH, "Unlikely date")
    val fields = mapOf(
        Field.SURNAME to tidyName(raw[Field.SURNAME].orEmpty()),
        Field.FIRST_NAME to tidyName(raw[Field.FIRST_NAME].orEmpty()),
        Field.FOLDER to folder,
        Field.BIRTH to birth,
        Field.WARD to raw[Field.WARD].orEmpty().trim(' ', ':', '|', ',', '.'),
    )
    for (field in listOf(Field.SURNAME, Field.FIRST_NAME)) if (fields.getValue(field).any { it.isDigit() }) doubt(field, "Has a digit in it")
    for (field in Field.entries) if (fields.getValue(field).isEmpty()) doubt(field, "Not found")
    if (read != null) {
        // A model can write something likely that isn't there. Everything it gives has to be in the text.
        fun plain(s: String) = s.lowercase().filter { it.isLetterOrDigit() }
        val all = plain(read)
        for (field in listOf(Field.SURNAME, Field.FIRST_NAME, Field.WARD)) {
            if (plain(fields.getValue(field)) !in all) doubt(field, "Not in the text read")
        }
        // Spaces or lookalike letters may have been tidied away, so compare the digits read the same way.
        val digits = read.map { LOOKALIKES[it] ?: it }.filter { it.isLetterOrDigit() }.joinToString("").lowercase()
        if (plain(folder) !in all && plain(folder) !in digits) doubt(Field.FOLDER, "Not in the text read")
        if (birth.isNotEmpty() && read.lines().flatMap { it.split("|") }.none { part -> datesIn(part).contains(birth) }) doubt(Field.BIRTH, "Not in the text read")
    }
    return Patient(fields, found)
}

private fun datesIn(text: String) = (YEAR_FIRST.findAll(text) + DAY_FIRST.findAll(text)).mapNotNull { dateIn(it.value) }.toList()

/** Marks what only shows in the whole list: a folder number of another length than most, or twice, or a ward without a number when most have one. */
fun checkedTogether(patients: List<Patient>): List<Patient> {
    val folders = patients.map { it[Field.FOLDER] }.filter { it.isNotEmpty() }
    val (usual, often) = folders.groupingBy { it.length }.eachCount().maxByOrNull { it.value }?.toPair() ?: (0 to 0)
    val numbered = patients.count { p -> p[Field.WARD].any(Char::isDigit) } * 2 > patients.size
    return patients.map { one ->
        val odd = numbered && Field.WARD !in one.doubts && one[Field.WARD].none(Char::isDigit)
        val p = if (odd) one.copy(doubts = one.doubts + (Field.WARD to "Most have a number")) else one
        val folder = p[Field.FOLDER]
        val why = when {
            folder.isEmpty() -> null
            folders.count { it == folder } > 1 -> "In the list twice"
            often * 2 > folders.size && folder.length != usual -> "Most have $usual characters"
            else -> null
        }
        if (why == null || Field.FOLDER in p.doubts) p else p.copy(doubts = p.doubts + (Field.FOLDER to why))
    }
}
