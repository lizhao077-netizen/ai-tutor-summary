param(
  [Parameter(Mandatory = $true)]
  [ValidateSet("Pack", "Restore")]
  [string] $Action,
  [string] $Root = (Split-Path $PSScriptRoot -Parent),
  [string] $Memory = "E:\HermesVault\Codex\Projects\ai-tutor-summary",
  [string] $Archive,
  [string] $KeyFile,
  [string] $Destination
)

$ErrorActionPreference = "Stop"
if ($PSVersionTable.PSVersion.Major -lt 7) {
  throw "PowerShell 7 or newer is required."
}

$magic = [System.Text.Encoding]::ASCII.GetBytes("ALIMIG01")
$excludedDirs = [System.Collections.Generic.HashSet[string]]::new([System.StringComparer]::OrdinalIgnoreCase)
@("node_modules", ".next", ".npm-cache", ".pnpm-store", ".playwright-cli", ".obsidian-memory-staging") |
  ForEach-Object { [void] $excludedDirs.Add($_) }

function Get-PackageFiles([string] $Folder, [string] $Relative) {
  foreach ($item in Get-ChildItem -LiteralPath $Folder -Force) {
    $childRelative = if ($Relative) { "$Relative/$($item.Name)" } else { $item.Name }
    if ($item.PSIsContainer) {
      if ($excludedDirs.Contains($item.Name)) { continue }
      if ($Relative -eq "output" -and $item.Name -like "migration-*") { continue }
      Get-PackageFiles $item.FullName $childRelative
    } elseif ($item.Name -ne "tsconfig.tsbuildinfo") {
      [pscustomobject]@{ Source = $item.FullName; Entry = "ai-tutor-summary/$childRelative"; Bytes = $item.Length }
    }
  }
}

