# Actividad 1: Despliegue de PostgreSQL con Docker

> **Fuente original:** `Corte 1/Actividades/Actividad 1/postgres-docker/README.txt` y `Corte 1/Actividades/Actividad 1/postgres-docker/compose.yaml`

## Prerrequisitos

- **Docker Desktop** (Windows) o **Docker** (Linux / macOS).
- **DataGrip** (Windows, macOS o Linux).

---

## Configuración de Docker Compose (`compose.yaml`)

```yaml
services:
  postgres:
    image: postgres:17
    container_name: postgres-local
    restart: unless-stopped

    environment:
      POSTGRES_USER: arivera
      POSTGRES_PASSWORD: pantera2341
      POSTGRES_DB: bd_test

    ports:
      - "127.0.0.1:5432:5432"

    volumes:
      - ./postgres-data:/var/lib/postgresql/data

    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U app_user -d app_db"]
      interval: 5s
      timeout: 5s
      retries: 5
```

### Detalles de configuración relevantes
- **Imagen:** `postgres:17`.
- **Contenedor:** `postgres-local` con política `restart: unless-stopped`.
- **Exposición de red:** puerto `5432` enlazado únicamente a la interfaz local (`127.0.0.1:5432:5432`).
- **Persistencia:** montaje de volumen local `./postgres-data` hacia `/var/lib/postgresql/data`.

---

## Comandos de Despliegue y Verificación

1. **Preparar directorios de trabajo:**
   ```bash
   mkdir -p postgres-docker
   cd postgres-docker
   mkdir -p postgres-data
   ```

2. **Levantar el contenedor en segundo plano:**
   ```bash
   docker compose up -d
   ```

3. **Verificar que el contenedor esté activo:**
   ```bash
   docker compose ps
   ```

4. **Consultar los logs de PostgreSQL en tiempo real:**
   ```bash
   docker compose logs -f postgres
   ```

5. **Conectarse mediante `psql` dentro del contenedor:**
   ```bash
   docker exec -it postgres-local psql \
     -U arivera \
     -d bd_test
   ```

---

## Datos de Conexión para DataGrip

| Parámetro | Valor en `README.txt` | Valor en `compose.yaml` |
| --- | --- | --- |
| **Host** | `localhost` | `127.0.0.1` |
| **Puerto** | `5432` | `5432` |
| **Usuario** | `arivera` | `arivera` |
| **Password** | `pantera2341` | `pantera2341` |
| **Base de datos** | `db_test` *(ver nota abajo)* | `bd_test` |

---

## Creación de Esquema, Tabla e Importación

### Crear esquema
```sql
CREATE SCHEMA unicesar;
```

### Crear tabla `unicesar.clientes`
```sql
CREATE TABLE unicesar.clientes (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    codigo VARCHAR(100),
    nombre VARCHAR(100),
    apellido VARCHAR(100),
    correo VARCHAR(100),
    direccion VARCHAR(100),
    activo BOOL,
    salario BIGINT,
    fecha_nacimiento DATE,
    creado_en TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    editado_en TIMESTAMPTZ
);
```

### Carga de datos
- Importar el archivo `clientes.csv` en la tabla `unicesar.clientes`.

---

## Puntos clave y trampas frecuentes

- **Discrepancia en el nombre de la base de datos (`bd_test` vs. `db_test`):** en `compose.yaml` (`POSTGRES_DB`) y en el comando `docker exec ... psql` la base se llama `bd_test`, mientras que en el bloque de conexión de DataGrip del `README.txt` aparece escrita como `db_test`. Al conectar desde DataGrip debe usarse el nombre real creado por el contenedor (`bd_test`).
- **Discrepancia en el `healthcheck` de `compose.yaml`:** el comando de verificación ejecuta `pg_isready -U app_user -d app_db`, aunque las variables de entorno definen `POSTGRES_USER: arivera` y `POSTGRES_DB: bd_test`. Esto puede hacer que el *healthcheck* reporte estado incorrecto o fallido si no se alinea con el usuario y base de datos reales.
- **Columna `id` con `GENERATED ALWAYS AS IDENTITY`:** al importar `clientes.csv`, PostgreSQL genera automáticamente el `id` (y `creado_en` toma `CURRENT_TIMESTAMP` por defecto), por lo que debe cuidarse el mapeo de columnas durante la importación.
- **Directorio de persistencia:** `./postgres-data` almacena los archivos físicos de PostgreSQL fuera del contenedor para no perder datos al recrearlo.
