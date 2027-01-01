package scan

import java.io.File
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

/** The words Tesseract found on the straight examples (Text, left, top, right, bottom), and the right answers. */
class ReaderTest {
    private fun words(name: String) = javaClass.getResource("/$name.tsv")!!.readText().lines().filter { it.isNotBlank() }
        .map { it.split("\t").let { (t, l, a, r, b) -> Word(t, l.toFloat(), a.toFloat(), r.toFloat(), b.toFloat()) } }
    private fun answers(name: String) = answersIn(File("../app/src/main/assets/examples/$name.txt").readText())

    /** The same words on a photo taken turned and from the side. */
    private fun List<Word>.tilted(turn: Float, side: Float): List<Word> {
        val width = maxOf { it.right }
        fun at(x: Float, y: Float): Pair<Float, Float> { val w = 1 + side * x / width; return (x - turn * y) / w to (y + turn * x) / w }
        return map { w ->
            val corners = listOf(at(w.left, w.top), at(w.right, w.top), at(w.left, w.bottom), at(w.right, w.bottom))
            Word(w.text, corners.minOf { it.first }, corners.minOf { it.second }, corners.maxOf { it.first }, corners.maxOf { it.second })
        }
    }

    private val examples = listOf("list-one-ward" to Kind.LIST, "list-all-wards" to Kind.LIST, "stickers" to Kind.STICKERS)

    @Test fun `reads the examples by rules, straight and at an angle`() {
        for ((name, kind) in examples) for ((turn, side) in listOf(0f to 0f, 0.03f to 0f, -0.03f to 0.08f, 0.02f to -0.08f)) {
            val score = score(readByRules(words(name).tilted(turn, side), kind), answers(name))
            println("$name turned $turn, side $side: ${score.right}/${score.total} missed ${score.missedPatients} extra ${score.extraPatients} unmarked ${score.unmarked} ${score.wrong}")
            assertEquals(0, score.missedPatients + score.extraPatients, name)
            // Tesseract reads four of the wards wrong ("F7" as "Fe"). Nothing else may be wrong, and those have to be marked.
            val misread = if (name == "list-all-wards") 4 else 0
            assertEquals(score.total - misread, score.right, "$name: ${score.wrong}")
            assertEquals(0, score.unmarked, name)
        }
    }

    /** On a real phone (Galaxy S24) "Surname" was read as "Surnanme", and every surname was lost. */
    @Test fun `recognises headings with a letter or two misread`() {
        val misread = mapOf("Surname" to "Surnanme", "Folder" to "Fo1der", "Birth" to "Blrth", "First" to "Flrst")
        for ((right, wrong) in misread) {
            val words = words("list-one-ward").map { if (it.text == right) it.copy(text = wrong) else it }
            assertTrue(words.any { it.text == wrong })
            assertEquals(60, score(readByRules(words, Kind.LIST), answers("list-one-ward")).right, wrong)
        }
    }

    @Test fun `asks the AI about every patient, in parts, with the ward above the list`() {
        for ((name, kind) in examples) assertEquals(answers(name).size, questionsFor(words(name), kind).sumOf { it.patients }, name)
        val first = questionsFor(words("list-one-ward"), Kind.LIST).first()
        println(first.prompt)
        assertTrue("Ward for all: F7" in first.read && "104558213" in first.read)
    }

    @Test fun `marks what the AI made up`() {
        val question = Question("", "Ward for all: F7\n1 | 104558213 | EXAMPLE-NKOSI | Thandeka Grace | 12/03/1961 | 65 | F | 20/12/2026", 1, 0f, 0f, 0f, 0f)
        val good = patientsIn("EXAMPLE-NKOSI | Thandeka Grace | 104558213 | 12/03/1961 | F7", question).single()
        assertEquals(emptyMap(), good.doubts)
        assertEquals("1961-03-12", good[Field.BIRTH])
        val bad = patientsIn("Here you go:\n| Nkosi-Example | Thandi | 104558218 | 13/03/1961 | ? |", question).single()
        assertEquals(Field.entries.toSet(), bad.doubts.keys)
        assertEquals("Not found", bad.doubts[Field.WARD])
    }

    @Test fun `tidies names, dates and folder numbers`() {
        assertEquals("Van der Testen", tidyName("VAN DER TESTEN,"))
        assertEquals("O'Mockery-Sample", tidyName("O'MOCKERY-SAMPLE"))
        assertEquals("1961-03-12", dateIn("12-Mar-1961"))
        assertEquals("1961-03-12", dateIn("1961/03/12"))
        assertEquals(null, dateIn("31/02/1961"))
        assertEquals("104558213" to true, tidyFolder("1O4 558 2I3"))
        assertEquals("Van Testen" to "Jo Ann", splitName("Van Testen, Jo Ann"))
        assertEquals("VAN TESTEN" to "Jo", splitName("VAN TESTEN Jo"))
    }

    @Test fun `marks folder numbers that don't fit the list`() {
        fun p(folder: String) = Patient(mapOf(Field.FOLDER to folder))
        val marked = checkedTogether(listOf(p("111111111"), p("222222222"), p("33333333"), p("111111111")))
        assertEquals(listOf(true, false, true, true), marked.map { Field.FOLDER in it.doubts })
    }
}
