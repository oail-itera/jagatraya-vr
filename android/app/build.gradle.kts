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
        versionCode = 10
        versionName = "0.4.4.1-prototipe"
    }

    // Kunci tanda tangan TETAP untuk rilis. Dibaca dari variabel lingkungan
    // (diisi GitHub Actions dari Secrets), sehingga kuncinya tidak ikut ke repositori.
    // Dengan kunci yang sama di setiap build, APK versi baru bisa dipasang sebagai
    // pembaruan tanpa uninstall.
    val releaseKeystore = System.getenv("SIGNING_KEYSTORE")
    signingConfigs {
        create("release") {
            if (releaseKeystore != null) {
                storeFile = file(releaseKeystore)
                storePassword = System.getenv("SIGNING_STORE_PASSWORD")
                keyAlias = System.getenv("SIGNING_KEY_ALIAS")
                keyPassword = System.getenv("SIGNING_KEY_PASSWORD")
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            signingConfig = if (releaseKeystore != null) signingConfigs.getByName("release")
                            else signingConfigs.getByName("debug")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions {
        jvmTarget = "17"
    }

    // Jangan hentikan build rilis karena peringatan lint.
    lint {
        checkReleaseBuilds = false
        abortOnError = false
    }

    // File .wasm & data langit jangan dikompres ulang.
    androidResources {
        noCompress += listOf("wasm", "eph", "webp", "ttf")
    }
}

dependencies {
    implementation("androidx.webkit:webkit:1.12.1")
}
