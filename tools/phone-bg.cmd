@echo off
chcp 936 >nul
title 变奏 tunnle - do not close
cd /d "E:\变奏工具"
"C:\Users\hahaha\AppData\Local\DoubaoWork\User Data\sandbox_runtime\bases\443d029cf52a32ab98529bf54f395ce1\node\node.exe" tools\phone.mjs --provider tunnelmole > data\phone.out.log 2>&1
