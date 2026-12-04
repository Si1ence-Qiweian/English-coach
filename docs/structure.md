# 文件结构

```text
English-coach/
  assets/                   Voca 原始图标与 Windows ICO
  main.cjs                  Electron 窗口、权限与生命周期
  preload.cjs               隔离的桌面菜单与窗口主题桥接
  launcher.cjs              语音环境解析、后端进程管理
  start-windows.ps1         源码版桌面启动入口
  backend/                  运行时服务与前端资源
    coach.py                对话、复盘、转写和 HTTP 服务
    connections.py          模型接口、配置与密钥保护
    chats.py                SQLite 聊天存储与归档
    voices.py               已安装音色管理和热切换
    market.py               PiperHub 目录、后台下载与安装验证
    index.html              聊天与实时语音主页面
    ui.css / ui.js          视觉系统与设置导航
    connection-ui.js        模型连接设置
    chat-ui.js              聊天自动保存与归档界面
    voice-ui.js             试听与实时音色切换
    market-ui.js            音色搜索、试听、下载与管理
  tests/
    test-launcher.cjs       环境与桌面启动器测试
    backend/                Python 后端测试与语音状态模拟
  tools/                    构建、诊断和 Electron 集成检查
  installer/                NSIS 安装脚本、来源及依赖锁
  docs/                     使用、开发与发布文档
    releases/               每个公开版本的变更与验收范围
    screenshots/            文档使用的界面截图
  LICENSE                   项目 GPL-3.0-or-later 许可证文本
  THIRD_PARTY_NOTICES.md     第三方组件与模型说明
```

本地生成内容与源码分开：`build/` 保存运行时、模型与测试临时数据，`outputs/` 保存截图和诊断，`dist/<版本>/` 保存发布附件。安装器的 `payload/`、`runtime/`、`vendor/` 也是构建输入。这些目录均不提交 Git。

运行标准测试：在项目根目录执行 `npm test`。仅需 Node.js 与 Python 3.12，不需要安装模型。实际语音与 Electron 集成检查脚本位于 `tools/test-*.cjs`，相关环境准备见开发指南。
