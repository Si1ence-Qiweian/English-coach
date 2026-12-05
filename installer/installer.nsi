Unicode true
RequestExecutionLevel user
Name "Voca"
!ifndef OUT
!define OUT "Voca-Setup.exe"
!endif
OutFile "${OUT}"
!ifndef APP_VERSION
!define APP_VERSION "1.0.0-rc.1"
!endif
InstallDir "$LOCALAPPDATA\Programs\XiaoqiSpeakingCoach"
BrandingText "Voca ${APP_VERSION}"
SetCompressor zlib
ShowInstDetails show
ShowUninstDetails show
!include "MUI2.nsh"
!include "LogicLib.nsh"
!include "x64.nsh"

!define MUI_ICON "..\assets\voca.ico"
!define MUI_UNICON "..\assets\voca.ico"
!define MUI_ABORTWARNING
!define MUI_WELCOMEPAGE_TITLE "安装 Voca"
!ifdef OFFLINE_RUNTIME
!define MUI_WELCOMEPAGE_TEXT "此包内置 Electron、Python、Whisper、Piper 和默认英语音色。安装后可直接使用语音；对话模型可选云端 API 或本地 Ollama。"
!else
!define MUI_WELCOMEPAGE_TEXT "此安装程序下载并验证 Electron，语音环境已内置。无需单独安装 Python 或语音模型；对话可选云端 API 或本地 Ollama。"
!endif
!define MUI_FINISHPAGE_RUN "$INSTDIR\runtime\Voca.exe"
!define MUI_FINISHPAGE_RUN_PARAMETERS "$\"$INSTDIR\app$\""
!define MUI_FINISHPAGE_RUN_TEXT "打开 Voca"
!define MUI_FINISHPAGE_RUN_NOTCHECKED

!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_COMPONENTS
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "SimpChinese"

VIProductVersion "1.0.0.3"
VIAddVersionKey /LANG=${LANG_SIMPCHINESE} "ProductName" "Voca"
VIAddVersionKey /LANG=${LANG_SIMPCHINESE} "FileDescription" "Voca 安装程序"
VIAddVersionKey /LANG=${LANG_SIMPCHINESE} "FileVersion" "${APP_VERSION}"
VIAddVersionKey /LANG=${LANG_SIMPCHINESE} "LegalCopyright" "Voca contributors"

!define UNINST_KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\XiaoqiSpeakingCoach"

Function .onInit
  SetShellVarContext current
  ${IfNot} ${RunningX64}
    MessageBox MB_ICONSTOP "此安装包需要 64 位 Windows。"
    Abort
  ${EndIf}
  IfFileExists "$INSTDIR\*.*" 0 safe
  IfFileExists "$INSTDIR\speaking-coach.install" safe 0
  MessageBox MB_ICONSTOP "目标目录已被其他文件使用。为避免覆盖，安装未开始。$\r$\n$INSTDIR"
  Abort
  safe:
FunctionEnd

