#Requires -Version 5.1
<#
.SYNOPSIS
    titan007-data-unlock 一键发布脚本（PowerShell 5.1）。

.DESCRIPTION
    一条命令完成发版全流程：改版本号 -> 打包 zip -> 提交 -> 打 tag 推 tag -> 创建 GitHub Release 并上传 zip。

    步骤：
      1. 前置检查（仓库根 / git / gh 登录 / tag 是否已存在 / 工作区是否干净）
      2. 改版本号（manifest.json 的 version 字段 + README.md 三处版本锚点）
      3. 打包（dist\titan007-data-unlock-vX.Y.Z.zip，白名单打包）
      4. 提交（git add -A + git commit）
      5. 打 tag 并推送（tag + push main + push tag）
      6. 创建 GitHub Release 并上传 zip，校验资产
      7. 完成汇总

.PARAMETER Version
    要发布的版本号，必填，位置参数。可写 1.2.2 或 v1.2.2，内部统一为 1.2.2 与 tag v1.2.2。

.PARAMETER NotesFile
    可选。Release 说明（release notes）文件路径。不提供时脚本使用内置中文模板。

.PARAMETER AllowDirty
    允许工作区存在未提交改动（默认要求工作区干净）。

.PARAMETER SkipPush
    只本地改版本号、打包、提交、打 tag，不推远端、不创建 Release。

.PARAMETER DryRun
    预演模式：只打印将要执行的每一步，不改文件、不执行 git 写操作、不创建 tag/Release。

.EXAMPLE
    powershell -ExecutionPolicy Bypass -File .\release.ps1 1.2.2

.EXAMPLE
    powershell -ExecutionPolicy Bypass -File .\release.ps1 v1.2.2 -DryRun
#>

[CmdletBinding()]
param(
    [Parameter(Mandatory = $true, Position = 0, HelpMessage = '要发布的版本号，如 1.2.2 或 v1.2.2')]
    [string]$Version,

    [string]$NotesFile,

    [switch]$AllowDirty,

    [switch]$SkipPush,

    [switch]$DryRun
)

$ErrorActionPreference = 'Stop'

# ===================== 常量与全局设置 =====================
$RepoOwner     = 'ghostljj'
$RepoName      = 'titan007-data-unlock'
$RepoUrl       = "https://github.com/$RepoOwner/$RepoName"
$DefaultBranch = 'main'
$TotalSteps    = 7
$Utf8NoBom     = New-Object System.Text.UTF8Encoding($false)

# 打包白名单（相对仓库根；其余一律不进 zip）
$PackageWhitelist = @('manifest.json', 'popup.html', 'popup.js', 'rules.json', 'README.md', 'src', 'icons')

# ===================== 输出辅助 =====================
function Write-Step {
    param([int]$No, [string]$Text)
    Write-Host ''
    Write-Host ("[{0}/{1}] {2}" -f $No, $TotalSteps, $Text) -ForegroundColor Cyan
}

function Write-Info {
    param([string]$Text)
    Write-Host ('    ' + $Text)
}

function Write-Ok {
    param([string]$Text)
    Write-Host ('    ' + $Text) -ForegroundColor Green
}

function Write-Warn2 {
    param([string]$Text)
    Write-Host ('    ' + $Text) -ForegroundColor Yellow
}

function Write-Dry {
    param([string]$Text)
    Write-Host ('    [DryRun] ' + $Text) -ForegroundColor Yellow
}

function Fail {
    param([string]$Text, [string]$FixHint)
    Write-Host ''
    Write-Host ('  × ' + $Text) -ForegroundColor Red
    if ($FixHint) { Write-Host ('    补救建议：' + $FixHint) -ForegroundColor Yellow }
    exit 1
}

# 静默执行外部命令，返回输出与退出码（不抛异常，供前置检查使用）
function Invoke-Probe {
    param([string]$Exe, [string[]]$Arguments)
    $prevEap = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    try {
        $out = & $Exe @Arguments 2>&1
        $code = $LASTEXITCODE
    }
    finally {
        $ErrorActionPreference = $prevEap
    }
    $lines = @()
    if ($null -ne $out) { $lines = @($out | ForEach-Object { [string]$_ }) }
    return [pscustomobject]@{ Output = $lines; Code = $code }
}

