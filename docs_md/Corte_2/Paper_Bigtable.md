# Bigtable: Sistema de Almacenamiento Distribuido para Datos Estructurados

> **Fuente original:** `Bigtable_A_Distributed_Storage_System_fo.txt` — Chang, F., Dean, J., Ghemawat, S., Hsieh, W. C., Wallach, D. A., Burrows, M., Chandra, T., Fikes, A., & Gruber, R. E. (2006). *Bigtable: A Distributed Storage System for Structured Data* (OSDI '06, Google, Inc.).

---

## 1. Visión general y objetivos

**Bigtable** es un sistema de almacenamiento distribuido para gestionar datos estructurados diseñado para escalar a **petabytes de datos** sobre **miles de servidores commodity**. Soporta cargas altamente heterogéneas en Google (más de 60 productos, como Web indexing, Google Analytics, Google Finance, Orkut, Personalized Search, Writely y Google Earth), desde procesamiento por lotes orientado a *throughput* hasta servicio de datos en tiempo real sensible a latencia.

- **No implementa un modelo relacional completo:** ofrece un modelo simple que da a los clientes control dinámico sobre el *layout* y formato de los datos, permitiéndoles razonar sobre propiedades de **localidad** y decidir dinámicamente si servir datos desde **memoria** o desde **disco**.

---

## 2. Modelo de datos

Bigtable es un **mapa ordenado multidimensional, disperso, distribuido y persistente** (*sparse, distributed, persistent multi-dimensional sorted map*). Está indexado por clave de fila, clave de columna y marca de tiempo; cada valor es un arreglo de bytes sin interpretar:

```text
(row:string, column:string, time:int64) -> string
```

### 2.1 Filas (`Rows`)
- **Claves:** cadenas arbitrarias de hasta **64 KB** (típicamente 10–100 bytes).
- **Atomicidad:** toda lectura o escritura bajo una **única clave de fila es atómica** (independientemente de cuántas columnas se lean o escriban en esa fila).
- **Ordenamiento y particionamiento:** los datos se mantienen en **orden lexicográfico** por clave de fila. El rango de filas se particiona dinámicamente en **`tablets`** (unidad de distribución y balanceo de carga).
- **Control de localidad:** leer rangos cortos de filas es muy eficiente (comunica con pocas máquinas). Los clientes eligen sus claves de fila para agrupar datos relacionados.
  - *Ejemplo (`Webtable`):* las URLs se guardan invirtiendo el hostname (ej. `maps.google.com/index.html` → `com.google.maps/index.html`) para mantener contiguas todas las páginas de un mismo dominio y acelerar análisis por host/dominio.

### 2.2 Familias de columnas (`Column Families`)
- Las claves de columna se agrupan en **familias de columnas** con la sintaxis `family:qualifier`:
  - `family`: cadena imprimible; debe crearse antes de almacenar datos. Se espera un número pequeño por tabla (cientos como máximo) y cambios infrecuentes.
  - `qualifier`: cadena arbitraria; una tabla puede tener un número **ilimitado** de columnas dentro de una familia.
- **Propiedades por familia:**
  - Los datos de una misma familia suelen ser del mismo tipo y se **comprimen juntos**.
  - Son la unidad básica de **control de acceso (ACL)** y de **contabilidad de disco y memoria**.
  - *Ejemplo (`Webtable`):* familia `contents:` (HTML de páginas), familia `language` (1 sola columna con ID de idioma), familia `anchor` (un qualifier por sitio referente, p. ej. `anchor:cnnsi.com`, con el texto del enlace como valor).

### 2.3 Marcas de tiempo (`Timestamps`)
- Enteros de **64 bits** que permiten almacenar múltiples versiones de una misma celda.
- Pueden ser asignados por Bigtable (tiempo real en microsegundos) o explícitamente por la aplicación (responsable de garantizar unicidad si debe evitar colisiones).
- Se almacenan en **orden decreciente de timestamp** para leer primero las versiones más recientes.
- **Recolección de basura automática por familia de columnas:**
  - Conservar solo las últimas $n$ versiones de cada celda (ej. últimas 3 versiones en `Webtable`), o
  - Conservar solo versiones suficientemente recientes (ej. últimos 7 días).

---

## 3. API de cliente y capacidades

- **Administración:** crear/eliminar tablas y familias de columnas, modificar metadatos y permisos de acceso.
- **Lectura y escritura:**
  - `RowMutation` + `Apply(&op, &r1)` para mutaciones atómicas por fila (escribir y borrar columnas en una misma operación).
  - `Scanner` / `ScanStream` para búsquedas por fila o iteración sobre rangos, con filtros por múltiples familias, expresiones regulares sobre nombres de columna (ej. `anchor:*.cnn.com`) y ventanas de timestamp.
- **Transacciones de fila única (*single-row transactions*):** soportan secuencias atómicas *read-modify-write* sobre una sola clave de fila. **No soporta transacciones generales entre múltiples filas** (aunque provee interfaz de *batching* en cliente).
- **Contadores enteros:** las celdas pueden operar como contadores enteros.
- **Ejecución de scripts en servidor (`Sawzall`):** permite ejecutar scripts de cliente en el espacio de direcciones de los servidores para transformación, filtrado por expresiones arbitrarias y resumen (sin escritura de vuelta a Bigtable en esta versión).
- **Integración con MapReduce:** *wrappers* que permiten usar Bigtable como fuente de entrada y destino de salida de jobs MapReduce.

---

## 4. Bloques de construcción (Infraestructura base)

1. **Google File System (`GFS`):** almacena archivos de log y datos (`SSTables`). Los clústeres Bigtable corren sobre máquinas compartidas administradas por un sistema de gestión de clústeres (scheduling, recursos, fallos y monitoreo).
2. **Formato `SSTable`:** mapa inmutable, ordenado y persistente de `key -> value` (bytestrings arbitrarios).
   - Secuencia de bloques (por defecto **64 KB**, configurable) + un **`block index`** al final del archivo que se carga en memoria al abrir la `SSTable`.
   - Un lookup requiere **un único disk seek** (búsqueda binaria en el índice en memoria + lectura del bloque en disco). Opcionalmente puede mapearse por completo en memoria.
3. **Servicio de bloqueo distribuido `Chubby`:**
   - 5 réplicas activas (1 master elegido); operativo mientras una mayoría esté viva y comunicada; usa **Paxos** para consistencia ante fallos.
   - Namespace de directorios y archivos pequeños que sirven como locks, con lecturas/escrituras atómicas, caché consistente en cliente, sesiones basadas en *lease* (al expirar se pierden locks y handles) y callbacks de notificación.
   - **Usos en Bigtable:**
     1. Garantizar a lo sumo un master activo a la vez.
     2. Almacenar la ubicación *bootstrap* de los datos (`root tablet`).
     3. Descubrir `tablet servers` y finalizar muertes de servidores.
     4. Almacenar el esquema (definición de familias de columnas por tabla).
     5. Almacenar listas de control de acceso (ACLs).
   - *Dependencia crítica:* si Chubby queda indisponible por un periodo prolongado, Bigtable queda indisponible. Medición en 14 clústeres (11 instancias Chubby): promedio de indisponibilidad por Chubby = **0.0047%** de horas-servidor (peor clúster: **0.0326%**).

---

## 5. Arquitectura e implementación

Consta de tres componentes principales: una **biblioteca de cliente**, un único **`master server`** y múltiples **`tablet servers`** (agregables/removibles dinámicamente).

- **`Master`:** asigna tablets a tablet servers, detecta alta/expiración de tablet servers, balancea carga, realiza recolección de basura de archivos en GFS y gestiona cambios de esquema. **El tráfico de datos de clientes NO pasa por el master** (los clientes se comunican directamente con los tablet servers), por lo que el master permanece ligeramente cargado.
- **`Tablet servers`:** cada uno gestiona típicamente entre **10 y 1,000 tablets** (~**100–200 MB** por tablet por defecto), atiende lecturas/escrituras y realiza el **split** de tablets que crecen demasiado.

### 5.1 Localización de tablets (Jerarquía de 3 niveles)
Estructura análoga a un árbol B+:
1. **Nivel 1:** archivo en `Chubby` con la ubicación del **`root tablet`**.
2. **Nivel 2:** **`root tablet`** (primer tablet de la tabla `METADATA`; **nunca se divide** para asegurar que la jerarquía nunca supere 3 niveles) que apunta a todos los demás tablets `METADATA`.
3. **Nivel 3:** tablets **`METADATA`** que almacenan la ubicación de los tablets de usuario bajo una clave que codifica `(table ID, end row)`. Cada fila ocupa ~1 KB en memoria. Con tablets `METADATA` de 128 MB, la jerarquía direcciona hasta $2^{34}$ tablets ($2^{61}$ bytes en tablets de 128 MB).

- **Caché y prefetching en cliente:** el cliente cachea ubicaciones. Con caché vacía requiere **3 round-trips** (1 a Chubby); con caché obsoleta hasta **6 round-trips**. Para reducir este costo, la biblioteca hace **prefetching** leyendo metadatos de varios tablets al consultar `METADATA`.
- `METADATA` también almacena un log de eventos por tablet para depuración y análisis de rendimiento.

### 5.2 Asignación de tablets y manejo de fallos
Cada tablet está asignado a **un solo tablet server a la vez**.

- **Membresía vía Chubby:** al iniciar, cada tablet server crea y toma un lock exclusivo sobre un archivo único en el directorio `servers` de Chubby. Si pierde el lock (p. ej. por partición de red), deja de servir sus tablets; intenta readquirirlo mientras el archivo exista, y si el archivo ya no existe se suicida.
- **Detección de fallos por el Master:** consulta periódicamente el estado del lock de cada tablet server. Si un server reporta pérdida de lock o no responde tras varios intentos, el master intenta adquirir el lock exclusivo de su archivo; si lo logra (Chubby vivo y server muerto/aislado), **elimina el archivo del server** para impedir que vuelva a servir y mueve sus tablets a `unassigned`.
- **Fallo del Master:** el master se suicida si expira su sesión Chubby, pero **los fallos del master no alteran la asignación actual de tablets**.
- **Secuencia de arranque del Master (4 pasos):**
  1. Adquirir el lock único de master en Chubby.
  2. Escanear el directorio `servers` en Chubby para encontrar tablet servers vivos.
  3. Comunicarse con cada tablet server vivo para descubrir qué tablets ya tiene asignados.
  4. Escanear la tabla `METADATA` para conocer todos los tablets existentes y añadir los no asignados a `unassigned` (antes de este paso, si el `root tablet` no se halló en el paso 3, se añade a `unassigned` para poder escanear `METADATA`).
- **Splits:** iniciados por el tablet server (no por el master). El server registra el nuevo tablet en `METADATA` y notifica al master; si la notificación se pierde, el master lo detecta al ordenar cargar el tablet original.

### 5.3 Servicio de tablets (`Tablet Serving`)
Arquitectura análoga a un **LSM-Tree**:
- **Estado persistente en GFS:** un `commit log` (registros *redo*) + secuencia de `SSTables` inmutables.
- **Estado en memoria:** `memtable` (buffer ordenado con las actualizaciones más recientes).
- **Recuperación:** lee de `METADATA` la lista de SSTables y los *redo points* (punteros al commit log), carga los índices SSTable en memoria y reconstruye la `memtable` reaplicando mutaciones desde los *redo points*.
- **Ruta de escritura:** valida formato y autorización (archivo Chubby cacheado) → escribe en `commit log` (usando **group commit** para alto throughput en mutaciones pequeñas) → inserta en `memtable`.
- **Ruta de lectura:** valida y autoriza → lee sobre una **vista fusionada** (*merged view*) de las `SSTables` y la `memtable` (eficiente por estar ordenadas lexicográficamente). Lecturas y escrituras continúan durante *splits* y *merges*.

### 5.4 Compactaciones (`Compactions`)

| Tipo | Operación | Propósito |
|---|---|---|
| **Minor compaction** | Al alcanzar umbral de tamaño, congela la `memtable`, crea una nueva y convierte la congelada en una nueva `SSTable` en GFS. | Reduce uso de memoria del tablet server y acota la cantidad de log a releer en recuperación. |
| **Merging compaction** | En background, fusiona algunas `SSTables` y la `memtable` en una nueva `SSTable`, descartando las entradas originales. | Acota el número de `SSTables` que una lectura debe fusionar. Puede conservar *deletion entries* (marcas de borrado). |
| **Major compaction** | Reescribe **todas** las `SSTables` del tablet en una única `SSTable`, eliminando todas las marcas de borrado y datos borrados. | Reclama almacenamiento y garantiza la desaparición oportuna de datos sensibles. |

---

## 6. Refinamientos clave

1. **Locality groups:** permiten agrupar familias de columnas en una `SSTable` separada por grupo, evitando leer datos pesados (ej. HTML) al consultar metadatos pequeños (ej. idioma/checksums). Admiten parámetros propios como `in-memory` (carga perezosa en RAM, usado para la familia `location` de `METADATA`).
2. **Compresión:** configurable por locality group, aplicada **bloque por bloque** en la `SSTable` (permite leer porciones sin descomprimir el archivo completo). Esquema habitual de 2 pasadas:
   - *Pasada 1:* algoritmo Bentley-McIlroy (comprime cadenas largas comunes en una ventana grande).
   - *Pasada 2:* compresor rápido sobre ventana de 16 KB.
   - Velocidad: **100–200 MB/s** codificación, **400–1,000 MB/s** decodificación.
   - En `Webtable` (1 versión): compresión **10-a-1** (vs. 3-a-1 o 4-a-1 típico de Gzip) gracias a la localidad de páginas del mismo host.
3. **Caché de dos niveles en tablet servers:**
   - **Scan Cache (alto nivel):** cachea pares clave-valor devueltos por la interfaz SSTable (ideal para lecturas repetidas de los mismos datos).
   - **Block Cache (bajo nivel):** cachea bloques SSTable leídos de GFS (ideal para localidad espacial: lecturas secuenciales o varias columnas en una fila caliente).
4. **Bloom filters:** configurables por locality group; permiten consultar en memoria si una `SSTable` *podría* contener un par fila/columna, reduciendo drásticamente accesos a disco (en especial para búsquedas de datos inexistentes).
5. **Commit log único por tablet server:**
   - Se mezclan mutaciones de todos los tablets de un server en un solo archivo log físico (evita gran concurrencia de escrituras a archivos distintos en GFS y mejora `group commit`).
   - **Recuperación paralela:** para evitar que 100 servidores lean el mismo log completo tras un fallo, el master coordina el ordenamiento del log en segmentos de **64 MB** en paralelo por clave `<table, row name, log sequence number>`, dejando contiguas las mutaciones de cada tablet.
   - **Doble hilo de escritura de log:** cada tablet server tiene 2 hilos (solo 1 activo); si GFS sufre latencia en el log activo, conmuta al otro hilo. Los números de secuencia eliminan duplicados al recuperar.
6. **Movimiento rápido de tablets:** antes de mover un tablet, el servidor origen ejecuta una *minor compaction*, deja de servir el tablet y hace una segunda *minor compaction* muy rápida para vaciar las últimas mutaciones, permitiendo cargarlo en el destino sin recuperación de log.
7. **Explotación de inmutabilidad de SSTables:**
   - Sin sincronización al leer SSTables; solo la `memtable` es mutable (filas *copy-on-write* para lecturas/escrituras concurrentes).
   - Borrado definitivo se reduce a GC *mark-and-sweep* de SSTables obsoletas usando `METADATA` como raíces.
   - **Splits rápidos:** los tablets hijos comparten inicialmente las `SSTables` del tablet padre.

---

## 7. Evaluación de desempeño y aplicaciones en producción

### 7.1 Benchmarks (valores aleatorios de 1,000 bytes incompresibles, clúster de 1 a 500 tablet servers)

| Operación | 1 server (ops/s) | 50 servers (ops/s/srv) | 250 servers (ops/s/srv) | 500 servers (ops/s/srv) | Comportamiento clave |
|---|---:|---:|---:|---:|---|
| `random reads` | 1,212 | 593 | 479 | 241 | Peor escalado (~100x en 500 srvs): cada lectura de 1 KB transfiere un bloque de 64 KB desde GFS (~75 MB/s), saturando enlaces de 1 Gbps. En producción se reduce bloque a **8 KB**. |
| `random reads (mem)` | 10,811 | 8,511 | 8,000 | 6,250 | Escala casi **300x** en 500 srvs; cuello de botella es la CPU del server. |
| `random writes` | 8,850 | 3,745 | 3,425 | 2,000 | Similar a escrituras secuenciales porque todas van al mismo commit log con group commit. |
| `sequential reads` | 4,425 | 2,463 | 2,625 | 2,469 | Mejor que random reads: 1 bloque de 64 KB en Block Cache atiende 64 lecturas consecutivas. |
| `sequential writes` | 8,547 | 3,623 | 2,451 | 1,905 | Streaming eficiente al commit log en GFS. |
| `scans` | 15,385 | 10,526 | 9,524 | 7,843 | Amortiza el overhead de RPC devolviendo múltiples valores por llamada. |

*Nota sobre escalado sublineal:* al pasar de 1 a 50+ servidores cae el rendimiento por servidor debido a desbalance de carga, contención de CPU/red con otros procesos del pool compartido y el *throttling* del rebalanceador (mover un tablet lo deja indisponible <1 segundo).

### 7.2 Casos de producción en Google (agosto 2006: 388 clústeres, ~24,500 tablet servers)
- **Google Analytics:** tabla `raw click` (~200 TB, clave `<website, session time>` para contigüidad cronológica por sitio, compresión al **14%**) y tabla `summary` (~20 TB, generada periódicamente con MapReduce, compresión al **29%**).
- **Google Earth:** tabla de preprocesamiento (~70 TB en disco, compresión Bigtable desactivada porque las imágenes ya están comprimidas, filas por segmento geográfico adyacente, familia dispersa por imagen fuente, MapReduce >1 MB/s por server) y tabla de serving (~500 GB en cientos de servers con familias `in-memory` para decenas de miles de QPS con baja latencia).
- **Personalized Search:** fila por `userid`, familia por tipo de acción, timestamp = hora del evento; perfiles calculados con MapReduce; replicación multi-clúster y **cuotas de almacenamiento** para aislar grupos que comparten una tabla con 93 familias de columnas.

---

## Puntos clave y trampas frecuentes

- **Atomicidad estrictamente por fila única:** Bigtable NO tiene transacciones distribuidas multi-fila; garantiza atomicidad solo sobre una misma clave de fila (y *single-row read-modify-write*).
- **Familias de columnas vs. columnas (`qualifiers`):** las familias deben ser pocas y estables (son la unidad de compresión, ACL y contabilidad); los *qualifiers* pueden ser millones/ilimitados y dispersos.
- **El `root tablet` nunca se divide:** es una invariante de diseño para garantizar que la jerarquía de localización nunca exceda 3 niveles.
- **Fallos del Master vs. fallos de Chubby:** si cae el Master, los clientes siguen operando y las asignaciones de tablets no cambian; en cambio, si Chubby cae por un periodo prolongado, **Bigtable queda indisponible**.
- **Los fallos reales superan el modelo fail-stop:** el equipo enfrentó corrupción de memoria/red, *clock skew*, máquinas colgadas, particiones asimétricas, bugs en dependencias y agotamiento de cuotas GFS (mitigado con checksums en RPC y eliminación de suposiciones rígidas sobre errores).
- **Bloques de 64 KB penalizan lecturas aleatorias pequeñas:** para patrones de acceso aleatorio de valores pequeños desde disco, reducir el tamaño de bloque SSTable (ej. a 8 KB) y habilitar `Bloom filters` o locality groups `in-memory` es crucial.
- **Diseño simple y funcionalidades bajo demanda:** retrasaron transacciones generales hasta verificar necesidades reales y reemplazaron protocolos complejos de membresía en Chubby por uno simple apoyado solo en primitivas muy probadas.
