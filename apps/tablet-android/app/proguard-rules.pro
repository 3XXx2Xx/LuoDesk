# Keep Kotlinx Serialization DTOs
-keepattributes *Annotation*, InnerClasses
-dontnote kotlinx.serialization.AnnotationsKt
-keepclassmembers class kotlinx.serialization.json.** { *** Companion; }
-keepclasseswithmembers class kotlinx.serialization.json.** { kotlinx.serialization.KSerializer serializer(...); }
-keep,includedescriptorclasses class io.luodesk.tablet.protocol.**$$serializer { *; }
-keepclassmembers class io.luodesk.tablet.protocol.** { *** Companion; }
-keepclasseswithmembers class io.luodesk.tablet.protocol.** { kotlinx.serialization.KSerializer serializer(...); }
