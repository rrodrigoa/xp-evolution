# XP Evolutions desktop

## Windows workbench

Open `xp-evolutions-desktop.exe` with `xp-evolutions-sidecar.exe` in the same
folder. The portable build uses the installed WebView2 runtime. Projects,
chats, agent definitions and settings are stored in the app's local data folder.

1. Select **New** in **Projects**. Give the project a name, then create a chat
   under it in the sidebar.
2. Open **Models & MCP**. Enter your OpenAI-compatible loopback URL, for example
   `http://127.0.0.1:11434/v1`, and select **Discover models**. Choose an installed
   completion model such as `qwen3.6:latest` and save.
3. In the same panel, enable the mock incident lookup and recovery capacity tools.
   **Mock Incident Desk** is an in-process MCP server with fixed, read-only data.
   Its display name and enabled tools are editable per project. The tool aliases
   exposed to eligible nodes are `mock__lookup` and
   `mock__capacity`.
4. In **Agents**, open **Incident investigator** or create another agent. Use
   **Edit node** to change instructions, route targets and whether the node may
   use project MCP tools. Use **Graph JSON** to add nodes or rename routes.
   **Apply node changes** updates the draft. **Save agent** validates and saves
   it. The saved agent appears in the chat's **Agent** selector.
5. Try: “For ALPHA, BETA and GAMMA, maximize combined impact within each region's
   own recovery capacity. Use the incident and capacity tools. Give the chosen
   incidents, total impact, and unused east capacity.” Expand the response trace
   to see the LangVision route, agent revision and model/tool call counts.

To exercise a repair branch, paste `examples/desktop/capacity-triage.agent.json`
into a new agent's **Graph JSON** and send the same prompt. The example
intentionally omits one record in the investigation so the next node can route
to repair. The expected choice is BETA and GAMMA, with impact 130 and no unused
east capacity.

### Build the portable Windows executable

From the repository root, with the project Python environment activated and the
reviewed LangVision SDK and `desktop-build` extra installed:

```powershell
python tools/build_desktop_sidecar.py --target x86_64-pc-windows-msvc
Push-Location desktop
npm ci
npm run tauri build -- --debug --no-bundle -- --locked
Pop-Location
Copy-Item desktop/src-tauri/binaries/xp-evolutions-sidecar-x86_64-pc-windows-msvc.exe desktop/src-tauri/target/debug/xp-evolutions-sidecar.exe
& ./desktop/src-tauri/target/debug/xp-evolutions-desktop.exe
```

To run the programmatic native smoke, supply an unused directory. Append your
model endpoint and ID to include the live model scenario.

```powershell
node tools/smoke_windows_workbench.mjs desktop/src-tauri/target/debug/xp-evolutions-desktop.exe .evolver-demo/new-native-smoke
```

## Artifact viewer and comparison tools

Install Node.js, Rust and the [Tauri platform prerequisites](https://v2.tauri.app/start/prerequisites/), then run these commands from `desktop`:

```console
npm ci
npm test
npm run tauri dev
```

From **Workbench tools**, choose **Open JSON artifact** and select a saved workflow or run with a workflow,
such as the output of `xp-evolver demo meta --engine langvision --out .evolver-demo/meta`.
The window displays the artifact locally as text. The artifact picker accepts a
single JSON file up to 1 MiB.

`npm run tauri build -- --debug --no-bundle` builds a native development executable.

For an unsigned preview, install the `langvision` and `desktop-build` extras
in the project environment. From the repository root, run
`python tools/build_desktop_sidecar.py --target TARGET` with the native output
of `rustc --print host-tuple`. Then build with the preview overlay from `desktop`.
On Windows, WebView2 must already be present.

```console
npm run tauri build -- --debug --config src-tauri/tauri.preview.conf.json --bundles nsis
```

The installed smoke starts the bundled sidecar, runs the comparison and verifies
that the native trace rendered. The Windows smoke script installs into a fresh
test directory, collects the proof and uninstalls the preview. The preview uses
[Tauri external binaries](https://v2.tauri.app/develop/sidecar/) and
[PyInstaller's standalone bundling](https://pyinstaller.org/en/stable/usage.html).
