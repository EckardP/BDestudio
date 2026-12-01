# Taller 8: Redis, Clúster de Réplica y API con FastAPI

> **Fuente original:** `Taller_No__8__Trabajando_con_Redis.txt` (Taller Práctico: Redis, Clúster de Réplica y API con FastAPI)

## 1. Objetivo y requisitos técnicos

Redis se presenta como una base de datos en memoria de alto rendimiento (útil tanto como caché como base de datos). El taller cubre la configuración de un **clúster de réplica (master-slave)** con Docker, la manipulación de estructuras de datos nativas (**Strings**, **Hashes** y **Lists**) desde `redis-cli` y su integración mediante una API RESTful en FastAPI.

### Herramientas necesarias
- **Docker Desktop** (gestión de contenedores y `docker-compose`).
- **Python 3** y gestor de paquetes `pip`.
- Editor de texto o IDE (por ejemplo, VS Code).

---

## 2. Configuración del entorno Docker (Clúster Master-Slave)

### 2.1. Creación del proyecto
```bash
mkdir taller_redis_api
cd taller_redis_api
```

### 2.2. Topología del clúster (1 maestro y 2 réplicas)

| Servicio / Hostname | Imagen | Puerto Host:Contenedor | Volumen | Comando |
| :--- | :--- | :--- | :--- | :--- |
| `redis-master` | `redis:6.2-alpine` | `6379:6379` | `./data-master:/data` | `redis-server --appendonly yes` |
| `redis-slave1` | `redis:6.2-alpine` | `6380:6379` | `./data-slave1:/data` | `redis-server --slaveof redis-master 6379` |
| `redis-slave2` | `redis:6.2-alpine` | `6381:6379` | `./data-slave2:/data` | `redis-server --slaveof redis-master 6379` |

### 2.3. Archivo `docker-compose.yml`
```yaml
version: '3.8'

services:
  redis-master:
    image: redis:6.2-alpine
    container_name: redis-master
    hostname: redis-master
    command: redis-server --appendonly yes
    ports:
      - "6379:6379"
    volumes:
      - ./data-master:/data

  redis-slave1:
    image: redis:6.2-alpine
    container_name: redis-slave1
    hostname: redis-slave1
    command: redis-server --slaveof redis-master 6379
    ports:
      - "6380:6379"
    volumes:
      - ./data-slave1:/data
    depends_on:
      - redis-master

  redis-slave2:
    image: redis:6.2-alpine
    container_name: redis-slave2
    hostname: redis-slave2
    command: redis-server --slaveof redis-master 6379
    ports:
      - "6381:6379"
    volumes:
      - ./data-slave2:/data
    depends_on:
      - redis-master
```

### 2.4. Inicio del clúster
```bash
docker-compose up -d
```

---

## 3. Operaciones y consultas desde `redis-cli`

### 3.1. Conexión y verificación de replicación
Conexión a la instancia maestro:
```bash
docker exec -it redis-master redis-cli
```

Verificación del estado de replicación:
```redis
INFO replication
```

### 3.2. Manipulación de estructuras de datos nativas

| Estructura | Caso de uso en el taller | Comandos CRUD principales |
| :--- | :--- | :--- |
| **Strings** | Clave-valor simple (`user:1`, `user:2`) | `SET`, `GET`, `DEL` |
| **Hashes** | Objetos con múltiples campos (`product:1`) | `HSET`, `HGETALL`, `HGET`, `DEL` |
| **Lists** | Secuencias ordenadas (`notifications`) | `LPUSH`, `RPUSH`, `LRANGE`, `DEL` |

```redis
// CREATE y UPDATE (Strings)
SET user:1 'Juan Perez'
SET user:2 'Maria Lopez'

// READ (Strings)
GET user:1
GET user:2

// DELETE (Strings)
DEL user:2

// CREATE (Hashes)
HSET product:1 name 'Laptop' price 1200 stock 50

// READ (Hashes)
HGETALL product:1
HGET product:1 name

// UPDATE (Hashes)
HSET product:1 stock 49

// DELETE (Hashes)
DEL product:1

// CREATE (Lists)
LPUSH notifications 'user_login' 'new_purchase'
RPUSH notifications 'page_view'

// READ (Lists)
LRANGE notifications 0 -1

// DELETE (Lists)
DEL notifications

// Salir de la CLI de Redis
exit
```

---

## 4. API RESTful con FastAPI y Redis

### 4.1. Dependencias y variables de entorno

Archivo `requirements.txt`:
```text
fastapi
uvicorn
python-dotenv
redis
```

Instalación:
```bash
pip install -r requirements.txt
```

Archivo `.env`:
```env
REDIS_HOST=redis-master
REDIS_PORT=6379
```

