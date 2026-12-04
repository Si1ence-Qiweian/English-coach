# Voca · Windows 英语口语陪练 v1.0.0-beta.2

开发工作区已支持 [PiperHub 音色市场](docs/voice-market.md)：搜索、试听、后台下载、取消、应用和删除。保留本地 Piper，下载后可离线朗读；第二版预发布包含这些更新。

已支持 [音色实时切换](docs/voice-switching.md)：在设置或实时语音浮层选择已安装 Piper 音色，试听、切换和恢复选择无需重启。

聊天文字、草稿、自定义情景与复盘现已支持本机自动保存，提供最近练习、归档恢复、Markdown 导出与删除。详见 [聊天保存与归档](docs/chat-history.md)。不保存录音。

开发中：在「设置 → 模型连接」选择本地 Ollama 或 OpenAI 兼容云端 API，支持连接测试、模型列表和 Windows 加密保存密钥。切换保留当前对话，详见 [模型连接指南](docs/model-connections.md)。语音识别和朗读仍在本地运行；使用云端时，对话和复盘所需文字会发送给用户选择的服务。新版安装器已接入独立语音环境，构建与验证见 [内置语音环境](docs/bundled-voice.md)。

使用本地 Ollama 或用户配置的 OpenAI 兼容 API 练习英语口语，Whisper 和 Piper 在本机完成转写与朗读，支持实时语音、开口打断及练习后的表达建议。本地模式无需 API Key；云端模式会向所选服务发送对话和复盘所需文字。首次安装、下载依赖和模型需要联网。

v0.5 采用深色工作区布局，侧栏选择场景，主区在对话和复盘间切换。实时语音在独立浮层显示麦克风、转写和朗读状态；关闭浮层会停止麦克风和播放。

**第一次装？** 看 [Windows 从零安装指南](docs/windows-install.md)。不需要已有的陪练项目，也不用为了使用安装版而安装 Node.js。新版内置安装包包含 Electron、Python、Whisper、Piper 和默认音色；对话模型仍需配置云端 API 或本地 Ollama。旧 v0.5.0 安装包仍需手动准备语音环境。

**想改代码？** 看 [开发、测试与重新打包](docs/development.md)。

安装包和模型权重不放在 Git 源码历史里。下载文件如已发布，请去 [GitHub Releases](https://github.com/Si1ence-Qiweian/English-coach/releases)；没有安装包时也可按开发指南使用源码启动或打包。

## 第二版预发布

当前版本为 **v1.0.0-beta.2**，用于 Windows x64 功能测试。[发布说明](docs/releases/v1.0.0-beta.2.md) 列出已完成能力及尚未验收的项目；下载见 [GitHub Releases](https://github.com/Si1ence-Qiweian/English-coach/releases)。

- [文件结构](docs/structure.md)
- [开发与测试](docs/development.md)
- [第三方组件说明](THIRD_PARTY_NOTICES.md)

## 授权

本项目自身源码以 **GPL-3.0-or-later** 发布，详见 [LICENSE](LICENSE)。第三方运行时、组件和模型保留各自许可，不因本项目授权而改变。
