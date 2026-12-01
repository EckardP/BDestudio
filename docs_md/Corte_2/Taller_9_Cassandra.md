# Taller 9: Cassandra, Clúster de Nodos y API con FastAPI

> **Fuente original:** `Taller_No__9__Trabajando_con_Cassandra.txt` (Taller Práctico: Cassandra, Clúster de Nodos y API con FastAPI)

## 1. Objetivo y requisitos técnicos

Apache Cassandra se estudia como base de datos NoSQL de tipo **columnar** con arquitectura distribuida. El taller cubre el despliegue de un clúster de tres nodos con Docker Compose, el modelo de datos de Cassandra (**Keyspaces**, **Tablas** orientadas a consultas y **Claves Primarias** compuestas), operaciones CRUD con **CQL** (`cqlsh`) y la construcción de una API RESTful con FastAPI y `cassandra-driver`.

### Herramientas necesarias
- **Docker Desktop** (gestión de contenedores y `docker-compose`).
- **Python 3** y gestor de paquetes `pip`.
- Editor de texto o IDE (por ejemplo, VS Code).

---

## 2. Configuración del entorno Docker (Clúster de 3 nodos)

### 2.1. Creación del proyecto
```bash
mkdir taller_cassandra_api
cd taller_cassandra_api
```

### 2.2. Topología del clúster (`MyCassandraCluster`)

| Servicio / Hostname | Imagen | Rol / Seed | Puerto expuesto | Volumen | Dependencia |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `cassandra1` | `cassandra:4.0` | Nodo `seed` (`CASSANDRA_SEEDS=cassandra1`) | `9042:9042` | `./data1:/var/lib/cassandra` | — |
| `cassandra2` | `cassandra:4.0` | Nodo miembro (`CASSANDRA_SEEDS=cassandra1`) | — | `./data2:/var/lib/cassandra` | `cassandra1` |
| `cassandra3` | `cassandra:4.0` | Nodo miembro (`CASSANDRA_SEEDS=cassandra1`) | — | `./data3:/var/lib/cassandra` | `cassandra2` |

Cada nodo incluye un `healthcheck` que valida que el protocolo gossip esté activo (`nodetool statusgossip` igual a `'running'`) cada `30s` (`timeout: 10s`, `retries: 5`).

### 2.3. Archivo `docker-compose.yml`
```yaml
version: '3.8'

services:
  cassandra1:
    image: cassandra:4.0
    container_name: cassandra1
    hostname: cassandra1
    volumes:
      - ./data1:/var/lib/cassandra
    environment:
      - CASSANDRA_CLUSTER_NAME=MyCassandraCluster
      - CASSANDRA_SEEDS=cassandra1
    ports:
      - "9042:9042"
    healthcheck:
      test: ["CMD-SHELL", "[ $$(nodetool statusgossip) = 'running' ] || exit 1"]
      interval: 30s
      timeout: 10s
      retries: 5

  cassandra2:
    image: cassandra:4.0
    container_name: cassandra2
    hostname: cassandra2
    volumes:
      - ./data2:/var/lib/cassandra
    environment:
      - CASSANDRA_CLUSTER_NAME=MyCassandraCluster
      - CASSANDRA_SEEDS=cassandra1
    depends_on:
      - cassandra1
    healthcheck:
      test: ["CMD-SHELL", "[ $$(nodetool statusgossip) = 'running' ] || exit 1"]
      interval: 30s
      timeout: 10s
      retries: 5

  cassandra3:
    image: cassandra:4.0
    container_name: cassandra3
    hostname: cassandra3
    volumes:
      - ./data3:/var/lib/cassandra
    environment:
      - CASSANDRA_CLUSTER_NAME=MyCassandraCluster
      - CASSANDRA_SEEDS=cassandra1
    depends_on:
      - cassandra2
    healthcheck:
      test: ["CMD-SHELL", "[ $$(nodetool statusgossip) = 'running' ] || exit 1"]
      interval: 30s
      timeout: 10s
      retries: 5
```

### 2.4. Inicio del clúster
```bash
docker-compose up -d
```

---

## 3. Modelación de datos y operaciones desde `cqlsh`

### 3.1. Conexión y verificación del clúster
```bash
docker exec -it cassandra1 cqlsh
```

Dentro de `cqlsh`, para verificar que los tres nodos estén activos:
```sql
DESCRIBE CLUSTER
```

