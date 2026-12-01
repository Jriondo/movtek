# Correos de autenticación en español y con la marca de cada empresa (Resend)

Esta función reemplaza los correos por defecto de Supabase (confirmar cuenta, restablecer
contraseña, etc.) por correos **en español**, con el **logo y nombre de la empresa**.

## 1) Crear cuenta en Resend
1. Entra a https://resend.com y crea una cuenta (plan gratis).
2. **API Keys → Create API Key** → copia la key (empieza por `re_...`).
3. (Recomendado) **Domains → Add Domain** y verifica tu dominio para que el remitente sea
   `no-responder@tudominio.com`. Para probar ya, puedes usar `onboarding@resend.dev`.

## 2) Desplegar la función
Con el CLI de Supabase (en la carpeta del proyecto):

```bash
supabase functions deploy enviar-correo-auth --no-verify-jwt
```

## 3) Secrets de la función
En **Supabase → Edge Functions → enviar-correo-auth → Secrets** (o por CLI):

```bash
supabase secrets set RESEND_API_KEY=re_tu_api_key
supabase secrets set MAIL_FROM="Movtek <onboarding@resend.dev>"   # cámbialo por tu dominio verificado
```

(`SEND_EMAIL_HOOK_SECRET` se agrega en el paso 4; `SUPABASE_URL` y `SUPABASE_SERVICE_ROLE_KEY`
ya vienen solos.)

## 4) Activar el "Send Email Hook"
En **Supabase → Authentication → Hooks → Send Email hook**:
- **Enable** el hook.
- Tipo: **HTTPS**.
- URL: `https://<tu-proyecto>.supabase.co/functions/v1/enviar-correo-auth`
- Copia el **secret** que te genera (formato `v1,whsec_...`) y guárdalo como secret de la función:

```bash
supabase secrets set SEND_EMAIL_HOOK_SECRET=v1,whsec_xxxxxxxx
```

## 5) Probar
Registra un usuario de prueba. Debe llegar el correo en español, con el logo/nombre de la empresa
(según el link `/e/<slug>` por el que se registró) y el botón "Confirmar mi cuenta".

> Si algo falla, revisa **Edge Functions → Logs** de `enviar-correo-auth`.
