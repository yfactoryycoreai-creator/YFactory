# Keep kotlinx.serialization serializers
-keepattributes *Annotation*, InnerClasses
-dontnote kotlinx.serialization.AnnotationsKt
-keepclassmembers class kotlinx.serialization.json.** {
    *** Companion;
}
-keepclasseswithmembers class kotlinx.serialization.json.** {
    kotlinx.serialization.KSerializer serializer(...);
}
-keep,includedescriptorclasses class app.yfactory.nativeapp.**$$serializer { *; }
-keepclassmembers class app.yfactory.nativeapp.** {
    *** Companion;
}
-keepclasseswithmembers class app.yfactory.nativeapp.** {
    kotlinx.serialization.KSerializer serializer(...);
}

# OkHttp
-dontwarn okhttp3.**
-dontwarn okio.**
-dontwarn javax.annotation.**

# AndroidX Credential Manager (Google-only sign-in)
-if class androidx.credentials.CredentialManager
-keep class androidx.credentials.playservices.** { *; }