# 执行外部命令：打印命令行与输出，退出码非 0 直接中止并给出补救命令
function Invoke-Native {
    param([string]$Exe, [string[]]$Arguments, [string]$FixHint)
    Write-Info ('$ ' + $Exe + ' ' + ($Arguments -join ' '))
    $r = Invoke-Probe -Exe $Exe -Arguments $Arguments
    foreach ($line in $r.Output) {
        if ($line.Trim().Length -gt 0) { Write-Host ('      ' + $line) -ForegroundColor DarkGray }
    }
    if ($r.Code -ne 0) {
        Write-Host ''
        Write-Host ("  × 命令失败（退出码 {0}）：{1} {2}" -f $r.Code, $Exe, ($Arguments -join ' ')) -ForegroundColor Red
        if ($FixHint) { Write-Host ('    补救建议：' + $FixHint) -ForegroundColor Yellow }
        exit 1
    }
    return $r.Output
}

# ===================== 版本号规范化 =====================
$rawVersion = ($Version -as [string])
if ($null -eq $rawVersion) { $rawVersion = '' }
$rawVersion = $rawVersion.Trim()
$NewVersion = $rawVersion
if ($NewVersion -match '^[vV]') { $NewVersion = $NewVersion.Substring(1) }
if ($NewVersion -notmatch '^\d+\.\d+\.\d+$') {
    Write-Host ''
    Write-Host ('  × 版本号格式错误："{0}"' -f $rawVersion) -ForegroundColor Red
    Write-Host '    正确用法：powershell -ExecutionPolicy Bypass -File .\release.ps1 1.2.2' -ForegroundColor Yellow
    Write-Host '    版本号必须形如 1.2.2（可带 v 前缀：v1.2.2）' -ForegroundColor Yellow
    exit 1
}
$TagName = 'v' + $NewVersion

$repoRoot = (Get-Location).Path

Write-Host '================================================================' -ForegroundColor Cyan
Write-Host ' titan007-data-unlock 一键发布脚本 (PowerShell 5.1)' -ForegroundColor Cyan
Write-Host '================================================================' -ForegroundColor Cyan
Write-Host ('  新版本      : {0}   (tag: {1})' -f $NewVersion, $TagName)
Write-Host ('  仓库根目录  : {0}' -f $repoRoot)
Write-Host ('  仓库地址    : {0}' -f $RepoUrl)
if ($DryRun) {
    Write-Host '  运行模式    : DryRun —— 只预演，不改文件 / 不执行 git 写操作 / 不创建 tag 与 Release' -ForegroundColor Yellow
}
else {
    Write-Host '  运行模式    : 正式发布' -ForegroundColor Yellow
}
if ($SkipPush) { Write-Host '  跳过推送    : 已指定 -SkipPush —— 只本地提交与打包，不 push、不发 Release' -ForegroundColor Yellow }
if ($AllowDirty) { Write-Host '  允许脏工作区: 已指定 -AllowDirty' -ForegroundColor Yellow }

# ===================== 步骤 1：前置检查 =====================
Write-Step 1 '前置检查'

$gitDir       = Join-Path $repoRoot '.git'
$manifestPath = Join-Path $repoRoot 'manifest.json'
$readmePath   = Join-Path $repoRoot 'README.md'

if (-not (Test-Path -LiteralPath $gitDir)) {
    Fail ("当前目录不是 git 仓库根目录（缺少 .git）：{0}" -f $repoRoot) '请先 cd 到仓库根目录再执行，例如：cd D:\ChromeWork\titan007-data-unlock'
}
if (-not (Test-Path -LiteralPath $manifestPath)) {
    Fail ("当前目录不是扩展仓库根目录（缺少 manifest.json）：{0}" -f $repoRoot) '请在 titan007-data-unlock 仓库根目录执行本脚本。'
}
if (-not (Test-Path -LiteralPath $readmePath)) {
    Fail ("缺少 README.md：{0}" -f $readmePath) '请确认仓库文件完整。'
}
Write-Ok ('仓库根校验通过：.git 与 manifest.json 均存在')

# git 可用性
$gitProbe = Invoke-Probe -Exe 'git' -Arguments @('--version')
if ($gitProbe.Code -ne 0) {
    Fail 'git 命令不可用' '安装 Git for Windows 并确保 git.exe 在 PATH 中，然后重开终端。'
}
Write-Ok ('git 可用：' + ($gitProbe.Output -join ' '))

