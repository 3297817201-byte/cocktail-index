@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo 正在启动 Cocktail Index 鸡尾酒博物馆本地预览服务...
start "" cmd /c "timeout /t 2 /nobreak >nul && start http://127.0.0.1:4173/"
npx vite preview --host 127.0.0.1 --port 4173
pause
