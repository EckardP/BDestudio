# Guía de Aprendizaje: Big Data y Bases de Datos NoSQL

> **Fuente original:** `Guia_BigData_NoSQL.txt` — Guía de Aprendizaje de Bases de Datos Avanzadas (*Del modelo relacional al ecosistema de datos masivos: el caso TiendaXpress*).

---

## 1. El fenómeno del Big Data

### 1.1 Definición
**Big Data** se refiere a conjuntos de datos tan grandes, complejos o de generación tan rápida que las herramientas tradicionales de captura, almacenamiento, gestión y análisis resultan insuficientes o ineficientes para procesarlos. No equivale únicamente a "mucha información": implica volumen, velocidad o variedad que exigen nuevas arquitecturas y herramientas.

### 1.2 Modelo de las 5 V

| V | Característica | Significado | Ejemplo en TiendaXpress |
|---|---|---|---|
| **Volumen** | Cantidad de datos | Terabytes o petabytes generados de forma continua. | Millones de registros de clics diarios acumulados en años. |
| **Velocidad** | Rapidez de generación y procesamiento | Datos que llegan en flujo continuo y deben procesarse casi en tiempo real. | Actualizar el inventario apenas se confirma una compra. |
| **Variedad** | Diversidad de formatos | Datos estructurados, semiestructurados y no estructurados conviviendo. | Tablas de pedidos, documentos JSON de reseñas, imágenes de productos. |
| **Veracidad** | Calidad y confiabilidad | Los datos pueden ser incompletos, duplicados o inconsistentes. | Direcciones de envío mal digitadas por el cliente. |
| **Valor** | Utilidad del dato | El dato solo importa si genera conocimiento o decisiones útiles. | Detectar qué productos recomendar según el historial de compras. |

*(Nota: algunos autores añaden otras dimensiones como Variabilidad o Visualización, pero la idea central es: mucho, rápido, variado, con calidad desigual y orientado a generar valor).*

### 1.3 Fuentes típicas de Big Data
- **Redes sociales:** publicaciones, comentarios, likes, imágenes y videos.
- **Internet de las Cosas (IoT):** sensores industriales, wearables, cámaras, dispositivos domésticos inteligentes.
- **Transacciones digitales:** compras en línea, pagos electrónicos, movimientos bancarios.
- **Interacción web y móvil:** clics, tiempo de permanencia, rutas de navegación.
- **Datos científicos y de salud:** secuenciación genómica, imágenes médicas, resultados de laboratorio.

En el caso de referencia (**TiendaXpress**), conviven 6 fuentes heterogéneas con distintos formatos y velocidades: (1) base transaccional de pedidos, (2) registros de clics web/app, (3) sensores RFID de la bodega automatizada, (4) conversaciones del chat de soporte, (5) reseñas y calificaciones de productos, y (6) menciones en redes sociales.

---

## 2. Límites del modelo relacional frente al Big Data

### 2.1 Fortalezas del modelo relacional
- Integridad de datos mediante llaves primarias y foráneas.
- Lenguaje declarativo estandarizado (`SQL`).
- Garantías transaccionales **ACID** (*Atomicidad, Consistencia, Aislamiento, Durabilidad*), indispensables en sistemas bancarios, matrícula universitaria o facturación (donde una falla a mitad de transacción no puede perder ni duplicar datos).

### 2.2 Limitaciones en escenarios de gran escala
1. **Escalabilidad vertical limitada:** las bases relacionales tradicionales escalan principalmente de forma vertical (más CPU, RAM o disco en un solo servidor), lo que tiene un techo físico y económico. Escalar horizontalmente (agregar nodos) es complejo por el costo de mantener consistencia y relaciones entre tablas distribuidas.
2. **Esquema rígido:** exige definir previamente columnas, tipos y restricciones. Cuando los atributos varían entre registros (ej. reseñas o eventos de usuario con campos opcionales cambiantes), obliga a ejecutar `ALTER TABLE` frecuentes, lentos y riesgosos en producción.
3. **Dificultad con datos no estructurados:** videos, imágenes o texto libre no encajan de forma natural en filas y columnas; aunque pueden almacenarse como binarios, su consulta y análisis eficiente es limitado.
4. **Costo de operaciones `JOIN` a gran escala:** con cientos de millones o miles de millones de registros distribuidos en varios servidores, las uniones entre tablas se vuelven costosas en tiempo y recursos de red.