# gh 可用性 + 登录态（DryRun 下只提示，不中止）
$ghCmd = Get-Command gh -ErrorAction SilentlyContinue
if ($null -eq $ghCmd) {
    if ($DryRun) {
        Write-Warn2 'gh 命令未找到（DryRun 下仅提示，不中止）：正式发布会失败'
    }
    else {
        Fail 'gh 命令不可用' '安装 GitHub CLI（https://cli.github.com/）并重新打开终端，使 gh.exe 进入 PATH。'
    }
}
else {
    Write-Ok ('gh 可用：' + $ghCmd.Source)
    $authProbe = Invoke-Probe -Exe 'gh' -Arguments @('auth', 'status')
    foreach ($line in $authProbe.Output) {
        if ($line.Trim().Length -gt 0) { Write-Host ('      ' + $line) -ForegroundColor DarkGray }
    }
    if ($authProbe.Code -ne 0) {
        if ($DryRun) {
            Write-Warn2 'gh 未登录或登录态失效（DryRun 下仅提示，不中止）：正式发布会失败'
        }
        else {
            Fail 'gh 未登录或登录态失效' '先执行：gh auth login（选择 GitHub.com → HTTPS → 浏览器登录）'
        }
    }
    else {
        Write-Ok 'gh 登录态校验通过'
    }
}

# tag 是否已存在
$tagProbe = Invoke-Probe -Exe 'git' -Arguments @('tag', '-l', $TagName)
$tagExists = ($tagProbe.Output | Where-Object { $_.Trim() -eq $TagName }).Count -gt 0
if ($tagExists) {
    Fail ("tag {0} 已存在，同一个版本号不能重复发布" -f $TagName) ('换一个新版本号（如 {0}），或先删除旧 tag：git tag -d {1}' -f ('v' + $NewVersion + '1'), $TagName)
}
Write-Ok ('tag {0} 尚未存在，可发布' -f $TagName)

# 工作区状态
$statusProbe = Invoke-Probe -Exe 'git' -Arguments @('status', '--porcelain')
$dirty = ($statusProbe.Output | Where-Object { $_.Trim().Length -gt 0 })
if ($dirty.Count -gt 0) {
    Write-Warn2 ('工作区存在 {0} 项未提交改动：' -f $dirty.Count)
    foreach ($line in $dirty) { Write-Host ('      ' + $line) -ForegroundColor DarkGray }
    if ($AllowDirty) {
        Write-Warn2 '已指定 -AllowDirty，继续执行（这些改动会被一并提交）'
    }
    elseif ($DryRun) {
        Write-Warn2 'DryRun：真实发布时须先提交干净工作区，或加 -AllowDirty 允许脏工作区'
    }
    else {
        Fail '工作区不干净，拒绝发布' '先 git add -A; git commit -m "..." 提交改动，或加 -AllowDirty 允许脏工作区发布。'
    }
}
else {
    Write-Ok '工作区干净'
}

# 打包所需资源是否齐全
$missing = @()
foreach ($item in $PackageWhitelist) {
    $p = Join-Path $repoRoot $item
    if (-not (Test-Path -LiteralPath $p)) { $missing += $item }
}
if ($missing.Count -gt 0) {
    Fail ('打包白名单中的以下条目不存在：' + ($missing -join ', ')) '请确认仓库文件完整后重试。'
}
Write-Ok ('打包白名单资源齐全：' + ($PackageWhitelist -join ', '))

# ===================== 步骤 2：改版本号 =====================
Write-Step 2 '改版本号（manifest.json 与 README.md）'

# --- manifest.json：JSON 解析后只替换 version 值，其余格式与中文原样保留 ---
$manifestText = [System.IO.File]::ReadAllText($manifestPath, [System.Text.Encoding]::UTF8)
try {
    $manifestObj = $manifestText | ConvertFrom-Json
}
catch {
    Fail ("manifest.json 不是合法 JSON：{0}" -f $_.Exception.Message) '请先修复 manifest.json 的 JSON 语法。'
}
$oldVersion = [string]$manifestObj.version
if ([string]::IsNullOrWhiteSpace($oldVersion)) {
    Fail 'manifest.json 中未找到 version 字段' '请确认 manifest.json 含顶层 version 字段。'
}
if ($oldVersion -eq $NewVersion) {
    Fail ("manifest.json 当前已是 {0}，无需重复改版本号" -f $NewVersion) '请换一个新版本号，或确认是否重复发布。'
}
Write-Info ('manifest.json : ' + $manifestPath)
Write-Info ('  版本号       : ' + $oldVersion + ' -> ' + $NewVersion)

