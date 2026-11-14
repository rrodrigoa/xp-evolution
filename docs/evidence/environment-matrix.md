# Local verification environment

| Environment | Result |
|---|---|
| Windows 11 x64, Python 3.12.14, LangVision SDK 0.1.0 | Full local pytest run with real LangVision and opt-in Windows isolation. |
| Windows 11 x64, Node 24.14.1, Rust 1.99.1, Tauri 2.12.5 | Frontend and Rust tests, native workbench smoke and silent installed preview smoke passed. |
| Ubuntu 24.04 WSL | Desktop prerequisites absent at inspection. The packaged preview matrix remains pending. |
| macOS | Native runner unavailable locally. Installed smoke and notarization remain pending. |

The verified LangVision runtime came from the dirty sibling checkout. The
desktop CI input requires a reviewed committed revision containing that SDK.
