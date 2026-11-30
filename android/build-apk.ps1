param(
    [Parameter(Mandatory)][string] $Sdk,
    [Parameter(Mandatory)][string] $Output
)

$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true
$source = Split-Path -Parent $PSScriptRoot
$build = Join-Path $PSScriptRoot 'build'
$tools = Join-Path $Sdk 'build-tools/36.0.0'
$platformSource = Join-Path $Sdk 'platforms/android-36/android.jar'
$stage = Join-Path $build ([Guid]::NewGuid().ToString('N'))
$jdk = Split-Path -Parent (Get-Command java.exe).Source
$keyStore = Join-Path $build 'local-signing.p12'
$keyPasswordFile = Join-Path $build 'local-signing.pass'
$legacyKeyStore = Join-Path $build 'legacy-signing.p12'
$signingLineage = Join-Path $build 'signing-lineage.bin'

New-Item -ItemType Directory -Force $build, "$stage/classes", "$stage/dex", "$stage/assets/web", "$build/temp" | Out-Null
$env:TEMP = "$build/temp"
$env:TMP = "$build/temp"

Push-Location $source
try {
    & node --input-type=module -e 'import { build } from "vite"; await build({ configFile: false, esbuild: { jsx: "automatic" }, build: { target: "chrome79" } });'
    Copy-Item 'dist/*' "$stage/assets/web" -Recurse -Force
} finally {
    Pop-Location
}

& "$tools/aapt2.exe" compile --dir "$PSScriptRoot/res" -o "$build/resources.zip"
& "$tools/aapt2.exe" link -I $platformSource --manifest "$PSScriptRoot/AndroidManifest.xml" `
    -o "$build/unsigned.apk" "$build/resources.zip"
$javaSources = Get-ChildItem -LiteralPath $PSScriptRoot -Filter '*.java' -File | Select-Object -ExpandProperty FullName
& "$jdk/javac.exe" --release 8 -encoding UTF-8 -classpath $platformSource -d "$stage/classes" $javaSources
& "$jdk/jar.exe" cf "$build/classes.jar" -C "$stage/classes" .
& "$tools/d8.bat" --min-api 26 --lib $platformSource --output "$stage/dex" "$build/classes.jar"
& "$jdk/jar.exe" uf "$build/unsigned.apk" -C "$stage" assets -C "$stage/dex" classes.dex
& "$tools/zipalign.exe" -f -p 4 "$build/unsigned.apk" "$build/aligned.apk"

if (-not (Test-Path -LiteralPath $keyStore)) {
    [Guid]::NewGuid().ToString('N') | Set-Content -LiteralPath $keyPasswordFile -Encoding ascii
    & "$jdk/keytool.exe" -genkeypair -keystore $keyStore -storetype PKCS12 -storepass:file $keyPasswordFile `
        -alias crypto-market -keyalg RSA -keysize 2048 -validity 10000 -dname 'CN=Crypto Market APK, O=AsTeam'
}

if ((Test-Path -LiteralPath $legacyKeyStore) -and (Test-Path -LiteralPath $signingLineage)) {
    $signerPasswords = Join-Path $build 'signer-passwords.tmp'
    $password = (Get-Content -Raw -LiteralPath $keyPasswordFile).Trim()
    @($password, $password) | Set-Content -LiteralPath $signerPasswords -Encoding ascii
    try {
        & "$tools/apksigner.bat" sign --ks $keyStore --ks-pass "file:$signerPasswords" --ks-key-alias crypto-market `
            --next-signer --ks $legacyKeyStore --ks-pass "file:$signerPasswords" --ks-key-alias crypto-market `
            --lineage $signingLineage --rotation-min-sdk-version 28 --v4-signing-enabled false --out $Output "$build/aligned.apk"
    } finally {
        Remove-Item -LiteralPath $signerPasswords -Force -ErrorAction SilentlyContinue
    }
} else {
    & "$tools/apksigner.bat" sign --ks $keyStore --ks-pass "file:$keyPasswordFile" --ks-key-alias crypto-market `
        --v4-signing-enabled false --out $Output "$build/aligned.apk"
}
& "$tools/apksigner.bat" verify --verbose --print-certs $Output
& "$tools/zipalign.exe" -c -p 4 $Output
& "$tools/aapt.exe" dump badging $Output