$versionPattern = New-Object System.Text.RegularExpressions.Regex('("version"\s*:\s*")' + [regex]::Escape($oldVersion) + '(")')
$versionMatches = $versionPattern.Matches($manifestText)
if ($versionMatches.Count -ne 1) {
    Fail ("manifest.json 中 version 字段命中 {0} 处（期望恰好 1 处），为避免误改已中止" -f $versionMatches.Count) '请手工检查 manifest.json 是否含多处 version 键。'
}
$vm = $versionMatches[0]
$newManifestText = $manifestText.Substring(0, $vm.Index) + $vm.Groups[1].Value + $NewVersion + $vm.Groups[2].Value + $manifestText.Substring($vm.Index + $vm.Length)

# 结尾换行（沿用文件原有换行风格）
$nl = "`n"
if ($manifestText.Contains("`r`n")) { $nl = "`r`n" }
if (-not ($newManifestText.EndsWith("`n"))) { $newManifestText = $newManifestText + $nl }

# 回写前二次校验：版本号已更新，其余字段与原文件完全一致
$verifyObj = $newManifestText | ConvertFrom-Json
if ([string]$verifyObj.version -ne $NewVersion) {
    Fail '改版本号后校验失败：新 manifest.json 的 version 不等于目标版本' '已中止，未写入文件。'
}
function Get-CanonicalJsonWithoutVersion {
    param($Obj)
    $ordered = [ordered]@{}
    foreach ($prop in $Obj.PSObject.Properties) {
        if ($prop.Name -ne 'version') { $ordered[$prop.Name] = $prop.Value }
    }
    return ($ordered | ConvertTo-Json -Depth 20 -Compress)
}
$beforeCanon = Get-CanonicalJsonWithoutVersion -Obj $manifestObj
$afterCanon = Get-CanonicalJsonWithoutVersion -Obj $verifyObj
if ($beforeCanon -ne $afterCanon) {
    Fail '改版本号后校验失败：除 version 外的字段发生了变化' '已中止，未写入文件。'
}
Write-Ok ('manifest.json 校验通过：仅 version 变更，缩进与中文保持原样，结尾换行已保证')

# --- README.md：精确更新三处版本锚点（禁止全局替换，历史变更记录标题必须原样保留） ---
$readmeText = [System.IO.File]::ReadAllText($readmePath, [System.Text.Encoding]::UTF8)

function Replace-ExactlyOnce {
    param([string]$Text, [string]$Pattern, [string]$Replacement, [string]$Label)
    $rx = New-Object System.Text.RegularExpressions.Regex($Pattern)
    $ms = $rx.Matches($Text)
    if ($ms.Count -ne 1) {
        Fail ("README.md 锚点未按预期命中：[{0}] 期望 1 处，实际 {1} 处" -f $Label, $ms.Count) ('请先手工把 README 中该处版本号统一为 ' + $oldVersion + ' 后重试。')
    }
    $hit = $ms[0].Value
    $updated = $rx.Replace($Text, $Replacement, 1)
    $script:readmeAnchorReport += ('    ' + $Label + '：' + $hit.Trim() + '  ->  已更新')
    return $updated
}

$script:readmeAnchorReport = @()
$newReadmeText = $readmeText

# 锚点 1：一级标题行末尾的 v<旧版本>
$newReadmeText = Replace-ExactlyOnce -Text $newReadmeText `
    -Pattern ('(?m)^(#[ \t]+[^\r\n]*?)[ \t]*v' + [regex]::Escape($oldVersion) + '[ \t]*$') `
    -Replacement ('${1} v' + $NewVersion) `
    -Label '一级标题版本号'

# 锚点 2：当前版本 Release 下载页链接
$newReadmeText = Replace-ExactlyOnce -Text $newReadmeText `
    -Pattern ([regex]::Escape('releases/tag/v' + $oldVersion)) `
    -Replacement ('releases/tag/' + $TagName) `
    -Label 'Releases 下载页链接'

