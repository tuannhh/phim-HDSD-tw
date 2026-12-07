; Bộ cài THỬ rất nhỏ, dùng đúng file chan-cai-de.isi của bộ cài thật, chỉ để thử chặn cài đè bản cũ (bẫy #41).
; Không dùng để phát hành. Chạy qua installer\thu-chan-cai-de.ps1.
#ifndef AppVersion
  #define AppVersion "1.2.1"
#endif
#ifndef OutDir
  #define OutDir "..\dist-installer\thu-chan"
#endif

[Setup]
AppId={{94115128-44C9-498C-9A61-E7A392A68EC9}
AppName=TW Film Agent (test)
AppVersion={#AppVersion}
DefaultDirName={tmp}\thu-chan-dich
PrivilegesRequired=lowest
OutputDir={#OutDir}
OutputBaseFilename=thu-{#AppVersion}
; không ghi khoá gỡ cài đặt: không làm đổi số bản máy đang có
Uninstallable=no
CreateUninstallRegKey=no
DisableDirPage=yes
DisableProgramGroupPage=yes
DisableReadyPage=yes
DisableFinishedPage=yes

[Files]
Source: "thu-chan-cai-de.iss"; DestDir: "{app}"

[Code]
const
  NL = #13#10;

#include "chan-cai-de.isi"

function InitializeSetup(): Boolean;
begin
  Result := not BlockedByNewerVersion('{#AppVersion}');
end;
