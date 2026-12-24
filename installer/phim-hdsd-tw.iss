; Bộ cài Windows của TW Film Agent (Inno Setup 6). Không dịch tay: chạy `npm run build:installer`
; (tools/windows/build-installer.mjs chuẩn bị mã nguồn, ffmpeg, VieNeu-TTS, model rồi gọi ISCC với các /D bên dưới).
;
; Bộ cài:
;   1. Kiểm tra máy trước khi cài: Windows 10 1809+ 64-bit, RAM, số luồng CPU, dung lượng ổ trống ở thư mục chọn.
;   2. Chép mã nguồn, giao diện đã build (web\dist), thư viện npm gồm Remotion + trình duyệt render (node_modules\),
;      kho logo/intro/outro MISA, ffmpeg (bin\), VieNeu-TTS mang theo được (VieNeu-TTS\) và model (hf-cache\),
;      Node.js (runtime\node\, kèm npm) và Git (runtime\git\, MinGit) — không cần winget.
;   3. Chạy tools/windows/setup.ps1 -Yes -DataDir <thư mục cài> -FromInstaller: cài Claude Code bằng npm đi kèm (cần mạng);
;      sửa đường dẫn Python của VieNeu theo thư mục cài, kiểm tra lại và đọc thử một câu.

#ifndef AppVersion
  #define AppVersion "1.0.0"
#endif
#ifndef Stage
  #define Stage "..\dist-installer\stage"
#endif
#ifndef OutDir
  #define OutDir "..\dist-installer"
#endif
#ifndef FfmpegVer
  #define FfmpegVer "?"
#endif
#ifndef VieneuTag
  #define VieneuTag "?"
#endif
#ifndef NodeVer
  #define NodeVer "?"
#endif
#ifndef GitVer
  #define GitVer "?"
#endif
#ifndef RemotionVer
  #define RemotionVer "?"
#endif
; Kênh phát hành (tools/channel.mjs): stable = bản chính thức, beta = bản thử nghiệm (số bản -rc.N).
; Bản Beta là ỨNG DỤNG RIÊNG cài song song với bản chính thức: AppId, tên, thư mục, biểu tượng, tên bộ cài riêng.
#ifndef Channel
  #define Channel "stable"
#endif
#if Channel == "beta"
  #define AppGuid "6F1D0C52-6A4B-4C1E-9E0B-2B7E5B1C8B21"
  #define AppTitle "TW Film Agent Beta"
  #define DirName "TWFilmAgentBeta"
  #define SetupPrefix "TWFilmAgent-Beta-Setup-"
#else
  #define AppGuid "94115128-44C9-498C-9A61-E7A392A68EC9"
  #define AppTitle "TW Film Agent"
  #define DirName "TWFilmAgent"
  #define SetupPrefix "TWFilmAgent-Setup-"
#endif

