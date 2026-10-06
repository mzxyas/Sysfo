@echo off
cd /d "%~dp0"
if not exist node_modules call npm install --omit=dev
rem OWNER_PASSWORD is only used the FIRST time (to create the owner account). Remove it afterwards.
rem set OWNER_PASSWORD=choose-a-strong-password
set STRICT_INTEGRITY=1
node server.js
pause
