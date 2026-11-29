#!/bin/sh
# Empacota o agente de miniaturas (thumbnail-builder) para o servidor Windows do app 3DEXPERIENCE (TUMBSERVER01, 192.168.0.216).
# Roda num Windows com JDK 21 (javac, jar, jlink) -- o runtime gerado pelo jlink e do mesmo sistema.
# Uso: sh build-agente.sh <mssql-jdbc-12.x.jre11.jar>
# Saida: out/TrielThumbnailAgent/ (copiar a pasta inteira para o servidor) e out/TrielThumbnailAgent-<versao>.zip
set -e
DRIVER="${1:?informe o mssql-jdbc-12.x.jre11.jar (o mesmo do WEB-INF/lib do 3DSpace)}"
DRIVER="$(cd "$(dirname "$DRIVER")" && pwd)/$(basename "$DRIVER")"
cd "$(dirname "$0")" # caminhos relativos daqui em diante (a pasta do projeto pode ter espacos)
OUT=out
PKG="$OUT/TrielThumbnailAgent"
rm -rf "$OUT" && mkdir -p "$OUT/classes" "$PKG/lib"

javac --release 21 -encoding UTF-8 -Xlint:all -d "$OUT/classes" $(find src -name "*.java")

# testes (sem CATBatch): montagem do XML e leitura dos relatorios
mkdir -p "$OUT/test"
javac --release 21 -encoding UTF-8 -cp "$OUT/classes" -d "$OUT/test" tool/LoteTest.java
java -cp "$OUT/classes:$OUT/test" br.com.trielht.plm.miniatura.agente.LoteTest 2>/dev/null \
  || java -cp "$OUT/classes;$OUT/test" br.com.trielht.plm.miniatura.agente.LoteTest

VER=$(grep -oE 'VERSION = "[0-9.]+"' src/br/com/trielht/plm/miniatura/agente/Agente.java | grep -oE '[0-9.]+')
printf 'Main-Class: br.com.trielht.plm.miniatura.agente.Agente\nClass-Path: lib/%s\nImplementation-Title: TrielThumbnailAgent\nImplementation-Version: %s\nImplementation-Vendor: Triel-HT\n' \
  "$(basename "$DRIVER")" "$VER" > "$OUT/manifest.txt"
jar cfm "$PKG/TrielThumbnailAgent.jar" "$OUT/manifest.txt" -C "$OUT/classes" .
cp "$DRIVER" "$PKG/lib/"

# runtime Java so com o necessario (o driver do SQL Server usa sql, naming, xml, logging, jgss e TLS)
jlink --add-modules java.base,java.sql,java.naming,java.xml,java.logging,java.management,java.security.jgss,java.security.sasl,jdk.crypto.cryptoki,jdk.crypto.ec,jdk.charsets,jdk.localedata,jdk.zipfs \
  --strip-debug --no-header-files --no-man-pages --output "$PKG/runtime"

cp dist/agente.cmd dist/agente.properties.example dist/LEIA-ME.txt "$PKG/"
( cd "$OUT" && jar cfM "TrielThumbnailAgent-$VER.zip" TrielThumbnailAgent )
echo "Gerado: $PKG (v$VER) e $OUT/TrielThumbnailAgent-$VER.zip"
