@echo off
title Reins Mapper App (v1)
echo ==============================================
echo  Reins Mapper App (v1)
echo ==============================================
echo.
echo Starting application on port 9090...
echo (To avoid conflict with development on 8080)
echo.
echo Application URL: http://localhost:9090
echo.
echo [NOTE]
echo  - Do not close this window while using the app.
echo  - If you update the code, run 'build_release.bat' again.
echo.

if not exist "release\ReinsMapperApp_v1.jar" (
    echo [ERROR] App file not found!
    echo Please run 'build_release.bat' first.
    pause
    exit /b 1
)

java -jar -Dserver.port=9090 release\ReinsMapperApp_v1.jar
pause
