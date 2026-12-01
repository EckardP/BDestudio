# Taller 7: Neo4j, Clúster de Grafos y API con FastAPI

> **Fuente original:** `Taller_No__7__Trabajando_con_Neo4j.txt` (Taller Práctico: Neo4j, Clúster de Grafos y API con FastAPI)

## 1. Objetivo y requisitos técnicos

Neo4j se aborda como base de datos orientada a grafos desplegada en un **Causal Cluster (clúster de réplica)** de tres nodos CORE con Docker, practicando operaciones CRUD y consultas de patrones de grafos con el lenguaje **Cypher**, así como su integración en una API RESTful con FastAPI y `py2neo`.

### Herramientas necesarias
- **Docker Desktop** (gestión de contenedores y `docker-compose`).
- **Python 3** y gestor de paquetes `pip`.
- Editor de texto o IDE (por ejemplo, VS Code).

---

## 2. Configuración del entorno Docker (Causal Cluster)

### 2.1. Creación del proyecto
```bash
mkdir taller_neo4j_api
cd taller_neo4j_api
```

### 2.2. Topología del clúster de 3 nodos CORE

| Servicio / Hostname | Imagen | Modo | Puertos Browser (HTTP) | Puertos Bolt | Volúmenes | Dependencias |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `neo4j_core1` | `neo4j:4.4` | `CORE` | `7474:7474` | `7687:7687` | `./data1:/data`, `./logs1:/logs` | — |
| `neo4j_core2` | `neo4j:4.4` | `CORE` | `7475:7474` | `7688:7687` | `./data2:/data`, `./logs2:/logs` | `neo4j_core1` |
| `neo4j_core3` | `neo4j:4.4` | `CORE` | `7476:7474` | `7689:7687` | `./data3:/data`, `./logs3:/logs` | `neo4j_core1`, `neo4j_core2` |

Puertos internos de clúster configurados en cada nodo:
- **Discovery:** `:5000` (`NEO4J_dbms_cluster_discovery_address=:5000`)
- **Raft:** `:7000` (`NEO4J_dbms_cluster_raft_address=:7000`)
- **Bolt:** `:7687` (`NEO4J_dbms_connector_bolt_listen_address=:7687`)
- **Miembros iniciales de descubrimiento:** `neo4j_core1:5000,neo4j_core2:5000,neo4j_core3:5000`

### 2.3. Archivo `docker-compose.yml`
```yaml
version: '3.8'

services:
  neo4j_core1:
    image: neo4j:4.4
    container_name: neo4j_core1
    hostname: neo4j_core1
    environment:
      - NEO4J_AUTH=neo4j/password
      - NEO4J_dbms_mode=CORE
      - NEO4J_ACCEPT_LICENSE_AGREEMENT=yes
      - NEO4J_dbms_cluster_discovery_address=:5000
      - NEO4J_dbms_cluster_raft_address=:7000
      - NEO4J_dbms_connector_bolt_listen_address=:7687
      - NEO4J_dbms_cluster_initial_discovery_members=neo4j_core1:5000,neo4j_core2:5000,neo4j_core3:5000
      - NEO4J_server_default_listen_address=0.0.0.0
    ports:
      - "7474:7474" # Neo4j Browser
      - "7687:7687" # Bolt Connector
    volumes:
      - ./data1:/data
      - ./logs1:/logs

  neo4j_core2:
    image: neo4j:4.4
    container_name: neo4j_core2
    hostname: neo4j_core2
    environment:
      - NEO4J_AUTH=neo4j/password
      - NEO4J_dbms_mode=CORE
      - NEO4J_ACCEPT_LICENSE_AGREEMENT=yes
      - NEO4J_dbms_cluster_discovery_address=:5000
      - NEO4J_dbms_cluster_raft_address=:7000
      - NEO4J_dbms_connector_bolt_listen_address=:7687
      - NEO4J_dbms_cluster_initial_discovery_members=neo4j_core1:5000,neo4j_core2:5000,neo4j_core3:5000
      - NEO4J_server_default_listen_address=0.0.0.0
    ports:
      - "7475:7474"
      - "7688:7687"
    volumes:
      - ./data2:/data
      - ./logs2:/logs
    depends_on:
      - neo4j_core1

  neo4j_core3:
    image: neo4j:4.4
    container_name: neo4j_core3
    hostname: neo4j_core3
    environment:
      - NEO4J_AUTH=neo4j/password
      - NEO4J_dbms_mode=CORE
      - NEO4J_ACCEPT_LICENSE_AGREEMENT=yes
      - NEO4J_dbms_cluster_discovery_address=:5000
      - NEO4J_dbms_cluster_raft_address=:7000
      - NEO4J_dbms_connector_bolt_listen_address=:7687
      - NEO4J_dbms_cluster_initial_discovery_members=neo4j_core1:5000,neo4j_core2:5000,neo4j_core3:5000
      - NEO4J_server_default_listen_address=0.0.0.0
    ports:
      - "7476:7474"
      - "7689:7687"
    volumes:
      - ./data3:/data
      - ./logs3:/logs
    depends_on:
      - neo4j_core1
      - neo4j_core2
```

