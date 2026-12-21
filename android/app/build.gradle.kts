plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "id.jagatrayavr"
    compileSdk = 35

    defaultConfig {
        applicationId = "id.jagatrayavr"
        minSdk = 24
        targetSdk = 35
        versionCode = 6
        versionName = "0.4.1-prototipe"
    }

    buildTypes {
        release {
            isMinifyEnabled = false
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions {
        jvmTarget = "17"
    }

    // File .wasm & data langit jangan dikompres ulang.
    androidResources {
        noCompress += listOf("wasm", "eph", "webp", "ttf")
    }
}

dependencies {
    implementation("androidx.webkit:webkit:1.12.1")
}
