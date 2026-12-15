@echo off
setlocal EnableExtensions DisableDelayedExpansion
chcp 65001 >nul
cd /d "%~dp0"

set "TARGET_REMOTE=https://github.com/serg-2005/sergPlayer.git"
set "NO_PAUSE=0"
set "COMMIT_MSG="

:parse_args
if "%~1"=="" goto args_done
if /I "%~1"=="--no-pause" (
  set "NO_PAUSE=1"
  shift
  goto parse_args
)
if not defined COMMIT_MSG (
  set "COMMIT_MSG=%~1"
) else (
  set "COMMIT_MSG=%COMMIT_MSG% %~1"
)
shift
goto parse_args

:args_done
if not exist ".git" (
  echo [ERROR] Папка .git не найдена в "%cd%".
  set "EXIT_CODE=1"
  goto finish
)

where git >nul 2>&1
if errorlevel 1 (
  echo [ERROR] Git не найден в PATH.
  set "EXIT_CODE=1"
  goto finish
)

REM Проверяем, что приватные/портальные каталоги игнорируются Git
for %%d in (modules tools/catalog-builder MyTVApp) do (
  git check-ignore -q "%%d/"
  if errorlevel 1 (
    echo [ERROR] Папка "%%d/" не исключена в .gitignore! Синхронизация остановлена.
    set "EXIT_CODE=1"
    goto finish
  )
)

REM Переключаем origin со старого заблокированного репозитория на новый
for /f "delims=" %%r in ('git remote get-url origin 2^>nul') do set "CUR_ORIGIN=%%r"
if not defined CUR_ORIGIN (
  echo [INFO] Настраиваю origin -> %TARGET_REMOTE%
  git remote add origin "%TARGET_REMOTE%"
) else (
  echo "%CUR_ORIGIN%" | findstr /I "Webos-play/sergPlayer" >nul
  if not errorlevel 1 (
    echo [INFO] Обновляю origin на новый репозиторий: %TARGET_REMOTE%
    git remote set-url origin "%TARGET_REMOTE%"
  )
)

echo.
echo [1/4] Проверка clean-сборки (store guard)...
pushd app
call npm run build:store
if errorlevel 1 (
  popd
  echo [ERROR] Проверка build:store не пройдена!
  set "EXIT_CODE=1"
  goto finish
)
popd

if not defined COMMIT_MSG (
  for /f "delims=" %%t in ('powershell -NoProfile -Command "Get-Date -Format 'yyyy-MM-dd HH:mm'" 2^>nul') do set "NOW_TS=%%t"
  if defined NOW_TS (
    set "COMMIT_MSG=chore: sync clean %NOW_TS%"
  ) else (
    set "COMMIT_MSG=chore: sync clean"
  )
)

echo.
echo [2/4] Индексация clean-файлов...
git add -A
if errorlevel 1 (
  echo [ERROR] Ошибка git add.
  set "EXIT_CODE=1"
  goto finish
)

REM Жёсткая страховка: не допускаем в коммит модули, вебпортал, архивы и .env
git diff --cached --name-only | findstr /I /R "^modules/ ^tools/catalog-builder/ ^MyTVApp/ ^\.env \.ipk$ \.tgz$ \.log$" >nul 2>&1
if not errorlevel 1 (
  echo [ERROR] В индекс попали запрещённые файлы - модули, вебпортал, архивы, .env:
  git diff --cached --name-only | findstr /I /R "^modules/ ^tools/catalog-builder/ ^MyTVApp/ ^\.env \.ipk$ \.tgz$ \.log$"
  git reset HEAD -- modules tools/catalog-builder MyTVApp .env .env.local .env.production >nul 2>&1
  set "EXIT_CODE=1"
  goto finish
)

echo.
echo [3/4] Создание коммита...
git diff --cached --quiet
if errorlevel 1 (
  git commit -m "%COMMIT_MSG%"
  if errorlevel 1 (
    echo [ERROR] Ошибка git commit.
    set "EXIT_CODE=1"
    goto finish
  )
) else (
  echo Локальных правок для коммита нет.
)

echo.
echo [4/4] Отправка в GitHub (%TARGET_REMOTE%)...
git ls-remote --heads origin main 2>nul | findstr /C:"refs/heads/main" >nul
if errorlevel 1 (
  echo Ветка main на origin ещё пуста — выполняю первичный push...
  git push -u origin main
  if errorlevel 1 (
    echo [ERROR] Ошибка git push -u origin main.
    set "EXIT_CODE=1"
    goto finish
  )
) else (
  git -c core.editor=true pull --rebase origin main
  if errorlevel 1 (
    echo [ERROR] Ошибка git pull --rebase origin main. Разрешите конфликт или выполните "git rebase --abort".
    set "EXIT_CODE=1"
    goto finish
  )
  git push origin main
  if errorlevel 1 (
    echo [ERROR] Ошибка git push origin main.
    set "EXIT_CODE=1"
    goto finish
  )
)

echo.
echo [OK] Clean-синхронизация с GitHub завершена!
set "EXIT_CODE=0"

:finish
echo.
if "%NO_PAUSE%"=="0" pause
exit /b %EXIT_CODE%
