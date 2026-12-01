# Lectura Técnica: Big Data y Bases de Datos NoSQL

> **Fuente original:** `Lectura_BigData_NoSQL.txt` — Documento de Lectura Técnica de Bases de Datos Avanzadas (*Fundamentos conceptuales, arquitecturas y aplicaciones industriales*).

---

## 1. Fundamentos conceptuales del Big Data

### 1.1 Definición formal y evolución
- **Big Data** se define como el conjunto de datos cuyo volumen, velocidad de generación o variedad de formatos superan la capacidad de las herramientas convencionales de captura, almacenamiento, gestión y análisis.
- Es una definición **deliberadamente relativa**: no fija un umbral numérico de tamaño, sino que relaciona la naturaleza de los datos con la capacidad de las herramientas disponibles en un contexto dado (Sadalage y Fowler, 2012).
- Gartner formalizó inicialmente el modelo de las **3 V** (volumen, velocidad, variedad), extendido luego con **veracidad** y **valor**.

### 1.2 Modelo de las 5 V

| Propiedad | Descripción técnica | Implicación práctica |
|---|---|---|
| **Volumen** | Cantidad de datos generados y almacenados (típicamente terabytes o petabytes). | Exige almacenamiento distribuido en lugar de un único servidor. |
| **Velocidad** | Ritmo al que se generan, transmiten y deben procesarse los datos. | Requiere procesamiento en flujo (*streaming*) además del procesamiento por lotes. |
| **Variedad** | Coexistencia de datos estructurados, semiestructurados y no estructurados. | Exige modelos de datos flexibles, no siempre tabulares. |
| **Veracidad** | Grado de confiabilidad, exactitud y consistencia de los datos. | Obliga a incorporar limpieza y validación antes del análisis. |
| **Valor** | Utilidad real extraída del dato para la toma de decisiones. | El volumen por sí solo no garantiza conocimiento útil. |

### 1.3 Tipologías de datos y niveles de analítica
**Tipologías según grado de estructura:**
- **Estructurados:** esquema fijo de filas y columnas (ej. transacciones de punto de venta).
- **Semiestructurados:** organización parcial mediante etiquetas o jerarquías, sin esquema rígido (ej. `JSON`, `XML`).
- **No estructurados:** sin modelo predefinido (texto libre, imágenes, audio, video).

**Cuatro niveles de analítica de datos:**
1. **Descriptiva:** *¿qué sucedió?* (reportes e indicadores históricos).
2. **Diagnóstica:** *¿por qué sucedió?* (correlaciones entre variables).
3. **Predictiva:** *¿qué es probable que suceda?* (modelos estadísticos y *machine learning* sobre datos históricos).
4. **Prescriptiva:** *¿qué se debería hacer?* (modelos predictivos combinados con reglas de decisión u optimización).

---

## 2. Fundamentos de sistemas distribuidos aplicados a bases de datos

### 2.1 Limitaciones estructurales del modelo relacional a gran escala
1. **Escalabilidad predominantemente vertical:** mantener integridad referencial y transacciones ACID distribuidas dificulta escalar horizontalmente.
2. **Rigidez del esquema:** definir todas las columnas de antemano limita la adaptación a datos semiestructurados o evolutivos.
3. **Costo computacional de `JOIN` a gran escala:** unir tablas distribuidas en múltiples nodos implica transferencias de red que degradan el desempeño.

### 2.2 Teorema CAP
Propuesto por Eric Brewer (PODC, 2000) y demostrado formalmente por Gilbert y Lynch (2002) para redes asíncronas. Establece que un sistema distribuido de almacenamiento no puede garantizar simultáneamente, en todo momento, más de dos de las siguientes propiedades:
- **Consistencia (`C`):** todos los nodos observan los mismos datos al mismo tiempo.
- **Disponibilidad (`A`):** toda solicitud recibe una respuesta.
- **Tolerancia a particiones (`P`):** el sistema sigue operando ante la interrupción de comunicación entre nodos (partición de red).

Como las particiones de red son inevitables en sistemas distribuidos reales, `P` no es opcional; el compromiso real ante una partición es entre `C` y `A`:

| Categoría | Propiedades priorizadas | Comportamiento ante partición de red | Ejemplos típicos |
|---|---|---|---|
| **Sistemas CP** | Consistencia y tolerancia a particiones | Algunos nodos dejan de responder para no comprometer la consistencia. | HBase, MongoDB (configuración por defecto) |
| **Sistemas AP** | Disponibilidad y tolerancia a particiones | Todos los nodos responden, aunque puedan devolver datos desactualizados. | Cassandra, DynamoDB, CouchDB |

### 2.3 Consistencia eventual y transición de ACID a BASE
- **Consistencia eventual:** ante la ausencia de nuevas escrituras, todas las réplicas convergen eventualmente al mismo valor, aunque durante un intervalo breve distintos clientes puedan leer versiones diferentes. Popularizada por **Dynamo** (DeCandia et al., 2007).
- **BASE** (*Basically Available, Soft state, Eventually consistent*): alternativa conceptual a **ACID** en sistemas orientados a disponibilidad:
  - *Basically Available:* básicamente disponible en todo momento.
  - *Soft state:* el estado interno puede cambiar incluso sin nuevas entradas (mientras se propagan actualizaciones entre réplicas).
  - *Eventually consistent:* converge a un estado consistente si cesan las escrituras.

**Mecanismos clave en Dynamo (DeCandia et al., 2007):**
- **Relojes vectoriales (`vector clocks`):** rastrean el orden causal de versiones concurrentes de un mismo objeto para detección/resolución de conflictos (asistida por la aplicación).
- **Cuórum configurable `(N, R, W)`:**
  - `N`: número total de réplicas de cada dato.
  - `R`: número mínimo de réplicas que deben responder a una lectura.
  - `W`: número mínimo de réplicas que deben confirmar una escritura.
  - Ajustando `N`, `R` y `W` se puede acercar el motor a consistencia fuerte o a disponibilidad máxima según la aplicación.

---

## 3. Bases de datos NoSQL: arquitectura interna y clasificación

### 3.1 Origen y principios comunes
Impulsado por dos artículos fundacionales: **Bigtable** (Chang et al., 2006) y **Dynamo** (DeCandia et al., 2007), que renunciaron deliberadamente a garantías relacionales clásicas (esquema fijo, transacciones distribuidas complejas) a cambio de escalabilidad horizontal y disponibilidad.

Principios compartidos: escalabilidad horizontal, esquema flexible, modelos de datos especializados por patrón de consulta, y particionamiento/replicación automáticos.

### 3.2 Familias NoSQL y sus mecanismos internos

#### A. Clave-valor (`Key-Value`)
- **Modelo:** pares `(clave, valor)` sin estructura impuesta sobre el valor.
- **Arquitectura interna:** **hashing consistente** (*consistent hashing*) sobre un espacio circular de identificadores ("anillo"), donde cada nodo es responsable de un rango contiguo de claves. Permite añadir o retirar nodos con impacto mínimo en la redistribución de datos (a diferencia del particionamiento por módulo simple).
- **Motores:** `Redis` (caché en memoria con estructuras nativas: listas, conjuntos, mapas, colas de prioridad; también mensajería ligera), `Amazon DynamoDB` (latencias predecibles bajo tráfico extremo).

#### B. Documentales (`Document Stores`)
- **Modelo:** documentos semiestructurados (`JSON`/`BSON`) con listas y objetos anidados, organizados en colecciones sin esquema fijo.
- **Arquitectura interna (caso `MongoDB`):**
  - Soporta **índices secundarios** sobre campos internos (incluidos índices geoespaciales y de texto completo).
  - Alta disponibilidad mediante **conjuntos de réplicas (`replica sets`)**: un nodo primario recibe escrituras y las propaga asíncronamente a nodos secundarios; si el primario falla, se elige automáticamente un nuevo primario (protocolo de elección inspirado en consenso distribuido).
  - Escalabilidad horizontal de escritura mediante **particionamiento (`sharding`)** de colecciones entre múltiples `replica sets` según una clave de partición.
- **Motores:** `MongoDB`, `Couchbase`.