### 4.2. Endpoints expuestos (almacenamiento como Hash `product:{id}`)

| Método HTTP | Ruta | Operación en Redis (`redis-py`) | Respuesta / Manejo de errores |
| :--- | :--- | :--- | :--- |
| `POST` | `/product` | `r.exists(...)` + `r.hmset(product_key, product.model_dump())` | HTTP `201`; HTTP `400` si ya existe |
| `GET` | `/product/{product_id}` | `r.hgetall(product_key)` | Convierte `price` y `stock` a `float`; HTTP `404` si vacío |
| `PUT` | `/product/{product_id}` | `r.exists(...)` + `r.hset(product_key, "price", new_price)` | HTTP `404` si no existe |
| `DELETE` | `/product/{product_id}` | `r.delete(product_key)` | HTTP `404` si retorna `0` |

### 4.3. Archivo `app.py`
```python
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel
from typing import Optional
import redis
import os
from dotenv import load_dotenv

load_dotenv()

# Cargar variables de entorno
REDIS_HOST = os.getenv("REDIS_HOST", "localhost")
REDIS_PORT = int(os.getenv("REDIS_PORT", 6379))

# Conexión a Redis
try:
    r = redis.Redis(host=REDIS_HOST, port=REDIS_PORT, decode_responses=True)
    r.ping()
except redis.exceptions.ConnectionError as e:
    raise ConnectionError(f"No se pudo conectar a Redis: {e}")

app = FastAPI(
    title="API de Productos con Redis",
    description="API RESTful para gestionar productos usando Redis."
)

# Modelo de datos para Pydantic
class Product(BaseModel):
    id: int
    name: str
    price: float
    stock: int

# Endpoint CREATE: Crear un nuevo producto (Hash)
@app.post("/product", status_code=201)
def create_product(product: Product):
    product_key = f"product:{product.id}"
    if r.exists(product_key):
        raise HTTPException(status_code=400, detail="El producto ya existe.")

    r.hmset(product_key, product.model_dump())
    return {"message": f"Producto con ID {product.id} creado exitosamente."}

# Endpoint READ: Obtener un producto por ID
@app.get("/product/{product_id}")
def get_product(product_id: int):
    product_key = f"product:{product_id}"
    product_data = r.hgetall(product_key)
    if not product_data:
        raise HTTPException(status_code=404, detail="Producto no encontrado.")

    # Convertir a tipos de datos correctos
    product = {k: float(v) if k in ["price", "stock"] else v for k, v in product_data.items()}
    return product

# Endpoint UPDATE: Actualizar el precio de un producto
@app.put("/product/{product_id}")
def update_product_price(product_id: int, new_price: float):
    product_key = f"product:{product_id}"
    if not r.exists(product_key):
        raise HTTPException(status_code=404, detail="Producto no encontrado.")

    r.hset(product_key, "price", new_price)
    return {"message": f"Precio del producto {product_id} actualizado a {new_price}."}

# Endpoint DELETE: Eliminar un producto
@app.delete("/product/{product_id}")
def delete_product(product_id: int):
    product_key = f"product:{product_id}"
    if r.delete(product_key) == 0:
        raise HTTPException(status_code=404, detail="Producto no encontrado.")

    return {"message": f"Producto con ID {product_id} eliminado exitosamente."}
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

- **Persistencia y replicación en Docker:** El nodo maestro habilita persistencia con `--appendonly yes`, mientras que las réplicas se enlazan mediante `--slaveof redis-master 6379`. El estado de la replicación se comprueba con `INFO replication`.
- **Conversión de tipos al leer Hashes:** Al conectarse con `decode_responses=True`, `r.hgetall(product_key)` devuelve todos los valores como cadenas (`str`); por ello `app.py` convierte explícitamente los campos numéricos (`price` y `stock`) al devolver el producto.
- **Control de existencia de claves:** Como `HSET`/`HMSET` sobrescriben o crean claves sin advertencia, la API valida previamente con `r.exists(product_key)` en `POST` (devuelve HTTP `400` si ya existe) y en `PUT` (devuelve HTTP `404` si no existe). En `DELETE`, verifica `r.delete(product_key) == 0`.
- **Rango completo en Lists:** Para consultar todos los elementos de una lista se utiliza `LRANGE <clave> 0 -1` (donde `LPUSH` inserta por la izquierda y `RPUSH` por la derecha).
- **Resolución de `REDIS_HOST`:** El `.env` del taller define `REDIS_HOST=redis-master` (nombre de contenedor en Docker), mientras que `app.py` usa `"localhost"` como valor por defecto en `os.getenv("REDIS_HOST", "localhost")`. Si la API se ejecuta fuera de Docker, debe apuntar al host local (`localhost:6379`).
