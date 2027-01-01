; Our own part of the installer: the dark look, and the choice "only for me" or "for everyone".
; The installer itself is Tauri's. In its "both" mode Windows would always ask for administrator
; rights, so we use "currentUser" and start the installer again with those rights when they are needed.

!define MUI_BGCOLOR "0B0B0D"
!define MUI_TEXTCOLOR "F2F2F2"

Var Everyone   ; "" = not decided yet, 0 = only for me, 1 = for everyone on this PC
Var MineFound  ; folder of the one installed only for me, in quotes
Var AllFound   ; folder of the one installed for everyone, in quotes
Var ChoiceAll

!define MUI_CUSTOMFUNCTION_GUIINIT ModeStart
!define MUI_CUSTOMFUNCTION_UNGUIINIT un.ModeStart
Page custom ModePage ModeLeave

; Tauri puts this macro in after its own names are known, so the functions can use them.
!macro NSIS_HOOK_PREFINISHPAGE
  ; The text next to the two checkboxes would be black on black.
  Function FinishShow
    FindWindow $0 "#32770" "" $HWNDPARENT
    FindWindow $1 "Button" "" $0
    ${While} $1 <> 0
      System::Call 'uxtheme::SetWindowTheme(p r1, w " ", w " ")'
      SetCtlColors $1 "${MUI_TEXTCOLOR}" "${MUI_BGCOLOR}"
      FindWindow $1 "Button" "" $0 $1
    ${EndWhile}
  FunctionEnd
  !define MUI_PAGE_CUSTOMFUNCTION_SHOW FinishShow

  Function UseMine
    StrCpy $Everyone 0
    SetShellVarContext current
    StrCpy $INSTDIR "$LOCALAPPDATA\${PRODUCTNAME}"
    Call RestorePreviousInstallLocation
  FunctionEnd

  Function UseEveryone
    StrCpy $Everyone 1
    SetShellVarContext all
    StrCpy $INSTDIR "$PROGRAMFILES64\${PRODUCTNAME}"
    Call RestorePreviousInstallLocation
  FunctionEnd

  ; An update keeps the choice that was made before.
  Function DecideMode
    ReadRegStr $MineFound HKCU "${UNINSTKEY}" "InstallLocation"
    ReadRegStr $AllFound HKLM "${UNINSTKEY}" "InstallLocation"
    ${GetParameters} $0
    ClearErrors
    ${GetOptions} $0 "/ALLUSERS" $1
    ${IfNot} ${Errors}
      Call UseEveryone
    ${ElseIf} $AllFound != ""
    ${AndIf} $MineFound == ""
      Call UseEveryone
    ${Else}
      Call UseMine
    ${EndIf}
    ClearErrors
  FunctionEnd

  ; Starts the installer again with administrator rights. Sets the error flag if the answer was no.
  Function AskForRights
    ${GetParameters} $0
    ClearErrors
    ExecShell "runas" "$EXEPATH" "/ALLUSERS $0"
  FunctionEnd

  Function ModeStart
    Call DecideMode
    ${If} $PassiveMode = 1
    ${AndIf} $Everyone = 1
      UserInfo::GetAccountType
      Pop $0
      ${If} $0 != "Admin"
        Call AskForRights
        ${If} ${Errors}
          ; No rights, so no update. Open the version that is already there.
          Exec '"$INSTDIR\${MAINBINARYNAME}.exe"'
        ${EndIf}
        Quit
      ${EndIf}
    ${EndIf}
  FunctionEnd

  Function ModePage
    ${IfThen} $PassiveMode = 1 ${|} Abort ${|}
    ${GetParameters} $0
    ClearErrors
    ${GetOptions} $0 "/ALLUSERS" $1
    ${IfNot} ${Errors}
      Abort
    ${EndIf}

    !insertmacro MUI_HEADER_TEXT "Who is Deckbeard for?" "Choose who can use it on this PC."
    nsDialogs::Create 1018
    Pop $0
    ${NSD_CreateRadioButton} 0 4u 100% 12u "Only for me"
    Pop $1
    ${NSD_CreateLabel} 12u 18u 95% 20u "The easy choice for most people. Updates with one click, without administrator rights."
    Pop $2
    ${NSD_CreateRadioButton} 0 46u 100% 12u "For everyone on this PC"
    Pop $ChoiceAll
    ${NSD_CreateLabel} 12u 60u 95% 20u "Goes in Program Files. Windows asks for administrator rights now, and at every update."
    Pop $2
    ${If} $Everyone = 1
      ${NSD_Check} $ChoiceAll
    ${Else}
      ${NSD_Check} $1
    ${EndIf}

    ; Never two at once: if it's already installed, the other choice is closed.
    ${If} $MineFound != ""
      EnableWindow $ChoiceAll 0
      ${NSD_CreateLabel} 0 92u 100% 20u "It's already installed only for you. To change that, uninstall Deckbeard first. You can do that in Settings in Windows."
      Pop $2
    ${ElseIf} $AllFound != ""
      EnableWindow $1 0
      ${NSD_CreateLabel} 0 92u 100% 20u "It's already installed for everyone. To change that, uninstall Deckbeard first. You can do that in Settings in Windows."
      Pop $2
    ${EndIf}
    nsDialogs::Show
  FunctionEnd

  Function ModeLeave
    ${NSD_GetState} $ChoiceAll $0
    ${If} $0 != ${BST_CHECKED}
      Call UseMine
      Return
    ${EndIf}
    Call UseEveryone
    UserInfo::GetAccountType
    Pop $0
    ${If} $0 != "Admin"
      Call AskForRights
      ${If} ${Errors}
        MessageBox MB_ICONINFORMATION "Windows didn't give administrator rights, so nothing was installed. You can try again, or choose $\"Only for me$\"."
        Abort
      ${EndIf}
      Quit
    ${EndIf}
  FunctionEnd

  Function un.ModeStart
    ReadRegStr $AllFound HKLM "${UNINSTKEY}" "InstallLocation"
    ${If} $AllFound == "$\"$INSTDIR$\""
      UserInfo::GetAccountType
      Pop $0
      ${If} $0 != "Admin"
        ExecShell "runas" "$INSTDIR\uninstall.exe"
        Quit
      ${EndIf}
      SetShellVarContext all
    ${EndIf}
  FunctionEnd
!macroend

!macro NSIS_HOOK_PREINSTALL
  ; Without a window (/S) nothing has been decided yet.
  ${If} $Everyone == ""
    Call DecideMode
  ${EndIf}
  ${If} $Everyone = 1
    UserInfo::GetAccountType
    Pop $0
    ${If} $0 != "Admin"
      SetErrorLevel 740
      Abort "Installing for everyone needs administrator rights."
    ${EndIf}
  ${EndIf}
  SetOutPath $INSTDIR
!macroend

!macro NSIS_HOOK_PREUNINSTALL
  ReadRegStr $AllFound HKLM "${UNINSTKEY}" "InstallLocation"
  ${If} $AllFound == "$\"$INSTDIR$\""
    SetShellVarContext all
    StrCpy $Everyone 1
  ${EndIf}
!macroend

!macro NSIS_HOOK_POSTUNINSTALL
  ${If} $Everyone = 1
    DeleteRegKey HKLM "${UNINSTKEY}"
  ${EndIf}
!macroend
