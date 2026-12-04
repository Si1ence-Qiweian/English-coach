# 内置语音环境

新版安装器强制包含独立语音包。安装后不需要用户安装 Python、执行 pip、下载 Whisper 或挑选旧项目目录。对话模型仍需选择云端 API 或已有 Ollama；本包不包含 Ollama 和大语言模型权重。

## 包含内容

- CPython 3.12.9 Windows x64 嵌入式运行时。
- faster-whisper 1.2.1、Piper 1.9.0、PyAV 18.1.1；传递依赖和 wheel SHA-256 记录在 `installer/voice-requirements.lock`。
- CPU/int8 Whisper base.en 固定版本模型，不依赖用户 Hugging Face 缓存。
- Kristin medium 默认美式英语音色，随包携带 MODEL_CARD；该说明标注 LibriVox 公共领域数据、从头训练。
- 微软官方 VC++ 应用本地 DLL，不安装或更改系统 VC++ 运行库。
- 组件许可证、下载来源、依赖报告和完整文件 SHA-256 清单。

## 构建

构建机需要 Windows x64、Python 3.12 x64 和 7-Zip。联网只发生在构建阶段，用户安装时无需下载语音组件。

```powershell
py -3.12 tools/build-voice.py
```

构建脚本下载并校验 Python、微软运行库，安装锁定 wheel 到独立目录，获取固定提交的语音模型，实际合成并转写英文，再生成：

- `build/voice-engine/`：可移动语音运行目录。
- `installer/vendor/voice-engine.zip`：安装器内置压缩包。
- `installer/voice-bundle.json`：压缩包大小与 SHA-256。

首次建立依赖锁后，后续构建使用 `--require-hashes`。下载中断等情况可使用 `--resume` 继续同一构建；只有本构建器标记过的目录允许继续。若更换依赖版本，请使用新的 `--output` 目录并重新生成和审核锁文件。

```powershell
py -3.12 tools/build-voice.py --resume
node tools/check-bundled.cjs build/voice-engine
```

源代码启动时会优先查找 `build/voice-engine`。安装版从安装目录下的 `voice-engine` 查找，自动设置本地 ASR 路径和 eSpeak 数据位置。保留旧 `.venv/voices` 目录作为开发兼容入口。

## 安装器

先完成上述构建，再按 development.md 准备应用 payload 和 Electron 运行时并调用 NSIS。语音包不存在时编译会失败，避免误生成仍要求用户准备语音目录的安装包。

安装器先校验语音 ZIP，再解压到 `$INSTDIR/voice-engine` 并逐项校验文件。安装过程中不执行 pip、不下载语音模型。卸载移除内置环境，聊天数据库与下载到用户目录的个人数据继续保留。

## Windows 实测边界

已验证：独立嵌入式 Python 启动；最小 PATH 下合成和识别；VC++ DLL 来自包内；中文和空格目录的迁移；通过真实 HTTP 后端生成 WAV 再转写；安装器使用的解压及逐文件校验。

本机验证不等于干净虚拟机验收。真实麦克风、扬声器播放、开口打断，以及干净 Windows 上的完整安装向导仍需单独验收。示例对话模型使用本机模拟服务，语音合成和识别使用真实内置模型。

本地测试安装包未经签名，仅用于本机检查；未上传或发布。对外分发前需完成项目和所有组件、模型的许可证与相应源码交付核对。
