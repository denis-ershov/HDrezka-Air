param(
  [string]$DeviceIp = $env:AIR_TV_DEVICE,
  [switch]$Prebuild,
  [switch]$SkipBuild,
  [switch]$BuildOnly,
  [switch]$Screenshot
)

$ErrorActionPreference = "Stop"
$ProjectRoot = Split-Path -Parent $PSScriptRoot
Set-Location $ProjectRoot

function Find-AndroidSdk {
  $candidates = @(
    $env:ANDROID_HOME,
    $env:ANDROID_SDK_ROOT,
    "E:\Android\Sdk",
    "D:\Android\Sdk",
    "$env:LOCALAPPDATA\Android\Sdk",
    "C:\Android\Sdk"
  )
  foreach ($p in $candidates) {
    if ($p -and (Test-Path (Join-Path $p "platforms"))) { return $p }
  }
  return $null
}

function Find-JavaHome {
  $candidates = @(
    $env:JAVA_HOME,
    "C:\Program Files\Android\Android Studio\jbr",
    "D:\Program Files\Android\Android Studio\jbr",
    "E:\Program Files\Android\Android Studio\jbr",
    "E:\Android\jdk-21",
    "E:\Android\jdk-17"
  )
  foreach ($p in $candidates) {
    if ($p -and (Test-Path (Join-Path $p "bin\java.exe"))) { return $p }
  }
  return $null
}

function Find-Adb([string]$SdkPath) {
  if ($SdkPath -and (Test-Path (Join-Path $SdkPath "platform-tools\adb.exe"))) {
    return (Join-Path $SdkPath "platform-tools\adb.exe")
  }
  $cmd = Get-Command adb -ErrorAction SilentlyContinue
  if ($cmd) { return $cmd.Source }
  return $null
}

$sdk = Find-AndroidSdk
$adb = Find-Adb $sdk

if (-not $SkipBuild) {
  if (-not $sdk) {
    throw "Android SDK не найден. Установите Android Studio (SDK Manager) или задайте ANDROID_HOME (например, E:\Android\Sdk)."
  }
  $java = Find-JavaHome
  if (-not $java) {
    throw "JDK 17/21 не найден. Установите Android Studio (содержит JBR 21) или задайте JAVA_HOME."
  }

  $env:ANDROID_HOME = $sdk
  $env:ANDROID_SDK_ROOT = $sdk
  $env:JAVA_HOME = $java
  if (-not $env:GRADLE_USER_HOME -and (Test-Path "E:\Android")) {
    $env:GRADLE_USER_HOME = "E:\Android\.gradle"
  }
  $env:PATH = "$java\bin;$sdk\platform-tools;$env:PATH"

  Write-Host "=== Android SDK: $sdk ==="
  Write-Host "=== JAVA_HOME:   $java ==="

  $appVer = (Get-Content (Join-Path $ProjectRoot "app.json") -Raw | ConvertFrom-Json).version
  $gradleFile = Join-Path $ProjectRoot "android\app\build.gradle"
  $needsPrebuild = $Prebuild -or -not (Test-Path (Join-Path $ProjectRoot "android\gradlew.bat"))
  if (-not $needsPrebuild -and (Test-Path $gradleFile)) {
    $gradleText = Get-Content $gradleFile -Raw
    if ($gradleText -notmatch 'def unusedAbis' -or $gradleText -notmatch "versionName\s+[`"']$([regex]::Escape($appVer))[`"']") {
      Write-Host "=== Native versionName out of sync with app.json ($appVer), running prebuild ==="
      $needsPrebuild = $true
    }
  }

  if ($needsPrebuild) {
    Write-Host "=== Running expo prebuild (android) ==="
    npx expo prebuild --platform android --non-interactive
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
  }

  Write-Host "=== Building Release APKs ==="
  if ($env:AIR_KEYSTORE_PATH -and (Test-Path -LiteralPath $env:AIR_KEYSTORE_PATH -PathType Leaf)) {
    Write-Host "=== Signing: Release Keystore ($env:AIR_KEY_ALIAS) ==="
  } else {
    Write-Host "=== Signing: Debug fallback (local test only) ==="
  }
  Push-Location (Join-Path $ProjectRoot "android")
  try {
    $env:GRADLE_OPTS = "-Xmx4096m -XX:MaxMetaspaceSize=1024m"
    .\gradlew.bat assembleRelease "-PreactNativeArchitectures=armeabi-v7a,arm64-v8a" "-PuniversalApk=true" --max-workers=2
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
  } finally {
    Pop-Location
  }

  $outDir = Join-Path $ProjectRoot "dist"
  New-Item -ItemType Directory -Force -Path $outDir | Out-Null
  $ver = (Get-Content (Join-Path $ProjectRoot "app.json") -Raw | ConvertFrom-Json).version
  foreach ($abi in @("arm64-v8a", "armeabi-v7a", "universal")) {
    $built = Join-Path $ProjectRoot "android\app\build\outputs\apk\release\app-$abi-release.apk"
    if (-not (Test-Path -LiteralPath $built -PathType Leaf)) {
      throw "Отсутствует обязательный APK для $abi"
    }
    if ($abi -eq "universal") {
      Add-Type -AssemblyName System.IO.Compression.FileSystem
      $archive = [IO.Compression.ZipFile]::OpenRead($built)
      try {
        $libs = $archive.Entries.FullName | Where-Object { $_ -like "lib/*/*.so" }
        if ($libs -match '^lib/(?!arm64-v8a/|armeabi-v7a/)') {
          throw "Universal APK содержит непредусмотренную архитектуру"
        }
        foreach ($arch in @("arm64-v8a", "armeabi-v7a")) {
          foreach ($lib in @("appmodules", "ReactNativeVideo", "reactnative", "hermesvm")) {
            if ($libs -cnotcontains "lib/$arch/lib$lib.so") {
              throw "В Universal APK отсутствует lib/$arch/lib$lib.so"
            }
          }
        }
      } finally {
        $archive.Dispose()
      }
    }
    $dst = Join-Path $outDir "hdrezka-air-$ver-$abi.apk"
    Copy-Item $built $dst -Force
    Write-Host "=== Exported APK: $dst ($([math]::Round((Get-Item $dst).Length / 1MB, 2)) MB) ==="
  }

  $checksumLines = foreach ($abi in @("arm64-v8a", "armeabi-v7a", "universal")) {
    $apkName = "hdrezka-air-$ver-$abi.apk"
    $apkPath = Join-Path $outDir $apkName
    $hash = (Get-FileHash -Algorithm SHA256 -LiteralPath $apkPath).Hash.ToLower()
    "$hash  $apkName"
  }
  $checksumPath = Join-Path $outDir "checksums.sha256"
  [System.IO.File]::WriteAllLines($checksumPath, $checksumLines, (New-Object System.Text.UTF8Encoding($false)))
  Write-Host "=== Updated checksums: $checksumPath ==="
}

