/*
 * jagatraya VR — pembungkus Android untuk mode Cardboard Stellarium Web Engine.
 * Copyright (c) 2026 Tim JagatRaya VR.
 * Dilisensikan di bawah GNU AGPL v3 (lihat LICENSE).
 */
package id.jagatrayavr

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.content.Intent
import android.content.pm.PackageManager
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import android.os.Build
import android.os.Bundle
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import android.view.Surface
import android.view.View
import android.view.WindowInsets
import android.view.WindowInsetsController
import android.view.WindowManager
import android.webkit.GeolocationPermissions
import android.webkit.JavascriptInterface
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.webkit.WebViewAssetLoader
import java.util.Locale

class MainActivity : Activity(), SensorEventListener {

    private lateinit var web: WebView
    private lateinit var sensorManager: SensorManager
    private var rotationSensor: Sensor? = null
    private var gameRotationSensor: Sensor? = null
    private var accelSensor: Sensor? = null
    private var magnetSensor: Sensor? = null
    private val rotMatrix = FloatArray(9)
    private val amMatrix = FloatArray(9)
    private val gravity = FloatArray(3)
    private val geomagnetic = FloatArray(3)
    private var haveGravity = false
    private var haveMagnet = false
    private var resumed = false

    // Suara penjelasan tour (Text-to-Speech bawaan Android, bahasa Indonesia).
    private var tts: TextToSpeech? = null
    @Volatile private var ttsReady = false

    // "hybrid" = game rotation vector + koreksi utara dari akselerometer/kompas,
    // "rv" = rotation vector, "grv" = game rotation vector,
    // "am" = akselerometer + magnetometer, "off" = pakai sensor browser.
    @Volatile private var sensorMode = "hybrid"
    private var lastAmSendNs = 0L
    private var lastSendNs = 0L
    private var pageReady = false

