import java.util.Properties

plugins {
    alias(libs.plugins.android.application)
    alias(libs.plugins.kotlin.android)
    alias(libs.plugins.kotlin.compose)
    alias(libs.plugins.kotlin.serialization)
    alias(libs.plugins.ksp)
}

android {
    namespace = "app.yfactory.nativeapp"
    compileSdk = 35

    defaultConfig {
        applicationId = "app.yfactory.nativeapp"
        minSdk = 26
        targetSdk = 35
        val ciRunNumber = System.getenv("GITHUB_RUN_NUMBER")?.toIntOrNull() ?: 1
        versionCode = 10 + ciRunNumber
        versionName = "2.4.$ciRunNumber"

        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
        vectorDrawables {
            useSupportLibrary = true
        }

        // Google-only sign-in (mirrors the React Firebase web config). All values are PUBLIC
        // client identifiers and default to "" so CI compiles with zero secrets and no
        // google-services.json. Resolution order: env var > Gradle property > google-auth.properties.
        val googleAuthProps = Properties().apply {
            val f = file("google-auth.properties")
            if (f.exists()) f.inputStream().use { load(it) }
        }
        fun authValue(vararg keys: String): String {
            for (k in keys) {
                val candidates = listOf(
                    System.getenv(k),
                    project.findProperty(k) as? String,
                    googleAuthProps.getProperty(k),
                )
                val v = candidates.firstOrNull { !it.isNullOrBlank() }
                if (v != null) return v.trim().replace("\\", "").replace("\"", "")
            }
            return ""
        }
        val googleWebClientId = authValue("YFACTORY_GOOGLE_WEB_CLIENT_ID", "YF_GOOGLE_WEB_CLIENT_ID", "NEXT_PUBLIC_GOOGLE_WEB_CLIENT_ID")
        val firebaseApiKey = authValue("YFACTORY_FIREBASE_API_KEY", "NEXT_PUBLIC_FIREBASE_API_KEY")
        val firebaseProjectId = authValue("YFACTORY_FIREBASE_PROJECT_ID", "NEXT_PUBLIC_FIREBASE_PROJECT_ID")
        val firebaseAuthDomain = authValue("YFACTORY_FIREBASE_AUTH_DOMAIN", "NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN")
        logger.lifecycle(
            "[YFactory Auth] YFACTORY_GOOGLE_WEB_CLIENT_ID configured=${googleWebClientId.isNotEmpty()} " +
                "(length=${googleWebClientId.length}), " +
                "FIREBASE_API_KEY configured=${firebaseApiKey.isNotEmpty()}, " +
                "FIREBASE_PROJECT_ID configured=${firebaseProjectId.isNotEmpty()}, " +
                "FIREBASE_AUTH_DOMAIN configured=${firebaseAuthDomain.isNotEmpty()}",
        )
        buildConfigField("String", "GOOGLE_WEB_CLIENT_ID", "\"$googleWebClientId\"")
        buildConfigField("String", "FIREBASE_API_KEY", "\"$firebaseApiKey\"")
        buildConfigField("String", "FIREBASE_PROJECT_ID", "\"$firebaseProjectId\"")
        buildConfigField("String", "FIREBASE_AUTH_DOMAIN", "\"$firebaseAuthDomain\"")
    }

    val fixedDebugKeystore = file("yfactory-debug.keystore")
    signingConfigs {
        getByName("debug") {
            if (fixedDebugKeystore.exists()) {
                storeFile = fixedDebugKeystore
                storePassword = "android"
                keyAlias = "yfactorydebug"
                keyPassword = "android"
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro",
            )
        }
        debug {
            isMinifyEnabled = false
            signingConfig = signingConfigs.getByName("debug")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    kotlinOptions {
        jvmTarget = "17"
    }

    buildFeatures {
        compose = true
        buildConfig = true
    }

    packaging {
        resources {
            excludes += "/META-INF/{AL2.0,LGPL2.1}"
        }
    }

    testOptions {
        unitTests.isReturnDefaultValues = true
    }
}

ksp {
    arg("room.schemaLocation", "$projectDir/schemas")
    arg("room.incremental", "true")
    arg("room.generateKotlin", "true")
}

dependencies {
    implementation(libs.androidx.core.ktx)
    implementation(libs.androidx.webkit)
    implementation(libs.androidx.biometric)
    implementation(libs.androidx.browser)
    implementation(libs.androidx.camera.core)
    implementation(libs.androidx.camera.camera2)
    implementation(libs.androidx.camera.lifecycle)
    implementation(libs.androidx.camera.video)
    implementation(libs.androidx.camera.view)
    implementation(libs.androidx.lifecycle.runtime.ktx)
    implementation(libs.androidx.lifecycle.runtime.compose)
    implementation(libs.androidx.lifecycle.viewmodel.compose)
    implementation(libs.androidx.activity.compose)
    implementation(libs.androidx.credentials)
    implementation(libs.androidx.credentials.play.services.auth)
    implementation(libs.googleid)

    implementation(platform(libs.androidx.compose.bom))
    implementation(libs.androidx.compose.ui)
    implementation(libs.androidx.compose.ui.graphics)
    implementation(libs.androidx.compose.ui.tooling.preview)
    implementation(libs.androidx.compose.foundation)
    implementation(libs.androidx.compose.material3)
    implementation(libs.androidx.compose.material.icons.extended)
    debugImplementation(libs.androidx.compose.ui.tooling)

    implementation(libs.androidx.navigation.compose)

    implementation(libs.androidx.room.runtime)
    implementation(libs.androidx.room.ktx)
    ksp(libs.androidx.room.compiler)

    implementation(libs.androidx.datastore.preferences)

    implementation(libs.okhttp)
    implementation(libs.kotlinx.serialization.json)
    implementation(libs.kotlinx.coroutines.android)

    testImplementation(libs.junit)
    testImplementation(libs.kotlinx.coroutines.test)
}
