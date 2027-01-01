package scan

import kotlin.math.abs

enum class Kind { LIST, STICKERS }

private enum class Column(val field: Field?) {
    SURNAME(Field.SURNAME), FIRST(Field.FIRST_NAME), FULL_NAME(null), FOLDER(Field.FOLDER), BIRTH(Field.BIRTH), WARD(Field.WARD), OTHER(null)
}

private val HEADINGS = listOf(
    Column.SURNAME to Regex("^(surname|last ?name|family name)"),
    Column.FIRST to Regex("^(first ?name|name\\(s\\)|given name|forename|initials)"),
    Column.FOLDER to Regex("^(folder|hosp(ital)? ?(no|num)|mrn|file ?(no|num)|patient ?(no|num|id))"),
    Column.BIRTH to Regex("^(dob|d\\.o\\.b|date of birth|birth)"),
    Column.WARD to Regex("^(ward|unit)"),
    Column.FULL_NAME to Regex("^(patient( ?name)?$|(full )?names?$)"),
)

/** The usual headings in full, to recognise one with a letter or two misread ("Surnanme"). */
private val SPELLED = listOf(
    Column.SURNAME to listOf("surname", "last name", "family name"),
    Column.FIRST to listOf("first name", "first names", "given name", "given names", "forename", "forenames", "initials"),
    Column.FOLDER to listOf("folder", "folder no", "folder number", "hospital no", "hospital number", "patient no", "patient number"),
    Column.BIRTH to listOf("date of birth", "birth date", "birthdate"),
    Column.FULL_NAME to listOf("patient", "patient name", "full name"),
)

private fun columnOf(heading: String): Column {
    val clean = heading.lowercase().trim(' ', ':', '.')
    HEADINGS.firstOrNull { it.second.containsMatchIn(clean) }?.let { return it.first }
    return SPELLED.flatMap { (column, names) -> names.map { column to lettersOff(clean, it) to it.length } }
        .filter { (found, length) -> found.second <= if (length < 8) 1 else 2 }.map { it.first }.minByOrNull { it.second }?.first ?: Column.OTHER
}

/** How many letters to add, drop or change to get from one to the other. */
private fun lettersOff(a: String, b: String): Int {
    var row = IntArray(b.length + 1) { it }
    for (i in a.indices) {
        val next = IntArray(b.length + 1)
        next[0] = i + 1
        for (j in b.indices) next[j + 1] = minOf(row[j + 1] + 1, next[j] + 1, row[j] + if (a[i] == b[j]) 0 else 1)
        row = next
    }
    return row[b.length]
}

/** The list's headings: the line with the most names of fields we know, if it has at least two. */
fun headingsOf(lines: List<Line>): Line? =
    lines.map { it to it.cutAtGaps(0.9f).map { c -> columnOf(c.text) }.filter { c -> c != Column.OTHER }.toSet().size }
        .filter { it.second >= 2 }.maxByOrNull { it.second }?.first

private val WARD_TITLE = Regex("""\b(?:ward|unit)\s*[:\-]?\s*([A-Za-z]{0,3}\s?\d{1,3}[A-Za-z]?)\b""", RegexOption.IGNORE_CASE)

/** The ward named above the list, such as "Ward: F7". */
fun wardAbove(lines: List<Line>, headings: Line?): String =
    lines.takeWhile { it != headings }.firstNotNullOfOrNull { WARD_TITLE.find(it.text) }?.groupValues?.get(1).orEmpty()

/** Lines below the headings that have a long enough number to be a patient. */
fun patientLines(lines: List<Line>, headings: Line?): List<Line> =
    (if (headings == null) lines else lines.drop(lines.indexOf(headings) + 1)).filter { line -> line.words.any { w -> w.text.count(Char::isDigit) >= 5 } }

/** Sorts what was read into patients by its place alone: under which heading, or after which word on a sticker. No AI. */
fun readByRules(words: List<Word>, kind: Kind): List<Patient> =
    checkedTogether(if (kind == Kind.LIST) readList(linesOf(words)) else stickersOf(words).mapNotNull(::readSticker))

