Unicode true
RequestExecutionLevel user
Name "小七的英语口语陪练"
!ifndef OUT
!define OUT "Speaking-Coach-Setup.exe"
!endif
OutFile "${OUT}"
InstallDir "$LOCALAPPDATA\Programs\XiaoqiSpeakingCoach"
BrandingText "Speaking Coach 0.5.0"
!ifdef PACKED_RUNTIME
SetCompressor zlib
!else
SetCompressor /SOLID lzma
!endif
ShowInstDetails show
ShowUninstDetails show
!include "MUI2.nsh"
!include "LogicLib.nsh"
!include "x64.nsh"

!define MUI_ABORTWARNING
!define MUI_WELCOMEPAGE_TITLE "安装英语口语陪练"
!ifdef OFFLINE_RUNTIME
!define MUI_WELCOMEPAGE_TEXT "此包自带 Electron，不用联网下载运行时。应用会复用你已装好的 Ollama、Whisper 和 Piper，不改现有项目或模型。"
!else
!define MUI_WELCOMEPAGE_TEXT "此安装程序会下载并验证 Electron，再安装到当前 Windows 用户。会复用你的 Ollama、Whisper 和 Piper，不会重复下载模型。"
!endif
!define MUI_FINISHPAGE_RUN "$INSTDIR\runtime\electron.exe"
!define MUI_FINISHPAGE_RUN_PARAMETERS "$\"$INSTDIR\app$\""
!define MUI_FINISHPAGE_RUN_TEXT "打开英语口语陪练"
!define MUI_FINISHPAGE_RUN_NOTCHECKED

!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_COMPONENTS
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "SimpChinese"

VIProductVersion "0.5.0.0"
VIAddVersionKey /LANG=${LANG_SIMPCHINESE} "ProductName" "英语口语陪练"
VIAddVersionKey /LANG=${LANG_SIMPCHINESE} "FileDescription" "英语口语陪练安装程序"
VIAddVersionKey /LANG=${LANG_SIMPCHINESE} "FileVersion" "0.5.0"
VIAddVersionKey /LANG=${LANG_SIMPCHINESE} "LegalCopyright" "Speaking Coach"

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

Section "口语陪练（必选）" Core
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
      File /r "runtime\*.*"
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

  IfFileExists "$INSTDIR\runtime\electron.exe" runtimeOK
  Abort "Electron executable missing."
  runtimeOK:
  SetOutPath "$INSTDIR\app"
  File /r "payload\app\*.*"

  SetOutPath "$INSTDIR"
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  WriteRegStr HKCU "${UNINST_KEY}" "DisplayName" "小七的英语口语陪练"
  WriteRegStr HKCU "${UNINST_KEY}" "DisplayVersion" "0.5.0"
  WriteRegStr HKCU "${UNINST_KEY}" "Publisher" "Speaking Coach"
  WriteRegStr HKCU "${UNINST_KEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${UNINST_KEY}" "DisplayIcon" "$INSTDIR\runtime\electron.exe"
  WriteRegStr HKCU "${UNINST_KEY}" "UninstallString" '$\"$INSTDIR\Uninstall.exe$\"'
  WriteRegDWORD HKCU "${UNINST_KEY}" "NoModify" 1
  WriteRegDWORD HKCU "${UNINST_KEY}" "NoRepair" 1
  CreateDirectory "$SMPROGRAMS\英语口语陪练"
  CreateShortCut "$SMPROGRAMS\英语口语陪练\英语口语陪练.lnk" "$INSTDIR\runtime\electron.exe" '$\"$INSTDIR\app$\"'
  CreateShortCut "$SMPROGRAMS\英语口语陪练\卸载.lnk" "$INSTDIR\Uninstall.exe"
SectionEnd

Section /o "创建桌面快捷方式" Desk
  SetShellVarContext current
  SetOutPath "$INSTDIR"
  CreateShortCut "$DESKTOP\英语口语陪练.lnk" "$INSTDIR\runtime\electron.exe" '$\"$INSTDIR\app$\"'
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
  Delete "$SMPROGRAMS\英语口语陪练\英语口语陪练.lnk"
  Delete "$SMPROGRAMS\英语口语陪练\卸载.lnk"
  RMDir "$SMPROGRAMS\英语口语陪练"
  Delete "$DESKTOP\英语口语陪练.lnk"

  ClearErrors
  RMDir /r "$INSTDIR\app"
  RMDir /r "$INSTDIR\runtime"
  IfErrors 0 removed
  MessageBox MB_ICONEXCLAMATION "部分文件仍被占用。请先关闭桌面陪练，再运行卸载。"
  Abort
  removed:
  DeleteRegKey HKCU "${UNINST_KEY}"
  Delete "$INSTDIR\speaking-coach.install"
  Delete "$INSTDIR\Uninstall.exe"
  RMDir "$INSTDIR"
SectionEnd
