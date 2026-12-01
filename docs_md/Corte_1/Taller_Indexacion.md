# Taller Práctico: Indexación de Bases de Datos

> **Fuente original:** `Corte 1/Talleres/Taller de Indexación.txt`

## 1. Concepto y objetivo del laboratorio

La **indexación** permite optimizar drásticamente el rendimiento de las consultas de lectura sobre tablas con grandes volúmenes de datos. En este taller se despliegan instancias de **MySQL**, **PostgreSQL** y **MS SQL Server** con Docker, poblando tablas **con índice** y **sin índice** con **1,000,000 de registros** para comparar tiempos de respuesta y planes de ejecución.

Tipos de índices cubiertos:
- `PRIMARY KEY` (B-Tree / Clustered).
- `UNIQUE`.
- Secundario simple y Compuesto.
- `HASH` (PostgreSQL).
- `FULLTEXT` / Texto completo (`FULLTEXT` en MySQL, `GIN` + `to_tsvector` en PostgreSQL, `FULLTEXT CATALOG` + `FULLTEXT INDEX` en MS SQL Server).
- `CLUSTERED` vs. `NON-CLUSTERED` (MS SQL Server).

**Herramientas requeridas:**
- Docker Desktop.
- Editor de texto o IDE (por ejemplo, VS Code con extensiones para cada SGBD).

---

## 2. Parte 1: Indexación en MySQL

### 2.1. Entorno Docker (`docker-compose.yml`)

```yaml
version: '3.8'

services:
  mysql:
    image: mysql:8.0
    container_name: mysql-indexing
    environment:
      - MYSQL_ROOT_PASSWORD=password
      - MYSQL_DATABASE=indexing_db
    ports:
      - "3306:3306"
```

Iniciar el contenedor:

```bash
docker-compose up -d
```

### 2.2. Creación y población de tablas (1 millón de registros)

Conectarse a `indexing_db`:

```sql
USE indexing_db;

CREATE TABLE productos_sin_indice (
    id INT NOT NULL,
    nombre VARCHAR(255) NOT NULL,
    precio DECIMAL(10, 2),
    descripcion TEXT
);

CREATE TABLE productos_con_indice (
    id INT NOT NULL,
    nombre VARCHAR(255) NOT NULL,
    precio DECIMAL(10, 2),
    descripcion TEXT,
    PRIMARY KEY (id)
);

DELIMITER $$
CREATE PROCEDURE create_large_dataset()
BEGIN
    DECLARE i INT DEFAULT 0;
    WHILE i < 1000000 DO
        INSERT INTO productos_sin_indice (id, nombre, precio, descripcion)
        VALUES (i, CONCAT('Producto ', i), RAND() * 1000, 'Descripción del producto');

        INSERT INTO productos_con_indice (id, nombre, precio, descripcion)
        VALUES (i, CONCAT('Producto ', i), RAND() * 1000, 'Descripción del producto');

        SET i = i + 1;
    END WHILE;
END$$
DELIMITER ;

CALL create_large_dataset();
```

### 2.3. Creación de índices y consultas de prueba

```sql
-- Agrega índices a la tabla con índices
ALTER TABLE productos_con_indice ADD UNIQUE INDEX idx_nombre_unique (nombre);
ALTER TABLE productos_con_indice ADD INDEX idx_precio (precio);
ALTER TABLE productos_con_indice ADD INDEX idx_nombre_precio (nombre, precio);
ALTER TABLE productos_con_indice ADD FULLTEXT(descripcion);

-- CONSULTA DE PRUEBA 1: Búsqueda por ID (Índice PRIMARY KEY)
SELECT * FROM productos_sin_indice WHERE id = 500000;
SELECT * FROM productos_con_indice WHERE id = 500000;

-- CONSULTA DE PRUEBA 2: Búsqueda por nombre (Índice UNIQUE)
SELECT * FROM productos_sin_indice WHERE nombre = 'Producto 999999';
SELECT * FROM productos_con_indice WHERE nombre = 'Producto 999999';

-- CONSULTA DE PRUEBA 3: Búsqueda de rango (Índice Secundario)
SELECT * FROM productos_sin_indice WHERE precio > 990;
SELECT * FROM productos_con_indice WHERE precio > 990;

-- CONSULTA DE PRUEBA 4: Búsqueda con Índice Compuesto
SELECT * FROM productos_con_indice
WHERE nombre = 'Producto 500000' AND precio > 100;

-- CONSULTA DE PRUEBA 5: Búsqueda de Texto Completo
SELECT * FROM productos_con_indice
WHERE MATCH(descripcion) AGAINST('producto');
```