### 3.2. Keyspace, tabla orientada a consultas y CRUD en CQL
- **Keyspace:** `ecommerce_ks` con estrategia `SimpleStrategy` y `replication_factor: 3`.
- **Tabla orientada a la consulta:** `ordenes_por_usuario`, diseñada para consultar órdenes por usuario mediante `PRIMARY KEY ((user_id), order_id)` (`user_id` como *partition key* y `order_id` como *clustering key*).

```sql
// CREAR: Crear un Keyspace con factor de réplica 3
CREATE KEYSPACE ecommerce_ks WITH replication = {'class': 'SimpleStrategy', 'replication_factor': 3};

// USAR: Seleccionar el Keyspace
USE ecommerce_ks;

// CREAR: Crear una tabla orientada a la consulta (órdenes por usuario)
CREATE TABLE ordenes_por_usuario (
    user_id int,
    order_id uuid,
    order_date timestamp,
    product_name text,
    quantity int,
    price decimal,
    PRIMARY KEY ((user_id), order_id)
);

// INSERTAR: Insertar datos en la tabla
INSERT INTO ordenes_por_usuario (user_id, order_id, order_date, product_name, quantity, price)
VALUES (101, 7150a0a0-d261-11e9-963d-000000000000, toTimestamp(now()), 'Laptop', 1, 1200.50);

INSERT INTO ordenes_por_usuario (user_id, order_id, order_date, product_name, quantity, price)
VALUES (101, 895b6c60-d261-11e9-963d-000000000000, toTimestamp(now()), 'Mouse', 2, 25.00);

// SELECCIONAR: Consultar todas las órdenes de un usuario (requiere la partition key)
SELECT * FROM ordenes_por_usuario WHERE user_id = 101;

// ACTUALIZAR: Modificar la cantidad de una orden
UPDATE ordenes_por_usuario SET quantity = 3
WHERE user_id = 101 AND order_id = 895b6c60-d261-11e9-963d-000000000000;

// ELIMINAR: Borrar una orden específica
DELETE FROM ordenes_por_usuario
WHERE user_id = 101 AND order_id = 7150a0a0-d261-11e9-963d-000000000000;

// Salir del shell de CQL
exit;
```

---

## 4. API RESTful con FastAPI y Cassandra

### 4.1. Dependencias y variables de entorno

Archivo `requirements.txt`:
```text
fastapi
uvicorn
python-dotenv
cassandra-driver
pydantic
```

Instalación:
```bash
pip install -r requirements.txt
```

Archivo `.env`:
```env
CASSANDRA_HOSTS=cassandra1,cassandra2,cassandra3
CASSANDRA_KEYSPACE=ecommerce_ks
```

### 4.2. Endpoints expuestos

| Método HTTP | Ruta | Consulta CQL | Validación / Respuesta |
| :--- | :--- | :--- | :--- |
| `POST` | `/ordenes` | `INSERT INTO ordenes_por_usuario ... VALUES (%s, %s, toTimestamp(now()), %s, %s, %s)` | Genera `order_id = uuid1()`; HTTP `201` |
| `GET` | `/ordenes/usuario/{user_id}` | `SELECT * FROM ordenes_por_usuario WHERE user_id = %s` | HTTP `404` si no hay filas |
| `PUT` | `/ordenes/{user_id}/{order_id}` | `UPDATE ordenes_por_usuario SET quantity = %s WHERE user_id = %s AND order_id = %s IF EXISTS` | Verifica `result.one().get('[applied]')`; HTTP `404` si falso |
| `DELETE` | `/ordenes/{user_id}/{order_id}` | `DELETE FROM ordenes_por_usuario WHERE user_id = %s AND order_id = %s` | Verifica `result.was_applied`; HTTP `404` si falso |

