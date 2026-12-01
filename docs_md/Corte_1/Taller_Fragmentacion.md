# Taller Práctico: Particionamiento (Fragmentación) de Tablas

> **Fuente original:** `Corte 1/Talleres/Taller de fragmentación.txt`

## 1. Concepto y alcance

El **particionamiento de tablas** divide lógicamente y físicamente una tabla en segmentos más pequeños (particiones) para mejorar el rendimiento, la escalabilidad y la gestión de tablas con grandes volúmenes de datos.

En este taller se implementan estrategias de particionamiento por **RANGE**, **HASH** y **LIST** (implementado en MS SQL Server mediante `RANGE LEFT`) en tres SGBD desplegados con Docker: **MySQL**, **PostgreSQL** y **MS SQL Server**.

**Herramientas requeridas:**
- Docker Desktop.
- Editor de texto o IDE (por ejemplo, VS Code con extensiones para cada motor).

---

## 2. Parte 1: Particionamiento en MySQL

MySQL permite crear y modificar particiones con una sintaxis declarativa directamente sobre la tabla.

### 2.1. Entorno Docker (`docker-compose.yml`)

```yaml
version: '3.8'

services:
  mysql:
    image: mysql:8.0
    container_name: mysql-partitioning
    environment:
      - MYSQL_ROOT_PASSWORD=password
      - MYSQL_DATABASE=part_db
    ports:
      - "3306:3306"
```

Iniciar el contenedor:

```bash
docker-compose up -d
```

### 2.2. Particionamiento por `RANGE` al crear una tabla

Conectarse a `part_db` y crear la tabla `ventas_anuales` particionada por año:

```sql
USE part_db;

CREATE TABLE ventas_anuales (
    id INT NOT NULL AUTO_INCREMENT,
    empleado_id INT NOT NULL,
    venta_fecha DATE NOT NULL,
    monto DECIMAL(10, 2) NOT NULL,
    PRIMARY KEY(id, venta_fecha)
)
PARTITION BY RANGE (YEAR(venta_fecha)) (
    PARTITION p2022 VALUES LESS THAN (2023),
    PARTITION p2023 VALUES LESS THAN (2024),
    PARTITION p2024 VALUES LESS THAN (2025),
    PARTITION p_futuro VALUES LESS THAN MAXVALUE
);

INSERT INTO ventas_anuales (empleado_id, venta_fecha, monto) VALUES
(1, '2022-05-10', 150.00),
(2, '2023-01-20', 250.75),
(1, '2023-06-15', 300.50),
(3, '2024-03-01', 500.00),
(4, '2025-07-07', 99.99);

EXPLAIN PARTITIONS SELECT * FROM ventas_anuales
WHERE venta_fecha BETWEEN '2023-01-01' AND '2023-12-31';
```

### 2.3. Particionamiento por `HASH` de una tabla existente

MySQL permite particionar una tabla ya creada y poblada mediante `ALTER TABLE`:

```sql
CREATE TABLE usuarios (
    id INT NOT NULL,
    nombre VARCHAR(255) NOT NULL,
    PRIMARY KEY (id)
);

INSERT INTO usuarios (id, nombre) VALUES
(1, 'Juan'), (2, 'Ana'), (3, 'Luis'), (4, 'Maria'), (5, 'Pedro');

ALTER TABLE usuarios
PARTITION BY HASH(id)
PARTITIONS 4;

SELECT TABLE_NAME, PARTITION_NAME, TABLE_ROWS
FROM INFORMATION_SCHEMA.PARTITIONS
WHERE TABLE_NAME = 'usuarios';
```

---

## 3. Parte 2: Particionamiento en PostgreSQL

PostgreSQL utiliza un **modelo de particionamiento declarativo** basado en una tabla **"padre"** (que define la estructura y la estrategia de partición) y múltiples tablas **"hijas"** (una por cada partición).

### 3.1. Entorno Docker (`docker-compose.yml`)

```yaml
version: '3.8'

services:
  postgres:
    image: postgres:14
    container_name: postgres-partitioning
    environment:
      - POSTGRES_PASSWORD=password
      - POSTGRES_DB=part_db
    ports:
      - "5432:5432"
```

Iniciar el contenedor:

```bash
docker-compose up -d
```

### 3.2. Particionamiento por `RANGE` al crear una tabla

Conectarse a `part_db` y crear la tabla padre y sus particiones hijas:

```sql
-- Tabla principal que define la estructura
CREATE TABLE ventas_pg (
    id INT GENERATED ALWAYS AS IDENTITY,
    empleado_id INT NOT NULL,
    venta_fecha DATE NOT NULL,
    monto DECIMAL(10, 2) NOT NULL
) PARTITION BY RANGE (venta_fecha);

-- Tablas hijas para cada partición
CREATE TABLE ventas_2022 PARTITION OF ventas_pg
    FOR VALUES FROM ('2022-01-01') TO ('2023-01-01');

CREATE TABLE ventas_2023 PARTITION OF ventas_pg
    FOR VALUES FROM ('2023-01-01') TO ('2024-01-01');

CREATE TABLE ventas_2024 PARTITION OF ventas_pg
    FOR VALUES FROM ('2024-01-01') TO ('2025-01-01');

-- Inserta datos en la tabla principal
INSERT INTO ventas_pg (empleado_id, venta_fecha, monto) VALUES
(1, '2022-05-10', 150.00),
(2, '2023-01-20', 250.75),
(3, '2024-03-01', 500.00);

-- Verificación por partición específica y mediante tableoid
SELECT * FROM ventas_2023;
SELECT tableoid::regclass, * FROM ventas_pg;
```

