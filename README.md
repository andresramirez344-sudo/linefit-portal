# Linefit · Portal de entrenamiento

App web para entrenadores y socios de Linefit: socios, rutinas, registro de entrenamientos, agenda, evaluaciones InBody, comunidad con avisos y programa de Fitcoins.

Se instala en el teléfono como una app (desde Safari o Chrome) y funciona en computador.

## Dos modos

| Modo | Cuándo | Datos |
| --- | --- | --- |
| **Demostración** | `js/config.js` sin datos de Supabase (como viene) | Se guardan solo en el navegador. Se puede cambiar entre perfiles de prueba. |
| **Nube** | `js/config.js` con la URL y la clave de Supabase | Cada persona entra con su correo y contraseña. Los datos se comparten entre dispositivos. |

Para pasar al modo nube, sigue la guía [docs/SUPABASE.md](docs/SUPABASE.md).

## Qué puede hacer cada perfil

**Entrenador**
- Panel con socios activos, rutinas asignadas, evaluaciones y asistencia semanal.
- Alta y edición de socios (con foto), activar o desactivar.
- Rutinas por días, asignación a socios.
- Registro de entrenamientos en sala, agenda semanal de sesiones personales y evaluaciones InBody.
- Agenda de evaluaciones en calendario mensual: agendar, reagendar, marcar "no asistió" y registrar el resultado InBody desde la misma hora agendada. Lista de socios sin evaluación en 30 días.
- Clases grupales: horario semanal, cupos, clases que se repiten cada semana, lista de asistentes (agregar o quitar socios).
- Avisos para todos los socios, moderación del muro y vista de canjes de Fitcoins.

**Socio**
- Su rutina guiada, con descanso cronometrado y "última vez" por ejercicio.
- Registro de sus series (kg, repeticiones, esfuerzo) y de la duración real.
- Su progreso, sus evaluaciones InBody y la fecha de su próxima evaluación.
- Reserva de clases grupales con cupos en tiempo real; puede cancelar hasta que empiece la clase.
- Muro de la comunidad, avisos y Fitcoins (asistencia, entrenamientos, publicaciones, reto semanal y canjes).

## Estructura

```
public/                     Todo lo que se publica
  index.html                Página única de la app
  manifest.webmanifest      Datos para instalarla en el teléfono
  sw.js                     Service worker: carga rápida y uso sin conexión
  _headers                  Caché y cabeceras de seguridad (Cloudflare)
  css/styles.css            Estilos
  js/config.js              Conexión a Supabase (vacía = modo demostración)
  js/main.js                Arranque
  js/app.js                 Navegación, perfil activo y acciones de botones
  js/store.js               Datos: localStorage (demo) o Supabase (nube)
  js/data.js                Consultas según quién está conectado
  js/auth.js                Inicio de sesión, registro y recuperación de contraseña
  js/modal.js               Ventanas de formularios
  js/seed.js                Datos de ejemplo del modo demostración
  js/views/*.js             Una vista por sección (inicio, socios, rutinas, clases, agenda…)
  js/vendor/supabase.js     Librería oficial de Supabase (MIT)
  assets/                   Logo, fotos e íconos
supabase/schema.sql         Tablas y reglas de seguridad de la base de datos
docs/SUPABASE.md            Guía para conectar Supabase
wrangler.jsonc              Configuración de Cloudflare Workers
```

No necesita compilación ni dependencias: son archivos estáticos.

## Probar en tu computador

Los módulos de JavaScript necesitan un servidor (no funcionan abriendo el archivo con doble clic):

```bash
cd public
python3 -m http.server 8000
# abre http://localhost:8000
```

## Publicar en Cloudflare

En Cloudflare: **Workers & Pages → Create → Import a repository**, elige este repositorio y deja **Deploy command** en `npx wrangler deploy`. El archivo `wrangler.jsonc` indica que se publique solo la carpeta `public/`.

Cada cambio que llega a `main` se publica solo.

Cada vez que publiques cambios, sube el número de `VERSION` en `public/sw.js` para que los teléfonos que ya instalaron la app descarguen la versión nueva.
