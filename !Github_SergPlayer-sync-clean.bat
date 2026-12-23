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

REM Читаем текущую версию из app\package.json
set "CUR_VER="
for /f "delims=" %%v in ('powershell -NoProfile -Command "(Get-Content -Raw 'app\package.json' | ConvertFrom-Json).version"') do set "CUR_VER=%%v"
if not defined CUR_VER (
  echo [ERROR] Не удалось прочитать версию из app\package.json.
  set "EXIT_CODE=1"
  goto finish
)

for /f "delims=" %%v in ('powershell -NoProfile -Command "$p='%CUR_VER%'.Split('.'); '{0}.{1}.{2}' -f $p[0],$p[1],([int]$p[2]+1)"') do set "NEXT_VER=%%v"

echo ==================================================
echo   Текущая версия приложения: %CUR_VER%
echo ==================================================
if "%NO_PAUSE%"=="1" goto ver_keep

:ask_ver
echo   1 - увеличить версию +1 до %NEXT_VER%
echo   2 - указать свой номер версии
echo   3 - без изменения версии
set "VER_CHOICE="
set /p "VER_CHOICE=Выберите действие [1/2/3]: "
if "%VER_CHOICE%"=="1" goto ver_bump
if "%VER_CHOICE%"=="2" goto ver_custom
if "%VER_CHOICE%"=="3" goto ver_keep
echo [WARN] Введите 1, 2 или 3.
goto ask_ver

:ver_bump
set "NEW_VER=%NEXT_VER%"
goto apply_ver

:ver_custom
set "NEW_VER="
set /p "NEW_VER=Введите новую версию (формат X.Y.Z): "
echo "%NEW_VER%" | findstr /R "^\"[0-9][0-9]*\.[0-9][0-9]*\.[0-9][0-9]*\"$" >nul
if errorlevel 1 (
  echo [WARN] Некорректный формат. Пример: 4.6.44
  goto ver_custom
)
goto apply_ver

:apply_ver
echo [INFO] Обновляю версию: %CUR_VER% -^> %NEW_VER%
powershell -NoProfile -Command "$v='%NEW_VER%'; $q=[char]34; foreach($f in @('app\package.json','app\public\appinfo.json')){ $t=[System.IO.File]::ReadAllText($f,[System.Text.UTF8Encoding]::new($false)); $p='('+$q+'version'+$q+'\s*:\s*'+$q+')[^'+$q+']+('+$q+')'; $t=[regex]::Replace($t,$p,'${1}'+$v+'${2}',1); [System.IO.File]::WriteAllText($f,$t,[System.Text.UTF8Encoding]::new($false)) }"
if errorlevel 1 (
  echo [ERROR] Не удалось обновить версию в package.json / appinfo.json.
  set "EXIT_CODE=1"
  goto finish
)
set "CUR_VER=%NEW_VER%"
goto after_ver

:ver_keep
echo [INFO] Версия оставлена без изменений: %CUR_VER%

:after_ver
REM Переключаем origin со старого заблокированного репозитория на новый
for /f "delims=" %%r in ('git remote get-url origin 2^>nul') do set "CUR_ORIGIN=%%r"
if not defined CUR_ORIGIN goto add_origin
echo "%CUR_ORIGIN%" | findstr /I "Webos-play/sergPlayer" >nul
if not errorlevel 1 (
  echo [INFO] Обновляю origin на новый репозиторий: %TARGET_REMOTE%
  git remote set-url origin "%TARGET_REMOTE%"
)
goto after_origin

:add_origin
echo [INFO] Настраиваю origin -^> %TARGET_REMOTE%
git remote add origin "%TARGET_REMOTE%"

:after_origin
echo.
echo [1/4] Проверка clean-сборки - store guard...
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
    set "COMMIT_MSG=chore: sync clean v%CUR_VER% %NOW_TS%"
  ) else (
    set "COMMIT_MSG=chore: sync clean v%CUR_VER%"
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
echo [4/4] Отправка в GitHub...
git ls-remote --heads origin main 2>nul | findstr /C:"refs/heads/main" >nul
if errorlevel 1 goto first_push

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
goto sync_ok

:first_push
echo Ветка main на origin ещё пуста — выполняю первичный push...
git push -u origin main
if errorlevel 1 (
  echo [ERROR] Ошибка git push -u origin main.
  set "EXIT_CODE=1"
  goto finish
)

:sync_ok
echo.
echo [OK] Clean-синхронизация с GitHub завершена! Версия: %CUR_VER%
set "EXIT_CODE=0"

:finish
echo.
if "%NO_PAUSE%"=="0" pause
exit /b %EXIT_CODE%
