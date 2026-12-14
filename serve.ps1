# Server lokal sederhana untuk folder www, tanpa install apa pun.
# Memakai TcpListener langsung di 127.0.0.1 (tidak butuh izin admin / urlacl
# seperti HttpListener). Jalankan lewat "Jalankan-Server.bat".
param([int]$Port = 8000)

$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$www  = [System.IO.Path]::GetFullPath((Join-Path $root 'www'))

$mime = @{
  '.html' = 'text/html; charset=utf-8'; '.js' = 'application/javascript'
  '.css'  = 'text/css';  '.wasm' = 'application/wasm'; '.json' = 'application/json'
  '.png'  = 'image/png'; '.jpg' = 'image/jpeg'; '.webp' = 'image/webp'
  '.ttf'  = 'font/ttf';  '.txt' = 'text/plain; charset=utf-8'; '.svg' = 'image/svg+xml'
}

$listener = New-Object System.Net.Sockets.TcpListener([System.Net.IPAddress]::Loopback, $Port)
try {
  $listener.Start()
} catch {
  Write-Host "Gagal membuka port $Port : $($_.Exception.Message)" -ForegroundColor Red
  Write-Host "Coba port lain: ubah angka 8000 di Jalankan-Server.bat"
  exit 1
}

Write-Host ""
Write-Host "  jagatraya VR berjalan di  http://localhost:$Port/" -ForegroundColor Green
Write-Host "  Folder: $www"
Write-Host "  Tutup jendela ini untuk menghentikan server."
Write-Host ""
Start-Process "http://localhost:$Port/"

while ($true) {
  $client = $listener.AcceptTcpClient()
  try {
    $stream = $client.GetStream()

    # Abaikan koneksi "cadangan" browser yang tidak mengirim permintaan.
    $waited = 0
    while (-not $stream.DataAvailable -and $waited -lt 1500) {
      Start-Sleep -Milliseconds 10; $waited += 10
    }
    if (-not $stream.DataAvailable) { continue }

    $client.ReceiveTimeout = 3000
    $reader = New-Object System.IO.StreamReader($stream, [System.Text.Encoding]::ASCII)
    $line = $reader.ReadLine()
    if (-not $line) { continue }
    while ($true) {
      $h = $reader.ReadLine()
      if ($h -eq $null -or $h -eq '') { break }
    }

    $parts  = $line.Split(' ')
    $method = $parts[0]
    $target = if ($parts.Length -gt 1) { $parts[1] } else { '/' }
    $rel = [Uri]::UnescapeDataString($target.Split('?')[0]).TrimStart('/')
    if ($rel -eq '' -or $rel.EndsWith('/')) { $rel = $rel + 'index.html' }
    $file = [System.IO.Path]::GetFullPath((Join-Path $www $rel))

    if ($file.StartsWith($www, [System.StringComparison]::OrdinalIgnoreCase) -and
        (Test-Path -LiteralPath $file -PathType Leaf)) {
      $ext = [System.IO.Path]::GetExtension($file).ToLower()
      $ctype = if ($mime.ContainsKey($ext)) { $mime[$ext] } else { 'application/octet-stream' }
      $body = [System.IO.File]::ReadAllBytes($file)
      $status = '200 OK'
      Write-Host "200  /$rel"
    } else {
      $ctype = 'text/plain; charset=utf-8'
      $body = [System.Text.Encoding]::UTF8.GetBytes('Not found')
      $status = '404 Not Found'
      Write-Host "404  /$rel" -ForegroundColor DarkYellow
    }

    $hdr = "HTTP/1.1 $status`r`nContent-Type: $ctype`r`nContent-Length: $($body.Length)`r`n" +
           "Cache-Control: no-cache`r`nConnection: close`r`n`r`n"
    $hb = [System.Text.Encoding]::ASCII.GetBytes($hdr)
    $stream.Write($hb, 0, $hb.Length)
    if ($method -ne 'HEAD') { $stream.Write($body, 0, $body.Length) }
    $stream.Flush()
  } catch {
    # koneksi putus / timeout: abaikan
  } finally {
    $client.Close()
  }
}
