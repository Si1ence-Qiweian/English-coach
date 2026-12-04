# 英语口语陪练 · Windows 桌面版 v0.5.0

使用本机 Ollama、Whisper 和 Piper 练习英语口语，支持实时语音、在教练朗读时开口打断，以及练习后的表达建议。对话和录音不会由应用自动上传，无需 API Key。首次安装、下载依赖和模型需要联网。

v0.5 采用深色工作区布局，侧栏选择场景，主区在对话和复盘间切换。实时语音在独立浮层显示麦克风、转写和朗读状态；关闭浮层会停止麦克风和播放。

**第一次装？** 看 [Windows 从零安装指南](docs/windows-install.md)。不需要已有的陪练项目，也不用为了使用安装版而安装 Node.js。安装包内置 Electron 的「离线版」仍然需要另行安装 Python、Ollama 和语音模型，并不等于全离线部署。

**想改代码？** 看 [开发、测试与重新打包](docs/development.md)。

安装包和模型权重不放在 Git 源码历史里。下载文件如已发布，请去 [GitHub Releases](https://github.com/Si1ence-Qiweian/English-coach/releases)；没有安装包时也可按开发指南使用源码启动或打包。