**Verificación de rendimiento:** ejecutar cada consulta varias veces para observar el tiempo de respuesta y anteponer `EXPLAIN` para inspeccionar el plan de ejecución y confirmar que los índices se estén utilizando.

---

## 3. Parte 2: Indexación en PostgreSQL

### 3.1. Entorno Docker (`docker-compose.yml`)

```yaml
version: '3.8'

services:
  postgres:
    image: postgres:14
    container_name: postgres-indexing
    environment:
      - POSTGRES_PASSWORD=password
      - POSTGRES_DB=indexing_db
    ports:
      - "5432:5432"
```

Iniciar el contenedor:

```bash
docker-compose up -d
```

### 3.2. Creación y población de tablas con `GENERATE_SERIES`

```sql
-- Tabla sin índices
CREATE TABLE productos_sin_indice_pg (
    id INT,
    nombre VARCHAR(255),
    precio DECIMAL(10, 2),
    descripcion TEXT
);

-- Tabla con índices
CREATE TABLE productos_con_indice_pg (
    id INT,
    nombre VARCHAR(255),
    precio DECIMAL(10, 2),
    descripcion TEXT
);

-- Población de las tablas con 1 millón de registros
INSERT INTO productos_sin_indice_pg (id, nombre, precio, descripcion)
SELECT s, 'Producto ' || s, (random() * 1000)::decimal(10,2), 'Descripción del producto'
FROM GENERATE_SERIES(1, 1000000) AS s;

INSERT INTO productos_con_indice_pg (id, nombre, precio, descripcion)
SELECT s, 'Producto ' || s, (random() * 1000)::decimal(10,2), 'Descripción del producto'
FROM GENERATE_SERIES(1, 1000000) AS s;
```

### 3.3. Creación de índices y medición con `EXPLAIN ANALYZE`

```sql
-- Creación de índices
ALTER TABLE productos_con_indice_pg ADD PRIMARY KEY (id); -- Índice B-TREE
CREATE UNIQUE INDEX idx_nombre ON productos_con_indice_pg (nombre);
CREATE INDEX idx_precio ON productos_con_indice_pg (precio);
CREATE INDEX idx_compuesto ON productos_con_indice_pg (nombre, precio);

-- Índice de tipo HASH (para búsquedas de igualdad)
CREATE INDEX idx_hash ON productos_con_indice_pg USING HASH (nombre);

-- Índice de Texto Completo (GIN)
CREATE INDEX idx_descripcion_gin
ON productos_con_indice_pg USING GIN (to_tsvector('spanish', descripcion));

-- CONSULTA DE PRUEBA 1: Búsqueda por ID
EXPLAIN ANALYZE SELECT * FROM productos_sin_indice_pg WHERE id = 500000;
EXPLAIN ANALYZE SELECT * FROM productos_con_indice_pg WHERE id = 500000;
```

---

## 4. Parte 3: Indexación en MS SQL Server

MS SQL Server distingue entre índices **`CLUSTERED`** (ordena físicamente los datos de la tabla; creado por defecto con `PRIMARY KEY`) y **`NON-CLUSTERED`** (estructuras separadas que apuntan a los datos). Una tabla sin índice clustered se denomina **Heap Table**.

### 4.1. Entorno Docker (`docker-compose.yml`)

```yaml
version: '3.8'

services:
  mssql:
    image: mcr.microsoft.com/mssql/server:2019-latest
    container_name: mssql-indexing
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

Conectarse con usuario `sa` y contraseña `YourStrong@Password`.

### 4.2. Creación y población de tablas (1 millón de registros)

```sql
USE master;
GO
CREATE DATABASE indexing_db;
GO
USE indexing_db;
GO

-- Tabla sin índices (Heap Table)
CREATE TABLE Productos_Sin_Indice_mssql (
    ID INT,
    Nombre VARCHAR(255),
    Precio DECIMAL(10, 2),
    Descripcion NVARCHAR(MAX)
);

-- Tabla con índices (Clustered Index por defecto)
CREATE TABLE Productos_Con_Indice_mssql (
    ID INT PRIMARY KEY, -- Esto crea un índice Clustered
    Nombre VARCHAR(255) NOT NULL,
    Precio DECIMAL(10, 2),
    Descripcion NVARCHAR(MAX)
);
GO

-- Población de las tablas (1 millón de registros)
DECLARE @i INT = 1;
WHILE @i <= 1000000
BEGIN
    INSERT INTO Productos_Sin_Indice_mssql (ID, Nombre, Precio, Descripcion)
    VALUES (@i, 'Producto ' + CONVERT(VARCHAR(10), @i), RAND() * 1000, N'Descripción del producto');

    INSERT INTO Productos_Con_Indice_mssql (ID, Nombre, Precio, Descripcion)
    VALUES (@i, 'Producto ' + CONVERT(VARCHAR(10), @i), RAND() * 1000, N'Descripción del producto');

    SET @i = @i + 1;