# 锚点 3：当前版本 zip 文件名
$newReadmeText = Replace-ExactlyOnce -Text $newReadmeText `
    -Pattern ([regex]::Escape('titan007-data-unlock-v' + $oldVersion + '.zip')) `
    -Replacement ('titan007-data-unlock-' + $TagName + '.zip') `
    -Label 'Releases 产物 zip 文件名'

# 锚点 4：「当前版本 **v<旧版本>**」标记（仅当前版本，历史变更记录标题不受影响）
$newReadmeText = Replace-ExactlyOnce -Text $newReadmeText `
    -Pattern ([regex]::Escape('当前版本 **v' + $oldVersion + '**')) `
    -Replacement ('当前版本 **v' + $NewVersion + '**') `
    -Label '当前版本标记'

# 历史变更记录标题（### v<旧版本>）必须保持原样
$histPattern = '(?m)^[ \t]*#{2,4}[ \t]+v' + [regex]::Escape($oldVersion) + '[ \t]*$'
$histBefore = ([regex]::Matches($readmeText, $histPattern)).Count
$histAfter = ([regex]::Matches($newReadmeText, $histPattern)).Count
if ($histBefore -ne $histAfter) {
    Fail '安全检查失败：出现版本号的历史变更记录标题被误改' '已中止，未写入文件。'
}
Write-Ok ('历史变更记录标题保持不变：{0} 处' -f $histAfter)

Write-Info ('README.md     : ' + $readmePath)
foreach ($line in $script:readmeAnchorReport) { Write-Host $line }

if ($DryRun) {
    Write-Dry ('将写入 manifest.json：version ' + $oldVersion + ' -> ' + $NewVersion + '（实际未写入）')
    Write-Dry '将写入 README.md 上述版本锚点（实际未写入）'
}
else {
    [System.IO.File]::WriteAllText($manifestPath, $newManifestText, $Utf8NoBom)
    [System.IO.File]::WriteAllText($readmePath, $newReadmeText, $Utf8NoBom)
    Write-Ok '已写入 manifest.json 与 README.md（UTF-8 无 BOM）'
}

# ===================== 步骤 3：打包 =====================
Write-Step 3 '打包 zip'

$distDir  = Join-Path $repoRoot 'dist'
$stageDir = Join-Path $distDir 'stage'
$zipName  = 'titan007-data-unlock-' + $TagName + '.zip'
$zipPath  = Join-Path $distDir $zipName

Write-Info ('输出目录     : ' + $distDir)
Write-Info ('暂存目录     : ' + $stageDir + '（打包完成后删除，避免被 git 跟踪）')
Write-Info ('zip 绝对路径 : ' + $zipPath)
Write-Info ('白名单       : ' + ($PackageWhitelist -join ', '))
Write-Info '排除         : .git、_metadata、dist、release.ps1、*.zip'

