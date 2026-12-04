# Windows 从零安装

开发版已支持云端模型：如果使用 OpenAI 兼容 API，可以跳过第 1 步的 Ollama 安装，完成语音环境后在「设置 → 模型连接」填写云端服务。详见 [模型连接指南](model-connections.md)。新版内置安装包不需要下面的手动 Python 和语音模型准备步骤；安装后直接设置模型连接即可。下面的手动步骤用于旧版安装包和外部语音环境。内置包构建及验证见 [内置语音环境](bundled-voice.md)。

适用于 Windows 10/11 的 x64 电脑。本页假定你没有 Python、Ollama、任何模型或旧项目。下文命令在 **PowerShell** 运行；下载体积和运行速度取决于所选模型和电脑。

## 1. 安装 Ollama 和对话模型

从 [Ollama 官方 Windows 安装页](https://docs.ollama.com/windows) 下载并安装 Ollama，再从开始菜单启动。重新打开 PowerShell，测试默认的本地对话模型：

```powershell
ollama --version
ollama pull qwen3:8b
ollama run qwen3:8b "Say hello in English."
```

能收到英文回复就可以。练习时让 Ollama 保持运行。若 8B 很慢或内存不足，可改用 `ollama pull qwen3:4b`，随后在 Windows「编辑账户的环境变量」中新建用户变量 `SPEAKING_COACH_MODEL`，值填 `qwen3:4b`，完全退出并重新打开陪练应用。不要选名字带 `cloud` 的模型。若终端找不到 `ollama`，先关掉并重开 PowerShell；若提示连接失败，检查 Ollama 是否已启动。

## 2. 安装 Python，准备一个独立语音目录

从 [Python 官方 Windows 下载页](https://www.python.org/downloads/windows/) 安装 **64 位 Python 3.12**（已验证版本为 3.12.9）。确认新开的 PowerShell 能运行 `py -3.12 --version`。以下目录是新建的，不是安装程序目录，也不用从旧项目复制文件。

```powershell
$engine = Join-Path $HOME 'SpeakingCoachVoice'
New-Item -ItemType Directory -Force -Path $engine | Out-Null
Set-Location $engine

py -3.12 -m venv .venv
$python = Join-Path $engine '.venv\Scripts\python.exe'
& $python -m pip install "faster-whisper==1.2.1" "piper-tts==1.9.0" "av==18.1.1"
```

保持 PyAV 18.1.1，不要单独升级它；所用 faster-whisper 版本与 PyAV 19 有兼容问题。

## 3. 下载英语识别和朗读模型

继续在同一个 PowerShell 运行。Whisper 会下载到当前 Windows 用户的 Hugging Face 缓存；Piper 文件放在刚建好的 `voices` 目录。只需成功完成一次。

```powershell
& $python -c "from faster_whisper import WhisperModel; WhisperModel('base.en', device='cpu', compute_type='int8'); print('Whisper ready')"
New-Item -ItemType Directory -Force -Path (Join-Path $engine 'voices') | Out-Null
Push-Location (Join-Path $engine 'voices')
try {
  & $python -m piper.download_voices en_US-lessac-medium
} finally {
  Pop-Location
}
Get-ChildItem (Join-Path $engine 'voices')
```

看到 `Whisper ready`，并确认 `voices` 里有 `en_US-lessac-medium.onnx` 和 `en_US-lessac-medium.onnx.json`。Piper 下载失败可从 [官方音色文件目录](https://huggingface.co/rhasspy/piper-voices/tree/main/en/en_US/lessac/medium) 分别下载两份实际文件放进去，不要只保存网页或误留 `.txt` 后缀。运行应用的 Windows 用户需与下载 Whisper 时相同，否则可能找不到缓存。

## 4. 安装并启动桌面应用

从 [GitHub Releases](https://github.com/Si1ence-Qiweian/English-coach/releases) 下载 Windows x64 安装包。若下载的是 ZIP，先解压，再双击其中的 `Speaking-Coach-Setup.exe` 或 `Speaking-Coach-Setup-Online.exe`。建议用内置 Electron 的包；在线小包会在安装过程中从 GitHub 下载并校验 Electron。安装无需管理员权限，未签名版可能显示未知发布者；只在确认来源后运行。

安装后从开始菜单打开「英语口语陪练」。第一次提示选择语音环境时，选 **`%USERPROFILE%\SpeakingCoachVoice`** 这个目录，不是它下面的 `.venv` 或 `voices`。如果尚无安装包发布，可用 [源码启动方式](development.md)。卸载桌面应用不会删除 Ollama、模型或刚建的语音目录。

## 5. 试一轮

1. 选场景，开始练习。先打字发 `Hi! I'd like to practise English today.`，检查能否收到回复。
2. 点「开启实时语音」。确认 Windows 的「隐私和安全性 → 麦克风」允许桌面应用访问麦克风。说一句，停顿片刻，检查转写和朗读。
3. 建议戴耳机；等教练朗读时直接开口，测试能否打断。没听到声音时，先在 Windows「系统 → 声音 → 音量混合器」检查桌面应用的音量和输出设备。

**能打字但不能录音？** 检查麦克风权限、输入设备，以及 Whisper 是否显示过 `Whisper ready`。**提示找不到语音环境？** 检查选中的目录内有 `.venv\Scripts\python.exe` 和两个 Piper 文件。**模型不回？** 重试第 1 步的 `ollama run`，确认应用所选模型已下载。初次推理可能慢于后续。

### v0.5 界面速查

左侧选练习场景；「新练习」清空当前练习。右侧「对话 / 复盘」切换视图。输入后可点击发送，或按 Enter 发送、Shift+Enter 换行；手动录音只填入转写草稿，不自动发送。顶部的「开启实时语音」会打开语音球；听你说话时亮度随麦克风音量变化，转写、等待回复和教练朗读会分别显示状态。按 Esc、点关闭或「结束语音」均停止实时模式并释放麦克风。若 Windows 已开启减少动画，球以静态样式呈现，状态文字仍会更新。