private fun readList(lines: List<Line>): List<Patient> {
    val headings = headingsOf(lines) ?: return emptyList()
    val cells = headings.cutAtGaps(0.9f)
    val columns = cells.map { columnOf(it.text) }
    val ward = wardAbove(lines, headings)
    // Where each column starts. It's followed down the page, as columns lean when a photo is taken from the side.
    val starts = cells.map { it.left }.toMutableList()
    return patientLines(lines, headings).map { line ->
        val texts = List(columns.size) { mutableListOf<String>() }
        var at = -1
        var end = Float.NEGATIVE_INFINITY
        for (word in line.words) {
            val next = (at + 1 until starts.size).minByOrNull { abs(word.left - starts[it]) }
            val near = next != null && abs(word.left - starts[next]) < line.height * 1.1f
            val gap = word.left - end > line.height * 1.1f
            if (near || (gap && next != null) || at < 0) {
                at = if (near) next!! else starts.indexOfLast { it <= word.left + line.height }.coerceAtLeast(maxOf(at, 0))
                if (near) starts[at] = word.left
            }
            texts[at] += word.text
            end = word.right
        }
        val raw = mutableMapOf<Field, String>()
        val doubts = mutableMapOf<Field, String>()
        columns.forEachIndexed { i, column ->
            val text = texts[i].joinToString(" ")
            if (column.field != null) raw[column.field] = text
            if (column == Column.FULL_NAME) raw.putName(text, doubts)
        }
        if (raw[Field.WARD].isNullOrBlank()) raw[Field.WARD] = ward
        checked(raw, doubts)
    }
}

private fun MutableMap<Field, String>.putName(text: String, doubts: MutableMap<Field, String>) {
    val (surname, first) = splitName(text) ?: run {
        doubts[Field.SURNAME] = "Can't tell which is the surname"
        text.substringBeforeLast(" ").let { text.substringAfterLast(" ") to if (it == text) "" else it }
    }
    this[Field.SURNAME] = surname
    this[Field.FIRST_NAME] = first
}

private val LABEL = Regex("""(surname|first names?|names?|patient|folder(?: ?(?:no|number))?|hosp(?:ital)?(?: ?(?:no|number))?|mrn|dob|date of birth|ward|sex|gender|age|tel|cell|phone|id(?: ?(?:no|number))?|address|dr|doctor)\s*[:.]+\s*""", RegexOption.IGNORE_CASE)

private fun readSticker(lines: List<Line>): Patient? {
    val raw = mutableMapOf<Field, String>()
    val doubts = mutableMapOf<Field, String>()
    val loose = mutableListOf<String>()
    for (line in lines) {
        val labels = LABEL.findAll(line.text).toList()
        line.text.substring(0, labels.firstOrNull()?.range?.first ?: line.text.length).trim().takeIf { it.isNotEmpty() }?.let { loose += it }
        labels.forEachIndexed { i, label ->
            val value = line.text.substring(label.range.last + 1, labels.getOrNull(i + 1)?.range?.first ?: line.text.length).trim()
            when (columnOf(label.groupValues[1])) {
                Column.FULL_NAME -> if (Field.SURNAME in raw) raw.putIfAbsent(Field.FIRST_NAME, value) else raw.putName(value, doubts)
                Column.SURNAME -> raw[Field.SURNAME] = value
                Column.FIRST -> raw[Field.FIRST_NAME] = value
                Column.FOLDER -> raw.putIfAbsent(Field.FOLDER, value)
                Column.BIRTH -> raw.putIfAbsent(Field.BIRTH, value)
                Column.WARD -> raw.putIfAbsent(Field.WARD, value)
                Column.OTHER -> if (label.value.startsWith("hosp", ignoreCase = true)) raw.putIfAbsent(Field.FOLDER, value)
            }
        }
    }
    if (Field.SURNAME !in raw) loose.firstOrNull { t -> t.count(Char::isLetter) > 3 && t.none(Char::isDigit) }?.let { raw.putName(it, doubts) }
    // A sticker has at least a number or a date on it, otherwise it's some other text.
    if (raw[Field.FOLDER].isNullOrBlank() && raw[Field.BIRTH].isNullOrBlank()) return null
    return checked(raw, doubts)
}
