# 开发、测试和打包指南

使用应用前先按 [Windows 从零安装](windows-install.md) 准备好 Ollama、模型及语音环境。

## 从源码运行

下载仓库 ZIP 并解压（或用 Git 克隆）。在 Windows 项目根目录双击 `Start-Speaking-Coach.cmd`。第一次从 Electron 官方发布页下载并校验运行时，之后复用本目录的 `.electron-cache`，不需要 Node.js。应用打开时选择安装指南创建的语音目录。

也可安装 Node.js，在根目录执行 `npm install` 和 `npm start`；这是开发方式，不是安装版的前置要求。

## 测试

```text
node --test test-launcher.cjs
cd backend
node test_live.cjs
python -m unittest -v
```

自动化测试使用模拟环境，无需下载模型；实机功能仍需在 Windows 上分别验证安装、启动、麦克风、朗读和实时打断。

## 用 NSIS 重新生成安装程序

安装 NSIS 3.x。以下 PowerShell 命令从项目根目录运行，假定 `makensis.exe` 在 PATH。若安装在默认位置而没有加入 PATH，把 `makensis.exe` 替换成 `& "${env:ProgramFiles(x86)}\NSIS\makensis.exe"`。

```powershell
$target = 'installer\payload\app'
New-Item -ItemType Directory -Force -Path "$target\backend" | Out-Null
Copy-Item main.cjs,launcher.cjs,package.json -Destination $target
Copy-Item backend\coach.py,backend\index.html,backend\requirements.txt -Destination "$target\backend"
Push-Location installer
try {
  makensis.exe /DOUT=Speaking-Coach-Setup-Online.exe installer.nsi
} finally {
  Pop-Location
}
```

上面生成在线安装包。要生成内置运行时的离线包，在 `installer` 下创建 `vendor`，从 [Electron v45.6.1](https://github.com/electron/electron/releases/tag/v45.6.1) 下载 `electron-v45.6.1-win32-x64.zip` 放进去，使用 `Get-FileHash -Algorithm SHA256` 对照 `installer/runtime-meta.json` 的 `sha256`，然后在 `installer` 运行：

```powershell
makensis.exe /DOFFLINE_RUNTIME /DPACKED_RUNTIME /DOUT=Speaking-Coach-Setup.exe installer.nsi
```

请将安装产物放到 Releases，不要提交 `.exe`、解压后的 Electron 或模型到 Git。公开前确认项目自身的授权许可，并核对 [Piper 及音色许可说明](https://github.com/OHF-Voice/piper1-gpl/blob/main/docs/LICENSING.md) 和随 Electron 分发的许可文件；请勿把第三方模型当成项目源码重新授权。
