; NSIS installer hooks (bundle.windows.nsis.installerHooks in tauri.conf.json).
;
; Smart PrtScr became Capture Rider. The installer keys its uninstall entry and
; default folder on the product name, so without these hooks the new version
; would install next to the old one: two apps fighting for the PrtScr hotkeys,
; and the Run value still starting the old executable at logon.
;
; This file is included before the installer defines MANUFACTURER and
; MAINBINARYNAME: use them only inside macros.

!define LEGACY_PRODUCTNAME "Smart PrtScr"
!define LEGACY_EXE "smart-prtscr.exe"
!define LEGACY_UNINSTKEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\Smart PrtScr"
; Must match RUN_VALUE_NAME and LEGACY_RUN_VALUE_NAME in src-tauri/src/autostart.rs.
!define RUN_VALUE_NAME "capture-rider"
!define LEGACY_RUN_VALUE_NAME "smart-prtscr"
!define RUN_KEY "Software\Microsoft\Windows\CurrentVersion\Run"
!define STARTUP_APPROVED_KEY "Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run"

!macro NSIS_HOOK_PREINSTALL
  ; The old app holds the PrtScr hotkeys and the single-instance lock: close it
  ; (asks first, unless silent or passive), as the installer does for its own exe.
  !insertmacro CheckIfAppIsRunning "${LEGACY_EXE}" "${LEGACY_PRODUCTNAME}"
!macroend

!macro NSIS_HOOK_POSTINSTALL
  ; Remove the Smart PrtScr install (files, shortcuts, uninstall entry).
  ; The settings live in %APPDATA%\com.pleymor.smartprtscr, under the bundle
  ; identifier that the rename kept: the old uninstaller only deletes them when
  ; the user ticks "delete app data" in its window, never when run silently.
  ReadRegStr $R0 SHCTX "${LEGACY_UNINSTKEY}" "UninstallString"
  ReadRegStr $R1 SHCTX "Software\${MANUFACTURER}\${LEGACY_PRODUCTNAME}" ""
  ${If} $R0 != ""
    ${If} $R1 != ""
    ${AndIf} $R1 != $INSTDIR
      DetailPrint "Removing ${LEGACY_PRODUCTNAME} (now ${PRODUCTNAME})"
      ; _?= runs the uninstaller in place so ExecWait really waits for it.
      ExecWait '$R0 /S _?=$R1' $R2
      DetailPrint "${LEGACY_PRODUCTNAME} uninstaller exit code: $R2"
      ; In-place uninstallers leave themselves and the folder behind.
      Delete "$R1\uninstall.exe"
      RMDir "$R1"
    ${Else}
      ; Same folder as the new install (or unknown): running the old
      ; uninstaller would delete the new uninstall.exe. Remove what is left of
      ; the old version by hand.
      Delete "$INSTDIR\${LEGACY_EXE}"
      Delete "$SMPROGRAMS\${LEGACY_PRODUCTNAME}.lnk"
      Delete "$DESKTOP\${LEGACY_PRODUCTNAME}.lnk"
      DeleteRegKey SHCTX "${LEGACY_UNINSTKEY}"
    ${EndIf}
  ${EndIf}
  DeleteRegKey SHCTX "Software\${MANUFACTURER}\${LEGACY_PRODUCTNAME}"

  ; Launch at startup: if it was on, point the pre-rename value at the new
  ; executable now, so the next logon starts Capture Rider even before it is
  ; opened once. The value keeps its old name here: the app renames it at
  ; startup and moves its StartupApproved flag (the Task Manager choice, a
  ; binary value NSIS cannot read) with it.
  ReadRegStr $R0 HKCU "${RUN_KEY}" "${LEGACY_RUN_VALUE_NAME}"
  ${If} $R0 != ""
    WriteRegStr HKCU "${RUN_KEY}" "${LEGACY_RUN_VALUE_NAME}" '"$INSTDIR\${MAINBINARYNAME}.exe" --autostart'
  ${EndIf}
!macroend

!macro NSIS_HOOK_POSTUNINSTALL
  ; The stock uninstaller removes a Run value named after the product, not the
  ; one the app writes: remove it too, except during an update.
  ${If} $UpdateMode <> 1
    DeleteRegValue HKCU "${RUN_KEY}" "${RUN_VALUE_NAME}"
    DeleteRegValue HKCU "${STARTUP_APPROVED_KEY}" "${RUN_VALUE_NAME}"
    DeleteRegValue HKCU "${RUN_KEY}" "${LEGACY_RUN_VALUE_NAME}"
    DeleteRegValue HKCU "${STARTUP_APPROVED_KEY}" "${LEGACY_RUN_VALUE_NAME}"
  ${EndIf}
!macroend
