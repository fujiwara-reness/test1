@echo off
setlocal

echo ==============================================
echo  Reins Mapper - Release Builder
echo ==============================================

echo 1. Building Frontend (Vite)...
cd webapp
call npm run build
if not exist "dist\index.html" (
    echo [ERROR] Frontend build failed (dist not found).
    pause
    exit /b 1
)
cd ..

echo 2. Integrating Frontend into Backend...
if exist "backend\src\main\resources\static" (
    echo Cleaning existing static files...
    rmdir /s /q "backend\src\main\resources\static"
)
mkdir "backend\src\main\resources\static"
xcopy /s /e /y "webapp\dist" "backend\src\main\resources\static"

echo 3. Building Backend JAR (Gradle)...
cd backend
call gradlew.bat bootJar
if %errorlevel% neq 0 (
    echo [ERROR] Backend build failed.
    pause
    exit /b %errorlevel%
)
cd ..

echo 4. Finalizing Release...
if not exist "release" mkdir "release"
copy /Y "backend\build\libs\demo-0.0.1-SNAPSHOT.jar" "release\ReinsMapperApp_v1.jar"

echo ==============================================
echo  BUILD SUCCESSFUL!
echo  Executable: release\ReinsMapperApp_v1.jar
echo ==============================================
echo.
echo To run the app:
echo   Double-click 'start_app_v1.bat'
echo.
pause
