# Third-party components

English-coach application source is licensed under GPL-3.0-or-later. This grant does not relicense third-party code, runtimes or model weights.

| Component | License / accompanying material |
| --- | --- |
| Electron | MIT and Chromium third-party licenses, included in the runtime directory |
| Voca branding of Electron | Original Electron 45.6.1 executable is copied as Voca.exe and its icon/product resources are updated; original and resulting hashes are recorded in runtime/voca-branding.json. All original runtime licenses remain included. electron/rcedit v2.0.0 (MIT) is a build-time tool and is not shipped. |
| CPython 3.12.9 | PSF license, included as `python/LICENSE.txt` |
| Piper 1.9.0 | GPL-3.0-or-later; `licenses/Piper-COPYING`, Python package license files and matching source archive |
| eSpeak NG | GPL-3.0-or-later; pinned source commit and Piper's CMake patches are included in the source materials |
| faster-whisper / CTranslate2 | MIT; installed package metadata and license files |
| OpenAI Whisper / base.en conversion | MIT; model README, license and fixed repository revision in `installer/voice-sources.json` |
| PyAV | BSD-3-Clause; package license files and versioned source archive |
| FFmpeg and its bundled libraries | Their respective upstream licenses; FFmpeg source accompanies the release; PyAV's packaged copyright notices remain intact |
| NumPy, ONNX Runtime and other Python dependencies | Their respective licenses in `python/Lib/site-packages/*.dist-info`; exact versions and wheel hashes in `installer/voice-requirements.lock` |
| Microsoft VC++ runtime | Microsoft redistribution terms; original signed redistributable is retained at `licenses/VC_redist.x64.exe` |
| Kristin default voice | The model's `MODEL_CARD` identifies public-domain LibriVox recordings and training from scratch; the card is distributed with the voice |

The installer includes `engine.json` (file integrity manifest), `sources.json`, `requirements.lock`, `dependency-report.json`, model cards and component license files. Model weights are not relicensed by the application GPL license.

The matching GitHub prerelease supplies the application source through its version tag and a companion third-party source archive. Build instructions are in `docs/development.md` and `docs/bundled-voice.md`. Source and binary provenance are recorded in `SOURCE-MANIFEST.json` and `SHA256SUMS.txt`.

Additional voices installed by the user retain their original terms. The test-only Norman voice is not included in the installer.

The optional voice market reads the public PiperHub / `fox3000foxy/piper-bank` catalog, with integration informed by the `itsrealfortune/pipertts` project. This application uses its own adapter and retains the existing Python Piper runtime; it does not bundle that npm package. Catalog labels do not replace original voice and dataset licenses. Samples come from `datasets/fox3000foxy/piper-samples` on Hugging Face; market models are downloaded to the user's local data directory from their original repositories and are not included in the installer. See `docs/voice-market.md` for sources and behavior.
