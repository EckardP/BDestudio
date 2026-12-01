# Taller Práctico: Replicación Master-Slave en MySQL

> **Fuente original:** `Corte 1/Talleres/Taller de replicación.txt`

## 1. Concepto y arquitectura del laboratorio

La **replicación Master-Slave** en MySQL permite propagar en tiempo real las operaciones de escritura realizadas en un servidor principal (**Master**) hacia uno o varios servidores secundarios (**Slaves**) configurados para solo lectura, utilizando el protocolo **GTID** (*Global Transaction Identifier*).

El entorno desplegado con Docker Compose consta de tres nodos MySQL 8.0 conectados a una red privada (`replication_net`):

| Servicio / Contenedor | Rol | `server-id` | Puerto host:contenedor | Contraseña `root` | Archivo de configuración |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `mysql_master` | Master (escritura) | `1` | `3306:3306` | `master_password` | `./conf/my_master.cnf` |
| `mysql_slave1` | Slave 1 (solo lectura) | `2` | `3307:3306` | `slave1_password` | `./conf/my_slave.cnf` |
| `mysql_slave2` | Slave 2 (solo lectura) | `3` | `3308:3306` | `slave2_password` | `./conf/my_slave.cnf` |

**Herramientas requeridas:**
- Docker Desktop.
- Editor de texto o IDE (por ejemplo, VS Code).

---

## 2. Paso 1: Configuración del entorno Docker

### 2.1. Estructura del proyecto y archivos `.cnf`

Crear las carpetas del proyecto:

```bash
mkdir mysql_replication_taller
cd mysql_replication_taller
mkdir conf
```

Archivo `conf/my_master.cnf` (configuración del Master):

```ini
[mysqld]
log-bin=mysql-bin
server-id=1
gtid_mode=ON
enforce_gtid_consistency=ON
```

Archivo `conf/my_slave.cnf` (configuración base de los Slaves):

```ini
[mysqld]
gtid_mode=ON
enforce_gtid_consistency=ON
```

> Los `server-id` de los esclavos se definen directamente en `docker-compose.yml` mediante `command`.

### 2.2. Archivo `docker-compose.yml`

```yaml
version: '3.8'

services:
  mysql_master:
    image: mysql:8.0
    container_name: mysql_master
    volumes:
      - ./conf/my_master.cnf:/etc/mysql/my.cnf
      - ./master_data:/var/lib/mysql
    ports:
      - "3306:3306"
    environment:
      - MYSQL_ROOT_PASSWORD=master_password
    command: --server-id=1
    networks:
      - replication_net

  mysql_slave1:
    image: mysql:8.0
    container_name: mysql_slave1
    volumes:
      - ./conf/my_slave.cnf:/etc/mysql/my.cnf
      - ./slave1_data:/var/lib/mysql
    ports:
      - "3307:3306"
    environment:
      - MYSQL_ROOT_PASSWORD=slave1_password
    command: --server-id=2
    networks:
      - replication_net
    depends_on:
      - mysql_master

  mysql_slave2:
    image: mysql:8.0
    container_name: mysql_slave2
    volumes:
      - ./conf/my_slave.cnf:/etc/mysql/my.cnf
      - ./slave2_data:/var/lib/mysql
    ports:
      - "3308:3306"
    environment:
      - MYSQL_ROOT_PASSWORD=slave2_password
    command: --server-id=3
    networks:
      - replication_net
    depends_on:
      - mysql_master

networks:
  replication_net:
```

### 2.3. Inicio de los contenedores

```bash
docker-compose up -d
```

---

## 3. Paso 2: Configuración de la replicación

### 3.1. Creación del usuario de replicación en el Master

Conectarse al Master (contraseña: `master_password`):

```bash
docker exec -it mysql_master mysql -u root -p
```

Crear el usuario con privilegios para leer el log binario:

```sql
CREATE USER 'repl_user'@'%' IDENTIFIED BY 'replication_password';
GRANT REPLICATION SLAVE ON *.* TO 'repl_user'@'%';
FLUSH PRIVILEGES;
exit;
```

### 3.2. Configuración de los Slaves

**En `mysql_slave1`** (contraseña: `slave1_password`):

