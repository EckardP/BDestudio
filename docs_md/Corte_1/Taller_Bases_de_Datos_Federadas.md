# Taller de Bases de Datos Federadas con Trino y Docker

> **Fuente original:** `Corte 1/Talleres/Taller bases de datos Federadas.txt`

## 1. Concepto y arquitectura del laboratorio

Una **base de datos federada** permite centralizar el acceso y ejecutar consultas SQL sobre múltiples fuentes de datos heterogéneas sin migrar ni consolidar físicamente los datos en un único motor.

En este laboratorio se despliega un entorno multi-contenedor con Docker Compose compuesto por tres servicios:

| Servicio (`docker-compose`) | Nombre del contenedor | Imagen | Puerto | Rol |
| :--- | :--- | :--- | :--- | :--- |
| `mysql_db` | `mysql_server` | `mysql:8.0` | `3306:3306` | Fuente de datos relacional 1 (tabla `employees`) |
| `postgres_db` | `postgres_server` | `postgres:14` | `5432:5432` | Fuente de datos relacional 2 (tabla `projects`) |
| `trino_coordinator` | `trino_coordinator` | `trinodb/trino:latest` | `8080:8080` | Motor de consultas federadas (conecta MySQL y PostgreSQL como catálogos) |

**Herramientas requeridas:**
- Docker Desktop (incluye Docker Compose).
- Editor de texto o IDE (por ejemplo, VS Code o Sublime Text).

---

## 2. Paso 1: Preparación del entorno Docker

### 2.1. Creación del proyecto

```bash
mkdir taller_federacion
cd taller_federacion
```

### 2.2. Configuración de `docker-compose.yml`

```yaml
version: '3.8'

services:
  mysql_db:
    image: mysql:8.0
    container_name: mysql_server
    environment:
      - MYSQL_ROOT_PASSWORD=mysecretpassword
      - MYSQL_DATABASE=mydb
    ports:
      - "3306:3306"
    volumes:
      - ./mysql_data:/var/lib/mysql

  postgres_db:
    image: postgres:14
    container_name: postgres_server
    environment:
      - POSTGRES_USER=myuser
      - POSTGRES_PASSWORD=mysecretpassword
      - POSTGRES_DB=mydb
    ports:
      - "5432:5432"
    volumes:
      - ./postgres_data:/var/lib/postgresql/data

  trino_coordinator:
    image: trinodb/trino:latest
    container_name: trino_coordinator
    ports:
      - "8080:8080"
    environment:
      - TRINO_SERVER_CONFIG_CATALOGS=mysql,postgresql
      - TRINO_CATALOGS_MYSQL_CONNECTOR_NAME=mysql
      - TRINO_CATALOGS_MYSQL_CONNECTION_URL=jdbc:mysql://mysql_db:3306
      - TRINO_CATALOGS_MYSQL_CONNECTION_USER=root
      - TRINO_CATALOGS_MYSQL_CONNECTION_PASSWORD=mysecretpassword
      - TRINO_CATALOGS_POSTGRESQL_CONNECTOR_NAME=postgresql
      - TRINO_CATALOGS_POSTGRESQL_CONNECTION_URL=jdbc:postgresql://postgres_db:5432/mydb
      - TRINO_CATALOGS_POSTGRESQL_CONNECTION_USER=myuser
      - TRINO_CATALOGS_POSTGRESQL_CONNECTION_PASSWORD=mysecretpassword
    depends_on:
      - mysql_db
      - postgres_db
```

### 2.3. Ejecución de los contenedores

Iniciar los servicios en modo `detached` (segundo plano):

```bash
docker-compose up -d
```

---

## 3. Paso 2: Creación y población de datos

### 3.1. MySQL: tabla `employees`

Conectarse a la consola de MySQL:

```bash
docker exec -it mysql_server mysql -uroot -pmysecretpassword mydb
```

Crear y poblar la tabla:

