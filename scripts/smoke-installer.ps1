# 설치 창을 실제로 열어 `설치`를 누르고, 앱과 정보 제공 선택이 남는지 확인한다.
# 정말로 설치하므로 -Install을 붙였을 때만(CI) 끝까지 진행하고, 아니면 화면이 열리는지만 본다.
param([switch]$Install)
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
$version = (Get-Content package.json -Raw -Encoding UTF8 | ConvertFrom-Json).version
$ui = [Windows.Automation.AutomationElement]

function Wait-Until([string]$What, [int]$Seconds, [scriptblock]$Check) {
    $end = (Get-Date).AddSeconds($Seconds)
    while ((Get-Date) -lt $end) {
        $value = & $Check
        if ($value) { return $value }
        Start-Sleep -Milliseconds 300
    }
    throw "시간 안에 끝나지 않았습니다: $What"
}

# 언어에 따라 이름이 달라 한국어와 영어를 모두 찾는다.
function Find-Control($Window, [string[]]$Names) {
    $all = $Window.FindAll('Descendants', [Windows.Automation.Condition]::TrueCondition)
    foreach ($item in $all) { if ($Names -contains $item.Current.Name) { return $item } }
}

$setup = Start-Process "target\release\installer\MosinTools_${version}_x64-setup.exe" -PassThru
try {
    $byProcess = New-Object Windows.Automation.PropertyCondition $ui::ProcessIdProperty, $setup.Id
    $window = Wait-Until '설치 창 열기' 30 { $ui::RootElement.FindFirst('Children', $byProcess) }
    $button = Wait-Until '설치 단추' 30 {
        $found = Find-Control $window '설치', 'Install'
        if ($found -and $found.Current.IsEnabled) { $found }
    }
    $switch = $window.FindAll('Descendants', [Windows.Automation.Condition]::TrueCondition) |
        Where-Object { $_.Current.Name -match '오류와 사용 기록|error and usage' } | Select-Object -First 1
    if (-not $switch) { throw '정보 제공 스위치가 없습니다.' }
    '설치 창이 열렸고 설치 단추와 정보 제공 스위치가 있습니다.'
    if ($Install) {
        $button.GetCurrentPattern([Windows.Automation.InvokePattern]::Pattern).Invoke()
        $failed = '설치하지 못했습니다', "Couldn’t install"
        $end = Wait-Until '설치' 180 { Find-Control $window (@('MosinTools 열기', 'Open MosinTools') + $failed) }
        if ($failed -contains $end.Current.Name) { throw '설치하지 못했습니다.' }
        foreach ($file in 'MosinTools.exe', 'MosinTools-setup.exe') {
            if (-not (Test-Path "$env:ProgramFiles\MosinTools\$file")) { throw "설치한 파일이 없습니다: $file" }
        }
        $consent = Get-Content "$env:ProgramData\MosinTools\consent.json" -Raw | ConvertFrom-Json
        if ($consent.share -ne $true -or $consent.install -notmatch '^[0-9a-f]{32}$') { throw '정보 제공 선택이 저장되지 않았습니다.' }
        '설치를 마쳤고 앱과 정보 제공 선택이 남았습니다.'
    }
} finally {
    if (-not $setup.HasExited) { $setup.Kill() }
}