### 2.3 Teorema CAP
Formulado por Eric Brewer, establece que un sistema distribuido de almacenamiento de datos no puede garantizar simultáneamente, en todo momento, más de dos de las siguientes tres propiedades:
- **Consistencia (`Consistency`):** todos los nodos ven exactamente los mismos datos al mismo tiempo.
- **Disponibilidad (`Availability`):** cada solicitud recibe una respuesta, aunque algún nodo esté fallando.
- **Tolerancia a particiones (`Partition tolerance`):** el sistema sigue funcionando aunque se pierda la comunicación entre nodos.

Dado que en sistemas distribuidos reales las fallas de red (particiones) son inevitables, la tolerancia a particiones casi siempre debe garantizarse. Esto reduce el compromiso práctico a priorizar consistencia (**sistemas CP**) o priorizar disponibilidad (**sistemas AP**).

### 2.4 Consistencia eventual
Modelo adoptado frecuentemente por sistemas NoSQL orientados a disponibilidad: si no llegan nuevas actualizaciones, todos los nodos convergen eventualmente al mismo valor, aunque durante un breve periodo distintos usuarios puedan ver versiones ligeramente distintas de un mismo dato.
- **Aceptable en:** promedios de calificaciones o reseñas de productos (una diferencia de segundos no afecta la operación).
- **Inaceptable en:** saldos bancarios o procesamiento financiero estricto.

---

## 3. Introducción a las bases de datos NoSQL

### 3.1 Definición y origen histórico
- **NoSQL** significa *"Not only SQL"* (no solo SQL): no es un rechazo absoluto a SQL, sino un conjunto de modelos de datos alternativos al relacional clásico.
- Surgió a mediados de la década de 2000 impulsado por empresas de internet (Google, Amazon, Facebook) que debían escalar a miles de servidores con respuestas en milisegundos. Artículos fundacionales clave: **Bigtable** de Google (2006) y **Dynamo** de Amazon (2007).

### 3.2 Principios comunes de diseño
- **Esquema flexible o dinámico:** no exige definir de antemano todos los campos de cada registro.
- **Escalabilidad horizontal:** diseñadas para crecer agregando más servidores (nodos).
- **Modelos de datos especializados:** cada familia optimiza una estructura particular (clave-valor, documentos, columnas o grafos).
- **Priorización de disponibilidad y desempeño:** muchas aceptan consistencia eventual a cambio de baja latencia y alta disponibilidad.
- **Diseño orientado a las consultas:** en lugar de normalizar como en SQL, se modelan pensando primero en cómo se van a consultar los datos.

### 3.3 Coexistencia: arquitectura poliglota de persistencia
NoSQL **no reemplaza** a SQL; ambos coexisten. La **arquitectura poliglota de persistencia** consiste en combinar distintas tecnologías de bases de datos dentro de una misma organización, asignando a cada una la carga de trabajo que mejor resuelve.

---

## 4. Los cuatro tipos de bases de datos NoSQL

### 4.1 Clave-valor (`Key-Value`)
- **Modelo:** pares `(clave única, valor)` (texto, número u objeto complejo), similar a un diccionario o mapa hash distribuido, sin tablas, columnas ni relaciones.
- **Características:** lecturas y escrituras extremadamente rápidas por clave; sin capacidad nativa eficiente de búsqueda por valor; ideal para accesos siempre por identificador único.
- **Ejemplos:** `Redis` (Twitter, GitHub para cachés y colas de mensajes), `Amazon DynamoDB` (carrito de compras en Amazon).
- **Uso en TiendaXpress:** carrito de compras (clave = ID de sesión, valor = lista de productos; al confirmar la compra pasa a PostgreSQL como pedido formal).

