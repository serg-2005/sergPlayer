plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

fun readAppVersion(): String {
    val appInfoFile = rootProject.file("../app/public/appinfo.json")
    if (!appInfoFile.exists()) return "4.6.47"
    val text = appInfoFile.readText()
    val m = Regex("\"version\"\\s*:\\s*\"([^\"]+)\"").find(text)
    return m?.groupValues?.getOrNull(1) ?: "4.6.47"
}

fun toVersionCode(version: String): Int {
    val parts = version.split(".").mapNotNull { it.toIntOrNull() }
    val major = parts.getOrElse(0) { 4 }
    val minor = parts.getOrElse(1) { 6 }
    val patch = parts.getOrElse(2) { 0 }
    return major * 10000 + minor * 100 + patch
}

val appVer = readAppVersion()

android {
    namespace = "com.serg4.player"
    compileSdk = 35

    defaultConfig {
        applicationId = "com.serg4.player"
        minSdk = 24
        targetSdk = 35
        versionCode = toVersionCode(appVer)
        versionName = appVer
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )
            signingConfig = signingConfigs.getByName("debug")
        }
        debug {
            applicationIdSuffix = ""
        }
    }

    splits {
        abi {
            isEnable = true
            reset()
            // Javet 4.1.4 is the last Node Android build with 32-bit native
            // libraries (armeabi-v7a and x86). Keep all four ABIs here so the
            // split and universal APKs actually contain a loadable runtime.
            include("arm64-v8a", "armeabi-v7a", "x86_64", "x86")
            isUniversalApk = true
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions {
        jvmTarget = "17"
    }
    packaging {
        jniLibs {
            useLegacyPackaging = true
        }
    }
}

dependencies {
    implementation("androidx.core:core-ktx:1.15.0")
    implementation("androidx.appcompat:appcompat:1.7.0")
    implementation("androidx.webkit:webkit:1.12.1")
    // Android TV home-screen channels (TvContractCompat).
    implementation("androidx.tvprovider:tvprovider:1.1.0")
    implementation("com.squareup.okhttp3:okhttp:4.12.0")
    // 4.1.4 is the last Javet release shipping libjavet-node-android for
    // armeabi-v7a/x86. 4.1.5+ (including 6.x) are 64-bit only and fail on
    // 32-bit ARM with "No implementation found for ... V8Native.createV8Runtime".
    implementation("com.caoccao.javet:javet-node-android:4.1.4")
    implementation("androidx.media3:media3-exoplayer:1.6.1")
    implementation("androidx.media3:media3-exoplayer-hls:1.6.1")
    implementation("androidx.media3:media3-exoplayer-dash:1.6.1")
    implementation("androidx.media3:media3-datasource-okhttp:1.6.1")
    implementation("androidx.media3:media3-ui:1.6.1")
    implementation("org.jellyfin.media3:media3-ffmpeg-decoder:1.6.1+2")
    implementation("org.videolan.android:libvlc-all:3.6.5")
}