if ($DryRun) {
    Write-Dry '将重建 dist\stage 并按白名单复制上述条目'
    Write-Dry ('将生成 zip：' + $zipPath)
    Write-Dry '将校验 zip 条目清单与 manifest.json 位于 zip 根'
}
else {
    if (Test-Path -LiteralPath $stageDir) { Remove-Item -LiteralPath $stageDir -Recurse -Force }
    New-Item -ItemType Directory -Path $stageDir -Force | Out-Null

    foreach ($item in $PackageWhitelist) {
        $src = Join-Path $repoRoot $item
        $dst = Join-Path $stageDir $item
        if ((Get-Item -LiteralPath $src).PSIsContainer) {
            Copy-Item -LiteralPath $src -Destination $dst -Recurse -Force
        }
        else {
            Copy-Item -LiteralPath $src -Destination $dst -Force
        }
    }
    Write-Ok '白名单条目已复制到暂存目录'

    if (Test-Path -LiteralPath $zipPath) { Remove-Item -LiteralPath $zipPath -Force }
    Add-Type -AssemblyName System.IO.Compression -ErrorAction SilentlyContinue
    Add-Type -AssemblyName System.IO.Compression.FileSystem -ErrorAction SilentlyContinue
    # 手工逐个写入条目：zip 内部路径统一用正斜杠。
    # （Compress-Archive 与 .NET Framework 的 CreateFromDirectory 都会写入反斜杠，
    #   导致 macOS/Linux 解压后得到 "src\inject.js" 这类畸形文件名）
    $archive = [System.IO.Compression.ZipFile]::Open($zipPath, [System.IO.Compression.ZipArchiveMode]::Create)
    try {
        $stageFiles = @(Get-ChildItem -LiteralPath $stageDir -Recurse -File | Sort-Object FullName)
        foreach ($f in $stageFiles) {
            $relative = $f.FullName.Substring($stageDir.Length).TrimStart('\', '/')
            $entryName = $relative -replace '\\', '/'
            [void][System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile(
                $archive, $f.FullName, $entryName, [System.IO.Compression.CompressionLevel]::Optimal)
        }
    }
    finally {
        $archive.Dispose()
    }
    if (-not (Test-Path -LiteralPath $zipPath)) {
        Fail ('zip 生成失败：' + $zipPath) '请检查 dist 目录可写，且 stage 目录内容非空。'
    }

    # 打包完成后清理暂存目录，避免被后续 git add -A 纳入版本库
    Remove-Item -LiteralPath $stageDir -Recurse -Force

    Add-Type -AssemblyName System.IO.Compression.FileSystem -ErrorAction SilentlyContinue
    $archive = [System.IO.Compression.ZipFile]::OpenRead($zipPath)
    try {
        $entries = @($archive.Entries | Sort-Object FullName | ForEach-Object {
            [pscustomobject]@{ Name = $_.FullName; Size = $_.Length }
        })
    }
    finally {
        $archive.Dispose()
    }

    $zipSize = (Get-Item -LiteralPath $zipPath).Length
    Write-Ok ('zip 生成成功，大小 {0:N2} KB（{1} 字节）' -f ($zipSize / 1KB), $zipSize)
    Write-Info ('zip 条目清单（共 {0} 项）：' -f $entries.Count)
    foreach ($e in $entries) {
        Write-Host ('      {0,-36} {1,10:N0} B' -f $e.Name, $e.Size) -ForegroundColor DarkGray
    }

    $rootManifest = @($entries | Where-Object { $_.Name -match '^manifest\.json$' })
    if ($rootManifest.Count -ne 1) {
        Fail 'zip 校验失败：manifest.json 不在 zip 根目录' ('请检查打包路径，zip：' + $zipPath)
    }
    if ($entries.Count -lt 10) {
        Fail ("zip 校验失败：条目数 {0} < 10，疑似漏打包" -f $entries.Count) '请检查白名单条目是否被完整复制。'
    }
    $badEntries = @($entries | Where-Object { $_.Name -match '^(_metadata/|dist/|\.git/|release\.ps1$)' })
    if ($badEntries.Count -gt 0) {
        Fail ('zip 校验失败：包含不应打包的条目：' + (($badEntries | ForEach-Object { $_.Name }) -join ', ')) '请检查白名单与暂存目录内容。'
    }
    Write-Ok ('zip 校验通过：manifest.json 位于 zip 根，条目数 {0} >= 10，无 _metadata/dist/脚本自身' -f $entries.Count)
}

# ===================== 步骤 4：提交 =====================
Write-Step 4 '提交改动'

if ($DryRun) {
    Write-Dry '将执行：git add -A'
    Write-Dry ('将执行：git commit -m "release: {0}"' -f $TagName)
}
else {
    Invoke-Native -Exe 'git' -Arguments @('add', '-A') `
        -FixHint '若提示 index.lock 被占用，关闭其他 git 客户端后删除 .git\index.lock 重试。'

    $staged = Invoke-Probe -Exe 'git' -Arguments @('diff', '--cached', '--quiet')
    if ($staged.Code -eq 0) {
        Write-Warn2 '暂存区无改动，跳过提交（可能只改了被忽略的文件）'
    }
    else {
        Invoke-Native -Exe 'git' -Arguments @('commit', '-m', ('release: ' + $TagName)) `
            -FixHint '若提示需要配置用户信息，先执行：git config user.name "xxx"; git config user.email "xxx@example.com"'
        Write-Ok ('已提交：release: ' + $TagName)
    }
}

# ===================== 步骤 5：打 tag 并推送 =====================
Write-Step 5 '打 tag 并推送'

if ($DryRun) {
    Write-Dry ('将执行：git tag -a {0} -m "{0}"' -f $TagName)
    if ($SkipPush) {
        Write-Dry '已指定 -SkipPush：将跳过 git push origin main 与 git push origin <tag>'
    }
    else {
        Write-Dry ('将执行：git push origin {0}' -f $DefaultBranch)
        Write-Dry ('将执行：git push origin {0}' -f $TagName)
    }
}
else {
    Invoke-Native -Exe 'git' -Arguments @('tag', '-a', $TagName, '-m', $TagName) `
        -FixHint ('若 tag 已存在，先删除：git tag -d ' + $TagName)
    Write-Ok ('已打本地 tag：' + $TagName)

    if ($SkipPush) {
        Write-Warn2 '已指定 -SkipPush：跳过推送与 Release 创建'
    }
    else {
        Invoke-Native -Exe 'git' -Arguments @('push', 'origin', $DefaultBranch) `
            -FixHint ('若远端有新提交，先 git pull --rebase origin ' + $DefaultBranch + ' 后再执行本脚本。')
        Write-Ok ('已推送分支：' + $DefaultBranch)

        Invoke-Native -Exe 'git' -Arguments @('push', 'origin', $TagName) `
            -FixHint ('若 tag 推送失败，可单独重试：git push origin ' + $TagName)
        Write-Ok ('已推送 tag：' + $TagName)
    }
}

# ===================== 步骤 6：创建 GitHub Release =====================
Write-Step 6 '创建 GitHub Release 并上传 zip'

$downloadUrl = $RepoUrl + '/releases/download/' + $TagName + '/' + $zipName
$releaseUrl  = $RepoUrl + '/releases/tag/' + $TagName

if ($SkipPush) {
    Write-Warn2 '已指定 -SkipPush：跳过 Release 创建'
}
elseif ($DryRun) {
    if ($NotesFile) {
        Write-Dry ('将使用指定 release notes 文件：' + $NotesFile)
    }
    else {
        Write-Dry '未指定 -NotesFile：将生成内置中文模板临时文件，用完即删'
    }
    Write-Dry ('将执行：gh release create {0} "{1}" --title "{0}" --notes-file <notes>' -f $TagName, $zipPath)
    Write-Dry ('将执行：gh release view {0} --json url,assets（校验资产 state=uploaded 且 size 与本地一致）' -f $TagName)
    Write-Dry ('Release 页面：' + $releaseUrl)
    Write-Dry ('zip 直链  ：' + $downloadUrl)
}
else {
    $tempNotesCreated = $false
    $notesPath = $NotesFile
    if ([string]::IsNullOrWhiteSpace($notesPath)) {
        $notesPath = [System.IO.Path]::GetTempFileName()
        $notesTemplate = @'
## 安装方法（未上架 Chrome 应用商店，只能侧载）

1. 下载本页下方附件 `titan007-data-unlock-{VERSION}.zip`（不要用 GitHub 自动生成的 `Source code` 包）。
2. 把 zip 解压到一个**固定目录**，例如 `D:\ChromeWork\titan007-data-unlock-{VERSION}`。这个目录就是扩展的安装位置，之后不要删除、不要随便改名或搬走。
3. 打开 Chrome，地址栏输入 `chrome://extensions/` 回车，打开右上角「开发者模式」。
4. 点击「加载已解压的扩展程序」，选择**含 `manifest.json` 的那一层目录**（即第 2 步解压出来的目录本身，不要选它的上一层）。
5. 加载成功后把扩展固定到工具栏；打开 titan007 任意页面，点扩展图标即可看到解锁/锁定开关。

## 本版内容

- 待补充：本版变更说明（发布前请用 -NotesFile 指定正式说明，或创建后到 GitHub 页面编辑）。
'@
        $notesText = $notesTemplate.Replace('{VERSION}', $NewVersion)
        [System.IO.File]::WriteAllText($notesPath, $notesText, $Utf8NoBom)
        $tempNotesCreated = $true
        Write-Info ('release notes 使用内置模板：' + $notesPath)
    }
    else {
        if (-not (Test-Path -LiteralPath $notesPath)) {
            Fail ('-NotesFile 指定的文件不存在：' + $notesPath) '请修正路径后重试。'
        }
        Write-Info ('release notes 使用指定文件：' + $notesPath)
    }

    try {
        Invoke-Native -Exe 'gh' -Arguments @('release', 'create', $TagName, $zipPath, '--title', $TagName, '--notes-file', $notesPath) `
            -FixHint ('若提示 tag 不存在或未推送，先执行：git push origin ' + $TagName + '；若 Release 已存在，先 gh release delete ' + $TagName)
        Write-Ok ('Release 已创建：' + $TagName)

        # 校验资产：state=uploaded 且 size 与本地一致
        $viewProbe = Invoke-Probe -Exe 'gh' -Arguments @('release', 'view', $TagName, '--json', 'url,assets')
        if ($viewProbe.Code -ne 0) {
            Write-Warn2 '警告：gh release view 校验失败，请到 Release 页面人工确认资产是否上传完成'
        }
        else {
            $viewJson = ($viewProbe.Output -join "`n")
            try {
                $releaseInfo = $viewJson | ConvertFrom-Json
            }
            catch {
                Fail ('无法解析 gh release view 返回的 JSON：' + $_.Exception.Message) '请到 Release 页面人工确认资产上传状态。'
            }
            $localSize = (Get-Item -LiteralPath $zipPath).Length
            $asset = @($releaseInfo.assets | Where-Object { $_.name -eq $zipName })
            if ($asset.Count -ne 1) {
                Fail ('Release 校验失败：未找到资产 ' + $zipName) ('请到 ' + $releaseUrl + ' 手工补传 zip。')
            }
            Write-Info ('资产名称     : ' + $asset[0].name)
            Write-Info ('资产状态     : ' + $asset[0].state)
            Write-Info ('资产大小     : ' + $asset[0].size + ' 字节（本地 ' + $localSize + ' 字节）')
            if ([string]$asset[0].state -ne 'uploaded') {
                Fail ('Release 校验失败：资产状态为 ' + $asset[0].state + '（期望 uploaded）') ('请稍候重试 gh release view ' + $TagName + '，或到页面手工重传。')
            }
            if ([int64]$asset[0].size -ne [int64]$localSize) {
                Fail ('Release 校验失败：资产大小与本地 zip 不一致（远端 ' + $asset[0].size + ' 字节 / 本地 ' + $localSize + ' 字节）') '请删除该资产后重新上传本地 zip。'
            }
            Write-Ok 'Release 资产校验通过：state=uploaded，大小与本地 zip 一致'
            Write-Info ('Release 页面 : ' + $releaseInfo.url)
        }
    }
    finally {
        if ($tempNotesCreated -and (Test-Path -LiteralPath $notesPath)) {
            Remove-Item -LiteralPath $notesPath -Force -ErrorAction SilentlyContinue
            Write-Info '已删除临时 release notes 文件'
        }
    }
}

