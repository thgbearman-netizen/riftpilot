# Platform support

## Current support

- **Windows 10/11:** process discovery uses PowerShell `Get-CimInstance Win32_Process` (never `wmic`); MSI/NSIS packaging is configured through electron-builder.
- **macOS:** process discovery uses `ps`; DMG/ZIP packaging is configured.
- **Linux:** process discovery uses `ps`; AppImage/deb packaging is available through electron-builder.

## Detection

1. Find a League/Riot process through the platform adapter.
2. Parse `--app-port`, `--remoting-auth-token`, and `--install-directory` from the command line.
3. Fall back to `LCU_LOCKFILE_PATH`, then platform lockfile candidates.
4. `LCU_HOST`, `LCU_PORT`, and `LCU_LOCKFILE_PATH` are available for test/manual overrides.

The platform module lives in `apps/desktop/src/main/platform/`; OS-specific process commands and install paths are isolated there. The current pass covers process discovery, parser tests, and lockfile path selection. Tray behavior, autostart, code signing, auto-update, and global hotkeys remain packaging/desktop follow-ups.

## Windows validation

- Install per-user without administrator rights.
- Confirm SmartScreen behavior for an unsigned build.
- Test default and custom League install paths.
- Test an elevated League client and the visible "process not readable" state.
- Test tray/minimize behavior, hotkey conflict handling, autostart, update, and uninstall.
