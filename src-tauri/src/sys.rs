//! Small helpers for running Windows programs without flashing a console window.
use std::process::{Command, Output};

#[cfg(windows)]
pub fn hidden(cmd: &mut Command) -> &mut Command {
    use std::os::windows::process::CommandExt;
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;
    cmd.creation_flags(CREATE_NO_WINDOW)
}

#[cfg(not(windows))]
pub fn hidden(cmd: &mut Command) -> &mut Command {
    cmd
}

/// Runs a PowerShell script (Windows PowerShell 5.1 ships with every Windows 10/11).
pub fn powershell(script: &str) -> std::io::Result<Output> {
    let mut c = Command::new("powershell.exe");
    c.args(["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", script]);
    hidden(&mut c).output()
}

/// Quotes a value for a single-quoted PowerShell string.
pub fn ps_quote(s: &str) -> String {
    format!("'{}'", s.replace('\'', "''"))
}