    private var pendingGeoOrigin: String? = null
    private var pendingGeoCallback: GeolocationPermissions.Callback? = null

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)

        // Sajikan isi folder assets/ lewat https://appassets.androidplatform.net/assets/...
        // supaya file .wasm bisa dimuat (file:// sering diblokir).
        val assetLoader = WebViewAssetLoader.Builder()
            .addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(this))
            .build()

        WebView.setWebContentsDebuggingEnabled(true) // debug via chrome://inspect
        web = WebView(this)
        setContentView(web)
        hideSystemUi()

        with(web.settings) {
            javaScriptEnabled = true
            domStorageEnabled = true
            mediaPlaybackRequiresUserGesture = false
            setGeolocationEnabled(true)
            allowFileAccess = false
        }

        web.webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(
                view: WebView,
                request: WebResourceRequest
            ): WebResourceResponse? = assetLoader.shouldInterceptRequest(request.url)

            // Tautan luar (mis. di halaman atribusi) dibuka di browser HP.
            override fun shouldOverrideUrlLoading(
                view: WebView,
                request: WebResourceRequest
            ): Boolean {
                val url = request.url
                if (url.host == "appassets.androidplatform.net") return false
                try {
                    startActivity(Intent(Intent.ACTION_VIEW, url))
                } catch (_: Exception) {
                }
                return true
            }

            override fun onPageFinished(view: WebView, url: String) {
                pageReady = true
            }
        }

        web.webChromeClient = object : WebChromeClient() {
            override fun onGeolocationPermissionsShowPrompt(
                origin: String,
                callback: GeolocationPermissions.Callback
            ) {
                if (hasLocationPermission()) {
                    callback.invoke(origin, true, false)
                } else {
                    pendingGeoOrigin = origin
                    pendingGeoCallback = callback
                    requestPermissions(
                        arrayOf(
                            Manifest.permission.ACCESS_FINE_LOCATION,
                            Manifest.permission.ACCESS_COARSE_LOCATION
                        ),
                        REQ_LOCATION
                    )
                }
            }
        }

        initTts()
        web.addJavascriptInterface(Bridge(), "LangitNative")
        web.loadUrl("https://appassets.androidplatform.net/assets/www/index.html")

        sensorManager = getSystemService(SENSOR_SERVICE) as SensorManager
        // ROTATION_VECTOR = gyro + akselerometer + magnetometer -> utara sebenarnya.
        rotationSensor = sensorManager.getDefaultSensor(Sensor.TYPE_ROTATION_VECTOR)
        gameRotationSensor = sensorManager.getDefaultSensor(Sensor.TYPE_GAME_ROTATION_VECTOR)
        accelSensor = sensorManager.getDefaultSensor(Sensor.TYPE_ACCELEROMETER)
        magnetSensor = sensorManager.getDefaultSensor(Sensor.TYPE_MAGNETIC_FIELD)
    }

    private fun registerSensors() {
        sensorManager.unregisterListener(this)
        haveGravity = false
        haveMagnet = false
        if (!resumed) return
        val rate = SensorManager.SENSOR_DELAY_GAME
        when (sensorMode) {
            "grv" -> gameRotationSensor?.let { sensorManager.registerListener(this, it, rate) }
            "hybrid" -> {
                val grv = gameRotationSensor
                if (grv != null) {
                    sensorManager.registerListener(this, grv, rate)
                } else {
                    // Tanpa game rotation vector: pakai akselerometer + kompas saja.
                    sensorMode = "am"
                }
                accelSensor?.let { sensorManager.registerListener(this, it, rate) }
                magnetSensor?.let { sensorManager.registerListener(this, it, rate) }
            }
            "am" -> {
                accelSensor?.let { sensorManager.registerListener(this, it, rate) }
                magnetSensor?.let { sensorManager.registerListener(this, it, rate) }
            }
            "off" -> {}
            else -> rotationSensor?.let { sensorManager.registerListener(this, it, rate) }
        }
    }

    private fun initTts() {
        tts = TextToSpeech(this) { status ->
            if (status == TextToSpeech.SUCCESS) {
                val r = tts?.setLanguage(Locale("id", "ID"))
                ttsReady = r != TextToSpeech.LANG_MISSING_DATA && r != TextToSpeech.LANG_NOT_SUPPORTED
                tts?.setOnUtteranceProgressListener(object : UtteranceProgressListener() {
                    override fun onStart(utteranceId: String?) {}
                    override fun onDone(utteranceId: String?) = notifyTtsDone(utteranceId)
                    @Deprecated("Deprecated in Java")
                    override fun onError(utteranceId: String?) = notifyTtsDone(utteranceId)
                    override fun onError(utteranceId: String?, errorCode: Int) = notifyTtsDone(utteranceId)
                })
            }
        }
    }

    private fun notifyTtsDone(id: String?) {
        val safe = (id ?: "").replace("'", "")
        runOnUiThread {
            web.evaluateJavascript("window.__ttsDone&&window.__ttsDone('$safe')", null)
        }
    }

    private fun hasLocationPermission() =
        checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) ==
            PackageManager.PERMISSION_GRANTED ||
            checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) ==
            PackageManager.PERMISSION_GRANTED

    override fun onRequestPermissionsResult(
        requestCode: Int,
        permissions: Array<out String>,
        grantResults: IntArray
    ) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        if (requestCode == REQ_LOCATION) {
            val origin = pendingGeoOrigin
            val cb = pendingGeoCallback
            if (origin != null && cb != null) cb.invoke(origin, hasLocationPermission(), false)
            pendingGeoOrigin = null
            pendingGeoCallback = null
        }
    }

    override fun onResume() {
        super.onResume()
        hideSystemUi()
        web.onResume()
        resumed = true
        registerSensors()
    }

    override fun onPause() {
        resumed = false
        sensorManager.unregisterListener(this)
        web.onPause()
        super.onPause()
    }

    override fun onDestroy() {
        tts?.stop()
        tts?.shutdown()
        web.destroy()
        super.onDestroy()
    }

    override fun onWindowFocusChanged(hasFocus: Boolean) {
        super.onWindowFocusChanged(hasFocus)
        if (hasFocus) hideSystemUi()
    }

    // ------------------------------------------------------------ sensor
    override fun onSensorChanged(event: SensorEvent) {
        if (!pageReady) return
        val src: String
        when (event.sensor.type) {
            Sensor.TYPE_ACCELEROMETER -> {
                // Low-pass sederhana untuk mengurangi getaran.
                for (i in 0 until 3) gravity[i] = gravity[i] + 0.25f * (event.values[i] - gravity[i])
                if (!haveGravity) { System.arraycopy(event.values, 0, gravity, 0, 3); haveGravity = true }
                return
            }
            Sensor.TYPE_MAGNETIC_FIELD -> {
                for (i in 0 until 3) geomagnetic[i] = geomagnetic[i] + 0.25f * (event.values[i] - geomagnetic[i])
                if (!haveMagnet) { System.arraycopy(event.values, 0, geomagnetic, 0, 3); haveMagnet = true }
                if (!haveGravity) return
                if (sensorMode == "hybrid") {
                    // Kirim matriks kompas ~20x per detik, hanya untuk koreksi utara.
                    if (event.timestamp - lastAmSendNs < 50_000_000L) return
                    if (!SensorManager.getRotationMatrix(amMatrix, null, gravity, geomagnetic)) return
                    lastAmSendNs = event.timestamp
                    web.evaluateJavascript(
                        "window.__nativeAM&&window.__nativeAM([" + amMatrix.joinToString(",") + "])", null
                    )
                    return
                }
                if (event.timestamp - lastSendNs < 15_000_000L) return
                if (!SensorManager.getRotationMatrix(rotMatrix, null, gravity, geomagnetic)) return
                src = "am"
            }
            Sensor.TYPE_ROTATION_VECTOR, Sensor.TYPE_GAME_ROTATION_VECTOR -> {
                if (event.timestamp - lastSendNs < 15_000_000L) return
                // Matriks perangkat -> bumi (X=Timur, Y=Utara, Z=Atas), baris-utama.
                SensorManager.getRotationMatrixFromVector(rotMatrix, event.values)
                src = if (event.sensor.type == Sensor.TYPE_ROTATION_VECTOR) "rv" else "grv"
            }
            else -> return
        }
        lastSendNs = event.timestamp

        val js = buildString {
            append("window.__nativeRot&&window.__nativeRot([")
            for (i in 0 until 9) {
                if (i > 0) append(',')
                append(rotMatrix[i])
            }
            append("],").append(displayRotationDegrees()).append(",'").append(src).append("')")
        }
        web.evaluateJavascript(js, null)
    }

    override fun onAccuracyChanged(sensor: Sensor, accuracy: Int) {}

    @Suppress("DEPRECATION")
    private fun displayRotationDegrees(): Int {
        val rotation = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            display?.rotation ?: Surface.ROTATION_0
        } else {
            windowManager.defaultDisplay.rotation
        }
        return when (rotation) {
            Surface.ROTATION_90 -> 90
            Surface.ROTATION_180 -> 180
            Surface.ROTATION_270 -> 270
            else -> 0
        }
    }

    // ------------------------------------------------------------ UI
    @Suppress("DEPRECATION")
    private fun hideSystemUi() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            window.setDecorFitsSystemWindows(false)
            window.insetsController?.let {
                it.hide(WindowInsets.Type.systemBars())
                it.systemBarsBehavior =
                    WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
            }
        } else {
            window.decorView.systemUiVisibility = (View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                or View.SYSTEM_UI_FLAG_FULLSCREEN
                or View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                or View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                or View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                or View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN)
        }
    }

    @Deprecated("Deprecated in Java")
    @Suppress("DEPRECATION")
    override fun onBackPressed() {
        // Tanya halaman dulu: kalau sedang di mode VR/layar biasa, kembali ke menu.
        web.evaluateJavascript("window.__onBack ? window.__onBack() : false") { result ->
            if (result != "true") finish()
        }
    }

    // Antarmuka yang bisa dipanggil dari JavaScript: window.LangitNative
    inner class Bridge {
        @JavascriptInterface
        fun setVR(on: Boolean) {
            runOnUiThread { hideSystemUi() }
        }

        @JavascriptInterface
        fun ttsAvailable(): Boolean = ttsReady

        @JavascriptInterface
        fun speak(text: String, id: String, rate: Float) {
            runOnUiThread {
                val t = tts ?: return@runOnUiThread
                if (!ttsReady) { notifyTtsDone(id); return@runOnUiThread }
                t.setSpeechRate(rate)
                t.speak(text, TextToSpeech.QUEUE_FLUSH, null, id)
            }
        }

        @JavascriptInterface
        fun stopSpeak() {
            runOnUiThread { tts?.stop() }
        }

        @JavascriptInterface
        fun setSensorMode(mode: String) {
            runOnUiThread {
                sensorMode = mode
                registerSensors()
            }
        }
    }

    companion object {
        private const val REQ_LOCATION = 1001
    }
}
