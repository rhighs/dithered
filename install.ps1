& {
    $ErrorActionPreference = 'Stop'
    $ProgressPreference = 'SilentlyContinue'

    $repoUrl = 'https://github.com/rhighs/dithered.git'
    if ($env:DITHERED_REPO_URL) { $repoUrl = $env:DITHERED_REPO_URL }

    $ref = 'main'
    if ($env:DITHERED_REF) { $ref = $env:DITHERED_REF }

    if ($env:DITHERED_INSTALL_DIR) {
        $installDir = $env:DITHERED_INSTALL_DIR
    } else {
        if (-not $env:LOCALAPPDATA) {
            throw 'LOCALAPPDATA is not set; set DITHERED_INSTALL_DIR.'
        }
        $installDir = Join-Path $env:LOCALAPPDATA 'Programs\dithered'
    }

    if ($env:DITHERED_HOME) {
        $appHome = $env:DITHERED_HOME
    } else {
        if (-not $env:LOCALAPPDATA) {
            throw 'LOCALAPPDATA is not set; set DITHERED_HOME.'
        }
        $appHome = Join-Path $env:LOCALAPPDATA 'dithered\app'
    }

    foreach ($tool in @('git', 'node', 'pnpm')) {
        if (-not (Get-Command $tool -ErrorAction SilentlyContinue)) {
            throw "$tool is required; install it and retry."
        }
    }

    & node -e 'const [maj, min] = process.versions.node.split(".").map(Number); process.exit(maj > 22 || (maj === 22 && min >= 12) ? 0 : 1)'
    if ($LASTEXITCODE -ne 0) {
        $found = & node -v
        throw "Node.js 22.12 or later is required (found $found)."
    }

    $parentDir = Split-Path -Parent $appHome
    if ($parentDir) {
        New-Item -ItemType Directory -Force -Path $parentDir | Out-Null
    }
    New-Item -ItemType Directory -Force -Path $installDir | Out-Null

    $stageHome = $null
    $stageCmd = $null
    try {
        if (Test-Path -LiteralPath (Join-Path $appHome '.git')) {
            & git -C $appHome fetch --depth 1 $repoUrl $ref
            if ($LASTEXITCODE -ne 0) { throw "git fetch failed with exit code $LASTEXITCODE." }
            & git -C $appHome -c advice.detachedHead=false checkout --force FETCH_HEAD
            if ($LASTEXITCODE -ne 0) { throw "git checkout failed with exit code $LASTEXITCODE." }
            Push-Location -LiteralPath $appHome
            try {
                & pnpm install --frozen-lockfile
                if ($LASTEXITCODE -ne 0) { throw "pnpm install failed with exit code $LASTEXITCODE." }
                & pnpm run build
                if ($LASTEXITCODE -ne 0) { throw "pnpm run build failed with exit code $LASTEXITCODE." }
            } finally {
                Pop-Location
            }
        } else {
            if (Test-Path -LiteralPath $appHome) {
                throw "$appHome already exists and is not a git checkout; remove it or set DITHERED_HOME."
            }
            $stageHome = Join-Path $parentDir ('.dithered-install-' + [guid]::NewGuid())
            & git clone --depth 1 --branch $ref $repoUrl $stageHome
            if ($LASTEXITCODE -ne 0) { throw "git clone failed with exit code $LASTEXITCODE." }
            Push-Location -LiteralPath $stageHome
            try {
                & pnpm install --frozen-lockfile
                if ($LASTEXITCODE -ne 0) { throw "pnpm install failed with exit code $LASTEXITCODE." }
                & pnpm run build
                if ($LASTEXITCODE -ne 0) { throw "pnpm run build failed with exit code $LASTEXITCODE." }
            } finally {
                Pop-Location
            }
            Move-Item -LiteralPath $stageHome -Destination $appHome
            $stageHome = $null
        }

        $cliPath = Join-Path $appHome 'dist-node\cli\index.js'
        $shimPath = Join-Path $installDir 'dithered.cmd'
        $stageCmd = Join-Path $installDir ".dithered.tmp.$PID.cmd"
        $shimContent = "@echo off`r`nnode `"$cliPath`" %*`r`n"
        [System.IO.File]::WriteAllText($stageCmd, $shimContent, [System.Text.Encoding]::ASCII)
        Move-Item -LiteralPath $stageCmd -Destination $shimPath -Force
        $stageCmd = $null
        Write-Host "Installed $shimPath"

        $normalized = [Environment]::ExpandEnvironmentVariables($installDir).TrimEnd('\')
        if ($env:DITHERED_NO_MODIFY_PATH -ne '1' -and $env:DITHERED_NO_MODIFY_PATH -ne 'true') {
            $notify = $false
            $envKey = [Microsoft.Win32.Registry]::CurrentUser.OpenSubKey('Environment', $true)
            if (-not $envKey) {
                $envKey = [Microsoft.Win32.Registry]::CurrentUser.CreateSubKey('Environment')
            }
            try {
                $rawPath = [string]$envKey.GetValue('Path', '', [Microsoft.Win32.RegistryValueOptions]::DoNotExpandEnvironmentNames)
                $present = @($rawPath -split ';' | Where-Object {
                    $_ -and ([Environment]::ExpandEnvironmentVariables($_).TrimEnd('\') -ieq $normalized)
                }).Count -gt 0
                if (-not $present) {
                    $updated = $installDir
                    if ($rawPath) { $updated = $rawPath.TrimEnd(';') + ';' + $installDir }
                    $envKey.SetValue('Path', $updated, [Microsoft.Win32.RegistryValueKind]::ExpandString)
                    Write-Host "Added $installDir to your user PATH"
                    $notify = $true
                }
            } finally {
                $envKey.Close()
            }
            if ($notify) {
                if (-not ('Dithered.NativeEnv' -as [type])) {
                    Add-Type -Namespace Dithered -Name NativeEnv -MemberDefinition '[DllImport("user32.dll", SetLastError = true, CharSet = CharSet.Unicode)] public static extern IntPtr SendMessageTimeout(IntPtr hWnd, uint Msg, UIntPtr wParam, string lParam, uint fuFlags, uint uTimeout, out UIntPtr lpdwResult);'
                }
                $broadcastResult = [UIntPtr]::Zero
                [void][Dithered.NativeEnv]::SendMessageTimeout([IntPtr]0xffff, 0x1A, [UIntPtr]::Zero, 'Environment', 2, 5000, [ref]$broadcastResult)
            }
        }
        if (@($env:Path -split ';' | Where-Object { $_ -and ([Environment]::ExpandEnvironmentVariables($_).TrimEnd('\') -ieq $normalized) }).Count -eq 0) {
            $env:Path = "$installDir;$env:Path"
        }

        Write-Host 'Run: dithered serve'
    } finally {
        if ($stageHome -and (Test-Path -LiteralPath $stageHome)) {
            Remove-Item -LiteralPath $stageHome -Recurse -Force -ErrorAction SilentlyContinue
        }
        if ($stageCmd -and (Test-Path -LiteralPath $stageCmd)) {
            Remove-Item -LiteralPath $stageCmd -Force -ErrorAction SilentlyContinue
        }
    }
}
