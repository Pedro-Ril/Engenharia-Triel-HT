@echo off
rem Agente de miniaturas Triel (plugin thumbnail-builder). Roda na sessao do usuario Windows do app 3DEXPERIENCE
rem (o PLMThumbnailBuilder desenha a miniatura). Se o Java cair, este script o reinicia em 30 s.
rem   agente.cmd             sobe o agente (e o mantem de pe)
rem   agente.cmd --parar     pede a parada (termina o lote em andamento e sai; o laco tambem para)
rem   agente.cmd --instalar  cria a tarefa agendada: sobe sozinho no logon deste usuario
rem   agente.cmd --versao    mostra a versao
cd /d "%~dp0"
chcp 65001 >nul
set "JAVA=%~dp0runtime\bin\java.exe"
set "JAR=%~dp0TrielThumbnailAgent.jar"

if /i "%~1"=="--instalar" goto instalar
if not "%~1"=="" (
  "%JAVA%" -Dagente.pasta="%~dp0." -Dfile.encoding=UTF-8 -Dstdout.encoding=UTF-8 -Dstderr.encoding=UTF-8 -jar "%JAR%" %*
  exit /b %ERRORLEVEL%
)

if exist "%~dp0parar" del "%~dp0parar"
:laco
"%JAVA%" -Dagente.pasta="%~dp0." -Dfile.encoding=UTF-8 -Dstdout.encoding=UTF-8 -Dstderr.encoding=UTF-8 -jar "%JAR%"
if "%ERRORLEVEL%"=="3" goto fim
if exist "%~dp0parar" goto fim
echo %date% %time% agente terminou (codigo %ERRORLEVEL%); reiniciando em 30 s...>> "%~dp0logs\reinicios.log"
timeout /t 30 /nobreak >nul
if exist "%~dp0parar" goto fim
goto laco
:fim
exit /b 0

:instalar
for %%I in ("%~dp0.") do set "NOME=%%~nxI"
schtasks /Create /F /TN "Triel\Miniaturas %NOME%" /TR "\"%~dp0agente.cmd\"" /SC ONLOGON /RU "%USERDOMAIN%\%USERNAME%" /IT /RL HIGHEST
if errorlevel 1 (
  echo Nao foi possivel criar a tarefa: rode este comando num PowerShell/Prompt "Executar como administrador".
  exit /b 1
)
echo Tarefa "Triel\Miniaturas %NOME%" criada: o agente sobe no logon de %USERNAME% (precisa do usuario conectado).
exit /b 0
