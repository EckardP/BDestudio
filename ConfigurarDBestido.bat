@echo off
chcp 65001 >nul
setlocal enabledelayedexpansion

cd /d "%~dp0"

set "REPO_URL=https://github.com/EckardP/BDestudio.git"

echo ==================================================
echo   DESPLIEGUE A GITHUB - BDestudio
echo ==================================================
echo.

where git >nul 2>&1
if errorlevel 1 (
    echo [ERROR] Git no esta instalado o no esta en el PATH.
    pause
    exit /b 1
)

if not exist ".gitignore" (
    echo Creando .gitignore...
    (
        echo raw/
        echo tmp_extracted/
        echo __pycache__/
        echo *.pyc
        echo .DS_Store
        echo Thumbs.db
        echo Simulacros_BigData_NoSQL_80_preguntas.html
    ) > .gitignore
)

if not exist ".git" (
    echo Inicializando repositorio Git local...
    git init
    git branch -M main
)

git remote get-url origin >nul 2>&1
if errorlevel 1 (
    git remote add origin "%REPO_URL%"
) else (
    git remote set-url origin "%REPO_URL%"
)

echo.
echo Preparando archivos...
git add .

git diff --cached --quiet
if not errorlevel 1 (
    echo No hay cambios nuevos para subir.
    pause
    exit /b 0
)

echo.
set /p COMMIT_MSG=Mensaje del commit ^(Enter para "Actualizacion de simulacros"^): 
if "!COMMIT_MSG!"=="" set COMMIT_MSG=Actualizacion de simulacros

git commit -m "!COMMIT_MSG!"
if errorlevel 1 (
    echo [ERROR] Fallo el commit. Verifica tu configuracion de usuario en Git.
    pause
    exit /b 1
)

echo.
echo Subiendo a %REPO_URL% ^(rama main^)...
git push -u origin main
if errorlevel 1 (
    echo [ERROR] No se pudo hacer push. Verifica credenciales o si el repo remoto no esta vacio.
    pause
    exit /b 1
)

echo.
echo ==================================================
echo   LISTO. Cambios subidos a GitHub.
echo ==================================================
pause