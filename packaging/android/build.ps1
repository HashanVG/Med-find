param([switch]$ReuseExport)
$ErrorActionPreference='Stop'
Set-Location (Resolve-Path "$PSScriptRoot/../..")
$env:NODE_ENV='production'
if (!$env:ANDROID_HOME) { $env:ANDROID_HOME="$env:LOCALAPPDATA/Android/Sdk" }
if ($env:JAVA_HOME) { $env:Path="$env:JAVA_HOME/bin;$env:Path" }
$bt="$env:ANDROID_HOME/build-tools/36.0.0"
$platform="$env:ANDROID_HOME/platforms/android-35/android.jar"
function Assert-ToolResult {
  if ($LASTEXITCODE -ne 0) {throw "Tool failed ($LASTEXITCODE)"}
}
if (!$ReuseExport) {
  & ./node_modules/.bin/expo.cmd export --platform web --output-dir dist/apk-build/site --max-workers 3
  Assert-ToolResult
}
if (!(Test-Path dist/apk-build/site/index.html)) {throw 'No Expo web export'}
$w="dist/apk-build/run-$([guid]::NewGuid().ToString('N'))"
New-Item -ItemType Directory -Path "$w/res/mipmap-xxxhdpi","$w/res/mipmap-anydpi-v26","$w/res/drawable-nodpi","$w/res/values","$w/classes","$w/dex","$w/files","releases",".signing.local" -Force | Out-Null
Copy-Item -LiteralPath frontend/assets/images/medi-finder.png -Destination "$w/res/mipmap-xxxhdpi/ic_launcher.png"
Copy-Item -LiteralPath frontend/assets/images/medi-finder-mark.png -Destination "$w/res/drawable-nodpi/pulse.png"
'<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android"><background android:drawable="@color/blue"/><foreground android:drawable="@drawable/pulse"/><monochrome android:drawable="@drawable/pulse"/></adaptive-icon>' | Set-Content "$w/res/mipmap-anydpi-v26/ic_launcher.xml" -Encoding ascii
'<resources><color name="blue">#0066FF</color></resources>' | Set-Content "$w/res/values/colors.xml" -Encoding ascii
Copy-Item -LiteralPath packaging/android/res/values/theme.xml -Destination "$w/res/values/theme.xml"
& "$bt/aapt2.exe" compile --dir "$w/res" -o "$w/res.zip"
Assert-ToolResult
& "$bt/aapt2.exe" link -I $platform --manifest packaging/android/AndroidManifest.xml --java "$w" -o "$w/unsigned.apk" "$w/res.zip"
Assert-ToolResult
& javac -encoding UTF-8 --release 8 -classpath $platform -d "$w/classes" "$w/com/medifinder/app/R.java" packaging/android/MainActivity.java packaging/android/Alerts.java packaging/android/AlarmPlayer.java
Assert-ToolResult
& jar cf "$w/classes.jar" -C "$w/classes" .
Assert-ToolResult
& "$bt/d8.bat" --release --min-api 26 --lib $platform --output "$w/dex" "$w/classes.jar"
Assert-ToolResult
Copy-Item -LiteralPath dist/apk-build/site -Destination "$w/files/assets" -Recurse
& jar uf "$w/unsigned.apk" -C "$w/dex" classes.dex -C "$w/files" assets
Assert-ToolResult
& "$bt/zipalign.exe" -f 4 "$w/unsigned.apk" "$w/aligned.apk"
Assert-ToolResult
$ks='.signing.local/medifinder.p12'
$pwdFile='.signing.local/password.dpapi'
if (!(Test-Path $pwdFile) -and !(Test-Path $ks)) {
  $bytes=New-Object byte[] 32
  [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
  ConvertTo-SecureString ([Convert]::ToBase64String($bytes)) -AsPlainText -Force | ConvertFrom-SecureString | Set-Content $pwdFile
}
try {
  $secure=Get-Content $pwdFile | ConvertTo-SecureString
  $env:MF_SIGN=([System.Net.NetworkCredential]::new('sign',$secure)).Password
  if (!(Test-Path $ks)) {
    & keytool -genkeypair -keystore $ks -storetype PKCS12 -storepass:env MF_SIGN -alias medifinder -keyalg RSA -keysize 3072 -validity 10000 -dname 'CN=Medi Finder'
    Assert-ToolResult
  }
  $version=(Get-Content app.json -Raw | ConvertFrom-Json).expo.version
  $apk="releases/Medi-Finder-$version.apk"
  & "$bt/apksigner.bat" sign --ks $ks --ks-pass env:MF_SIGN --ks-key-alias medifinder --out $apk "$w/aligned.apk"
  Assert-ToolResult
} finally { Remove-Item Env:MF_SIGN -ErrorAction SilentlyContinue }
& "$bt/apksigner.bat" verify --verbose $apk
Assert-ToolResult
& "$bt/zipalign.exe" -c 4 $apk
Assert-ToolResult
& "$bt/aapt.exe" dump badging $apk | Select-String "^package:|^application:|^launchable-activity:|^sdkVersion:"
Assert-ToolResult
Get-FileHash $apk
