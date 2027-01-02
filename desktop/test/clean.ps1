# An empty desktop, for the pictures. Only for GitHub's throwaway machine.
if (-not $env:GITHUB_ACTIONS) { throw 'Only on GitHub' }
Get-Process msedge -ErrorAction SilentlyContinue | Stop-Process -Force
(New-Object -ComObject Shell.Application).MinimizeAll(); Start-Sleep 1
