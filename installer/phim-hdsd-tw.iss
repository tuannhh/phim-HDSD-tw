; Bộ cài Windows của Phim HDSD TW (Inno Setup 6). Không dịch tay: chạy `npm run build:installer`
; (tools/windows/build-installer.mjs chuẩn bị thư mục Stage rồi gọi ISCC với /DAppVersion /DStage /DOutDir).
;
; Bộ cài chép mã nguồn ứng dụng + kho logo/intro/outro MISA đã tải vào thư mục TW chọn, rồi chạy
; tools/windows/setup.ps1 -Yes -DataDir <thư mục cài> -FromInstaller để cài Node.js, ffmpeg, git, uv, Claude Code,
; thư viện npm, trình duyệt render, VieNeu-TTS và model giọng đọc (cần mạng).
; Mọi dữ liệu (phim, model, VieNeu) nằm trong thư mục cài: chọn ổ còn nhiều chỗ trống.

#ifndef AppVersion
  #define AppVersion "1.0.0"
#endif
#ifndef Stage
  #define Stage "..\dist-installer\stage"
#endif
#ifndef OutDir
  #define OutDir "..\dist-installer"
#endif

[Setup]
AppId={{94115128-44C9-498C-9A61-E7A392A68EC9}
AppName=Phim HDSD TW
AppVersion={#AppVersion}
AppVerName=Phim HDSD TW {#AppVersion}
AppPublisher=MISA - Technical Writer
DefaultDirName={code:DefaultDir}
DefaultGroupName=Phim HDSD TW
DisableProgramGroupPage=yes
; không cần quyền quản trị; winget tự hỏi quyền khi cài Node.js/ffmpeg
PrivilegesRequired=lowest
OutputDir={#OutDir}
OutputBaseFilename=PhimHDSD-TW-Setup-{#AppVersion}
SetupIconFile={#Stage}\app\assets\app.ico
UninstallDisplayIcon={app}\assets\app.ico
Compression=lzma2/max
SolidCompression=yes
WizardStyle=modern
DirExistsWarning=no
UsePreviousAppDir=yes
CloseApplications=no

[Languages]
Name: "vi"; MessagesFile: "compiler:Default.isl"

[Messages]
ButtonBack=< &Quay lại
ButtonNext=&Tiếp >
ButtonInstall=&Cài đặt
ButtonCancel=Huỷ
ButtonFinish=&Hoàn tất
ButtonBrowse=&Chọn…
ButtonWizardBrowse=&Chọn…
ExitSetupTitle=Thoát cài đặt
ExitSetupMessage=Chưa cài xong. Thoát bây giờ thì ứng dụng chưa dùng được.%n%nVẫn thoát?
SetupWindowTitle=Cài đặt %1
WelcomeLabel1=Cài đặt [name]
WelcomeLabel2=Bộ cài sẽ cài [name/ver] và các phần mềm cần thiết: Node.js, ffmpeg, git, uv, Claude Code, Remotion, VieNeu-TTS và model giọng đọc.%n%nMáy cần có mạng. Lần đầu mất khoảng 10–20 phút.
SelectDirLabel3=Ứng dụng, phim đang làm, phim thành phẩm, VieNeu-TTS và model giọng đọc đều nằm trong thư mục này (cần khoảng 8 GB). Nên chọn ổ còn nhiều chỗ trống.
SelectDirBrowseLabel=Bấm Tiếp để dùng thư mục này, hoặc bấm Chọn… để chọn thư mục khác.
SelectDirDesc=Chọn nơi cài Phim HDSD TW
SelectDirLabel1=Cài [name] vào thư mục:
SelectTasksDesc=Tuỳ chọn thêm
SelectTasksLabel2=Chọn những việc bộ cài làm thêm, rồi bấm Tiếp.
ReadyLabel1=Sẵn sàng cài [name].
ReadyLabel2a=Bấm Cài đặt. Sau khi chép file, một cửa sổ lệnh sẽ mở để cài phần mềm và thư viện; đừng đóng cửa sổ đó.
InstallingLabel=Đang cài [name]…
FinishedHeadingLabel=Đã cài xong [name]
FinishedLabel=Đã cài [name]. Mở ứng dụng bằng biểu tượng Phim HDSD TW. Lần đầu bấm "Đăng nhập Claude Code".%n%nNếu cửa sổ cài đặt báo còn mục chưa xong: chạy setup.cmd trong thư mục ứng dụng.
ClickFinish=Bấm Hoàn tất để đóng.

[Tasks]
Name: "desktopicon"; Description: "Tạo biểu tượng trên màn hình nền"
Name: "autostart"; Description: "Tự mở ứng dụng khi đăng nhập Windows"; Flags: unchecked

[Files]
Source: "{#Stage}\app\*"; DestDir: "{app}"; Flags: recursesubdirs createallsubdirs ignoreversion
; kho logo/intro/outro MISA đã tải sẵn: không ghi đè bản TW đã cập nhật
Source: "{#Stage}\data\*"; DestDir: "{app}\data"; Flags: recursesubdirs createallsubdirs onlyifdoesntexist uninsneveruninstall skipifsourcedoesntexist

[Icons]
Name: "{autoprograms}\Phim HDSD TW"; Filename: "{app}\start.cmd"; WorkingDir: "{app}"; IconFilename: "{app}\assets\app.ico"; Flags: runminimized
Name: "{autoprograms}\Phim HDSD TW - cài lại thành phần"; Filename: "{app}\setup.cmd"; WorkingDir: "{app}"; IconFilename: "{app}\assets\app.ico"
Name: "{autodesktop}\Phim HDSD TW"; Filename: "{app}\start.cmd"; WorkingDir: "{app}"; IconFilename: "{app}\assets\app.ico"; Flags: runminimized; Tasks: desktopicon

[Run]
Filename: "powershell.exe"; Parameters: "-NoProfile -ExecutionPolicy Bypass -File ""{app}\tools\windows\setup.ps1"" -Yes -FromInstaller -DataDir ""{app}"""; WorkingDir: "{app}"; StatusMsg: "Đang cài phần mềm và thư viện (xem cửa sổ lệnh)…"; Flags: waituntilterminated; Tasks: not autostart
Filename: "powershell.exe"; Parameters: "-NoProfile -ExecutionPolicy Bypass -File ""{app}\tools\windows\setup.ps1"" -Yes -FromInstaller -Autostart -DataDir ""{app}"""; WorkingDir: "{app}"; StatusMsg: "Đang cài phần mềm và thư viện (xem cửa sổ lệnh)…"; Flags: waituntilterminated; Tasks: autostart
Filename: "{app}\start.cmd"; WorkingDir: "{app}"; Description: "Mở Phim HDSD TW"; Flags: postinstall nowait skipifsilent runminimized

[UninstallRun]
; tắt tự mở khi đăng nhập nếu đó là của bản này. Chế độ chạy khi bật máy (cần quyền quản trị) thì TW tắt ở Thiết lập trước khi gỡ.
Filename: "{cmd}"; Parameters: "/c node tools\autostart.mjs off-mine";WorkingDir: "{app}"; Flags: runhidden; RunOnceId: "autostart-off"

[UninstallDelete]
; phần cài thêm sinh lại được; GIỮ data\, output\, hf-cache\ (phim và model của TW)
Type: filesandordirs; Name: "{app}\node_modules"
Type: filesandordirs; Name: "{app}\web\dist"
Type: filesandordirs; Name: "{app}\VieNeu-TTS"

[Code]
// Thư mục mặc định: ổ (không phải ổ hệ thống) còn nhiều chỗ trống nhất, tối thiểu 10 GB; không có thì ổ hệ thống.
function DefaultDir(Param: String): String;
var
  I: Integer;
  Drive, Sys: String;
  Free, Total, Best: Int64;
begin
  Sys := Uppercase(Copy(ExpandConstant('{sd}'), 1, 1));
  Result := ExpandConstant('{sd}') + '\PhimHDSD';
  Best := 10 * Int64(1024) * 1024 * 1024;
  for I := Ord('C') to Ord('Z') do
  begin
    Drive := Chr(I);
    if (Drive <> Sys) and DirExists(Drive + ':\') then
      if GetSpaceOnDisk64(Drive + ':\', Free, Total) and (Free > Best) then
      begin
        Best := Free;
        Result := Drive + ':\PhimHDSD';
      end;
  end;
end;
