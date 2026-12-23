@echo off
chcp 936 >nul
cd /d "E:\±ä×à¹¤¾ß"
tools\bin\cloudflared.exe tunnel login > data\cf-login.log 2>&1
