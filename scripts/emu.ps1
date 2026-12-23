param(
  [ValidateSet("tv", "phone", "both", "deploy", "list")]
  [string]$Action = "list",
  [switch]$SkipBuild,
  [switch]$Headless,
  [switch]$ColdBoot
)

$ErrorActionPreference = "Stop"
$ProjectRoot = Split-Path -Parent $PSScriptRoot
Set-Location $ProjectRoot

$SdkPath = if ($env:ANDROID_HOME -and (Test-Path $env:ANDROID_HOME)) { $env:ANDROID_HOME } else { "E:\Android\Sdk" }
$JavaPath = if ($env:JAVA_HOME -and (Test-Path $env:JAVA_HOME)) { $env:JAVA_HOME } else { "E:\Android\jdk-17" }
$AvdHome = if ($env:ANDROID_AVD_HOME) { $env:ANDROID_AVD_HOME } else { "E:\Android\.android\avd" }

$env:ANDROID_HOME = $SdkPath
$env:ANDROID_SDK_ROOT = $SdkPath
$env:ANDROID_AVD_HOME = $AvdHome
$env:JAVA_HOME = $JavaPath
if (-not $env:GRADLE_USER_HOME -and (Test-Path "E:\Android")) {
  $env:GRADLE_USER_HOME = "E:\Android\.gradle"
}
$env:PATH = "$JavaPath\bin;$SdkPath\emulator;$SdkPath\platform-tools;$SdkPath\cmdline-tools\latest\bin;$env:PATH"

$EmuExe = Join-Path $SdkPath "emulator\emulator.exe"
$AdbExe = Join-Path $SdkPath "platform-tools\adb.exe"

function Start-Avd([string]$AvdName) {
  $args = @("-avd", $AvdName, "-gpu", "auto", "-netdelay", "none", "-netspeed", "full")
  if ($Headless) { $args += "-no-window" }
  if ($ColdBoot) { $args += "-no-snapshot-load" }
  Write-Host "=== Launching AVD: $AvdName ==="
  Start-Process -FilePath $EmuExe -ArgumentList $args
}

switch ($Action) {
  "list" {
    Write-Host "=== Installed AVDs ($AvdHome) ==="
    & $EmuExe -list-avds
    Write-Host "=== Connected ADB devices ==="
    & $AdbExe devices -l
  }
  "tv" {
    Start-Avd "HDrezka_TV"
  }
  "phone" {
    Start-Avd "HDrezka_Phone"
  }
  "both" {
    Start-Avd "HDrezka_TV"
    Start-Sleep -Seconds 2
    Start-Avd "HDrezka_Phone"
  }
  "deploy" {
    $x86Apk = Join-Path $ProjectRoot "android\app\build\outputs\apk\release\app-x86_64-release.apk"
    if (-not $SkipBuild) {
      Write-Host "=== Building x86_64 Release APK for PC Emulators ==="
      Push-Location (Join-Path $ProjectRoot "android")
      try {
        $env:GRADLE_OPTS = "-Xmx4096m -XX:MaxMetaspaceSize=1024m"
        .\gradlew.bat assembleRelease "-PreactNativeArchitectures=x86_64" "-PuniversalApk=false" --max-workers=2
        if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
      } finally {
        Pop-Location
      }
    }

    if (-not (Test-Path $x86Apk)) {
      throw "Не найден x86_64 APK: $x86Apk"
    }

    & $AdbExe start-server | Out-Null
    Start-Sleep -Seconds 2
    $emus = (& $AdbExe devices) | Select-String -Pattern '^emulator-\d+\s+device$' | ForEach-Object { ($_ -split '\s+')[0] }
    if (-not $emus) {
      throw "Нет запущенных эмуляторов. Сначала запустите 'npm run emu:tv' или 'npm run emu:phone'."
    }

    foreach ($serial in $emus) {
      Write-Host "=== Installing onto $serial ==="
      & $AdbExe -s $serial install -r -d $x86Apk
      if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
      & $AdbExe -s $serial shell am force-stop com.hdrezkaair.app
      & $AdbExe -s $serial shell monkey -p com.hdrezkaair.app -c android.intent.category.LAUNCHER 1 | Out-Null
      Write-Host "=== Launched com.hdrezkaair.app on $serial ==="
    }
  }
}
