; Bộ cài THỬ rất nhỏ, dùng đúng tat-app-dang-chay.isi của bộ cài thật: cài đè khi node.exe trong thư mục cài đang chạy (bẫy #63).
; Không dùng để phát hành. Chạy qua installer\thu-tat-app.ps1. /DKhongTat=1 dựng bản không tắt app (để tái hiện lỗi).
#ifndef OutDir
  #define OutDir "..\dist-installer\thu-tat"
#endif
#ifndef NodeExe
  #define NodeExe "C:\Program Files\nodejs\node.exe"
#endif

[Setup]
AppId={{3C0E7A51-9B2D-4F7E-8E61-2D5B7A0C9F14}
AppName=TW Film Agent (thu tat app)
AppVersion=1.0.0
DefaultDirName={tmp}\thu-tat-dich
PrivilegesRequired=lowest
OutputDir={#OutDir}
#ifdef KhongTat
OutputBaseFilename=thu-tat-khong
#else
OutputBaseFilename=thu-tat-co
#endif
Uninstallable=no
CreateUninstallRegKey=no
CloseApplications=no
DisableDirPage=yes
DisableProgramGroupPage=yes
DisableReadyPage=yes
DisableFinishedPage=yes

[Files]
Source: "{#NodeExe}"; DestDir: "{app}\runtime\node"; Flags: ignoreversion

[Code]
#include "tat-app-dang-chay.isi"

function PrepareToInstall(var NeedsRestart: Boolean): String;
begin
  Result := '';
#ifndef KhongTat
  StopRunningApp(ExpandConstant('{app}'));
#endif
end;
