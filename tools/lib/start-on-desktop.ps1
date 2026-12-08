# Starts a program on a desktop object of its own (CreateDesktop) and prints PID=<its process id>.  The desktop is never switched to: what runs on it does not show on the
# person's screen and cannot take the keyboard focus, which a check that opens a window of Chrome would otherwise do every few seconds.  The desktop goes when its last process does.
# What to start is in the environment (no quoting to get wrong): SHELL_CHECKS_EXE, SHELL_CHECKS_ARGS (a JSON array of strings), SHELL_CHECKS_DESKTOP (the name of the desktop).
$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class OwnDesktop {
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
  struct STARTUPINFO {
    public int cb; public string lpReserved; public string lpDesktop; public string lpTitle;
    public int dwX, dwY, dwXSize, dwYSize, dwXCountChars, dwYCountChars, dwFillAttribute, dwFlags;
    public short wShowWindow, cbReserved2; public IntPtr lpReserved2, hStdInput, hStdOutput, hStdError;
  }
  [StructLayout(LayoutKind.Sequential)]
  struct PROCESS_INFORMATION { public IntPtr hProcess, hThread; public int dwProcessId, dwThreadId; }
  [DllImport("user32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
  static extern IntPtr CreateDesktop(string name, IntPtr device, IntPtr mode, int flags, uint access, IntPtr attributes);
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
  static extern bool CreateProcess(string app, string command, IntPtr processAttributes, IntPtr threadAttributes, bool inherit, uint flags, IntPtr environment, string directory, ref STARTUPINFO info, out PROCESS_INFORMATION process);
  public static int Start(string exe, string commandLine, string desktop) {
    // (every right of a desktop but the one to switch to it: 0x1FF is all of them, 0x0FF is without SWITCHDESKTOP)
    if (CreateDesktop(desktop, IntPtr.Zero, IntPtr.Zero, 0, 0x0FF, IntPtr.Zero) == IntPtr.Zero) throw new Exception("CreateDesktop failed: " + Marshal.GetLastWin32Error());
    STARTUPINFO info = new STARTUPINFO();
    info.cb = Marshal.SizeOf(info);
    info.lpDesktop = "winsta0\\" + desktop;
    PROCESS_INFORMATION process;
    if (!CreateProcess(exe, commandLine, IntPtr.Zero, IntPtr.Zero, false, 0, IntPtr.Zero, null, ref info, out process)) throw new Exception("CreateProcess failed: " + Marshal.GetLastWin32Error());
    return process.dwProcessId;
  }
}
'@

$quote = { param($a) if ($a -match '[\s"]' -or $a -eq '') { '"' + ($a -replace '\\+$', '$0$0' -replace '"', '\"') + '"' } else { $a } }
$args_ = @(ConvertFrom-Json $env:SHELL_CHECKS_ARGS)
$line = (@($env:SHELL_CHECKS_EXE) + $args_ | ForEach-Object { & $quote $_ }) -join ' '
$id = [OwnDesktop]::Start($env:SHELL_CHECKS_EXE, $line, $env:SHELL_CHECKS_DESKTOP)
Write-Output "PID=$id"
