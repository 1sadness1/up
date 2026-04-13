@echo off
title ТехноЛогистик - Сервер
echo ========================================
echo    Запуск сервера ТехноЛогистик
echo ========================================
echo.
cd backend
if not exist node_modules (
    echo Установка зависимостей...
    call npm install
    echo.
)
echo Запуск сервера на http://localhost:3000
echo.
echo Логины для входа:
echo   manager@tehno.ru / 123
echo   dispatcher@tehno.ru / 123
echo   director@tehno.ru / 123
echo.
echo Для остановки сервера нажмите Ctrl+C
echo ========================================
echo.
cmd /c "npm start"