package com.serg4.player

import android.content.Context
import android.util.Base64
import android.util.Log
import com.caoccao.javet.enums.V8AwaitMode
import com.caoccao.javet.interop.NodeRuntime
import com.caoccao.javet.interop.V8Host
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.MediaType.Companion.toMediaTypeOrNull
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.net.Inet4Address
import java.net.NetworkInterface
import java.net.Proxy
import java.net.URI
import java.net.URLEncoder
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean

class NodeServiceHost(private val context: Context) {
    private val running = AtomicBoolean(false)
    private var workerThread: Thread? = null

    @Volatile
    private var serverPort: Int = 0
    @Volatile
    private var serverToken: String = ""
    @Volatile
    private var serverIps: List<String> = emptyList()
    @Volatile
    private var lastError: String = ""

    private val lock = Object()
    private val allowedProxyHosts = CopyOnWriteArrayList<String>()

    private val httpClient = OkHttpClient.Builder()
        .proxy(Proxy.NO_PROXY)
        .connectTimeout(10, TimeUnit.SECONDS)
        .readTimeout(60, TimeUnit.SECONDS)
        .build()

    private val proxyClientFollow = OkHttpClient.Builder()
        .connectTimeout(12, TimeUnit.SECONDS)
        .readTimeout(18, TimeUnit.SECONDS)
        .followRedirects(true)
        .followSslRedirects(true)
        .build()

    private val proxyClientNoRedirect = OkHttpClient.Builder()
        .connectTimeout(12, TimeUnit.SECONDS)
        .readTimeout(18, TimeUnit.SECONDS)
        .followRedirects(false)
        .followSslRedirects(false)
        .build()

    fun start() {
        if (!running.compareAndSet(false, true)) return
        val serviceDir = File(context.filesDir, "service").apply { mkdirs() }
        val infoFile = File(serviceDir, "server-info.json")
        if (infoFile.exists()) infoFile.delete()

        copyServiceAssets(serviceDir)
        val ips = getLocalIps()
        writeBootstrap(serviceDir, ips)

        workerThread = Thread({
            var nodeRuntime: NodeRuntime? = null
            try {
                nodeRuntime = V8Host.getNodeInstance().createV8Runtime<NodeRuntime>()
                nodeRuntime.allowEval(true)
                val bootstrapFile = File(serviceDir, "bootstrap.js")
                nodeRuntime.getExecutor(bootstrapFile).executeVoid()

                var infoLoaded = false
                while (running.get()) {
                    val hasMore = nodeRuntime.await(V8AwaitMode.RunOnce)
                    if (!infoLoaded && infoFile.exists()) {
                        infoLoaded = tryReadServerInfo(infoFile, ips)
                    }
                    if (!hasMore && running.get()) {
                        Thread.sleep(25)
                    }
                }
            } catch (t: Throwable) {
                lastError = t.message ?: t.javaClass.simpleName
                Log.e(TAG, "Node runtime error: $lastError", t)
                synchronized(lock) { lock.notifyAll() }
            } finally {
                try {
                    nodeRuntime?.close()
                } catch (_: Throwable) {
                }
            }
        }, "NodeServiceThread").apply {
            isDaemon = true
            start()
        }
    }

    fun isAlive(): Boolean = running.get() && (workerThread?.isAlive == true || serverPort > 0)

    fun stop() {
        running.set(false)
        workerThread?.interrupt()
        workerThread = null
    }

    private fun tryReadServerInfo(infoFile: File, fallbackIps: List<String>): Boolean {
        return try {
            val raw = infoFile.readText()
            if (raw.isBlank()) return false
            val obj = JSONObject(raw)
            if (obj.optBoolean("ok", false)) {
                val p = obj.optInt("port", 0)
                val t = obj.optString("token", "")
                if (p > 0 && t.isNotEmpty()) {
                    val ipsArr = obj.optJSONArray("ips")
                    val list = mutableListOf<String>()
                    if (ipsArr != null) {
                        for (i in 0 until ipsArr.length()) {
                            val ip = ipsArr.optString(i)
                            if (ip.isNotBlank()) list.add(ip)
                        }
                    }
                    if (list.isEmpty()) list.addAll(fallbackIps)
                    synchronized(lock) {
                        serverPort = p
                        serverToken = t
                        serverIps = list
                        lastError = ""
                        lock.notifyAll()
                    }
                    Log.i(TAG, "Node phone-service listening on port $p")
                    return true
                }
            } else {
                val err = obj.optString("error", "unknown startup error")
                synchronized(lock) {
                    lastError = err
                    lock.notifyAll()
                }
                Log.e(TAG, "phone-service start failed: $err")
                return true
            }
            false
        } catch (_: Throwable) {
            false
        }
    }

