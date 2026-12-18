; 재설치한 Windows에도 같은 버전을 넣을 수 있게 설치 프로그램을 함께 남긴다.
!macro NSIS_HOOK_POSTINSTALL
  CopyFiles /SILENT "$EXEPATH" "$INSTDIR\MosinTools-setup.exe"
!macroend

!macro NSIS_HOOK_PREUNINSTALL
  Delete "$INSTDIR\MosinTools-setup.exe"
!macroend
