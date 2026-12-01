# Taller 6: MongoDB, Clúster de Réplica y API con FastAPI

> **Fuente original:** `Taller_No__6__Trabajando_con_MongoDB.txt` (Taller Práctico: MongoDB, Clúster y API con FastAPI)

## 1. Objetivo y requisitos técnicos

MongoDB se trabaja en este taller como base de datos documental desplegada en un **clúster de réplica (Replica Set)** con Docker para simular alta disponibilidad, integrando operaciones CRUD, documentos anidados, agregaciones e índices desde `mongosh` y mediante una API RESTful en Python con FastAPI.

### Herramientas necesarias
- **Docker Desktop** (gestión de contenedores y `docker-compose`).
- **Python 3** y gestor de paquetes `pip`.
- Editor de texto o IDE (por ejemplo, VS Code).

---

## 2. Configuración del entorno Docker (Replica Set)

### 2.1. Creación del proyecto
```bash
mkdir taller_mongodb_api
cd taller_mongodb_api
```

### 2.2. Topología del clúster (`rs0`)

| Servicio / Contenedor | Imagen | Puerto Host:Contenedor | Volumen | Rol / Comando |
| :--- | :--- | :--- | :--- | :--- |
| `mongodb1` | `mongo:6.0` | `27017:27017` | `./data1:/data/db` | Nodo de réplica (`--replSet rs0 --bind_ip_all --port 27017`) |
| `mongodb2` | `mongo:6.0` | `27018:27017` | `./data2:/data/db` | Nodo de réplica (`--replSet rs0 --bind_ip_all --port 27017`) |
| `replica_set_init` | `mongo:6.0` | — | — | Espera 10 s y ejecuta `rs.initiate(...)` sobre `mongodb1:27017` |

### 2.3. Archivo `docker-compose.yml`
```yaml
version: '3.8'

services:
  mongodb1:
    image: mongo:6.0
    container_name: mongodb1
    command: mongod --replSet rs0 --bind_ip_all --port 27017
    ports:
      - "27017:27017"
    volumes:
      - ./data1:/data/db

  mongodb2:
    image: mongo:6.0
    container_name: mongodb2
    command: mongod --replSet rs0 --bind_ip_all --port 27017
    ports:
      - "27018:27017"
    volumes:
      - ./data2:/data/db

  replica_set_init:
    image: mongo:6.0
    container_name: replica_set_init
    depends_on:
      - mongodb1
      - mongodb2
    command: >
      /bin/bash -c "
      sleep 10 &&
      mongosh mongodb://mongodb1:27017 --eval '
      rs.initiate({
        _id: \"rs0\",
        members: [
          { _id: 0, host: \"mongodb1:27017\" },
          { _id: 1, host: \"mongodb2:27017\" }
        ]
      });
      '
      "
```

### 2.4. Inicio del clúster
```bash
docker-compose up -d
```

---

## 3. Operaciones y consultas desde el shell (`mongosh`)

### 3.1. Conexión al nodo primario
```bash
docker exec -it mongodb1 mongosh
```
El prompt `rs0 [direct: primary]...` confirma la conexión exitosa al nodo primario del Replica Set.

### 3.2. Operaciones CRUD básicas y documentos anidados
Modelo de documento trabajado en la colección `ordenes` de la base de datos `ecommerce_db`: incluye campos escalares (`order_id`, `user_id`, `status`, `timestamp`), un arreglo de subdocumentos (`products`) y un subdocumento embebido (`address`).

```javascript
// Seleccionar la base de datos
use ecommerce_db

// CREATE: Insertar documento con arrays y objetos anidados
db.ordenes.insertOne({
  order_id: 1000,
  user_id: 123,
  status: "pending",
  timestamp: new Date(),
  products: [
    { product_id: 501, name: "Laptop", price: 1200, quantity: 1 },
    { product_id: 502, name: "Mouse", price: 25, quantity: 2 }
  ],
  address: {
    street: "Calle 123",
    city: "Bogotá"
  }
})

// READ: Consultar un documento por campo raíz
db.ordenes.findOne({ order_id: 1000 })

// READ: Consultar por un campo anidado dentro de un array
db.ordenes.find({ "products.product_id": 501 })

// UPDATE: Actualizar el estado de una orden
db.ordenes.updateOne(
  { order_id: 1000 },
  { $set: { status: "shipped" } }
)

// UPDATE: Actualizar la cantidad de un producto específico dentro del array anidado
db.ordenes.updateOne(
  { order_id: 1000, "products.product_id": 502 },
  { $set: { "products.$.quantity": 3 } }
)

// DELETE: Eliminar un documento
db.ordenes.deleteOne({ order_id: 1000 })
```