    private fun waitForReady(timeoutMs: Long = 15_000): Boolean {
        val infoFile = File(File(context.filesDir, "service"), "server-info.json")
        val deadline = System.currentTimeMillis() + timeoutMs
        synchronized(lock) {
            while (serverPort <= 0 && lastError.isEmpty() && System.currentTimeMillis() < deadline) {
                if (infoFile.exists() && tryReadServerInfo(infoFile, getLocalIps()) && serverPort > 0) {
                    return true
                }
                val left = deadline - System.currentTimeMillis()
                if (left <= 0) break
                try {
                    lock.wait(minOf(left, 250L))
                } catch (_: InterruptedException) {
                    break
                }
            }
            return serverPort > 0 && serverToken.isNotEmpty()
        }
    }

    private fun isAllowedProxyUrl(rawUrl: String): Boolean {
        return try {
            val u = URI(rawUrl)
            val scheme = (u.scheme ?: "").lowercase()
            if (scheme != "http" && scheme != "https") return false
            val host = (u.host ?: "").lowercase()
            if (host.isEmpty()) return false
            if (host == "127.0.0.1" || host == "localhost") return true
            if (allowedProxyHosts.isEmpty()) return true
            allowedProxyHosts.any { allowed -> host == allowed || host.endsWith(".$allowed") }
        } catch (_: Throwable) {
            false
        }
    }

    private fun updateProxyHostsList(params: JSONObject) {
        val arr = params.optJSONArray("hosts") ?: return
        val next = mutableListOf<String>()
        for (i in 0 until arr.length()) {
            val h = arr.optString(i).trim().lowercase()
            if (h.isNotEmpty() && !next.contains(h)) next.add(h)
        }
        allowedProxyHosts.clear()
        allowedProxyHosts.addAll(next)
    }

    private fun executeNativeFetch(paramsJson: String): String {
        return try {
            val params = if (paramsJson.isBlank()) JSONObject() else JSONObject(paramsJson)
            val targetUrl = params.optString("url")
            if (!isAllowedProxyUrl(targetUrl)) {
                return JSONObject().put("ok", false).put("error", "Host not allowed: $targetUrl").toString()
            }
            val method = params.optString("method", "GET").uppercase()
            val bodyStr = params.optString("body", "")
            val withCookies = params.optBoolean("cookies", false)
            val headersObj = params.optJSONObject("headers")

            val reqBuilder = Request.Builder()
                .url(targetUrl)
                .header(
                    "User-Agent",
                    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
                )
                .header("Accept-Language", "ru-RU,ru;q=0.9,en-US;q=0.8")

            var contentType = "application/x-www-form-urlencoded; charset=utf-8"
            if (headersObj != null) {
                val keys = headersObj.keys()
                while (keys.hasNext()) {
                    val k = keys.next()
                    val v = headersObj.optString(k)
                    if (k.isNotEmpty() && v.isNotEmpty()) {
                        reqBuilder.header(k, v)
                        if (k.equals("Content-Type", ignoreCase = true)) {
                            contentType = v
                        }
                    }
                }
            }
            if (method == "POST") {
                reqBuilder.post(bodyStr.toRequestBody(contentType.toMediaTypeOrNull()))
            }

            val client = if (withCookies) proxyClientNoRedirect else proxyClientFollow
            client.newCall(reqBuilder.build()).execute().use { resp ->
                if (withCookies) {
                    val bytes = resp.body?.bytes() ?: ByteArray(0)
                    val inner = JSONObject()
                        .put("ok", true)
                        .put("status", resp.code)
                        .put("location", resp.header("Location") ?: "")
                        .put("setCookie", JSONArray(resp.headers("Set-Cookie")))
                        .put("bodyBase64", Base64.encodeToString(bytes, Base64.NO_WRAP))
                    JSONObject().put("ok", true).put("body", inner.toString()).toString()
                } else if (resp.isSuccessful) {
                    val text = resp.body?.string() ?: ""
                    JSONObject().put("ok", true).put("body", text).toString()
                } else {
                    JSONObject().put("ok", false).put("error", "HTTP ${resp.code} ${resp.message}".trim()).toString()
                }
            }
        } catch (t: Throwable) {
            JSONObject()
                .put("ok", false)
                .put("error", "${t.javaClass.simpleName}: ${t.message ?: "network error"}")
                .toString()
        }
    }