#### C. Columnares (`Column-Family` / `Wide-Column`)
- **Modelo:** inspiradas en `Bigtable`; organizan datos en familias de columnas, optimizando escritura masiva continua y analítica sobre subconjuntos de columnas.
- **Arquitectura interna:**
  - **LSM-Tree (`Log-Structured Merge Tree`):** las escrituras van primero a una estructura en memoria y a un registro secuencial en disco, y luego se fusionan periódicamente en archivos ordenados e inmutables (**`SSTables`**). Ofrece rendimiento de escritura muy superior al de los árboles B tradicionales bajo inserciones intensivas.
  - En **`Apache Cassandra`** (inspirada en Bigtable + Dynamo): combina familias de columnas, particionamiento en anillo (hashing consistente), consistencia ajustable por operación y un **protocolo de propagación de rumores (`gossip protocol`)**, donde los nodos intercambian periódicamente estado con subconjuntos aleatorios de pares para conocer la disponibilidad del clúster **sin coordinador central**.
- **Motores:** `Apache Cassandra`, `Google Bigtable`.

#### D. Grafos (`Graph Databases`)
- **Modelo:** nodos (entidades) y aristas (relaciones), ambos con atributos.
- **Arquitectura interna:** **adyacencia libre de índice (`index-free adjacency`)** — cada nodo guarda referencias físicas directas a sus relaciones vecinas, haciendo que recorrer una conexión tenga costo prácticamente constante e independiente del tamaño total del grafo (a diferencia de los `JOIN` sucesivos en SQL).
- **Motores:** `Neo4j` (con su lenguaje declarativo `Cypher` para expresar patrones de saltos visualmente), `Amazon Neptune`.

### 3.3 Síntesis comparativa

| Familia | Estructura interna clave | Fortaleza principal | Ejemplos representativos |
|---|---|---|---|
| **Clave-valor** | Hashing consistente sobre un anillo de nodos | Latencia mínima en operaciones simples | Redis, Amazon DynamoDB |
| **Documental** | Documentos JSON/BSON con índices secundarios | Flexibilidad de esquema con capacidad de consulta | MongoDB, Couchbase |
| **Columnar** | Familias de columnas sobre `LSM-Trees` y `SSTables` | Escritura masiva y análisis por columna | Apache Cassandra, Google Bigtable |
| **Grafos** | Adyacencia libre de índice (`index-free adjacency`) | Recorridos eficientes de relaciones profundas | Neo4j, Amazon Neptune |

---

## 4. Modelado práctico en NoSQL y limitaciones

### 4.1 Principios de modelado (diseño orientado al patrón de acceso)
El modelado NoSQL invierte el enfoque relacional: en vez de *"diseñar para la estructura de los datos"* (normalización), se **"diseña para el patrón de acceso"** (Kleppmann, 2017), partiendo de las consultas requeridas por la aplicación.

- **Incrustación (`embedding`) vs. referencia (en BD documentales):**
  - *Incrustación:* recupera todo en una sola operación (lecturas rápidas), pero introduce redundancia y complica actualizaciones cuando el dato incrustado se repite en muchos documentos.
  - *Referencia:* reduce redundancia mediante identificadores (similar a llave foránea), pero exige una segunda consulta para completar la información.
- **Desnormalización deliberada:** duplicar atributos (ej. nombre de cliente) es legítimo para evitar consultas adicionales, asumiendo conscientemente el costo de sincronizar actualizaciones.
- **Selección de la clave de partición:** en sistemas como Cassandra o DynamoDB determina la distribución de carga entre nodos. Una mala elección concentra tráfico en un solo nodo (**nodo caliente / `hot partition`**), anulando la escalabilidad horizontal. Suele basarse en el atributo más usado como criterio de búsqueda.

### 4.2 Limitaciones y desafíos de NoSQL
- **Ausencia de lenguaje estándar:** cada motor tiene su propia interfaz (`Cypher`, agregación de MongoDB, `CQL` en Cassandra), elevando la curva de aprendizaje y reduciendo portabilidad.
- **Soporte limitado para transacciones multi-entidad:** aunque existen avances con transacciones ACID en NoSQL, su alcance y rendimiento suelen ser menores que en RDBMS maduros, sobre todo a través de múltiples nodos.
- **Menor madurez del ecosistema de herramientas:** administración, auditoría, reportes *ad hoc* y control de calidad frente a décadas de ecosistema relacional.
- **Riesgo de duplicación descontrolada:** la desnormalización sin disciplina provoca inconsistencias difíciles de detectar y corregir.
- **Curva de aprendizaje conceptual:** cambio de mentalidad desde normalización hacia diseño orientado a consultas.

---

## 5. Ecosistema Big Data, casos industriales y criterios de selección

