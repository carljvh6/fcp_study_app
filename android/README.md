# Scan test: a photo of a patient list, read on the phone

A separate Android app to try out how well a phone reads a photo of a patient list (a hospital system's screen, or a sheet of patient stickers) into what a ward card needs: surname, first name, folder number, birthdate and ward. It isn't connected to the ward cards yet, and it saves nothing. **Use made-up lists only.**

It reads each photo in three ways, next to each other:

1. **Without AI**: ML Kit reads the text, and the headings and labels say what is what.
2. **Gemini Nano, from the text**: the same text, sorted by the phone's own AI.
3. **Gemini Nano, from text and photo**: it also looks at the photo.

Anything unsure is marked "check this": not found, not a date, a folder number of another length than the others, or something the AI gave that isn't in the text. For the built-in examples it also counts what's right. **Copy a report** copies the results, with the patients' details only for a built-in example.

Everything happens on the phone. The app doesn't have Android's internet permission, so it can't send anything. The phone itself downloads Gemini Nano. The camera's photo is deleted once it's read.

- `reader/`: sorts the words into patients. Plain Kotlin, with tests: `gradle :reader:test`.
- `app/`: the screen, the camera, ML Kit and Gemini Nano.
- `examples/make.mjs`: draws the made-up lists in `app/src/main/assets/examples/`.

To build it you need the Android SDK (platform 36), Java 17 or later and Gradle 8.13 or later in the 8 series: `gradle :app:assembleDebug`, then `app/build/outputs/apk/debug/app-debug.apk`. For an emulator add `-Pemulator`. Gemini Nano only works on [phones that have it](https://developers.google.com/ml-kit/genai) (the Galaxy S25 and S26, for example, but not the S24), not on an emulator.
