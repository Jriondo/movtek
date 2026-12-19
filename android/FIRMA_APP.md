# 🔐 Firma de la app Android (keystore)

La llave que firma los APK **ya NO vive en el repositorio** (por seguridad).
Ahora se entrega por **secretos de GitHub** (para la compilación automática) o por
un archivo local **no versionado** (para compilar en tu computador).

> ⚠️ **Importante:** el keystore anterior estuvo publicado en el historial del
> repositorio con la contraseña `movtek123`. Debe considerarse **comprometido**:
> hay que **rotar la contraseña** y, si la app se publica en Google Play, revisar
> la firma allí. Además conviene poner el repositorio en **privado**.

## 1) Compilación automática (GitHub Actions)

En GitHub → repositorio → **Settings → Secrets and variables → Actions → New repository secret**,
crear estos tres secretos:

| Secreto | Qué es |
|---|---|
| `ANDROID_KEYSTORE_B64` | El archivo `movtek.keystore` convertido a texto base64 |
| `ANDROID_KS_PASS` | Contraseña del almacén (store password) |
| `ANDROID_KS_KEY_PASS` | Contraseña de la llave (key password) |

Para obtener el base64 del keystore (en una terminal, con el archivo a mano):

```bash
base64 -w0 movtek.keystore
```

Copia todo ese texto y pégalo como valor del secreto `ANDROID_KEYSTORE_B64`.

Sin estos secretos, el workflow genera los APK **en modo debug** (no sirven para
producción y rompen la verificación del enlace de la app).

## 2) Compilación local (tu computador)

Crea el archivo `android/gradle.properties` (NO se sube al repositorio) con:

```properties
ksPass=TU_CONTRASEÑA_DEL_ALMACEN
ksKeyPass=TU_CONTRASEÑA_DE_LA_LLAVE
ksAlias=movtek
```

Y deja el archivo `android/movtek.keystore` en su sitio (tampoco se sube).
Si faltan estas credenciales, el APK se firma en modo debug.