```bash
docker exec -it mysql_slave1 mysql -u root -p
```

```sql
CHANGE MASTER TO
    MASTER_HOST='mysql_master',
    MASTER_USER='repl_user',
    MASTER_PASSWORD='replication_password',
    MASTER_AUTO_POSITION=1;

START SLAVE;
exit;
```

**En `mysql_slave2`** (contraseña: `slave2_password`):

```bash
docker exec -it mysql_slave2 mysql -u root -p
```

```sql
CHANGE MASTER TO
    MASTER_HOST='mysql_master',
    MASTER_USER='repl_user',
    MASTER_PASSWORD='replication_password',
    MASTER_AUTO_POSITION=1;

START SLAVE;
exit;
```

### 3.3. Verificación del estado de la replicación

Conectarse a cualquier esclavo (por ejemplo, `mysql_slave1`):

```bash
docker exec -it mysql_slave1 mysql -u root -p
```

Ejecutar:

```sql
SHOW SLAVE STATUS\G
```

**Criterio de éxito:** verificar que los campos `Slave_IO_Running` y `Slave_SQL_Running` muestren ambos el valor `Yes`.

---

## 4. Paso 3: Operaciones CRUD y verificación

### 4.1. Operaciones CRUD en el servidor Master

Conectarse al Master:

```bash
docker exec -it mysql_master mysql -u root -p
```

Ejecutar DDL y operaciones `INSERT`, `UPDATE` y `DELETE`:

```sql
CREATE DATABASE master_slave_db;
USE master_slave_db;

CREATE TABLE products (
    id INT AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(255) NOT NULL,
    price DECIMAL(10, 2)
);

-- INSERT (Crear registro)
INSERT INTO products (name, price) VALUES ('Laptop', 1200.50);

-- UPDATE (Actualizar registro)
UPDATE products SET price = 1250.00 WHERE name = 'Laptop';

-- DELETE (Eliminar registro)
INSERT INTO products (name, price) VALUES ('Mouse', 25.00);
DELETE FROM products WHERE name = 'Mouse';
```

### 4.2. Verificación en los servidores esclavos

Conectarse a un esclavo especificando la base de datos replicada:

```bash
docker exec -it mysql_slave1 mysql -u root -p master_slave_db
```

Consultar la tabla:

```sql
SELECT * FROM products;
```

**Comportamiento esperado:** debe retornar **una sola fila**: `Laptop` con el precio actualizado a `1250.00` (el registro `Mouse` fue eliminado), confirmando la propagación de `CREATE`, `INSERT`, `UPDATE` y `DELETE`.

---

## 5. Paso 4: Finalización y limpieza

Detener y eliminar los contenedores:

```bash
docker-compose down
```

Eliminar los datos persistentes en disco (opcional):

```bash
rm -rf master_data slave1_data slave2_data
```

---

## Puntos clave y trampas frecuentes

- **`server-id` único por nodo:** cada instancia del clúster debe tener un `server-id` distinto (`1` para el Master, `2` para Slave 1, `3` para Slave 2). En este taller, los de los esclavos se pasan por `command: --server-id=...` en `docker-compose.yml` para reutilizar el mismo archivo `my_slave.cnf`.
- **Requisitos del protocolo GTID:** tanto el Master como los Slaves deben tener activados `gtid_mode=ON` y `enforce_gtid_consistency=ON`, y el Master requiere `log-bin=mysql-bin`. Esto habilita `MASTER_AUTO_POSITION=1` en los esclavos sin tener que indicar manualmente archivo y posición del binlog.
- **Verificación obligatoria de ambos hilos:** en `SHOW SLAVE STATUS\G`, tanto `Slave_IO_Running` (recepción de eventos desde el Master) como `Slave_SQL_Running` (aplicación local de eventos) deben estar en `Yes`.
- **Resolución de nombres en Docker:** `MASTER_HOST='mysql_master'` funciona porque todos los contenedores comparten la misma red personalizada `replication_net`.
- **Persistencia de volúmenes tras `docker-compose down`:** bajar los contenedores no borra las carpetas `master_data`, `slave1_data` y `slave2_data`; si se requiere reiniciar el laboratorio desde cero, deben eliminarse manualmente.
