# 变奏 · 桌面启动逻辑（由 tools/launch.vbs 以隐藏窗口调用）
# 1) 服务没跑就静默拉起  2) 已经有「变奏」窗口就还原并切到前台  3) 否则打开一个窗口
param(
  [string]$Root = 'E:\变奏工具',
  [switch]$ServiceOnly
)

$ErrorActionPreference = 'Continue'
$log = Join-Path $Root 'tools\launch.log'

function Write-Log([string]$msg) {
  try {
    $line = (Get-Date).ToString('yyyy-MM-dd HH:mm:ss') + '  ' + $msg
    Add-Content -LiteralPath $log -Value $line -Encoding utf8
  } catch { }
}

function Find-Node {
  $cands = @(
    'C:\Program Files\nodejs\node.exe',
    (Join-Path $env:LOCALAPPDATA 'Programs\nodejs\node.exe'),
    (Join-Path $Root 'node.exe')
  )
  # 沙箱/工作台自带运行时
  $rt = Join-Path $env:LOCALAPPDATA 'DoubaoWork\User Data\sandbox_runtime\bases'
  if (Test-Path -LiteralPath $rt) {
    Get-ChildItem -LiteralPath $rt -Directory -ErrorAction SilentlyContinue |
      ForEach-Object { $cands += (Join-Path $_.FullName 'node\node.exe') }
  }
  $onPath = Get-Command node -ErrorAction SilentlyContinue
  if ($onPath) { $cands = @($onPath.Source) + $cands }
  foreach ($c in $cands) { if ($c -and (Test-Path -LiteralPath $c)) { return $c } }
  return $null
}

Add-Type -Namespace BZ -Name Win -MemberDefinition @'
[DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc f, IntPtr l);
[DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
[DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
[DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetWindowTextW(IntPtr h, System.Text.StringBuilder s, int n);
[DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint p);
[DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int c);
[DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
public delegate bool EnumProc(IntPtr h, IntPtr l);
'@

Write-Log '--- 双击启动 ---'

# 1. 服务
$alive = $false
try {
  $r = Invoke-WebRequest 'http://localhost:5173/api/info' -UseBasicParsing -TimeoutSec 1
  if ($r.StatusCode -eq 200) { $alive = $true }
} catch { $alive = $false }

if (-not $alive) {
  $node = Find-Node
  if (-not $node) {
    Write-Log '找不到 Node，弹提示'
    Add-Type -AssemblyName System.Windows.Forms
    [System.Windows.Forms.MessageBox]::Show('找不到 Node。请先装 Node 18 以上，或把 node.exe 放到项目根目录。', '变奏') | Out-Null
    exit 1
  }
  Write-Log ('服务没在跑，拉起：' + $node)
  Start-Process -FilePath $node -ArgumentList (Join-Path $Root 'tools\ensure-server.mjs') `
    -WorkingDirectory $Root -WindowStyle Hidden | Out-Null
  # 等它起来，最多 12 秒
  for ($i = 0; $i -lt 24; $i++) {
    Start-Sleep -Milliseconds 500
    try {
      $r = Invoke-WebRequest 'http://localhost:5173/api/info' -UseBasicParsing -TimeoutSec 1
      if ($r.StatusCode -eq 200) { Write-Log '服务已就绪'; break }
    } catch { }
  }
} else {
  Write-Log '服务已在跑'
}

# 开机自启只做这一步：把服务拉起来就退出，不开窗口
if ($ServiceOnly) { Write-Log '仅服务模式，退出'; exit 0 }

# 2. 找已有的「变奏」窗口（Edge/Chrome，标题含变奏）
$script:found = [IntPtr]::Zero
$script:foundTitle = ''
$cb = [BZ.Win+EnumProc] {
  param($h, $l)
  try {
    if ([BZ.Win]::IsWindowVisible($h) -or [BZ.Win]::IsIconic($h)) {
      $sb = New-Object System.Text.StringBuilder 512
      [void][BZ.Win]::GetWindowTextW($h, $sb, 512)
      $t = $sb.ToString()
      if ($t -and $t.Contains('变奏')) {
        $p = 0
        [void][BZ.Win]::GetWindowThreadProcessId($h, [ref]$p)
        try {
          $pr = Get-Process -Id $p -ErrorAction Stop
          if ($pr.ProcessName -in @('msedge', 'chrome')) {
            $script:found = $h
            $script:foundTitle = $t
            return $false
          }
        } catch { }
      }
    }
  } catch { }
  return $true
}
[void][BZ.Win]::EnumWindows($cb, [IntPtr]::Zero)

if ($script:found -ne [IntPtr]::Zero) {
  Write-Log ('已有窗口，切过去：' + $script:foundTitle)
  if ([BZ.Win]::IsIconic($script:found)) { [void][BZ.Win]::ShowWindow($script:found, 9) }  # SW_RESTORE
  [void][BZ.Win]::ShowWindow($script:found, 5)                                              # SW_SHOW
  [void][BZ.Win]::SetForegroundWindow($script:found)
  exit 0
}

# 3. 打开新窗口
$edge = @(
  'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe',
  'C:\Program Files\Microsoft\Edge\Application\msedge.exe',
  'C:\Program Files\Google\Chrome\Application\chrome.exe',
  'C:\Program Files (x86)\Google\Chrome\Application\chrome.exe'
) | Where-Object { Test-Path -LiteralPath $_ } | Select-Object -First 1

if (-not $edge) {
  Write-Log '没找到 Edge/Chrome，交给默认浏览器'
  Start-Process 'http://localhost:5173/'
  exit 0
}

$edgeRunning = [bool](Get-Process -Name msedge, chrome -ErrorAction SilentlyContinue)
if ($edge -like '*chrome.exe') { $edgeRunning = [bool](Get-Process -Name chrome -ErrorAction SilentlyContinue) }

if ($edgeRunning) {
  Write-Log ('浏览器已在运行 → --new-window：' + $edge)
  Start-Process -FilePath $edge -ArgumentList '--new-window', 'http://localhost:5173/'
} else {
  Write-Log ('浏览器没开 → --app 无地址栏：' + $edge)
  Start-Process -FilePath $edge -ArgumentList '--app=http://localhost:5173/'
}
Write-Log '启动命令已发出'
exit 0