```sql
CREATE TABLE employees (
    id INT PRIMARY KEY AUTO_INCREMENT,
    first_name VARCHAR(50),
    last_name VARCHAR(50),
    department VARCHAR(50)
);

INSERT INTO employees (first_name, last_name, department) VALUES
('Juan', 'Pérez', 'Ventas'),
('María', 'Gómez', 'Marketing'),
('Pedro', 'López', 'IT');
```

Salir de la consola de MySQL con `exit;`.

### 3.2. PostgreSQL: tabla `projects`

Conectarse a la consola de PostgreSQL:

```bash
docker exec -it postgres_server psql -U myuser -d mydb
```

Crear y poblar la tabla:

```sql
CREATE TABLE projects (
    project_id SERIAL PRIMARY KEY,
    project_name VARCHAR(100),
    start_date DATE,
    end_date DATE
);

INSERT INTO projects (project_name, start_date, end_date) VALUES
('Proyecto Alfa', '2025-01-15', '2025-06-30'),
('Proyecto Beta', '2025-03-01', '2025-12-31');
```

Salir de la consola de PostgreSQL con `\q`.

---

## 4. Paso 3: Consulta centralizada con Trino

### 4.1. Conexión a la CLI de Trino

```bash
docker exec -it trino_coordinator trino
```

### 4.2. Verificación de catálogos

En Trino, el concepto de **catálogo** representa cada fuente de datos conectada:

```sql
SHOW CATALOGS;
```

**Resultado esperado:** deben aparecer `mysql` y `postgresql` en el listado, confirmando que ambas conexiones fueron configuradas correctamente.

### 4.3. Consultas a fuentes individuales

Consulta a la tabla de MySQL:

```sql
SELECT * FROM mysql.mydb.employees;
```

Consulta a la tabla de PostgreSQL:

```sql
SELECT * FROM postgresql.mydb.public.projects;
```

### 4.4. Consulta federada (unión de ambas fuentes)

```sql
SELECT
    e.first_name,
    e.last_name,
    e.department,
    p.project_name
FROM
    mysql.mydb.employees e,
    postgresql.mydb.public.projects p
WHERE
    e.department = 'Ventas'
ORDER BY
    e.first_name;
```

**Comportamiento esperado:** retorna la combinación de los datos de empleados filtrados desde MySQL (`Ventas`) junto con los proyectos almacenados en PostgreSQL dentro de una sola sentencia SQL.

---

## 5. Paso 4: Finalización y limpieza

Salir de la CLI de Trino:

```sql
quit;
```

Detener y eliminar los contenedores (liberando puertos y recursos):

```bash
docker-compose down
```

---

## Puntos clave y trampas frecuentes

- **Jerarquía de nombres en Trino según el motor:** MySQL se referencia en 3 niveles (`catalogo.base_de_datos.tabla`, p. ej. `mysql.mydb.employees`), mientras que PostgreSQL incluye el esquema `public` (`postgresql.mydb.public.projects`).
- **Nombre de servicio vs. nombre de contenedor en Docker:** las URLs JDBC de Trino usan los nombres de servicio definidos en `docker-compose.yml` (`mysql_db:3306`, `postgres_db:5432/mydb`), mientras que los comandos `docker exec` usan `container_name` (`mysql_server`, `postgres_server`, `trino_coordinator`).
- **Validación previa con `SHOW CATALOGS;`:** es el paso de diagnóstico para comprobar que Trino cargó los conectores `mysql` y `postgresql` antes de lanzar consultas.
- **Naturaleza de la consulta federada del taller:** la sentencia `FROM mysql.mydb.employees e, postgresql.mydb.public.projects p WHERE e.department = 'Ventas'` realiza un producto cartesiano entre el empleado de Ventas y todos los proyectos (no existe clave foránea entre ambas tablas).
- **Comandos de salida distintos por consola:** `exit;` en MySQL, `\q` en PostgreSQL y `quit;` en Trino CLI.