    fun handleBridgeRequest(method: String, paramsJson: String): String {
        if (method == "stop") {
            return JSONObject().put("ok", true).toString()
        }
        if (method == "diag") {
            return JSONObject().put("ok", true).toString()
        }
        if (method == "fetch") {
            return executeNativeFetch(paramsJson)
        }
        if (method == "setProxyHosts") {
            try {
                val params = if (paramsJson.isBlank()) JSONObject() else JSONObject(paramsJson)
                updateProxyHostsList(params)
                if (serverPort > 0 && serverToken.isNotEmpty()) {
                    return forwardPost(serverPort, serverToken, "/api/proxy-hosts", params.toString())
                }
            } catch (_: Throwable) {
            }
            return JSONObject().put("ok", true).toString()
        }
        if (!waitForReady()) {
            val reason = if (lastError.isNotBlank()) lastError else "timeout waiting for phone-service.js"
            return JSONObject().put("ok", false).put("error", "Node service not ready: $reason").toString()
        }

        val port = serverPort
        val token = serverToken
        val ips = serverIps

        return try {
            val params = if (paramsJson.isBlank()) JSONObject() else JSONObject(paramsJson)
            when (method) {
                "start" -> JSONObject().apply {
                    put("ok", true)
                    put("port", port)
                    put("token", token)
                    put("ips", JSONArray(ips))
                }.toString()
                "pending" -> forwardGet(port, token, "/api/pending")
                "ackPending" -> forwardPost(port, token, "/api/ack-pending", params.toString())
                "sync" -> forwardPost(port, token, "/api/sync", params.toString())
                "actions" -> forwardGet(port, token, "/api/actions")
                "ackActions" -> forwardPost(port, token, "/api/ack", params.toString())
                "syncModules" -> forwardPost(port, token, "/api/modules-sync", params.toString())
                "pendingModules" -> forwardGet(port, token, "/api/pending-modules")
                "ackModules" -> forwardPost(port, token, "/api/ack-modules", params.toString())
                "moduleActions" -> forwardGet(port, token, "/api/module-actions")
                "ackModuleActions" -> forwardPost(port, token, "/api/ack-module-actions", params.toString())
                "putBackup" -> forwardPost(port, token, "/api/backup", params.toString())
                "pendingImport" -> forwardGet(port, token, "/api/pending-import")
                "ackImport" -> forwardPost(port, token, "/api/ack-import", "{}")
                else -> JSONObject().put("ok", false).put("error", "Unknown method: $method").toString()
            }
        } catch (t: Throwable) {
            JSONObject().put("ok", false).put("error", t.message ?: "bridge error").toString()
        }
    }

    private fun forwardGet(port: Int, token: String, path: String): String {
        val url = "http://127.0.0.1:$port$path?room=${URLEncoder.encode(token, "UTF-8")}"
        val req = Request.Builder().url(url).build()
        httpClient.newCall(req).execute().use { resp ->
            return resp.body?.string() ?: """{"ok":false,"error":"empty reply"}"""
        }
    }

    private fun forwardPost(port: Int, token: String, path: String, jsonBody: String): String {
        val url = "http://127.0.0.1:$port$path?room=${URLEncoder.encode(token, "UTF-8")}"
        val mediaType = "application/json; charset=utf-8".toMediaType()
        val body = jsonBody.toRequestBody(mediaType)
        val req = Request.Builder().url(url).post(body).build()
        httpClient.newCall(req).execute().use { resp ->
            return resp.body?.string() ?: """{"ok":false,"error":"empty reply"}"""
        }
    }

