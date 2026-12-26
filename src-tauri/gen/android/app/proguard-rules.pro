# Preserve Varaq Android WebView JavascriptInterface & Foreground Service
-keepattributes *Annotation*
-keepclassmembers class com.varaq.app.VaraqAndroidBridge {
    @android.webkit.JavascriptInterface <methods>;
}
-keep class com.varaq.app.VaraqAndroidBridge { *; }
-keep class com.varaq.app.ConversionForegroundService { *; }
-keep class com.varaq.app.MainActivity { *; }
