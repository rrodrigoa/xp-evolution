use serde_json::{json, Value};
use std::{
    env,
    io::{Read, Write},
    path::{Path, PathBuf},
    process::{Command, Stdio},
    sync::{mpsc, Mutex},
    thread,
    time::{Duration, Instant},
};

const PROTOCOL: &str = "evolutions.desktop.v1";
const MAX_FRAME: u64 = 65_536;
static SIDECAR: Mutex<()> = Mutex::new(());

fn random_hex<const N: usize>() -> Result<String, &'static str> {
    let mut bytes = [0_u8; N];
    getrandom::fill(&mut bytes).map_err(|_| "IPC_RANDOM_UNAVAILABLE")?;
    Ok(bytes.iter().map(|byte| format!("{byte:02x}")).collect())
}

fn python_path() -> Result<PathBuf, &'static str> {
    if let Some(path) = env::var_os("XP_EVOLUTIONS_PYTHON") {
        let path = PathBuf::from(path);
        return if path.is_absolute() && path.is_file() { Ok(path) } else { Err("IPC_PYTHON_UNAVAILABLE") };
    }
    if cfg!(debug_assertions) {
        let root = Path::new(env!("CARGO_MANIFEST_DIR")).join("../..");
        let path = root.join(if cfg!(windows) { ".venv/Scripts/python.exe" } else { ".venv/bin/python" });
        if path.is_file() {
            return Ok(path);
        }
    }
    Err("IPC_PYTHON_UNAVAILABLE")
}

pub fn bundled_path() -> Option<PathBuf> {
    let current = env::current_exe().ok()?;
    let name = if cfg!(windows) { "xp-evolutions-sidecar.exe" } else { "xp-evolutions-sidecar" };
    let path = current.parent()?.join(name);
    path.is_file().then_some(path)
}

fn parse_response(bytes: &[u8], id: &str) -> Result<Value, String> {
    if bytes.len() as u64 > MAX_FRAME || !bytes.ends_with(b"\n") {
        return Err("IPC_FRAME_INVALID".into());
    }
    let response: Value = serde_json::from_slice(bytes).map_err(|_| "IPC_FRAME_INVALID")?;
    if response["id"] != id || response["protocol"] != PROTOCOL {
        return Err("IPC_HANDSHAKE_DENIED".into());
    }
    if response["ok"] != true {
        let code = response["error"].as_str().filter(|code| code.len() < 64 && code.bytes()
            .all(|byte| byte.is_ascii_uppercase() || byte == b'_'));
        return Err(code.unwrap_or("IPC_HANDSHAKE_DENIED").to_owned());
    }
    Ok(response["result"].clone())
}

pub fn handshake() -> Result<Value, String> {
    let result = request("ping", json!({}), None)?;
    if result["status"] != "ready" || result["version"] != env!("CARGO_PKG_VERSION") {
        return Err("IPC_VERSION_UNSUPPORTED".into());
    }
    Ok(result)
}

pub fn request(method: &str, params: Value, workspace: Option<&Path>) -> Result<Value, String> {
    let _session = SIDECAR.try_lock().map_err(|_| "IPC_BUSY")?;
    let token = random_hex::<32>()?;
    let id = random_hex::<16>()?;
    let frame = json!({"id": id, "protocol": PROTOCOL, "token": token, "method": method, "params": params}).to_string();
    if frame.len() as u64 >= MAX_FRAME {
        return Err("IPC_FRAME_INVALID".into());
    }
    let mut command = if let Some(bundled) = bundled_path() {
        Command::new(bundled)
    } else if cfg!(debug_assertions) {
        let mut dev = Command::new(python_path()?);
        dev.args(["-I", "-m", "xp_libs_evolver.desktop_ipc"]);
        dev
    } else {
        return Err("IPC_PYTHON_UNAVAILABLE".into());
    };
    command.env_clear().env("XP_EVOLUTIONS_IPC_TOKEN", token)
        .stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::null());
    if let Some(path) = workspace {
        command.env("XP_EVOLUTIONS_IPC_WORKSPACE", path);
    }
    for key in ["SYSTEMROOT", "WINDIR", "TEMP", "TMP", "TMPDIR"] {
        if let Some(value) = env::var_os(key) {
            command.env(key, value);
        }
    }
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        command.creation_flags(0x08000000);
    }
    let mut child = command.spawn().map_err(|_| "IPC_START_FAILED")?;
    let output = (|| {
        let mut input = child.stdin.take().ok_or("IPC_PIPE_FAILED")?;
        writeln!(input, "{frame}").map_err(|_| "IPC_PIPE_FAILED")?;
        drop(input);
        let mut pipe = child.stdout.take().ok_or("IPC_PIPE_FAILED")?.take(MAX_FRAME + 1);
        let (sender, reader) = mpsc::sync_channel(1);
        thread::spawn(move || {
            let mut bytes = Vec::new();
            let _ = sender.send(pipe.read_to_end(&mut bytes).map(|_| bytes));
        });
        let timeout = match method { "ping" => 5, "chat_send" => 160, _ => 25 };
        let deadline = Instant::now() + Duration::from_secs(timeout);
        loop {
            match child.try_wait().map_err(|_| "IPC_EXIT_FAILED")? {
                Some(status) if status.success() => break,
                Some(_) => return Err("IPC_EXIT_FAILED".into()),
                None if Instant::now() >= deadline => return Err("IPC_TIMEOUT".into()),
                None => thread::sleep(Duration::from_millis(10)),
            }
        }
        let bytes = reader.recv_timeout(deadline.saturating_duration_since(Instant::now()))
            .map_err(|_| "IPC_TIMEOUT")?.map_err(|_| "IPC_PIPE_FAILED")?;
        parse_response(&bytes, &id)
    })();
    if output.is_err() {
        let _ = child.kill();
        let _ = child.wait();
    }
    output
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn validates_response_identity_and_version() {
        let response = json!({"id": "request", "protocol": PROTOCOL, "ok": true,
            "result": {"status": "ready", "version": env!("CARGO_PKG_VERSION")}});
        let bytes = format!("{response}\n");
        assert!(parse_response(bytes.as_bytes(), "request").is_ok());
        assert_eq!(parse_response(bytes.as_bytes(), "other"), Err("IPC_HANDSHAKE_DENIED".into()));
        assert_eq!(parse_response(b"{}", "request"), Err("IPC_FRAME_INVALID".into()));
    }
}