### 3.3. Consultas de agregación e indexación
```javascript
// Insertar múltiples documentos para pruebas de agregación
db.ordenes.insertMany([
  { order_id: 1002, user_id: 125, products: [{ product_id: 600, price: 100, quantity: 2 }] },
  { order_id: 1003, user_id: 125, products: [{ product_id: 600, price: 100, quantity: 1 }] },
  { order_id: 1004, user_id: 126, products: [{ product_id: 601, price: 50, quantity: 5 }] }
])

// Agregación 1: Contar cantidad total de productos vendidos (agrupando por product_id)
db.ordenes.aggregate([
  { $unwind: "$products" },
  { $group: { _id: "$products.product_id", total_quantity: { $sum: "$products.quantity" } } },
  { $sort: { total_quantity: -1 } }
])

// Agregación 2: Calcular el valor total de cada orden
db.ordenes.aggregate([
  { $unwind: "$products" },
  { $group: {
      _id: "$order_id",
      total_value: { $sum: { $multiply: ["$products.price", "$products.quantity"] } }
  }},
  { $sort: { total_value: -1 } }
])

// Crear un índice ascendente para mejorar el rendimiento de búsqueda por user_id
db.ordenes.createIndex({ user_id: 1 })
```

Para salir de la consola de MongoDB:
```javascript
exit
```

---

## 4. API RESTful con FastAPI y PyMongo

### 4.1. Dependencias (`requirements.txt`)
```text
fastapi
uvicorn
pymongo
pydantic
```

Instalación:
```bash
pip install -r requirements.txt
```

### 4.2. Endpoints expuestos

| Método HTTP | Ruta | Operación PyMongo | Respuesta / Manejo de error |
| :--- | :--- | :--- | :--- |
| `POST` | `/ordenes/` | `collection.insert_one(new_order)` | HTTP `201` con `_id` insertado |
| `GET` | `/ordenes/{order_id}` | `collection.find_one({"order_id": order_id})` | Convierte `_id` a `str`; HTTP `404` si no existe |
| `PUT` | `/ordenes/{order_id}` | `collection.update_one(..., {"$set": {"status": new_status}})` | HTTP `404` si `result.matched_count == 0` |
| `DELETE` | `/ordenes/{order_id}` | `collection.delete_one({"order_id": order_id})` | HTTP `404` si `result.deleted_count == 0` |

### 4.3. Archivo `app.py`
```python
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel
from typing import List
from pymongo import MongoClient
from bson import ObjectId

# Conexión a MongoDB
client = MongoClient("mongodb://mongodb1:27017,mongodb2:27017/?replicaSet=rs0")
db = client.ecommerce_db
collection = db.ordenes

# Modelos de datos para Pydantic
class Product(BaseModel):
    product_id: int
    name: str
    price: float
    quantity: int

class Order(BaseModel):
    order_id: int
    user_id: int
    status: str
    products: List[Product]
    address: dict

app = FastAPI(
    title="API de Órdenes de Compra",
    description="API RESTful para gestionar órdenes con MongoDB y FastAPI."
)

# Endpoint para crear una nueva orden
@app.post("/ordenes/", status_code=201)
def create_order(order: Order):
    new_order = order.model_dump()
    result = collection.insert_one(new_order)
    return {"message": f"Orden creada con _id: {result.inserted_id}"}

# Endpoint para leer una orden por ID
@app.get("/ordenes/{order_id}")
def get_order(order_id: int):
    order = collection.find_one({"order_id": order_id})
    if order:
        order['_id'] = str(order['_id'])
        return order
    raise HTTPException(status_code=404, detail="Orden no encontrada")

# Endpoint para actualizar el estado de una orden
@app.put("/ordenes/{order_id}")
def update_order_status(order_id: int, new_status: str):
    result = collection.update_one(
        {"order_id": order_id},
        {"$set": {"status": new_status}}
    )
    if result.matched_count == 0:
        raise HTTPException(status_code=404, detail="Orden no encontrada")
    return {"message": f"Orden {order_id} actualizada a estado: {new_status}"}

# Endpoint para eliminar una orden
@app.delete("/ordenes/{order_id}")
def delete_order(order_id: int):
    result = collection.delete_one({"order_id": order_id})
    if result.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Orden no encontrada")
    return {"message": f"Orden {order_id} eliminada correctamente"}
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

- **Confirmación del Replica Set:** Tras `docker-compose up -d`, el servicio `replica_set_init` espera `10` segundos antes de ejecutar `rs.initiate(...)`. Al entrar a `mongosh`, el prompt `rs0 [direct: primary]...` confirma que el nodo primario está activo.
- **Actualización de elementos en arreglos anidados:** El operador posicional `$` (`"products.$.quantity"`) requiere incluir la condición del elemento coincidente (`"products.product_id": 502`) dentro del filtro de `updateOne`.
- **Desempaquetado previo en agregaciones:** Para agrupar o multiplicar campos dentro del arreglo `products`, el pipeline debe ejecutar primero `{ $unwind: "$products" }` antes de `$group`.
- **Serialización de `ObjectId` en FastAPI:** El campo `_id` devuelto por `find_one` es un `ObjectId` de BSON; en `app.py` se convierte explícitamente a cadena (`order['_id'] = str(order['_id'])`) antes de retornarlo en la respuesta JSON.
- **Resolución de hostnames en la URI de conexión:** `app.py` conecta a `"mongodb://mongodb1:27017,mongodb2:27017/?replicaSet=rs0"` (nombres de servicio de Docker), mientras que en el host los puertos mapeados son `27017` y `27018`.
- **Validación de operaciones sin coincidencias:** En `PUT` se verifica `result.matched_count == 0` y en `DELETE` se verifica `result.deleted_count == 0` para lanzar `HTTPException(status_code=404)`.