### 4.2 Documentales (`Document Stores`)
- **Modelo:** documentos semiestructurados (`JSON` o `BSON`), con estructuras variables por documento dentro de la misma colección y soporte para datos anidados (listas y objetos).
- **Características:** esquema flexible; permiten consultar por el contenido interno del documento (no solo por clave); ideales para datos jerárquicos o con atributos heterogéneos.
- **Ejemplos:** `MongoDB` (catálogos y apps web), `Couchbase` (eBay, LinkedIn para perfiles y catálogos).
- **Uso en TiendaXpress:** catálogo de productos (evita tablas con decenas de columnas vacías al coexistir categorías distintas como camisetas y televisores).

### 4.3 Columnares (`Column-Family` / `Wide-Column`)
- **Modelo:** organizan datos por columnas agrupadas en familias de columnas en lugar de filas completas.
- **Características:** excelentes para escritura masiva y continua (series de tiempo/eventos que casi nunca se modifican); muy eficientes para agregaciones analíticas sobre columnas específicas (sumas, promedios) sin leer el resto de los datos; escalabilidad probada a miles de servidores.
- **Ejemplos:** `Apache Cassandra` (Netflix), `Google Bigtable` (búsqueda de Google, Google Maps).
- **Uso en TiendaXpress:** lecturas continuas de sensores RFID en bodega automatizada (temperatura, humedad, movimiento de inventario).

### 4.4 Grafos (`Graph Databases`)
- **Modelo:** red de **nodos** (entidades) y **aristas** (relaciones), ambos con atributos propios.
- **Características:** muy eficientes para recorrer relaciones de varios niveles (amigos de amigos, rutas, dependencias); superan ampliamente a SQL en consultas de conexión profunda donde múltiples `JOIN` se vuelven impracticables.
- **Ejemplos:** `Neo4j` (recomendaciones, detección de fraude bancario), `Amazon Neptune` (motores de recomendación).
- **Uso en TiendaXpress:** motor de recomendaciones (nodos `cliente` y `producto` unidos por relaciones `compró`, `vio`, `calificó`, resolviendo consultas a dos saltos en milisegundos).

### 4.5 Cuadro comparativo de los cuatro tipos

| Tipo | Unidad de dato | Fortaleza principal | Ejemplos reales | Uso en TiendaXpress |
|---|---|---|---|---|
| **Clave-valor** | Par clave/valor | Velocidad extrema en lectura/escritura simple | Redis, DynamoDB | Carrito de compras |
| **Documental** | Documento JSON/BSON | Flexibilidad de esquema | MongoDB, Couchbase | Catálogo de productos |
| **Columnar** | Familias de columnas | Escritura masiva y análisis por columna | Cassandra, Bigtable | Datos de sensores de bodega |
| **Grafos** | Nodos y relaciones | Consultas de conexiones profundas | Neo4j, Neptune | Motor de recomendaciones |

---

## 5. El ecosistema de tecnologías de Big Data

Las bases NoSQL son solo una capa dentro de una arquitectura completa de Big Data:

| Capa | Función | Ejemplos de tecnología |
|---|---|---|
| **Ingesta** | Capturar y transportar flujos continuos de eventos desde las fuentes casi en tiempo real. | Apache Kafka, Flume |
| **Almacenamiento** | Guardar datos masivos de forma distribuida y redundante para tolerar fallas. | HDFS (*Hadoop Distributed File System*), bases NoSQL, almacenamiento en la nube |
| **Procesamiento** | Transformar y analizar grandes volúmenes de datos en paralelo. | MapReduce (modelo pionero `map`/`reduce`), Apache Spark (mucho más rápido que MapReduce clásico, usado en analítica y ML) |
| **Análisis y visualización** | Generar conocimiento y decisiones a partir de datos procesados. | Herramientas de BI, tableros de control, *machine learning* |

**Flujo integrado en TiendaXpress:** un clic del usuario entra por `Kafka` hacia dos destinos: (1) la base de grafos (actualización en tiempo real de recomendaciones) y (2) almacenamiento distribuido tipo `HDFS`/nube para análisis históricos semanales con `Spark` y visualización en tableros de mercadeo.

---

## 6. Criterios de decisión: ¿SQL o NoSQL?

