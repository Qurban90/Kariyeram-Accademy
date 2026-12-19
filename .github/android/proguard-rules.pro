# Karyeram Accademy — mağaza (store) yığımı üçün əlavə R8/ProGuard qaydaları.
# Workflow bu faylı prebuild-dən sonra yaradılan apps/app/android/app/proguard-rules.pro-ya ƏLAVƏ edir
# (RN/Expo-nun defolt qaydaları saxlanılır). Yalnız build_type=store üçün; pilot-da minify söndürülür.

# --- @livekit/react-native-webrtc (org.webrtc JNI +反射) ---
-keep class org.webrtc.** { *; }
-keep class com.livekit.reactnative.** { *; }
-keep class com.oney.WebRTCModule.** { *; }
-dontwarn org.webrtc.**
-dontwarn com.livekit.reactnative.**
# LiveKit WebRTC paylanmasının JNI körpüsü (livekit.org.*): R8 "Missing class JniZeroJni" ilə dayanırdı.
-keep class livekit.org.** { *; }
-dontwarn livekit.org.**

# --- react-native-screens (Fragment/view reflection) ---
-keep class com.swmansion.rnscreens.** { *; }
-dontwarn com.swmansion.rnscreens.**

# --- Hermes (JNI sərhədi) ---
-keep class com.facebook.hermes.unicode.** { *; }
-keep class com.facebook.jni.** { *; }
-keep class com.facebook.react.bridge.** { *; }

# --- expo-gl / three (OpenGL JNI çağırışları; three.js JS tərəfdədir, Java sinfi yoxdur) ---
-keep class expo.modules.gl.** { *; }
-keep class expo.modules.** { *; }
-dontwarn expo.modules.gl.**

# --- RN view manager / module reflection (Expo modulları ad ilə tapılır) ---
-keep @com.facebook.react.bridge.ReactModule class * { *; }
-keepclassmembers class * { @com.facebook.react.uimanager.annotations.ReactProp <methods>; }
-keepclassmembers class * { @com.facebook.react.bridge.ReactMethod <methods>; }
# --- react-native-reanimated 4 + react-native-worklets (JNI və worklet runtime) ---
-keep class com.swmansion.reanimated.** { *; }
-keep class com.swmansion.worklets.** { *; }
-dontwarn com.swmansion.reanimated.**
-dontwarn com.swmansion.worklets.**

# --- Room / WorkManager (AdMob və bildirişlər işlədir) ---
# Room bazanı adla (refleksiya) yaradır: R8 `WorkDatabase_Impl`-in boş konstruktorunu silirdi və tətbiq
# açılışda çökürdü ("Failed to create an instance of androidx.work.impl.WorkDatabase", 2026-12-19, emulyator).
-keep class * extends androidx.room.RoomDatabase { <init>(); }
-keep class androidx.work.impl.WorkDatabase_Impl { *; }
