Target amd64-unicode
Unicode true
ManifestDPIAware true
RequestExecutionLevel user
SetCompressor /SOLID lzma
SetCompressorDictSize 16
!include "MUI2.nsh"
!include "LogicLib.nsh"
!include "build.nsh"

!define PRODUCT "Teach me, Agent"
!define UNINSTALL "Software\Microsoft\Windows\CurrentVersion\Uninstall\TeachMeAgent"
Name "${PRODUCT}"
BrandingText "${PRODUCT}  ${APP_VERSION}"
OutFile "TeachMeAgentPackage.exe"
InstallDir "$LOCALAPPDATA\Programs\TeachMeAgent"
VIProductVersion "${APP_VERSION}.0"
VIAddVersionKey "FileDescription" "Teach me, Agent Setup"
VIAddVersionKey "FileVersion" "${APP_VERSION}"
VIAddVersionKey "ProductName" "${PRODUCT}"
VIAddVersionKey "ProductVersion" "${APP_VERSION}"
VIAddVersionKey "LegalCopyright" "Teach me, Agent contributors"

!define MUI_ICON "app.ico"
!define MUI_UNICON "app.ico"
!define MUI_WELCOMEFINISHPAGE_BITMAP "wizard.bmp"
!define MUI_UNWELCOMEFINISHPAGE_BITMAP "wizard.bmp"
!define MUI_ABORTWARNING
!define MUI_WELCOMEPAGE_TEXT "$(Welcome)"
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_INSTFILES
!define MUI_FINISHPAGE_TEXT "$(Ready)"
!define MUI_FINISHPAGE_RUN "$INSTDIR\TeachMeAgent.exe"
!define MUI_FINISHPAGE_RUN_PARAMETERS "--welcome"
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_UNPAGE_FINISH
!insertmacro MUI_LANGUAGE "SimpChinese"
!insertmacro MUI_LANGUAGE "English"

LangString Welcome ${LANG_SIMPCHINESE} "桌面伴学与指引工作台将安装到当前账户，桌面和开始菜单会添加快捷方式。$\r$\n$\r$\n安装过程无需联网。内置命令行可直接使用，Agent 技能可在安装后按需配置。$\r$\n$\r$\n点击「安装」继续。"
LangString Welcome ${LANG_ENGLISH} "Install the desktop App and guide editor for this account, with shortcuts on the desktop and Start menu.$\r$\n$\r$\nThe installer works offline and includes the CLI. You can set up your Agent skill later.$\r$\n$\r$\nClick Install to continue."
LangString Ready ${LANG_SIMPCHINESE} "打开应用后，点击「指引工作台」即可练习标注。$\r$\n$\r$\n需要实时教学时，点击「复制连接说明」，发给你正在使用的 Agent。"
LangString Ready ${LANG_ENGLISH} "Open the App and choose 指引工作台 to practice annotations offline.$\r$\n$\r$\nFor a live lesson, click 复制连接说明 and send the instructions to your Agent."
LangString CloseFirst ${LANG_SIMPCHINESE} "请先退出 Teach me, Agent，再重试。"
LangString CloseFirst ${LANG_ENGLISH} "Close Teach me, Agent before continuing."

!macro CheckRunning
  SetShellVarContext current
  SetRegView 64
  ${If} ${FileExists} "$INSTDIR\TeachMeAgent.exe"
    retry:
    ClearErrors
    FileOpen $0 "$INSTDIR\TeachMeAgent.exe" a
    ${If} ${Errors}
      MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "$(CloseFirst)" /SD IDCANCEL IDRETRY retry
      SetErrorLevel 2
      Abort
    ${EndIf}
    FileClose $0
  ${EndIf}
!macroend

Section "Teach me, Agent"
  !insertmacro CheckRunning
  SetOutPath "$INSTDIR"
  File /r "payload\*"
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  CreateShortcut "$SMPROGRAMS\Teach me, Agent.lnk" "$INSTDIR\TeachMeAgent.exe"
  CreateShortcut "$DESKTOP\Teach me, Agent.lnk" "$INSTDIR\TeachMeAgent.exe"
  WriteRegStr HKCU "${UNINSTALL}" "DisplayName" "${PRODUCT}"
  WriteRegStr HKCU "${UNINSTALL}" "DisplayVersion" "${APP_VERSION}"
  WriteRegStr HKCU "${UNINSTALL}" "Publisher" "Teach me, Agent"
  WriteRegStr HKCU "${UNINSTALL}" "DisplayIcon" "$INSTDIR\TeachMeAgent.exe"
  WriteRegStr HKCU "${UNINSTALL}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${UNINSTALL}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegStr HKCU "${UNINSTALL}" "QuietUninstallString" '"$INSTDIR\Uninstall.exe" /S'
  WriteRegDWORD HKCU "${UNINSTALL}" "EstimatedSize" ${SIZE_KB}
  WriteRegDWORD HKCU "${UNINSTALL}" "NoModify" 1
  WriteRegDWORD HKCU "${UNINSTALL}" "NoRepair" 1
SectionEnd

Section "Uninstall"
  !insertmacro CheckRunning
  Delete "$DESKTOP\Teach me, Agent.lnk"
  Delete "$SMPROGRAMS\Teach me, Agent.lnk"
  !include "remove.nsh"
  Delete "$INSTDIR\Uninstall.exe"
  RMDir "$INSTDIR"
  DeleteRegKey HKCU "${UNINSTALL}"
SectionEnd