# ===================== 步骤 7：完成汇总 =====================
Write-Step 7 '完成汇总'

if ($DryRun) {
    Write-Host ''
    Write-Host '  DryRun 预演结束。' -ForegroundColor Yellow
    Write-Host '  未修改任何文件（manifest.json / README.md 均保持原样），未执行任何 git 写操作，未创建 tag 或 Release。' -ForegroundColor Yellow
    Write-Host ('  真实发布请执行：powershell -ExecutionPolicy Bypass -File .\release.ps1 ' + $NewVersion) -ForegroundColor Yellow
}
else {
    Write-Info ('新版本       : ' + $NewVersion + '  (tag ' + $TagName + ')')
    Write-Info ('本地 zip     : ' + $zipPath)
    if ($SkipPush) {
        Write-Warn2 '已按 -SkipPush 跳过推送与 Release；确认无误后可手动执行：'
        Write-Warn2 ('  git push origin ' + $DefaultBranch + '; git push origin ' + $TagName)
        Write-Warn2 ('  gh release create ' + $TagName + ' "' + $zipPath + '" --title "' + $TagName + '"')
    }
    else {
        Write-Info ('Release 页面 : ' + $releaseUrl)
        Write-Info ('zip 直链     : ' + $downloadUrl)
        Write-Ok '发布完成'
    }
}