### 5.1 Ecosistema tecnológico

| Capa | Función | Tecnologías representativas |
|---|---|---|
| **Almacenamiento distribuido de archivos** | Guardar archivos enormes repartidos en múltiples servidores con redundancia. | `HDFS` (*Hadoop Distributed File System*) |
| **Procesamiento distribuido por lotes** | Dividir el procesamiento masivo en tareas paralelas. | `MapReduce` (fases `map` y `reduce`), `Apache Spark` (procesamiento en memoria, mucho más rápido en cargas iterativas como ML) |
| **Procesamiento de flujos en tiempo real** | Capturar y transportar eventos continuos entre sistemas casi en tiempo real. | `Apache Kafka` |
| **Bases de datos NoSQL** | Almacenar y consultar datos con modelos especializados por carga. | MongoDB, Cassandra, Redis, Neo4j |

### 5.2 Casos de aplicación documentados
- **Netflix (`Apache Cassandra`):** historial de reproducción y preferencias globales; escrituras continuas por segundo y disponibilidad ante fallas regionales con consistencia ajustable.
- **Amazon (`Dynamo` / `DynamoDB`):** carrito de compras siempre disponible en picos extremos, priorizando disponibilidad sobre consistencia inmediata.
- **LinkedIn (bases de grafos):** grados de conexión y sugerencias de contactos mediante recorridos de costo prácticamente constante.
- **Google (`Bigtable`):** índice de búsqueda web, Google Earth y Google Finance sobre una infraestructura común de familias de columnas.
- **Uber (BD distribuidas de baja latencia + streaming):** millones de actualizaciones de ubicación y solicitudes de viaje en tiempo real con disponibilidad geográfica distribuida.

### 5.3 Criterios técnicos: SQL vs. NoSQL

| Criterio técnico | Favorece SQL (Relacional) | Favorece NoSQL |
|---|---|---|
| **Requisitos de consistencia** | Consistencia transaccional estricta (ACID) indispensable | Consistencia eventual aceptable a cambio de disponibilidad |
| **Estabilidad del esquema** | Estructura estable y bien definida | Estructura variable o evolutiva |
| **Patrón de consultas** | Consultas complejas con múltiples uniones entre entidades | Consultas simples y predecibles, o recorridos de relaciones |
| **Escala esperada** | Volumen y concurrencia moderados | Escala masiva con necesidad de escalabilidad horizontal |
| **Naturaleza del dato** | Datos tabulares homogéneos | Datos semiestructurados, jerárquicos o en red |

### 5.4 Tendencias actuales
- **Bases de datos multimodelo:** un mismo motor soporta varios modelos (ej. documental + grafos, o relacional con columnas `JSON` indexables) para reducir la cantidad de tecnologías a operar.
- **NewSQL:** busca combinar escalabilidad horizontal distribuida con transacciones ACID y SQL tradicional, usando protocolos de consenso distribuido entre nodos.

---

## Puntos clave y trampas frecuentes

- **CAP no es una etiqueta estática ni permanente:** muchos motores NoSQL permiten ajustar el balance consistencia/disponibilidad por operación (ej. nivel de consistencia por consulta en Cassandra o cuórum `N, R, W` en Dynamo). CAP define un límite teórico, no una receta fija.
- **Las limitaciones del modelo relacional no son "defectos", sino consecuencias teóricas:** ningún sistema distribuido puede eludir el teorema CAP; lo que cambia es qué compromiso elige.
- **Las cuatro familias NoSQL no son intercambiables:** tienen arquitecturas internas radicalmente distintas (`consistent hashing`, `LSM-Tree`/`SSTables`, `index-free adjacency`, documentos con índices secundarios) y deben elegirse según el patrón de acceso.
- **Cuidado con las `hot partitions`:** una clave de partición mal diseñada destruye la escalabilidad horizontal al concentrar la carga en un solo nodo.
- **Desnormalización con disciplina:** en NoSQL es una técnica válida, pero exige gestionar activamente la sincronización de copias ante actualizaciones para evitar inconsistencias silenciosas.
- **La frontera SQL/NoSQL es un espectro:** la persistencia poliglota, los motores multimodelo y NewSQL muestran que lo más importante es dominar los principios subyacentes (CAP, consistencia, particionamiento, replicación y modelado por consultas), no memorizar listas de productos.
