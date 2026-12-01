# Long-lived window lookup for the state helper. Started once by projector.js and kept.
# Reads one line per question on stdin and answers "on" or "off" on stdout.
# The lookup is the one in ..\atem\projector-toggle.ps1 ("check"): a visible top-level
# window whose title contains "Projector". Compiled once here, so a poll starts no program.
Add-Type @"
using System;
using System.Runtime.InteropServices;
using System.Text;

public class ProjWatch {
    [DllImport("user32.dll")]
    public static extern bool EnumWindows(EnumCB cb, IntPtr lp);
    [DllImport("user32.dll")]
    public static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
    [DllImport("user32.dll")]
    public static extern bool IsWindowVisible(IntPtr h);

    public delegate bool EnumCB(IntPtr h, IntPtr l);

    public static int Count() {
        int found = 0;
        EnumWindows((h, l) => {
            var sb = new StringBuilder(256);
            GetWindowText(h, sb, 256);
            if (sb.ToString().Contains("Projector") && IsWindowVisible(h))
                found++;
            return true;
        }, IntPtr.Zero);
        return found;
    }
}
"@

[Console]::Out.WriteLine('ready')
[Console]::Out.Flush()
while ($true) {
    $line = [Console]::In.ReadLine()
    if ($null -eq $line) { break }  # the helper is gone
    if ([ProjWatch]::Count() -gt 0) { [Console]::Out.WriteLine('on') } else { [Console]::Out.WriteLine('off') }
    [Console]::Out.Flush()
}