### 2.4. Inicio del clúster
```bash
docker-compose up -d
```
La creación del clúster puede tardar unos minutos.

---

## 3. Operaciones CRUD y consultas con Cypher

### 3.1. Conexión a Neo4j Browser y verificación del clúster
- **URL:** `http://localhost:7474`
- **Usuario:** `neo4j`
- **Contraseña:** `password`

Verificación del estado del clúster en la consola de Neo4j Browser:
```cypher
:cluster status
```
En la salida se verifica que un nodo asume el rol **`LEADER`** (primario) y los demás el rol **`FOLLOWER`** (secundarios).

### 3.2. Modelo de grafo y operaciones Cypher
Modelo de red social con nodos etiquetados `:Person` (propiedades `name`, `age`) y relaciones dirigidas `[:KNOWS]` (con propiedad opcional `since`).

```cypher
// CREATE: Crear nodos y relaciones para una red social
CREATE (p1:Person {name: 'Juan', age: 30})
CREATE (p2:Person {name: 'Ana', age: 25})
CREATE (p3:Person {name: 'Luis', age: 35})
CREATE (p4:Person {name: 'Maria', age: 28})
CREATE (p1)-[:KNOWS {since: 2020}]->(p2)
CREATE (p3)-[:KNOWS]->(p1)

// READ: Consultar todos los nodos (límite 25)
MATCH (n) RETURN n LIMIT 25

// READ: Consultar un patrón de grafo (relación dirigida KNOWS)
MATCH (p1:Person)-[:KNOWS]->(p2:Person) RETURN p1, p2

// UPDATE: Actualizar una propiedad de un nodo
MATCH (p:Person {name: 'Juan'})
SET p.age = 31
RETURN p

// DELETE: Eliminar un nodo y todas sus relaciones
MATCH (p:Person {name: 'Luis'})
DETACH DELETE p
```

---

## 4. API RESTful con FastAPI y Py2neo

### 4.1. Dependencias y variables de entorno

Archivo `requirements.txt`:
```text
fastapi
uvicorn
python-dotenv
py2neo
```

Instalación:
```bash
pip install -r requirements.txt
```

Archivo `.env`:
```env
NEO4J_URI=bolt://localhost:7687
NEO4J_USER=neo4j
NEO4J_PASSWORD=password
```

### 4.2. Endpoints expuestos

| Método HTTP | Ruta | Operación en Neo4j (`py2neo`) | Manejo de errores / Respuesta |
| :--- | :--- | :--- | :--- |
| `POST` | `/person` | Transacción `tx.create(Node("Person", ...))` + `tx.commit()` | HTTP `201` |
| `GET` | `/person/{name}` | `graph.nodes.match("Person", name=name).first()` | Retorna `dict(person_node)`; HTTP `404` si no existe |
| `PUT` | `/person/{name}` | Modifica `person_node['age']` y ejecuta `graph.push(person_node)` | HTTP `404` si no existe |
| `DELETE` | `/person/{name}` | Transacción con Cypher `MATCH ... DETACH DELETE p` | Mensaje de confirmación |

