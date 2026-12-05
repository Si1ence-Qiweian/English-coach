# 开发、测试和打包指南

使用应用前先按 [Windows 从零安装](windows-install.md) 准备好 Ollama、模型及语音环境。

## 从源码运行

本地开发工作区可双击 `Start-Voca.cmd`：优先使用 `installer/runtime/Voca.exe`，其次复用已安装的 Voca 运行时；两者均加载当前源码。没有这两个运行时时会转入原有 Windows 启动脚本。先完全退出正在运行的 Voca，避免单实例机制唤起旧进程。源码改动不会自动更新 `dist/` 中的安装包。

下载仓库 ZIP 并解压（或用 Git 克隆）。在 Windows 项目根目录双击 `Start-Speaking-Coach.cmd`。第一次从 Electron 官方发布页下载并校验运行时，之后复用本目录的 `.electron-cache`，不需要 Node.js。应用打开时选择安装指南创建的语音目录。

也可安装 Node.js，在根目录执行 `npm install` 和 `npm start`；这是开发方式，不是安装版的前置要求。

## 测试

```text
node --test tests/test-launcher.cjs
node tests/backend/test_live.cjs
python -m unittest discover -s tests/backend -t . -v
```

自动化测试使用模拟环境，无需下载模型；实机功能仍需在 Windows 上分别验证安装、启动、麦克风、朗读和实时打断。

## 用 NSIS 重新生成安装程序

先按 [内置语音环境](bundled-voice.md) 运行 `py -3.12 tools/build-voice.py`，生成 `installer/vendor/voice-engine.zip` 和 `installer/voice-bundle.json`。安装器会强制包含并校验该包。构建工具还需 7-Zip；用户电脑无需 Python 或 7-Zip。

安装 NSIS 3.x。以下 PowerShell 命令从项目根目录运行，假定 `makensis.exe` 在 PATH。若安装在默认位置而没有加入 PATH，把 `makensis.exe` 替换成 `& "${env:ProgramFiles(x86)}\NSIS\makensis.exe"`。

```powershell
$target = 'installer\payload\app'
New-Item -ItemType Directory -Force -Path "$target\backend" | Out-Null
Copy-Item main.cjs,preload.cjs,launcher.cjs,package.json -Destination $target
Copy-Item assets -Destination $target -Recurse -Force
Copy-Item backend\coach.py,backend\connections.py,backend\chats.py,backend\voices.py,backend\market.py,backend\index.html,backend\ui.css,backend\ui.js,backend\locale.js,backend\connection-ui.js,backend\chat-ui.js,backend\voice-ui.js,backend\market-ui.js,backend\requirements.txt -Destination "$target\backend"
Push-Location installer
try {
  makensis.exe /DOUT=Speaking-Coach-Setup-Online.exe installer.nsi
} finally {
  Pop-Location
}
```

手动编译前仍须准备 `installer/runtime` 并运行 `tools/brand-runtime.ps1` 生成 Voca.exe；建议直接使用下方统一构建入口。上面生成在线安装包。要生成内置运行时的离线包，在 `installer` 下创建 `vendor`，从 [Electron v45.6.1](https://github.com/electron/electron/releases/tag/v45.6.1) 下载 `electron-v45.6.1-win32-x64.zip` 放进去，使用 `Get-FileHash -Algorithm SHA256` 对照 `installer/runtime-meta.json` 的 `sha256`，然后在 `installer` 运行：

```powershell
makensis.exe /DOFFLINE_RUNTIME /DPACKED_RUNTIME /DOUT=Speaking-Coach-Setup.exe installer.nsi
```

请将安装产物放到 Releases，不要提交 `.exe`、解压后的 Electron 或模型到 Git。公开前确认项目自身的授权许可，并核对 [Piper 及音色许可说明](https://github.com/OHF-Voice/piper1-gpl/blob/main/docs/LICENSING.md) 和随 Electron 分发的许可文件；请勿把第三方模型当成项目源码重新授权。

## Voca 发布附件

源码结构见 [structure.md](structure.md)。生成语音包后，准备官方 electron/rcedit v2.0.0 的 rcedit-x64.exe（仅用于构建，不随应用分发），可用统一入口打包：

```powershell
powershell -ExecutionPolicy Bypass -File tools/package-release.ps1 -Nsis 'C:\path\to\makensis.exe' -ElectronDirectory 'C:\path\to\verified-electron' -ResourceEditor 'C:\path\to\rcedit-x64.exe'
python tools/collect-release-sources.py
```

Voca 构建使用 `-ElectronDirectory` 中可信的完整 Electron 45.6.1 运行时副本；资源编辑仅作用于副本中的 Voca.exe。若选用 `-PackedElectron`，仍须先提供同版本目录以生成品牌程序，原始 ZIP 用于其余运行时文件。产物统一进入 `dist/<版本>/`，不要提交到源码历史。Release 中需同时提供第三方源码附件和 SHA-256 校验文件。

Voca 图标原图在 `assets/voca.png`；安装 Pillow 11.3.0 后运行 `python tools/build-icons.py` 可生成多尺寸 ICO。构建会把可信 Electron 副本制作成 `Voca.exe` 并记录原始/修改后校验值，保留全部 Electron 许可证。为兼容第一版，配置目录与安装路径内部名称保持不变。