[Setup]
AppId={{{#AppGuid}}
AppName={#AppTitle}
AppVersion={#AppVersion}
AppVerName={#AppTitle} {#AppVersion}
AppPublisher=MISA - Technical Writer
DefaultDirName={code:DefaultDir}
DefaultGroupName={#AppTitle}
DisableProgramGroupPage=yes
; không cần quyền quản trị: Node.js, Git, ffmpeg, VieNeu đi kèm trong thư mục ứng dụng
PrivilegesRequired=lowest
; Windows 10 1809 trở lên, chỉ máy 64-bit
MinVersion=10.0.17763
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
; chỗ cho Claude Code cài sau khi chép file
ExtraDiskSpaceRequired=536870912
OutputDir={#OutDir}
OutputBaseFilename={#SetupPrefix}{#AppVersion}
SetupIconFile={#Stage}\app\assets\app.ico
UninstallDisplayIcon={app}\assets\app.ico
Compression=lzma2/max
SolidCompression=yes
LZMAUseSeparateProcess=yes
LZMANumBlockThreads=4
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
ButtonYes=&Có
ButtonNo=&Không
ButtonOK=OK
ExitSetupTitle=Thoát cài đặt
ExitSetupMessage=Chưa cài xong. Thoát bây giờ thì ứng dụng chưa dùng được.%n%nVẫn thoát?
WinVersionTooLowError={#AppTitle} cần %1 bản %2 trở lên. Không cài được trên máy này.
OnlyOnTheseArchitectures={#AppTitle} chỉ cài được trên Windows 64-bit. Không cài được trên máy này.
DiskSpaceWarningTitle=Không đủ dung lượng
DiskSpaceWarning=Cần ít nhất %1 KB trống để cài, ổ đã chọn chỉ còn %2 KB.%n%nVẫn tiếp tục?
SetupWindowTitle=Cài đặt %1
WelcomeLabel1=Cài đặt [name]
WelcomeLabel2=Bộ cài sẽ cài [name/ver], kèm sẵn Remotion {#RemotionVer} (thư viện dựng phim và trình duyệt render), ffmpeg {#FfmpegVer}, VieNeu-TTS {#VieneuTag}, model giọng đọc, Node.js {#NodeVer} và Git {#GitVer}. Chỉ Claude Code được tải khi cài (khoảng 200 MB).%n%nMáy cần có mạng. Lần đầu mất khoảng 5–10 phút.
SelectDirLabel3=Ứng dụng, phim đang làm, phim thành phẩm, VieNeu-TTS và model giọng đọc đều nằm trong thư mục này. Cần tối thiểu 15 GB trống, nên có 30 GB.
SelectDirBrowseLabel=Bấm Tiếp để dùng thư mục này, hoặc bấm Chọn… để chọn thư mục khác.
SelectDirDesc=Chọn nơi cài {#AppTitle}
SelectDirLabel1=Cài [name] vào thư mục:
SelectTasksDesc=Tuỳ chọn thêm
SelectTasksLabel2=Chọn những việc bộ cài làm thêm, rồi bấm Tiếp.
ReadyLabel1=Sẵn sàng cài [name].
ReadyLabel2a=Bấm Cài đặt. Sau khi chép file, một cửa sổ lệnh sẽ mở để cài phần mềm và thư viện; đừng đóng cửa sổ đó.
InstallingLabel=Đang cài [name]…
FinishedHeadingLabel=Đã cài xong [name]
FinishedLabel=Đã cài [name]. Mở ứng dụng bằng biểu tượng {#AppTitle}. Lần đầu bấm "Đăng nhập Claude Code".%n%nNếu cửa sổ cài đặt báo còn mục chưa xong: chạy "{#AppTitle} - cài lại thành phần" trong menu Start.
ClickFinish=Bấm Hoàn tất để đóng.

[Tasks]
Name: "desktopicon"; Description: "Tạo biểu tượng trên màn hình nền"
Name: "autostart"; Description: "Tự mở ứng dụng khi đăng nhập Windows"; Flags: unchecked

[InstallDelete]
; bản VieNeu/ffmpeg/thư viện npm kèm bộ cài thay hẳn bản cũ (kể cả bản tự clone, tự npm install của lần cài trước)
Type: filesandordirs; Name: "{app}\VieNeu-TTS"
Type: filesandordirs; Name: "{app}\bin"
Type: filesandordirs; Name: "{app}\node_modules"
Type: filesandordirs; Name: "{app}\web\dist"
; logo kèm sẵn đổi sang tên không dấu từ 2.1.3: dọn bản tên cũ
Type: filesandordirs; Name: "{app}\assets\logos"
Type: filesandordirs; Name: "{app}\runtime\node"
Type: filesandordirs; Name: "{app}\runtime\git"
#if Channel != "beta"
; biểu tượng mang tên cũ "Phim HDSD TW" (bản ≤ 1.1.1) — nay là TW Film Agent
Type: files; Name: "{autodesktop}\Phim HDSD TW.lnk"
Type: files; Name: "{autoprograms}\Phim HDSD TW.lnk"
Type: files; Name: "{autoprograms}\Phim HDSD TW - cài lại thành phần.lnk"
#endif

[Files]
Source: "{#Stage}\app\*"; DestDir: "{app}"; Flags: recursesubdirs createallsubdirs ignoreversion
; kho logo/intro/outro MISA đã tải sẵn: không ghi đè bản TW đã cập nhật
Source: "{#Stage}\data\*"; DestDir: "{app}\data"; Flags: recursesubdirs createallsubdirs onlyifdoesntexist uninsneveruninstall skipifsourcedoesntexist
#ifdef FfmpegSrc
Source: "{#FfmpegSrc}\*"; DestDir: "{app}\bin"; Flags: ignoreversion
#endif
#ifdef NodeSrc
Source: "{#NodeSrc}\*"; DestDir: "{app}\runtime\node"; Flags: recursesubdirs createallsubdirs ignoreversion
#endif
#ifdef GitSrc
Source: "{#GitSrc}\*"; DestDir: "{app}\runtime\git"; Flags: recursesubdirs createallsubdirs ignoreversion
#endif
#ifdef VcRedistSrc
; thư viện Microsoft Visual C++: doctor.mjs --fix cài khi máy thiếu/cũ (VieNeu cần 14.40+, bẫy #58)
Source: "{#VcRedistSrc}"; DestDir: "{app}\runtime"; DestName: "vc_redist.x64.exe"; Flags: ignoreversion
#endif
#ifdef VieneuSrc
Source: "{#VieneuSrc}\*"; DestDir: "{app}\VieNeu-TTS"; Excludes: "\.git\*"; Flags: recursesubdirs createallsubdirs ignoreversion
#endif
#ifdef HfSrc
; model: giữ khi gỡ (đỡ chép lại ~0,8 GB), không ghi đè nếu đã có
Source: "{#HfSrc}\*"; DestDir: "{app}\hf-cache\hub"; Excludes: "\.locks\*"; Flags: recursesubdirs createallsubdirs onlyifdoesntexist uninsneveruninstall
#endif

[Icons]
Name: "{autoprograms}\{#AppTitle}"; Filename: "{app}\start.cmd"; WorkingDir: "{app}"; IconFilename: "{app}\assets\app.ico"; Flags: runminimized
Name: "{autoprograms}\{#AppTitle} - cài lại thành phần"; Filename: "{app}\setup.cmd"; WorkingDir: "{app}"; IconFilename: "{app}\assets\app.ico"
Name: "{autodesktop}\{#AppTitle}"; Filename: "{app}\start.cmd"; WorkingDir: "{app}"; IconFilename: "{app}\assets\app.ico"; Flags: runminimized; Tasks: desktopicon

[Run]
Filename: "powershell.exe"; Parameters: "-NoProfile -ExecutionPolicy Bypass -File ""{app}\tools\windows\setup.ps1"" -Yes -FromInstaller -DataDir ""{app}"""; WorkingDir: "{app}"; StatusMsg: "Đang cài phần mềm và thư viện (xem cửa sổ lệnh)…"; Flags: waituntilterminated; Tasks: not autostart
Filename: "powershell.exe"; Parameters: "-NoProfile -ExecutionPolicy Bypass -File ""{app}\tools\windows\setup.ps1"" -Yes -FromInstaller -Autostart -DataDir ""{app}"""; WorkingDir: "{app}"; StatusMsg: "Đang cài phần mềm và thư viện (xem cửa sổ lệnh)…"; Flags: waituntilterminated; Tasks: autostart
Filename: "{app}\start.cmd"; WorkingDir: "{app}"; Description: "Mở {#AppTitle}"; Flags: postinstall nowait skipifsilent runminimized

[UninstallRun]
; tắt tự mở khi đăng nhập nếu đó là của bản này. Chế độ chạy khi bật máy (cần quyền quản trị) thì TW tắt ở Thiết lập trước khi gỡ.
Filename: "{cmd}"; Parameters: "/c if exist runtime\node\node.exe (runtime\node\node.exe tools\autostart.mjs off-mine) else (node tools\autostart.mjs off-mine)"; WorkingDir: "{app}"; Flags: runhidden; RunOnceId: "autostart-off"

[UninstallDelete]
; phần cài thêm sinh lại được; GIỮ data\, output\, hf-cache\ (phim và model của TW)
Type: filesandordirs; Name: "{app}\node_modules"
Type: filesandordirs; Name: "{app}\web\dist"
Type: filesandordirs; Name: "{app}\VieNeu-TTS"
Type: filesandordirs; Name: "{app}\bin"
; Node.js, Git đi kèm và Claude Code cài lúc setup
Type: filesandordirs; Name: "{app}\runtime"
; thư mục tạm của tính năng tự cập nhật (gói tải về, bản sao lưu)
Type: filesandordirs; Name: "{app}\.cap-nhat"

[Code]
const
  GB = 1073741824;
  MIN_RAM_GB = 8;
  MIN_CPU = 4;
  REC_CPU = 8;
  MIN_DISK_GB = 15;
  REC_DISK_GB = 30;
  NL = #13#10;

type
  TMemoryStatusEx = record
    dwLength: Cardinal;
    dwMemoryLoad: Cardinal;
    ullTotalPhys: Int64;
    ullAvailPhys: Int64;
    ullTotalPageFile: Int64;
    ullAvailPageFile: Int64;
    ullTotalVirtual: Int64;
    ullAvailVirtual: Int64;
    ullAvailExtendedVirtual: Int64;
  end;

function GlobalMemoryStatusEx(var lpBuffer: TMemoryStatusEx): BOOL;
  external 'GlobalMemoryStatusEx@kernel32.dll stdcall';
function GetPhysicallyInstalledSystemMemory(var TotalKB: Int64): BOOL;
  external 'GetPhysicallyInstalledSystemMemory@kernel32.dll stdcall';

// RAM lắp trên máy (GB). Đọc dung lượng thanh RAM; Windows "dùng được" ít hơn (GPU tích hợp, phần cứng giữ 0,5–1 GB:
// máy 16 GB chỉ báo ~15,2 GB — bộ cài 1.1.1 làm tròn thành 15 rồi cảnh báo nhầm). 0 = không đọc được.
function RamGB(): Integer;
var
  M: TMemoryStatusEx;
  KB: Int64;
begin
  Result := 0;
  KB := 0;
  if GetPhysicallyInstalledSystemMemory(KB) then
    if KB > 0 then
    begin
      Result := Round(KB / 1048576);
      Exit;
    end;
  M.dwLength := 64;
  if GlobalMemoryStatusEx(M) then Result := Trunc(M.ullTotalPhys / GB + 0.9);
end;

function CpuThreads(): Integer;
begin
  Result := StrToIntDef(GetEnv('NUMBER_OF_PROCESSORS'), 0);
end;

// GB còn trống ở ổ chứa Dir; -1 = không đọc được
function FreeGB(Dir: String): Integer;
var
  Free, Total: Int64;
  Drive: String;
begin
  Result := -1;
  Drive := ExtractFileDrive(Dir);
  if Drive = '' then Exit;
  if GetSpaceOnDisk64(AddBackslash(Drive), Free, Total) then Result := Free div GB;
end;

// Cài lại vào thư mục cũ thì phần lớn dung lượng đã có sẵn
function NeedGB(Dir: String): Integer;
begin
  Result := MIN_DISK_GB;
  if DirExists(AddBackslash(Dir) + 'VieNeu-TTS') then Result := MIN_DISK_GB - 4;
end;

// '' nếu đủ chỗ; ngược lại là thông báo lỗi
function DiskError(Dir: String): String;
var
  F: Integer;
begin
  Result := '';
  F := FreeGB(Dir);
  if (F >= 0) and (F < NeedGB(Dir)) then
    Result := 'Ổ ' + ExtractFileDrive(Dir) + ' chỉ còn ' + IntToStr(F) + ' GB trống. {#AppTitle} cần tối thiểu ' + IntToStr(NeedGB(Dir)) +
      ' GB (ứng dụng, VieNeu, model, thư viện và chỗ để dựng phim), nên có ' + IntToStr(REC_DISK_GB) + ' GB.' + NL + NL +
      'Chọn thư mục ở ổ khác, hoặc dọn bớt ổ này rồi chạy lại bộ cài.';
end;

// Chặn cài đè bản cũ lên bản mới (bẫy #41): InstalledVersion, CompareVersions, BlockedByNewerVersion
#include "chan-cai-de.isi"

function InitializeSetup(): Boolean;
var
  Ram, Cpu: Integer;
  Warn: String;
begin
  Result := True;
  if BlockedByNewerVersion('{#AppVersion}') then
  begin
    Result := False;
    Exit;
  end;
  Ram := RamGB();
  Cpu := CpuThreads();
  if (Ram > 0) and (Ram < MIN_RAM_GB) then
  begin
    SuppressibleMsgBox('Máy có ' + IntToStr(Ram) + ' GB RAM. {#AppTitle} cần tối thiểu ' + IntToStr(MIN_RAM_GB) +
      ' GB để sinh giọng và render phim.' + NL + NL + 'Không cài được trên máy này.', mbCriticalError, MB_OK, IDOK);
    Result := False;
    Exit;
  end;
  if (Cpu > 0) and (Cpu < MIN_CPU) then
  begin
    SuppressibleMsgBox('CPU của máy có ' + IntToStr(Cpu) + ' luồng. {#AppTitle} cần tối thiểu ' + IntToStr(MIN_CPU) + ' luồng (nên có ' + IntToStr(REC_CPU) +
      ').' + NL + NL + 'Không cài được trên máy này.', mbCriticalError, MB_OK, IDOK);
    Result := False;
    Exit;
  end;
  // RAM chỉ đối chiếu mức tối thiểu (đã chặn ở trên), không hỏi lại khi dưới mức khuyến nghị
  Warn := '';
  if (Cpu > 0) and (Cpu < REC_CPU) then Warn := Warn + '- CPU ' + IntToStr(Cpu) + ' luồng (nên có ' + IntToStr(REC_CPU) + ')' + NL;
  if Warn <> '' then
    if SuppressibleMsgBox('Máy đủ để cài nhưng thấp hơn cấu hình khuyến nghị:' + NL + NL + Warn + NL +
      'Sinh giọng và render phim sẽ chậm hơn. Vẫn cài?', mbConfirmation, MB_YESNO, IDYES) = IDNO then Result := False;
end;

function NextButtonClick(CurPageID: Integer): Boolean;
var
  Err: String;
  F: Integer;
begin
  Result := True;
  if CurPageID = wpSelectDir then
  begin
    Err := DiskError(WizardDirValue);
    if Err <> '' then
    begin
      MsgBox(Err, mbCriticalError, MB_OK);
      Result := False;
      Exit;
    end;
    F := FreeGB(WizardDirValue);
    if (F >= 0) and (F < REC_DISK_GB) then
      Result := MsgBox('Ổ ' + ExtractFileDrive(WizardDirValue) + ' còn ' + IntToStr(F) + ' GB trống: cài được, nhưng mỗi phim cần thêm vài GB khi dựng (nên có ' +
        IntToStr(REC_DISK_GB) + ' GB).' + NL + NL + 'Vẫn cài vào đây?', mbConfirmation, MB_YESNO) = IDYES;
  end;
end;

// Chạy cả khi cài im lặng (/VERYSILENT): thiếu chỗ thì dừng trước khi chép file
#include "tat-app-dang-chay.isi"

function PrepareToInstall(var NeedsRestart: Boolean): String;
begin
  Result := DiskError(ExpandConstant('{app}'));
  if Result = '' then StopRunningApp(ExpandConstant('{app}'));
end;

// Thư mục mặc định: ổ (không phải ổ hệ thống) còn nhiều chỗ trống nhất, tối thiểu MIN_DISK_GB; không có thì ổ hệ thống.
function DefaultDir(Param: String): String;
var
  I: Integer;
  Drive, Sys: String;
  Free, Total, Best: Int64;
begin
  Sys := Uppercase(Copy(ExpandConstant('{sd}'), 1, 1));
  Result := ExpandConstant('{sd}') + '\{#DirName}';
  Best := MIN_DISK_GB * Int64(GB);
  for I := Ord('C') to Ord('Z') do
  begin
    Drive := Chr(I);
    if (Drive <> Sys) and DirExists(Drive + ':\') then
      if GetSpaceOnDisk64(Drive + ':\', Free, Total) and (Free > Best) then
      begin
        Best := Free;
        Result := Drive + ':\{#DirName}';
      end;
  end;
end;