### 4.3. Archivo `app.py`
```python
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel
from py2neo import Graph, Node
import os
from dotenv import load_dotenv

load_dotenv()

# Cargar variables de entorno
NEO4J_URI = os.getenv("NEO4J_URI")
NEO4J_USER = os.getenv("NEO4J_USER")
NEO4J_PASSWORD = os.getenv("NEO4J_PASSWORD")

# Conexión a Neo4j
try:
    graph = Graph(NEO4J_URI, auth=(NEO4J_USER, NEO4J_PASSWORD))
except Exception as e:
    raise ConnectionError(f"No se pudo conectar a Neo4j: {e}")

app = FastAPI(
    title="API de Red Social con Neo4j",
    description="API RESTful para gestionar nodos y relaciones de una red social."
)

# Modelo de datos para Pydantic
class Person(BaseModel):
    name: str
    age: int

# Endpoint CREATE: Crear una persona
@app.post("/person", status_code=201)
def create_person(person: Person):
    tx = graph.begin()
    node = Node("Person", name=person.name, age=person.age)
    tx.create(node)
    tx.commit()
    return {"message": f"Persona '{person.name}' creada exitosamente."}

# Endpoint READ: Obtener una persona por nombre
@app.get("/person/{name}")
def get_person(name: str):
    person_node = graph.nodes.match("Person", name=name).first()
    if not person_node:
        raise HTTPException(status_code=404, detail="Persona no encontrada.")
    return dict(person_node)

# Endpoint UPDATE: Actualizar la edad de una persona
@app.put("/person/{name}")
def update_person_age(name: str, age: int):
    person_node = graph.nodes.match("Person", name=name).first()
    if not person_node:
        raise HTTPException(status_code=404, detail="Persona no encontrada.")

    person_node['age'] = age
    graph.push(person_node)
    return {"message": f"Edad de '{name}' actualizada a {age}."}

# Endpoint DELETE: Eliminar una persona
@app.delete("/person/{name}")
def delete_person(name: str):
    tx = graph.begin()
    query = f"MATCH (p:Person {{name: '{name}'}}) DETACH DELETE p"
    tx.run(query)
    tx.commit()
    return {"message": f"Persona '{name}' y sus relaciones eliminadas."}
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

- **Eliminación de nodos con relaciones (`DETACH DELETE`):** En Cypher se utiliza `DETACH DELETE p` para eliminar un nodo junto con sus relaciones asociadas (por ejemplo, `'Luis'` que tiene la relación `[:KNOWS]` hacia `'Juan'`).
- **Roles del Causal Cluster y tiempo de arranque:** El clúster de 3 nodos `CORE` puede tardar unos minutos en conformarse; `:cluster status` permite verificar que haya un `LEADER` (primario) y los demás nodos en estado `FOLLOWER` (secundarios).
- **Puertos y protocolos distintos:** Neo4j Browser usa HTTP en el puerto `7474` (`http://localhost:7474`), mientras que la aplicación FastAPI se conecta mediante el conector **Bolt** en el puerto `7687` (`bolt://localhost:7687`).
- **Licencia obligatoria en clúster:** Cada nodo CORE incluye la variable de entorno `NEO4J_ACCEPT_LICENSE_AGREEMENT=yes` junto con `NEO4J_dbms_mode=CORE`.
- **Transacciones y persistencia en `py2neo`:** Las escrituras directas usan `tx = graph.begin()` y `tx.commit()`, mientras que las modificaciones sobre un objeto `Node` recuperado requieren llamar a `graph.push(person_node)` para reflejar el cambio en la base de datos.
