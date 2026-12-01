' Starts the state helper with no window and starts it again if it stops.
' Run by the Startup shortcut that install.ps1 creates; arguments are passed on to server.js.
' Gives up when the port is already taken (exit code 3: another helper is running), when
' the helper stops cleanly (0), or after five runs in a row that lasted under a minute,
' so a helper that cannot start is never retried forever.
Option Explicit
Dim shell, fso, here, command, i, code, began, shortRuns

Set shell = CreateObject("WScript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")
here = fso.GetParentFolderName(WScript.ScriptFullName)

command = "node.exe """ & here & "\server.js"""
For i = 0 To WScript.Arguments.Count - 1
    command = command & " """ & WScript.Arguments(i) & """"
Next

shortRuns = 0
Do
    began = Now
    code = shell.Run(command, 0, True)
    If code = 0 Or code = 3 Then Exit Do
    If DateDiff("s", began, Now) < 60 Then
        shortRuns = shortRuns + 1
    Else
        shortRuns = 0
    End If
    If shortRuns >= 5 Then Exit Do
    WScript.Sleep 5000
Loop