### 4.3. Archivo `app.py`
```python
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel
from typing import List, Optional
from cassandra.cluster import Cluster
from uuid import UUID, uuid1
import os
from dotenv import load_dotenv

load_dotenv()

# Cargar variables de entorno
CASSANDRA_HOSTS = os.getenv("CASSANDRA_HOSTS", "localhost").split(',')
CASSANDRA_KEYSPACE = os.getenv("CASSANDRA_KEYSPACE", "ecommerce_ks")

# Conexión a Cassandra
try:
    cluster = Cluster(CASSANDRA_HOSTS)
    session = cluster.connect(CASSANDRA_KEYSPACE)
except Exception as e:
    raise ConnectionError(f"No se pudo conectar a Cassandra: {e}")

app = FastAPI(
    title="API de Órdenes con Cassandra",
    description="API RESTful para gestionar órdenes de compra."
)

class Order(BaseModel):
    user_id: int
    product_name: str
    quantity: int
    price: float

# Endpoint CREATE: Crear una nueva orden
@app.post("/ordenes", status_code=201)
def create_order(order: Order):
    order_id = uuid1()
    query = (
        "INSERT INTO ordenes_por_usuario (user_id, order_id, order_date, product_name, quantity, price) "
        "VALUES (%s, %s, toTimestamp(now()), %s, %s, %s)"
    )
    session.execute(query, (order.user_id, order_id, order.product_name, order.quantity, order.price))
    return {"message": f"Orden {order_id} creada exitosamente."}

# Endpoint READ: Obtener todas las órdenes de un usuario
@app.get("/ordenes/usuario/{user_id}")
def get_orders_by_user(user_id: int):
    query = "SELECT * FROM ordenes_por_usuario WHERE user_id = %s"
    rows = session.execute(query, (user_id,))
    orders = [dict(row) for row in rows]
    if not orders:
        raise HTTPException(status_code=404, detail="No se encontraron órdenes para este usuario.")
    return orders

# Endpoint UPDATE: Actualizar la cantidad de un producto
@app.put("/ordenes/{user_id}/{order_id}")
def update_order_quantity(user_id: int, order_id: UUID, quantity: int):
    query = "UPDATE ordenes_por_usuario SET quantity = %s WHERE user_id = %s AND order_id = %s IF EXISTS"
    result = session.execute(query, (quantity, user_id, order_id))
    if not result.one().get('[applied]'):
        raise HTTPException(status_code=404, detail="Orden no encontrada.")
    return {"message": f"Cantidad de la orden {order_id} actualizada."}

# Endpoint DELETE: Eliminar una orden
@app.delete("/ordenes/{user_id}/{order_id}")
def delete_order(user_id: int, order_id: UUID):
    query = "DELETE FROM ordenes_por_usuario WHERE user_id = %s AND order_id = %s"
    result = session.execute(query, (user_id, order_id))
    if not result.was_applied:
        raise HTTPException(status_code=404, detail="Orden no encontrada.")
    return {"message": f"Orden {order_id} eliminada exitosamente."}
```

### 4.4. Ejecución y limpieza
Ejecución de la API (documentación interactiva Swagger/OpenAPI en `http://localhost:8000/docs`):
```bash
uvicorn app:app --host 0.0.0.0 --port 8000 --reload
```

Detención y limpieza:
- Presionar `Ctrl+C` en la terminal de Uvicorn.
- Eliminar contenedores y redes:
```bash
docker-compose down
```

---

## Puntos clave y trampas frecuentes

- **Modelado orientado a consultas:** La tabla `ordenes_por_usuario` se diseña directamente en función del patrón de consulta (`ordenes por usuario`), definiendo `PRIMARY KEY ((user_id), order_id)`.
- **Partition key obligatoria en `SELECT`:** Para consultar las órdenes de un usuario es obligatorio especificar la *partition key* en el filtro (`WHERE user_id = 101`).
- **Clave primaria completa en `UPDATE` y `DELETE`:** Tanto `UPDATE` como `DELETE` especifican ambos componentes de la clave primaria (`WHERE user_id = ... AND order_id = ...`).
- **Validación de existencia en `UPDATE` (`IF EXISTS`):** En `app.py`, la actualización usa la cláusula `IF EXISTS` y verifica `result.one().get('[applied]')` para devolver HTTP `404` si la orden no existe.
- **Nodo `seed` y verificación de salud:** `cassandra1` actúa como nodo `seed` (`CASSANDRA_SEEDS=cassandra1`) para que `cassandra2` y `cassandra3` se unan al clúster `MyCassandraCluster`. El estado de cada nodo se supervisa con `nodetool statusgossip` y el clúster completo con `DESCRIBE CLUSTER` en `cqlsh`.
- **Resolución de `CASSANDRA_HOSTS`:** El `.env` especifica `CASSANDRA_HOSTS=cassandra1,cassandra2,cassandra3` (hostnames internos de Docker), mientras que `app.py` contempla `"localhost"` como valor por defecto cuando la API corre en el host (donde `cassandra1` expone `9042:9042`).