if ($BuildOnly) {
  Write-Host "=== BuildOnly complete ==="
  exit 0
}

if (-not $DeviceIp) { throw "Укажите адрес ТВ через -DeviceIp или AIR_TV_DEVICE." }
if (-not $adb) {
  throw "adb.exe не найден."
}

Write-Host "=== Connecting to TV ($DeviceIp) ==="
& $adb connect $DeviceIp
$state = (& $adb -s $DeviceIp get-state 2>&1)
if ($state -ne "device") {
  throw "Устройство $DeviceIp не готово (status: $state). Подтвердите отладку по ADB на экране ТВ."
}

$abiList = (& $adb -s $DeviceIp shell getprop ro.product.cpu.abilist).Trim()
$arch = if ($abiList -match "arm64-v8a") { "arm64-v8a" } else { "armeabi-v7a" }
Write-Host "=== Target ABI: $arch ($abiList) ==="

$apkCandidates = @(
  (Join-Path $ProjectRoot "android\app\build\outputs\apk\release\app-$arch-release.apk"),
  (Get-ChildItem (Join-Path $ProjectRoot "dist") -Filter "*$arch*.apk" -ErrorAction SilentlyContinue | Sort-Object LastWriteTime -Descending | Select-Object -First 1 -ExpandProperty FullName)
)
$apk = $apkCandidates | Where-Object { $_ -and (Test-Path $_) } | Select-Object -First 1
if (-not $apk) {
  throw "Не найден APK для архитектуры $arch."
}

Write-Host "=== Installing $apk ==="
& $adb -s $DeviceIp install -r -d $apk
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

& $adb -s $DeviceIp shell am force-stop com.hdrezkaair.app
& $adb -s $DeviceIp shell monkey -p com.hdrezkaair.app -c android.intent.category.LAUNCHER 1 | Out-Null
Start-Sleep -Seconds 3

$appPid = (& $adb -s $DeviceIp shell pidof com.hdrezkaair.app 2>$null)
if ($appPid) { $appPid = $appPid.Trim() }
Write-Host "=== Running PID: $appPid ==="
if ($appPid) {
  & $adb -s $DeviceIp shell dumpsys meminfo com.hdrezkaair.app | Select-String -Pattern "TOTAL PSS:|Native Heap|Dalvik Heap|Graphics"
}

if ($Screenshot) {
  $shotPath = Join-Path $ProjectRoot "dist\tv_latest.png"
  New-Item -ItemType Directory -Force -Path (Split-Path -Parent $shotPath) | Out-Null
  & $adb -s $DeviceIp shell screencap -p /data/local/tmp/air_latest.png
  & $adb -s $DeviceIp pull /data/local/tmp/air_latest.png $shotPath | Out-Null
  & $adb -s $DeviceIp shell rm -f /data/local/tmp/air_latest.png
  Write-Host "=== Screenshot saved: $shotPath ==="
}
