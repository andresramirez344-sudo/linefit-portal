# Conectar Linefit a Supabase (cuentas reales)

Con esto cada entrenador y cada socio entra con su propio correo, y los datos se guardan en la nube. Toma unos 15 minutos y el plan gratuito de Supabase alcanza para empezar.

## 1. Crear el proyecto

1. Entra a [supabase.com](https://supabase.com) y crea una cuenta gratis.
2. **New project**. Ponle de nombre `linefit`, elige una contraseña para la base de datos (guárdala) y la región más cercana (por ejemplo, São Paulo).
3. Espera un par de minutos a que termine de crearse.

## 2. Crear las tablas y la seguridad

1. En el menú izquierdo abre **SQL Editor → New query**.
2. Copia todo el contenido de [`supabase/schema.sql`](../supabase/schema.sql), pégalo y presiona **Run**.
3. Debe decir *Success*. Puedes volver a ejecutarlo más adelante sin perder datos.

## 3. Registrarte como administrador

En el mismo **SQL Editor**, con tus datos:

```sql
insert into public.trainers (name, email, specialty, is_admin)
values ('Tu nombre', 'tu-correo@ejemplo.com', 'Preparación física', true);
```

Para agregar otros entrenadores, repite la misma instrucción con sus datos y `false` en lugar de `true`.

## 4. Configurar el inicio de sesión

1. **Authentication → URL Configuration**:
   - **Site URL**: la dirección donde está publicada la app, por ejemplo `https://linefit-portal.pages.dev/` (Cloudflare Pages).
   - **Redirect URLs**: agrega esa misma dirección. Si usas un dominio propio, agrégalo también.
2. **Authentication → Providers → Email**: déjalo activado, con **Confirm email** encendido. Así nadie puede usar el correo de otra persona.
3. Opcional: en **Authentication → Email Templates** puedes traducir al español los correos de confirmación y de cambio de contraseña.

## 5. Pasar las claves a la app

1. **Project Settings → API**. Copia:
   - **Project URL** (por ejemplo `https://abcdxyz.supabase.co`)
   - **anon public** key
2. Pégalas en `public/js/config.js`:

```js
export const SUPABASE_URL = "https://abcdxyz.supabase.co";
export const SUPABASE_ANON_KEY = "eyJhbGciOi...";
```

La clave **anon** es pública por diseño: va dentro de la app y la seguridad la dan las reglas del paso 2. **Nunca** pegues la clave `service_role`.

## 6. Primer uso

1. Abre la app y toca **Crear cuenta** con el correo del paso 3. Confirma el correo y entra.
2. Ya como entrenador, agrega a tus socios desde **Socios → Nuevo socio**, con su correo.
3. Cada socio entra a la app, toca **Crear cuenta** con ese mismo correo, lo confirma y ve su espacio.

Si alguien crea una cuenta con un correo que no está registrado, verá el mensaje "Cuenta sin vincular" hasta que un entrenador lo agregue con ese correo.

## Qué protege la base de datos

- Un socio solo ve su ficha, sus entrenamientos, su agenda, sus evaluaciones y sus Fitcoins.
- Solo los entrenadores crean o editan socios, rutinas, agenda, evaluaciones y avisos.
- Solo el administrador agrega o quita entrenadores.
- Los Fitcoins tienen montos fijos, un premio por día y no permiten canjear sin saldo.
- Nadie puede publicar a nombre de otro socio. El autor o un entrenador puede borrar una publicación.
- Quien no tiene cuenta vinculada no ve nada.

## Actualizar la base de datos

Cuando la app reciba funciones nuevas (por ejemplo, la agenda de evaluaciones y las clases grupales), vuelve a abrir **SQL Editor**, pega el archivo `supabase/schema.sql` completo y presiona **Run**. Se puede ejecutar varias veces: crea solo lo que falta y no borra datos.

## Cambio automático de rutina

Cada rutina puede tener un bloque (por ejemplo, "Bloque de adaptación", de 4 a 6 semanas) y una rutina siguiente. El entrenador los configura en **Entrenar → Editar rutina → Duración y progresión**.

Cuando un socio cumple las semanas máximas, pasa solo a la rutina siguiente. La revisión ocurre cada vez que alguien abre la app (función `public.advance_routines()`). Si además quieres que ocurra todos los días aunque nadie entre, activa la extensión **pg_cron** en Supabase (Database → Extensions) y ejecuta una vez:

```sql
select cron.schedule('linefit-avanzar-rutinas', '15 3 * * *', $$
  update public.members m set routine_id = r.next_routine_id,
         routine_started = m.routine_started + r.block_weeks * 7,
         prev_routine_id = m.routine_id
    from public.routines r
   where r.id = m.routine_id and r.block_weeks is not null and r.next_routine_id is not null
     and m.routine_started + r.block_weeks * 7 <= (now() at time zone 'America/Santiago')::date
$$);
```