    private fun copyServiceAssets(serviceDir: File) {
        val files = arrayOf("phone-service.js", "phone.html", "isrg-root-x1.pem")
        for (name in files) {
            try {
                context.assets.open("service/$name").use { input ->
                    File(serviceDir, name).outputStream().use { output ->
                        input.copyTo(output)
                    }
                }
            } catch (t: Throwable) {
                if (name != "isrg-root-x1.pem") {
                    Log.w(TAG, "Missing asset service/$name: ${t.message}")
                }
            }
        }
    }

    private fun writeBootstrap(serviceDir: File, ips: List<String>) {
        val cacheDir = File(context.cacheDir, "sergplayer-torrent").apply { mkdirs() }.parentFile ?: context.cacheDir
        val fallbackIfaces = JSONObject().apply {
            put("lo", JSONArray().put(JSONObject().apply {
                put("address", "127.0.0.1")
                put("netmask", "255.0.0.0")
                put("family", "IPv4")
                put("mac", "00:00:00:00:00:00")
                put("internal", true)
            }))
            if (ips.isNotEmpty()) {
                val arr = JSONArray()
                for (ip in ips) {
                    arr.put(JSONObject().apply {
                        put("address", ip)
                        put("netmask", "255.255.255.0")
                        put("family", "IPv4")
                        put("mac", "00:00:00:00:00:00")
                        put("internal", false)
                    })
                }
                put("wlan0", arr)
            }
        }

        val infoPath = File(serviceDir, "server-info.json").absolutePath
        val serviceJsPath = File(serviceDir, "phone-service.js").absolutePath

        val bootstrap = """
            var fs = require('fs');
            var os = require('os');
            process.env.TMPDIR = ${JSONObject.quote(cacheDir.absolutePath)};
            process.env.TMP = ${JSONObject.quote(cacheDir.absolutePath)};
            process.env.TEMP = ${JSONObject.quote(cacheDir.absolutePath)};
            process.env.HOME = ${JSONObject.quote(context.filesDir.absolutePath)};
            process.env.SP_ANDROID = '1';
            var fallbackIfaces = $fallbackIfaces;
            var origIfaces = typeof os.networkInterfaces === 'function' ? os.networkInterfaces : null;
            os.networkInterfaces = function () {
              if (origIfaces) {
                try {
                  var res = origIfaces.call(os);
                  if (res && Object.keys(res).length > 0) return res;
                } catch (e) {}
              }
              return fallbackIfaces;
            };
            var infoPath = ${JSONObject.quote(infoPath)};
            try {
              var svc = require(${JSONObject.quote(serviceJsPath)});
              svc.startServer(function (err) {
                if (err) {
                  fs.writeFileSync(infoPath, JSON.stringify({ ok: false, error: err.message || String(err) }));
                  return;
                }
                var ips = [];
                try { ips = svc.lanIps(); } catch (e) {}
                if (!ips || !ips.length) ips = ${JSONArray(ips)};
                fs.writeFileSync(infoPath, JSON.stringify({
                  ok: true,
                  port: svc.getPort(),
                  token: svc.getToken(),
                  ips: ips
                }));
              });
            } catch (err) {
              fs.writeFileSync(infoPath, JSON.stringify({ ok: false, error: err && err.stack ? err.stack : String(err) }));
            }
        """.trimIndent()

        File(serviceDir, "bootstrap.js").writeText(bootstrap)
    }

    private fun getLocalIps(): List<String> {
        val result = mutableListOf<String>()
        try {
            val interfaces = NetworkInterface.getNetworkInterfaces() ?: return result
            for (intf in interfaces) {
                if (!intf.isUp || intf.isLoopback) continue
                for (addr in intf.inetAddresses) {
                    if (addr is Inet4Address && !addr.isLoopbackAddress) {
                        val ip = addr.hostAddress ?: continue
                        if (!result.contains(ip)) result.add(ip)
                    }
                }
            }
        } catch (_: Throwable) {
        }
        return result
    }

    companion object {
        private const val TAG = "NodeServiceHost"
    }
}