### 6.1 Preguntas guía
1. **¿Estructura estable o cambiante?** Fija → SQL; variable → NoSQL documental.
2. **¿Consistencia transaccional estricta (ej. dinero)?** Sí → SQL; tolerante a consistencia eventual → NoSQL.
3. **¿Volumen y concurrencia masivos en crecimiento extremo?** Sí → NoSQL (escalabilidad horizontal).
4. **¿El valor principal está en las relaciones entre entidades?** Sí → base de datos de grafos.
5. **¿Se requieren consultas complejas con múltiples `JOIN` entre tablas?** Sí → SQL.

### 6.2 Tabla comparativa general

| Criterio | SQL (Relacional) | NoSQL |
|---|---|---|
| **Esquema** | Fijo y predefinido | Flexible o dinámico |
| **Escalabilidad** | Principalmente vertical | Principalmente horizontal |
| **Consistencia** | Fuerte (ACID) | Frecuentemente eventual (varía según motor) |
| **Relaciones complejas (`JOIN`)** | Muy eficiente | Limitado (salvo bases de grafos) |
| **Datos no estructurados** | Limitado | Diseñado para ello |
| **Ejemplos típicos de uso** | Sistemas bancarios, ERP, facturación | Catálogos, redes sociales, IoT, recomendaciones |

### 6.3 Arquitectura poliglota resultante en TiendaXpress

| Necesidad de negocio | Tecnología elegida | Justificación |
|---|---|---|
| Procesar pedidos y pagos | PostgreSQL (SQL) | Requiere consistencia transaccional estricta (ACID). |
| Carrito de compras | Redis (clave-valor) | Necesita lecturas y escrituras instantáneas por sesión. |
| Catálogo de productos | MongoDB (documental) | Atributos muy variables entre categorías de producto. |
| Datos de sensores de bodega | Cassandra (columnar) | Escritura masiva y continua, análisis por columna. |
| Motor de recomendaciones | Neo4j (grafos) | El valor está en las relaciones cliente-producto. |
| Análisis histórico de tendencias | Spark sobre almacenamiento distribuido | Procesamiento masivo de datos acumulados. |

---

## 7. Casos reales de la industria

- **Netflix (`Apache Cassandra`):** historial de reproducción y preferencias globales; carga de escritura constante por segundo y requisito de disponibilidad global.
- **Amazon (`Dynamo` / `DynamoDB`):** carrito de compras siempre disponible incluso en picos extremos (ej. Black Friday), priorizando disponibilidad sobre consistencia inmediata.
- **LinkedIn (tecnologías de grafos):** cálculo de grados de conexión ("segundo grado") y sugerencias de contactos sin `JOIN` repetidos costosos.
- **Airbnb (bases documentales):** catálogo de alojamientos con atributos altamente heterogéneos por tipo de propiedad.
- **Uber (flujos en tiempo real + BD distribuidas):** procesamiento de millones de eventos de ubicación por segundo con disponibilidad global.

---

## Puntos clave y trampas frecuentes

- **Big Data no es solo volumen:** requiere evaluar conjuntamente volumen, velocidad, variedad, veracidad y valor.
- **NoSQL no reemplaza a SQL:** es un error elegir "un bando". Las arquitecturas reales son **poliglotas** y usan cada motor según la carga de trabajo (p. ej., transacciones financieras siguen en SQL).
- **CAP no es una regla rígida de "elige dos y ya":** las particiones de red son inevitables en sistemas distribuidos reales, por lo que la disyuntiva real es consistencia vs. disponibilidad ante particiones; además, muchos motores NoSQL modernos permiten ajustar este balance de forma configurable.
- **La consistencia eventual depende del dominio:** es válida para promedios de reseñas o carritos de compra, pero inaceptable para transferencias bancarias o pagos.
- **Evitar elegir NoSQL por moda:** toda selección tecnológica debe justificarse por un problema concreto de volumen, velocidad, variedad, consistencia o patrón de consulta.
- **Glosario esencial:** distinguir claramente entre **escalabilidad vertical** (más recursos en un nodo) y **escalabilidad horizontal** (más nodos); y entre **nodo** (servidor del sistema distribuido) y **JOIN** (operación SQL costosa cuando las tablas están distribuidas).