Section "Voca（必选）" Core
  SectionIn RO
  SetShellVarContext current
  InitPluginsDir
  SetOutPath "$INSTDIR"
  ClearErrors
  File /oname=speaking-coach.install "install-marker.txt"
  IfErrors 0 owned
  IfFileExists "$INSTDIR\speaking-coach.install" owned 0
  Abort "无法创建安全安装目录。"
  owned:

  !ifdef OFFLINE_RUNTIME
    !ifdef PACKED_RUNTIME
      SetOutPath "$PLUGINSDIR"
      File "install-runtime.ps1"
      File "runtime-meta.json"
      SetCompress off
      File "vendor\electron-v45.6.1-win32-x64.zip"
      SetCompress auto
      DetailPrint "正在解压安装包内的 Electron，不访问网络。"
      nsExec::ExecToLog '"$SYSDIR\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -ExecutionPolicy Bypass -File "$PLUGINSDIR\install-runtime.ps1" -Destination "$INSTDIR\runtime" -Metadata "$PLUGINSDIR\runtime-meta.json" -Offline'
      Pop $0
      StrCmp $0 "0" unpackOK
      MessageBox MB_ICONSTOP "安装包内的运行时无法验证或解压。请检查磁盘剩余空间。"
      Abort "Bundled Electron could not be unpacked ($0)."
      unpackOK:
    !else
      SetOutPath "$INSTDIR\runtime"
      File /r /x electron.exe "runtime\*.*"
    !endif
  !else
    SetOutPath "$PLUGINSDIR"
    File "install-runtime.ps1"
    File "runtime-meta.json"
    DetailPrint "正在准备 Electron 运行时。第一次下载可能需要几分钟。"
    nsExec::ExecToLog '"$SYSDIR\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -ExecutionPolicy Bypass -File "$PLUGINSDIR\install-runtime.ps1" -Destination "$INSTDIR\runtime" -Metadata "$PLUGINSDIR\runtime-meta.json"'
    Pop $0
    StrCmp $0 "0" onlineOK
    MessageBox MB_ICONSTOP "Electron 下载或安装没成功。请检查网络能否访问 GitHub，之后重新运行这个安装程序。你现有的陪练和模型没有改动。"
    Abort "Electron runtime was not installed ($0)."
    onlineOK:
  !endif

  SetOutPath "$INSTDIR\runtime"
  File /oname=Voca.exe "runtime\Voca.exe"
  Delete "$INSTDIR\runtime\electron.exe"
  IfFileExists "$INSTDIR\runtime\Voca.exe" runtimeOK
  Abort "Electron executable missing."
  runtimeOK:
  SetOutPath "$PLUGINSDIR"
  File "install-voice.ps1"
  File "voice-bundle.json"
  SetCompress off
  File "vendor\voice-engine.zip"
  SetCompress auto
  DetailPrint "正在安装并校验内置语音环境…"
  nsExec::ExecToLog '"$SYSDIR\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -ExecutionPolicy Bypass -File "$PLUGINSDIR\install-voice.ps1" -Destination "$INSTDIR\voice-engine" -Metadata "$PLUGINSDIR\voice-bundle.json"'
  Pop $0
  StrCmp $0 "0" voiceOK
  MessageBox MB_ICONSTOP "内置语音环境校验失败，请重新安装。"
  Abort "Bundled voice environment was not installed."
  voiceOK:
  SetOutPath "$INSTDIR\app"
  File /r "payload\app\*.*"

  SetOutPath "$INSTDIR"
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  WriteRegStr HKCU "${UNINST_KEY}" "DisplayName" "Voca"
  WriteRegStr HKCU "${UNINST_KEY}" "DisplayVersion" "${APP_VERSION}"
  WriteRegStr HKCU "${UNINST_KEY}" "Publisher" "Voca contributors"
  WriteRegStr HKCU "${UNINST_KEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${UNINST_KEY}" "DisplayIcon" "$INSTDIR\runtime\Voca.exe"
  WriteRegStr HKCU "${UNINST_KEY}" "UninstallString" '$\"$INSTDIR\Uninstall.exe$\"'
  WriteRegDWORD HKCU "${UNINST_KEY}" "NoModify" 1
  WriteRegDWORD HKCU "${UNINST_KEY}" "NoRepair" 1
  Delete "$SMPROGRAMS\英语口语陪练\英语口语陪练.lnk"
  Delete "$SMPROGRAMS\英语口语陪练\卸载.lnk"
  RMDir "$SMPROGRAMS\英语口语陪练"
  Delete "$DESKTOP\英语口语陪练.lnk"
  CreateDirectory "$SMPROGRAMS\Voca"
  CreateShortCut "$SMPROGRAMS\Voca\Voca.lnk" "$INSTDIR\runtime\Voca.exe" '$\"$INSTDIR\app$\"' '$INSTDIR\app\assets\voca.ico' 0
  CreateShortCut "$SMPROGRAMS\Voca\卸载.lnk" "$INSTDIR\Uninstall.exe"
SectionEnd

Section /o "创建桌面快捷方式" Desk
  SetShellVarContext current
  SetOutPath "$INSTDIR"
  CreateShortCut "$DESKTOP\Voca.lnk" "$INSTDIR\runtime\Voca.exe" '$\"$INSTDIR\app$\"' '$INSTDIR\app\assets\voca.ico' 0
SectionEnd

Function un.onInit
  SetShellVarContext current
  StrCmp "$INSTDIR" "$LOCALAPPDATA\Programs\XiaoqiSpeakingCoach" 0 fail
  IfFileExists "$INSTDIR\speaking-coach.install" done fail
  fail:
    MessageBox MB_ICONSTOP "安装目录不匹配，未移除任何文件。"
    Abort
  done:
FunctionEnd

Section "Uninstall"
  SetShellVarContext current
  SetOutPath "$TEMP"
  Delete "$SMPROGRAMS\Voca\Voca.lnk"
  Delete "$SMPROGRAMS\Voca\卸载.lnk"
  RMDir "$SMPROGRAMS\Voca"
  Delete "$DESKTOP\Voca.lnk"

  ClearErrors
  RMDir /r "$INSTDIR\app"
  RMDir /r "$INSTDIR\runtime"
  RMDir /r "$INSTDIR\voice-engine"
  IfErrors 0 removed
  MessageBox MB_ICONEXCLAMATION "部分文件仍被占用。请先关闭桌面陪练，再运行卸载。"
  Abort
  removed:
  DeleteRegKey HKCU "${UNINST_KEY}"
  Delete "$INSTDIR\speaking-coach.install"
  Delete "$INSTDIR\Uninstall.exe"
  RMDir "$INSTDIR"
SectionEnd
