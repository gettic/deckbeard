# Clicks through the installer like a person, and updates the newest released version.
# Only for GitHub's throwaway machine. Run from the folder desktop.
$ErrorActionPreference = 'Stop'
if (-not $env:GITHUB_ACTIONS) { throw 'Only run this on GitHub' }
$setup = (Get-ChildItem new\*-setup.exe).FullName
$version = (Get-Content src-tauri\tauri.conf.json -Raw | ConvertFrom-Json).version
$shots = 'test\pictures'; New-Item -ItemType Directory -Force $shots | Out-Null
Add-Type -AssemblyName System.Drawing
Add-Type @'
using System; using System.Runtime.InteropServices;
public class Win {
  [StructLayout(LayoutKind.Sequential)] public struct R { public int L,T,Ri,B; }
  [DllImport("dwmapi.dll")] public static extern int DwmGetWindowAttribute(IntPtr h,int a,out R r,int s);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr h, uint m, IntPtr w, IntPtr l);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern IntPtr FindWindowEx(IntPtr p, IntPtr a, string c, string t);
  [DllImport("user32.dll")] public static extern bool IsWindowEnabled(IntPtr h);
}
'@
function Find($part = 'Deckbeard') { Get-Process | Where-Object { $_.MainWindowHandle -ne 0 -and $_.MainWindowTitle -like "*$part*" } | Select-Object -First 1 }
function Wait-For([scriptblock]$what, $name, $seconds = 40) { for ($i = 0; $i -lt $seconds * 2; $i++) { $x = & $what; if ($x) { return $x }; Start-Sleep -Milliseconds 500 }; throw "Gave up: $name" }
function Shot($name) {
  $h = (Wait-For { Find } 'a window').MainWindowHandle; [Win]::SetForegroundWindow($h) | Out-Null; Start-Sleep -Milliseconds 700
  $r = New-Object Win+R; [Win]::DwmGetWindowAttribute($h, 9, [ref]$r, 16) | Out-Null
  $b = New-Object System.Drawing.Bitmap ($r.Ri - $r.L), ($r.B - $r.T)
  [System.Drawing.Graphics]::FromImage($b).CopyFromScreen($r.L, $r.T, 0, 0, $b.Size); $b.Save("$PWD\$shots\$name.png")
}
function Radio($text) {
  foreach ($h in (Find).MainWindowHandle) {
    $page = [IntPtr]::Zero
    while (($page = [Win]::FindWindowEx($h, $page, '#32770', $null)) -ne [IntPtr]::Zero) { $c = [Win]::FindWindowEx($page, [IntPtr]::Zero, 'Button', $text); if ($c -ne [IntPtr]::Zero) { return $c } }
  }
}
function Push { [Win]::PostMessage((Find).MainWindowHandle, 0x111, [IntPtr]1, [IntPtr]0) | Out-Null; Start-Sleep 3 }
function Known($root) { (Get-ItemProperty "${root}:\Software\Microsoft\Windows\CurrentVersion\Uninstall\Deckbeard" -ErrorAction SilentlyContinue).DisplayVersion }
function Expect($mine, $all) { if ((Known HKCU) -ne $mine -or (Known HKLM) -ne $all) { throw "Expected '$mine' and '$all', found '$(Known HKCU)' and '$(Known HKLM)'" } }
function Close-App { Get-Process deckbeard -ErrorAction SilentlyContinue | Stop-Process -Force; Start-Sleep 2 }
function Remove-App($folder) { Close-App; Start-Process "$folder\uninstall.exe" '/S' -Wait; Wait-For { -not (Known HKCU) -and -not (Known HKLM) -and -not (Test-Path "$folder\deckbeard.exe") } 'uninstall' | Out-Null }
$my = "$env:LOCALAPPDATA\Deckbeard"; $shared = "$env:ProgramFiles\Deckbeard"
function Walk($prefix) {
  for ($n = 1; $n -le 6; $n++) { if ((Wait-For { Find } 'the next step').ProcessName -eq 'deckbeard') { break }; Shot "$prefix$n"; Push }
  Wait-For { Get-Process deckbeard -ErrorAction SilentlyContinue } 'the program opens' | Out-Null
}

'== Updating the version people have now'
gh release download --repo gettic/deckbeard --pattern '*-setup.exe' --dir released
Start-Process (Get-ChildItem released\*.exe).FullName '/S' -Wait
"Released: $(Known HKCU)"
Start-Process $setup '/P /R /UPDATE /ARGS'   # What the program itself does
Wait-For { (Known HKCU) -eq $version -and (Get-Process deckbeard -ErrorAction SilentlyContinue) } 'the update' | Out-Null
Expect $version $null; if (Test-Path $shared) { throw 'Installed twice' }
'Updated, still only for this user, and only once'

'== Opening the installer when it is already there'
Close-App; Start-Process $setup; Wait-For { Radio 'Only for me' } 'the first window' | Out-Null
Shot 'installer-already'
if ([Win]::IsWindowEnabled((Radio 'For everyone on this PC'))) { throw 'The other choice should be closed' }
Get-Process | Where-Object { $_.Path -eq $setup } | Stop-Process -Force
Remove-App $my; 'The other choice is closed'

'== Only for me'
Start-Process $setup; Wait-For { Radio 'Only for me' } 'the first window' | Out-Null
Walk 'installer-'; Expect $version $null; Remove-App $my; 'Works'

'== For everyone, started without administrator rights'
$sys = 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Policies\System'
"UAC on: $((Get-ItemProperty $sys).EnableLUA)"
Set-ItemProperty $sys ConsentPromptBehaviorAdmin 0   # Say yes to Windows' question by itself
"GitHub's own account: $(([Security.Principal.WindowsIdentity]::GetCurrent()).User.Value -replace '^.*-', 'ends with ')"   # 500 = built-in, gets no question from Windows
# A new, ordinary administrator, like most people have at home. Their programs start without the rights.
$word = ConvertTo-SecureString ([guid]::NewGuid().ToString() + 'aA1!') -AsPlainText -Force
New-LocalUser tester -Password $word | Out-Null; Add-LocalGroupMember -SID S-1-5-32-544 -Member tester
$copy = "$env:PUBLIC\Deckbeard-setup.exe"; Copy-Item $setup $copy
Start-Process $copy -Credential (New-Object PSCredential 'tester', $word) -LoadUserProfile -WorkingDirectory $env:PUBLIC
Wait-For { Radio 'For everyone on this PC' } 'the first window' | Out-Null
$first = (Find).Id
[Win]::PostMessage((Radio 'For everyone on this PC'), 0xF5, [IntPtr]0, [IntPtr]0) | Out-Null; Start-Sleep 1
Shot 'installer-everyone'; Push
Wait-For { $p = Find; $p -and $p.Id -ne $first } 'the installer with administrator rights' | Out-Null; Start-Sleep 2
'It started again with administrator rights'
Walk 'everyone-'; Expect $null $version
if (-not (Test-Path "$shared\deckbeard.exe") -or (Test-Path $my) -or (Test-Path C:\Users\tester\AppData\Local\Deckbeard)) { throw 'Wrong folder' }
Remove-App $shared; 'Works, in Program Files'
'== All good'
