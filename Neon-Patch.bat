@echo off
echo Social Memory - Google AI Studio Neon compatibility
echo This edits src/endpoints/backends/chat-completions.js in SillyTavern.
choice /C IUC /M "Install [I], undo [U], cancel [C]"
if errorlevel 3 exit /b
if errorlevel 2 (
    node "%~dp0neon-server.cjs" undo
) else (
    node "%~dp0neon-server.cjs" install
)
pause
