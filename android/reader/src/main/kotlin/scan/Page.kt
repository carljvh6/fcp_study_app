package scan

import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min

/** A word the phone read, and where it is on the photo, in pixels. */
data class Word(val text: String, val left: Float, val top: Float, val right: Float, val bottom: Float) {
    val height get() = bottom - top
    val middle get() = (top + bottom) / 2
}

/** Words next to each other, left to right. */
data class Line(val words: List<Word>) {
    val left get() = words.first().left
    val right get() = words.last().right
    val top get() = words.minOf { it.top }
    val bottom get() = words.maxOf { it.bottom }
    val height get() = median(words.map { it.height })
    val text get() = words.joinToString(" ") { it.text }

    /** As text, with " | " where there's a wide gap, such as between columns. */
    val spaced get() = words.withIndex().joinToString("") { (i, w) ->
        if (i == 0) w.text else (if (w.left - words[i - 1].right > height * 1.1f) " | " else " ") + w.text
    }

    /** Cut wherever there's a gap wider than this many times the height of the text. */
    fun cutAtGaps(gap: Float): List<Line> {
        val parts = mutableListOf(mutableListOf(words.first()))
        words.zipWithNext { a, b -> if (b.left - a.right > height * gap) parts += mutableListOf(b) else parts.last() += b }
        return parts.map(::Line)
    }
}

internal fun median(values: List<Float>) = values.sorted().let { if (it.isEmpty()) 0f else it[it.size / 2] }

/** How much lines of text go down (or up, if negative) per pixel to the right, at a height on the page. */
internal class Slope(private val top: Float, private val more: Float, private val height: Float) {
    fun at(y: Float) = top + more * y / height
}

/** A photo is rarely quite straight, and when it's taken from the side the lines at the bottom lean differently from those at the top. */
internal fun slopeOf(words: List<Word>): Slope {
    val bin = max(1f, median(words.map { it.height }) / 3)
    val height = max(1f, words.maxOf { it.bottom })
    // The best slope puts words of the same line at the same height, so in the same bin.
    fun score(s: Slope) = words.groupingBy { ((it.middle - s.at(it.middle) * it.left) / bin).toInt() }.eachCount().values.sumOf { it * it }
    val even = (-36..36).map { it / 200f }.maxWith(compareBy<Float> { score(Slope(it, 0f, height)) }.thenBy { -abs(it) })
    return (-8..8).flatMap { i -> (-8..8).map { j -> i / 100f to j / 100f } }.sortedBy { (i, j) -> abs(i) + abs(j) }
        .map { (i, j) -> Slope(even + i, j, height) }.maxBy { score(it) }
}

/**
 * The words as lines across the page, top to bottom. Each word joins the line whose end is at its height;
 * following a line word by word copes with lines that fan out because the photo was taken from the side.
 */
fun linesOf(words: List<Word>): List<Line> {
    if (words.isEmpty()) return emptyList()
    val slope = slopeOf(words)
    val lines = mutableListOf<MutableList<Word>>()
    for (word in words.sortedBy { it.left }) {
        val best = lines.map { line -> line to abs(word.middle - expected(line, word.left, slope.at(line.last().middle))) }
            .filter { (line, _) -> word.left > line.last().left + line.last().height * 0.2f }
            .minByOrNull { it.second }
        if (best != null && best.second < min(word.height, best.first.last().height) * 0.6f) best.first += word else lines += mutableListOf(word)
    }
    return lines.map(::Line).sortedBy { it.words.first().let { w -> w.middle - slope.at(w.middle) * w.left } }
}

/** The height a line should be at, this far to the right. */
private fun expected(line: List<Word>, x: Float, slope: Float): Float {
    val last = line.last()
    // The line's own slope once it's long enough to tell.
    val far = line.lastOrNull { last.left - it.left > last.height * 12 }
    val own = if (far == null) slope else ((last.middle - far.middle) / (last.left - far.left)).coerceIn(slope - 0.04f, slope + 0.04f)
    return last.middle + own * (x - last.left)
}

/** Stickers: pieces of text close together, each as its own lines. Top to bottom, then left to right. */
fun stickersOf(words: List<Word>): List<List<Line>> {
    val pieces = linesOf(words).flatMap { it.cutAtGaps(2.2f) }
    val group = IntArray(pieces.size) { it }
    fun root(i: Int): Int = if (group[i] == i) i else root(group[i]).also { group[i] = it }
    for (i in pieces.indices) for (j in 0 until i) {
        val (a, b) = pieces[i] to pieces[j]
        val height = min(a.height, b.height)
        val apart = max(a.top, b.top) - min(a.bottom, b.bottom)
        val beside = min(a.right, b.right) - max(a.left, b.left)
        if (apart < height * 1.1f && beside > height) group[root(i)] = root(j)
    }
    val stickers = pieces.indices.groupBy { root(it) }.values.map { ids -> ids.map { pieces[it] }.sortedBy { it.top } }.filter { it.size > 1 }
    val tall = median(stickers.map { s -> s.maxOf { it.bottom } - s.first().top })
    return stickers.sortedBy { it.first().top }.fold(mutableListOf<MutableList<List<Line>>>()) { rows, s ->
        if (rows.isNotEmpty() && s.first().top - rows.last().first().first().top < tall * 0.6f) rows.last() += s else rows += mutableListOf(s)
        rows
    }.flatMap { row -> row.sortedBy { it.first().left } }
}