### 3.3. Particionamiento de una tabla existente en PostgreSQL

PostgreSQL **no posee un comando directo** para particionar una tabla existente. El procedimiento consiste en:
1. Crear la nueva tabla particionada.
2. Migrar/mover los datos desde la tabla original.
3. Reemplazar la tabla original (mediante un script de migración).

---

## 4. Parte 3: Particionamiento en MS SQL Server

MS SQL Server emplea un **enfoque en dos pasos** previo a crear la tabla:
1. Definir una **función de partición** (`PARTITION FUNCTION`) que establece los límites.
2. Definir un **esquema de partición** (`PARTITION SCHEME`) que asigna las particiones a *Filegroups*.

### 4.1. Entorno Docker (`docker-compose.yml`)

```yaml
version: '3.8'

services:
  mssql:
    image: mcr.microsoft.com/mssql/server:2019-latest
    container_name: mssql-partitioning
    environment:
      - ACCEPT_EULA=Y
      - SA_PASSWORD=YourStrong@Password
    ports:
      - "1433:1433"
```

Iniciar el contenedor:

```bash
docker-compose up -d
```

### 4.2. Particionamiento al crear una tabla (etiquetado como Lista / `RANGE LEFT`)

```sql
-- Habilita la base de datos de prueba
USE master;
GO
CREATE DATABASE part_db;
GO
USE part_db;
GO

-- 1. Crea una Partition Function (Define los límites de las particiones)
CREATE PARTITION FUNCTION pf_regions (INT)
AS RANGE LEFT FOR VALUES (1, 2, 3);
GO
-- Esto crea 4 particiones: <=1, (1,2], (2,3], >3

-- 2. Crea un Partition Scheme (Asigna las particiones a Filegroups)
CREATE PARTITION SCHEME ps_regions
AS PARTITION pf_regions
ALL TO ([PRIMARY]);
GO

-- 3. Crea la tabla usando el esquema de partición
CREATE TABLE clientes_region (
    id INT NOT NULL,
    nombre VARCHAR(255) NOT NULL,
    region_id INT NOT NULL
) ON ps_regions(region_id);
GO

-- Inserta datos
INSERT INTO clientes_region (id, nombre, region_id) VALUES
(1, 'Alice', 1), (2, 'Bob', 2), (3, 'Charlie', 3), (4, 'Dave', 4);
GO

-- Verificación: la función $partition muestra a qué partición pertenece cada registro
SELECT
    id, nombre, region_id,
    $partition.pf_regions(region_id) AS numero_particion
FROM clientes_region;
GO
```

### 4.3. Particionamiento de una tabla existente en MS SQL Server

Al igual que en PostgreSQL, en MS SQL Server **no existe un comando directo** para particionar una tabla *in-place*. El proceso recomendado es crear la estructura particionada y migrar los datos (usando un asistente gráfico o un script T-SQL).

---

## 5. Comparativa entre motores

| Característica | MySQL 8.0 | PostgreSQL 14 | MS SQL Server 2019 |
| :--- | :--- | :--- | :--- |
| **Modelo de particionamiento** | Sintaxis declarativa embebida en `CREATE TABLE` / `ALTER TABLE` | Declarativo con tabla padre y tablas hijas (`PARTITION OF`) | Enfoque en 2 pasos: `PARTITION FUNCTION` + `PARTITION SCHEME` + `ON esquema(col)` |
| **Particionar tabla existente** | Sí, directo con `ALTER TABLE ... PARTITION BY ...` | No directo; requiere crear tabla particionada y migrar datos | No directo; requiere crear estructura particionada y migrar datos |
| **Verificación de distribución** | `EXPLAIN PARTITIONS ...` y consulta a `INFORMATION_SCHEMA.PARTITIONS` | `SELECT * FROM <tabla_hija>` y `SELECT tableoid::regclass, * FROM <tabla_padre>` | Función del sistema `$partition.<nombre_funcion>(columna)` |

---

## 6. Limpieza del entorno

```bash
docker-compose down
```

---

## Puntos clave y trampas frecuentes

- **Clave primaria compuesta en MySQL particionado:** en `ventas_anuales`, la `PRIMARY KEY(id, venta_fecha)` incluye la columna usada en la expresión de particionamiento (`venta_fecha`); omitirla genera error en MySQL.
- **Partición comodín `MAXVALUE` en MySQL:** `PARTITION p_futuro VALUES LESS THAN MAXVALUE` evita que fallen las inserciones con fechas posteriores al último límite definido (como el registro de `2025-07-07`).
- **Límites en `RANGE LEFT` de MS SQL Server:** `FOR VALUES (1, 2, 3)` con `RANGE LEFT` genera **4 particiones** (N + 1): `<= 1`, `(1, 2]`, `(2, 3]` y `> 3`.
- **Diferencia crítica al particionar tablas existentes:** únicamente MySQL permite particionar directamente con `ALTER TABLE`; tanto PostgreSQL como MS SQL Server exigen crear una estructura nueva y migrar los datos.
- **Rangos en PostgreSQL (`FROM ... TO ...`):** el límite superior de cada partición hija coincide con el límite inferior de la siguiente (`'2023-01-01'`), garantizando continuidad sin solapamiento.