END;
GO
```

### 4.3. Creación de índices, estadísticas y búsqueda Full-Text

```sql
-- Crea índices NON-CLUSTERED adicionales
CREATE UNIQUE NONCLUSTERED INDEX IDX_Nombre_Unique
ON Productos_Con_Indice_mssql (Nombre);

CREATE NONCLUSTERED INDEX IDX_Nombre_Precio
ON Productos_Con_Indice_mssql (Nombre, Precio);

-- Habilitar estadísticas de tiempo e I/O para medir el rendimiento
SET STATISTICS TIME ON;
SET STATISTICS IO ON;
GO

-- CONSULTA DE PRUEBA 1: Búsqueda por ID (Índice Clustered)
SELECT * FROM Productos_Sin_Indice_mssql WHERE ID = 500000;
SELECT * FROM Productos_Con_Indice_mssql WHERE ID = 500000;

-- CONSULTA DE PRUEBA 2: Búsqueda con Índice Compuesto
SELECT * FROM Productos_Con_Indice_mssql
WHERE Nombre = 'Producto 500000' AND Precio < 100;
GO

-- Habilitar la búsqueda de texto completo
EXEC sp_configure 'show advanced options', 1;
RECONFIGURE;
EXEC sp_configure 'full-text search', 1;
RECONFIGURE;
GO

CREATE FULLTEXT CATALOG FT_Catalogo AS DEFAULT;
GO
CREATE FULLTEXT INDEX ON Productos_Con_Indice_mssql (Descripcion)
KEY INDEX PK_Productos_Con_Indice;
GO

-- Búsqueda de texto completo
SELECT * FROM Productos_Con_Indice_mssql
WHERE CONTAINS(Descripcion, 'producto');
GO

SET STATISTICS TIME OFF;
SET STATISTICS IO OFF;
GO
```

---

## 5. Comparativa entre motores

| Aspecto | MySQL 8.0 | PostgreSQL 14 | MS SQL Server 2019 |
| :--- | :--- | :--- | :--- |
| **Generación de datos (1M filas)** | Procedimiento almacenado con bucle `WHILE` | `INSERT ... SELECT FROM GENERATE_SERIES(1, 1000000)` | Bucle T-SQL `WHILE @i <= 1000000` |
| **Índice de texto completo** | `ADD FULLTEXT(col)` + `MATCH(col) AGAINST(...)` | `USING GIN (to_tsvector('spanish', col))` | `sp_configure` + `CREATE FULLTEXT CATALOG` + `CREATE FULLTEXT INDEX` + `CONTAINS(...)` |
| **Herramienta de medición** | `EXPLAIN` y tiempos de respuesta | `EXPLAIN ANALYZE` | `SET STATISTICS TIME ON;` y `SET STATISTICS IO ON;` |
| **Tipo por defecto de `PRIMARY KEY`** | Índice primario | Índice `B-TREE` | Índice `CLUSTERED` (sin él, la tabla es una `Heap Table`) |

---

## 6. Conclusión técnica y limpieza

- Las consultas sobre tablas con índices se ejecutan en una fracción del tiempo respecto a las tablas sin índices.
- **Compromiso (trade-off):** aunque los índices mejoran drásticamente las lecturas, **añaden sobrecarga en las operaciones de escritura (`INSERT`, `UPDATE`, `DELETE`)**.

Limpieza de contenedores:

```bash
docker-compose down
```

---

## Puntos clave y trampas frecuentes

- **Sobrecarga en escritura:** crear índices innecesarios penaliza las operaciones `INSERT`, `UPDATE` y `DELETE`; siempre se debe balancear velocidad de lectura vs. costo de mantenimiento.
- **Índices `HASH` en PostgreSQL:** están diseñados específicamente para **búsquedas de igualdad** (`=`), no para rangos.
- **Requisitos de Full-Text en MS SQL Server:** requiere habilitar la característica a nivel de servidor (`sp_configure 'full-text search', 1; RECONFIGURE;`), crear un `FULLTEXT CATALOG` y referenciar un índice clave único (`KEY INDEX`) existente en `CREATE FULLTEXT INDEX`.
- **Verificación del plan de ejecución:** no basta con crear un índice; hay que comprobar con `EXPLAIN` (MySQL), `EXPLAIN ANALYZE` (PostgreSQL) o `STATISTICS TIME/IO` (MS SQL Server) que el optimizador efectivamente lo utiliza.
- **Tabla sin `PRIMARY KEY` en MS SQL Server:** se almacena como **Heap Table** (sin índice clustered), obligando a escaneos completos en búsquedas por `ID`.