if ($Action -eq "Pack") {
  $Root = (Resolve-Path -LiteralPath $Root).Path
  $Memory = (Resolve-Path -LiteralPath $Memory).Path
  if (-not (Test-Path -LiteralPath (Join-Path $Root "package.json"))) {
    throw "Root is not the ai-tutor-summary workspace."
  }
  $stamp = Get-Date -Format "yyyyMMdd-HHmmss"
  $bundleDir = Join-Path $Root "output/migration-$stamp"
  New-Item -ItemType Directory -Path $bundleDir -ErrorAction Stop | Out-Null
  $baseName = "ai-tutor-summary-$stamp"
  $Archive = Join-Path $bundleDir "$baseName.alimig"
  $KeyFile = Join-Path $bundleDir "$baseName.key"
  $checksumFile = Join-Path $bundleDir "$baseName.sha256.txt"
  $restoreScript = Join-Path $bundleDir "migration-bundle.ps1"
  $tempZip = Join-Path $bundleDir "$baseName.$([guid]::NewGuid().ToString('N')).tmp.zip"
  $key = [byte[]]::new(32)
  $plain = $null
  try {
    $files = @(Get-PackageFiles $Root "")
    $memoryFiles = @(Get-ChildItem -LiteralPath $Memory -Recurse -Force -File | ForEach-Object {
      $relative = $_.FullName.Substring($Memory.Length).TrimStart([char[]]@('\','/')).Replace('\','/')
      [pscustomobject]@{ Source = $_.FullName; Entry = "project-memory/$relative"; Bytes = $_.Length }
    })
    $files += $memoryFiles
    if ($files.Count -lt 100) { throw "Too few files selected; refusing incomplete package." }
    $zip = [System.IO.Compression.ZipFile]::Open($tempZip, [System.IO.Compression.ZipArchiveMode]::Create)
    try {
      foreach ($file in $files) {
        [System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile(
          $zip, $file.Source, $file.Entry, [System.IO.Compression.CompressionLevel]::Optimal
        ) | Out-Null
      }
      $manifest = [ordered]@{
        created_at = (Get-Date).ToString("o")
        source_workspace = $Root
        source_memory = $Memory
        file_count = $files.Count
        total_source_bytes = ($files | Measure-Object Bytes -Sum).Sum
        excluded_rebuildable_directories = @($excludedDirs)
        entries = @($files | ForEach-Object { [ordered]@{ path = $_.Entry; bytes = $_.Bytes } })
      } | ConvertTo-Json -Depth 6
      $entry = $zip.CreateEntry("MIGRATION_MANIFEST.json")
      $writer = [System.IO.StreamWriter]::new($entry.Open(), [System.Text.Encoding]::UTF8)
      try { $writer.Write($manifest) } finally { $writer.Dispose() }
    } finally {
      $zip.Dispose()
    }

    $plain = [System.IO.File]::ReadAllBytes($tempZip)
    $cipher = [byte[]]::new($plain.Length)
    $nonce = [byte[]]::new(12)
    $tag = [byte[]]::new(16)
    [System.Security.Cryptography.RandomNumberGenerator]::Fill($key)
    [System.Security.Cryptography.RandomNumberGenerator]::Fill($nonce)
    $aes = [System.Security.Cryptography.AesGcm]::new($key, 16)
    try { $aes.Encrypt($nonce, $plain, $cipher, $tag) } finally { $aes.Dispose() }
    $payload = [byte[]]::new($magic.Length + $nonce.Length + $tag.Length + $cipher.Length)
    [array]::Copy($magic, 0, $payload, 0, $magic.Length)
    [array]::Copy($nonce, 0, $payload, $magic.Length, $nonce.Length)
    [array]::Copy($tag, 0, $payload, $magic.Length + $nonce.Length, $tag.Length)
    [array]::Copy($cipher, 0, $payload, $magic.Length + $nonce.Length + $tag.Length, $cipher.Length)
    [System.IO.File]::WriteAllBytes($Archive, $payload)
    [System.IO.File]::WriteAllText($KeyFile, [Convert]::ToBase64String($key), [System.Text.Encoding]::ASCII)
    $hash = (Get-FileHash -LiteralPath $Archive -Algorithm SHA256).Hash.ToLowerInvariant()
    [System.IO.File]::WriteAllText($checksumFile, "$hash  $baseName.alimig", [System.Text.Encoding]::ASCII)
    Copy-Item -LiteralPath $PSCommandPath -Destination $restoreScript
    Write-Output "Archive: $Archive"
    Write-Output "Key file (transfer separately): $KeyFile"
    Write-Output "Checksum: $checksumFile"
    Write-Output "Restore script: $restoreScript"
    Write-Output "Files: $($files.Count)"
  } finally {
    if ($plain) { [array]::Clear($plain, 0, $plain.Length) }
    [array]::Clear($key, 0, $key.Length)
    if (Test-Path -LiteralPath $tempZip) { Remove-Item -LiteralPath $tempZip -Force }
  }
  return
}

if (-not $Archive -or -not $KeyFile -or -not $Destination) {
  throw "Restore requires -Archive, -KeyFile, and -Destination."
}
if (Test-Path -LiteralPath $Destination) {
  if (@(Get-ChildItem -LiteralPath $Destination -Force).Count -gt 0) {
    throw "Destination is not empty; refusing to overwrite existing files."
  }
}
$key = [Convert]::FromBase64String(([System.IO.File]::ReadAllText($KeyFile)).Trim())
if ($key.Length -ne 32) { throw "Invalid key file." }
$payload = [System.IO.File]::ReadAllBytes($Archive)
if ($payload.Length -lt 37) { throw "Invalid archive." }
for ($i = 0; $i -lt $magic.Length; $i++) {
  if ($payload[$i] -ne $magic[$i]) { throw "Invalid archive header." }
}
$nonce = $payload[8..19]
$tag = $payload[20..35]
$cipher = $payload[36..($payload.Length - 1)]
$plain = [byte[]]::new($cipher.Length)
$aes = [System.Security.Cryptography.AesGcm]::new($key, 16)
try {
  $aes.Decrypt($nonce, $cipher, $tag, $plain)
} finally {
  $aes.Dispose()
  [array]::Clear($key, 0, $key.Length)
}
$tempZip = Join-Path ([System.IO.Path]::GetTempPath()) "alimig-$([guid]::NewGuid().ToString('N')).zip"
try {
  [System.IO.File]::WriteAllBytes($tempZip, $plain)
  [System.IO.Compression.ZipFile]::ExtractToDirectory($tempZip, $Destination)
  Write-Output "Restored to: $Destination"
} finally {
  [array]::Clear($plain, 0, $plain.Length)
  if (Test-Path -LiteralPath $tempZip) { Remove-Item -LiteralPath $tempZip -Force }
}
