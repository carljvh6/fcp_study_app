plugins {
    id("com.android.application")
    kotlin("android")
}
android {
    namespace = "scan.app"
    compileSdk = 36
    defaultConfig {
        applicationId = "za.fcpstudybuddy.scantest"
        minSdk = 31
        targetSdk = 36
        versionCode = 1
        versionName = "0.1"
        // Phones need only arm64, and the text reader is large for each. `-Pemulator` adds the emulator's.
        ndk { abiFilters += listOfNotNull("arm64-v8a", "x86_64".takeIf { providers.gradleProperty("emulator").isPresent }) }
    }
    compileOptions { sourceCompatibility = JavaVersion.VERSION_17; targetCompatibility = JavaVersion.VERSION_17 }
}
kotlin { compilerOptions { jvmTarget.set(org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_17) } }
dependencies {
    implementation(project(":reader"))
    implementation("androidx.activity:activity-ktx:1.10.1")
    implementation("androidx.lifecycle:lifecycle-runtime-ktx:2.9.4")
    implementation("androidx.core:core-ktx:1.16.0")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-play-services:1.10.2")
    // Reads the text on the phone; the model is in the app, nothing to download.
    implementation("com.google.mlkit:text-recognition:16.0.1")
    // Gemini Nano, which is part of the phone.
    implementation("com.google.mlkit:genai-prompt:1.0.0")
}
