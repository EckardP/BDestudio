# MapReduce: Procesamiento Simplificado de Datos en Grandes Clústeres

> **Fuente original:** `mapreduce-osdi04.txt` — Dean, J., & Ghemawat, S. (2004). *MapReduce: Simplified Data Processing on Large Clusters* (OSDI 2004, Google, Inc.).

---

## 1. Propósito y modelo de programación

**MapReduce** es un modelo de programación y una implementación asociada para procesar y generar grandes conjuntos de datos (terabytes) sobre clústeres de cientos o miles de máquinas commodity. Oculta en una biblioteca los detalles complejos de paralelización, tolerancia a fallos, distribución de datos y balanceo de carga.

### 1.1 Abstracción funcional y tipos
Inspirado en `map` y `reduce` de lenguajes funcionales (como Lisp), el usuario expresa el cómputo con dos funciones:
- **`Map`:** procesa un par clave/valor de entrada y produce una lista de pares clave/valor intermedios. La biblioteca agrupa todos los valores intermedios asociados a la misma clave intermedia $I$ y los pasa a `Reduce`.
- **`Reduce`:** recibe una clave intermedia $I$ y un **iterador** sobre sus valores (lo que permite manejar listas demasiado grandes para caber en memoria), fusionándolos para emitir típicamente 0 o 1 valor de salida.

```text
map    (k1, v1)       -> list(k2, v2)
reduce (k2, list(v2)) -> list(v2)
```
*(Claves/valores de entrada pueden pertenecer a un dominio distinto al de los intermedios/salida; en la implementación C++ de Google se pasan como `string` y el código de usuario realiza las conversiones).*

### 1.2 Ejemplo canónico: conteo de palabras (`WordCount`)
```cpp
map(String key, String value):
  // key: nombre del documento
  // value: contenido del documento
  for each word w in value:
    EmitIntermediate(w, "1");

reduce(String key, Iterator values):
  // key: una palabra
  // values: lista de conteos
  int result = 0;
  for each v in values:
    result += ParseInt(v);
  Emit(AsString(result));
```

### 1.3 Otros problemas expresables en MapReduce
- **Distributed Grep:** `Map` emite una línea si coincide con el patrón; `Reduce` es la función identidad.
- **Count of URL Access Frequency:** `Map` emite `<URL, 1>`; `Reduce` suma y emite `<URL, total>`.
- **Reverse Web-Link Graph:** `Map` emite `<target, source>` por cada enlace en `source`; `Reduce` emite `<target, list(source)>`.
- **Term-Vector per Host:** `Map` emite `<hostname, term_vector>` por documento; `Reduce` suma vectores del host, descarta términos infrecuentes y emite `<hostname, term_vector>`.
- **Inverted Index:** `Map` emite `<word, docID>`; `Reduce` ordena los `docID` y emite `<word, list(docID)>`.
- **Distributed Sort:** `Map` extrae la clave y emite `<key, record>`; `Reduce` es la función identidad (se apoya en `Partitioner` y garantías de ordenamiento).

---

## 2. Arquitectura e implementación

### 2.1 Entorno de ejecución (clúster commodity)
- Máquinas dual-processor x86 con Linux, 2–4 GB RAM, discos IDE locales gestionados por **GFS** (bloques de **64 MB**, replicados típicamente 3 veces).
- Red Ethernet conmutada (100 Mbps o 1 Gbps por máquina, pero *bisection bandwidth* agregada mucho menor).
- Clústeres de cientos o miles de máquinas donde los fallos son habituales; un *scheduler* asigna las tareas de cada job a máquinas disponibles.

### 2.2 Flujo de ejecución (7 pasos)
La entrada se divide en **$M$ splits** y el espacio de claves intermedias se particiona en **$R$ piezas** mediante una función de particionamiento (ej. `hash(key) mod R`).

1. La biblioteca divide los archivos de entrada en $M$ piezas (típicamente **16–64 MB** por pieza, configurable) y arranca múltiples copias del programa en el clúster.
2. Una copia actúa como **`Master`** y el resto como **`Workers`**. El Master asigna las $M$ tareas `map` y $R$ tareas `reduce` a workers inactivos.
3. Un worker `map` lee su split, parsea pares `(k, v)`, invoca `Map` y almacena los pares intermedios en un buffer en memoria.
4. Periódicamente, el buffer se escribe al **disco local** particionado en $R$ regiones (según el `Partitioner`). Las ubicaciones en disco local se reportan al Master.
5. El Master reenvía esas ubicaciones a los workers `reduce`, que leen los datos intermedios remotamente vía **RPC** desde los discos locales de los map workers. Al terminar de leer, cada reducer **ordena por clave intermedia** (usando *external sort* si no cabe en memoria) para agrupar claves iguales.
6. El reducer itera sobre las claves ordenadas y llama a `Reduce(key, values)` por cada clave única; la salida se añade al archivo final de su partición en **GFS**.
7. Cuando terminan todas las tareas `map` y `reduce`, el Master despierta al programa de usuario y la llamada `MapReduce` retorna. La salida queda distribuida en **$R$ archivos** (que suelen pasarse directamente a otro job MapReduce).

### 2.3 Estructuras de datos del Master
- Para cada tarea `map` y `reduce`: estado (`idle`, `in-progress`, `completed`) e identidad del worker asignado.
- Para cada tarea `map` completada: ubicaciones y tamaños de las $R$ regiones intermedias en disco local, empujadas incrementalmente a los reducers en progreso.

---

## 3. Tolerancia a fallos, localidad y control de ejecución

### 3.1 Tolerancia a fallos
- **Fallo de Worker:** el Master hace *ping* periódico. Si un worker no responde en cierto tiempo, se marca como fallido:
  - **Tareas `map` completadas en ese worker SE RE-EJECUTAN** (se reinician a `idle`), porque su salida estaba en el **disco local** de la máquina caída y es inaccesible.
  - **Tareas `map` o `reduce` en progreso** en ese worker se reinician a `idle`.
  - **Tareas `reduce` completadas NO se re-ejecutan**, porque su salida ya está en el sistema de archivos global (**GFS**).
  - Si un map ejecutado en A se re-ejecuta en B, el Master notifica a todos los reducers para que lean de B si aún no habían leído de A.
- **Fallo del Master:** aunque sería sencillo hacer *checkpoints* periódicos, dado que solo hay un Master su fallo es improbable; la implementación actual **aborta** el job y el cliente decide si reintentar.
- **Semántica ante fallos:**
  - **Operadores deterministas:** produce **exactamente la misma salida** que una ejecución secuencial sin fallos, gracias a **commits atómicos**: cada tarea escribe a archivos temporales privados ($R$ por map, 1 por reduce). Al terminar un map, el Master ignora mensajes de tareas ya completadas; al terminar un reduce, el worker hace un **renombrado atómico** (*atomic rename*) en GFS al archivo final.
  - **Operadores no deterministas:** semántica más débil; la salida de un reduce $R_1$ equivale a alguna ejecución secuencial, pero otro reduce $R_2$ puede haber leído la salida de una ejecución distinta de un mismo map $M$.

### 3.2 Optimización de localidad (`Locality`)
El ancho de banda de red es un recurso escaso. El Master consulta en GFS las ubicaciones de las réplicas (bloques de 64 MB, normalmente 3 copias) y programa cada tarea `map` en una máquina que ya tiene una réplica local; si no es posible, en una máquina cercana (mismo switch de red). Así, la mayoría de los datos de entrada se leen localmente sin consumir red.

### 3.3 Granularidad de tareas ($M$ y $R$)
- $M$ y $R$ deben ser **mucho mayores** que el número de workers: mejora el balanceo de carga dinámico y acelera la recuperación ante fallos (el trabajo perdido de un worker se reparte entre todos los demás).
- **Límites prácticos:** el Master toma $O(M + R)$ decisiones de scheduling y mantiene $O(M \times R)$ estado en memoria (~1 byte por par map/reduce).
- **Regla práctica:** elegir $M$ para splits de **16–64 MB** (maximiza localidad) y $R$ como un pequeño múltiplo del número de workers (ya que genera $R$ archivos finales). Ejemplo real en Google: $M = 200,000$, $R = 5,000$ sobre $2,000$ workers.

### 3.4 Tareas de respaldo (`Backup Tasks`) y *Stragglers*
Un **`straggler`** es una máquina que tarda un tiempo inusualmente largo en terminar las últimas tareas (por discos con errores corregibles que bajan de 30 MB/s a 1 MB/s, contención de CPU/memoria/red con otros jobs, o bugs como cachés de CPU deshabilitadas con ralentizaciones >100x).
- **Mecanismo:** cuando la operación está cerca de terminar, el Master lanza **ejecuciones backup** de las tareas aún en progreso. La tarea se marca completada apenas termine la primaria o la backup.
- **Impacto:** incrementa recursos usados en apenas un pequeño porcentaje, pero reduce drásticamente el tiempo total (en `Sort`, deshabilitar backup tasks alargó el tiempo en **44%**).

---

## 4. Refinamientos del modelo

| Refinamiento | Descripción y utilidad |
|---|---|
| **Partitioning Function** | Personalizable por el usuario (por defecto `hash(key) mod R`). Ej.: `hash(Hostname(urlkey)) mod R` agrupa todas las URLs de un mismo host en el mismo archivo de salida. |
| **Ordering Guarantees** | Dentro de cada partición, los pares intermedios se procesan en **orden creciente de clave**, generando archivos de salida ordenados (útil para lookups aleatorios eficientes). |
| **Combiner Function** | Fusión parcial local en cada map worker **antes** de enviar datos por red. Requiere que `Reduce` sea **conmutativa y asociativa** (ej. sumas en `WordCount` con distribución Zipf). Usa el mismo código que `Reduce`, pero escribe a un archivo intermedio en vez del archivo final. |
| **Input / Output Types** | Formatos predefinidos (ej. `text`: clave = offset, valor = línea, respetando límites de línea al dividir splits; o secuencias ordenadas) y extensibles mediante interfaces de lector/escritor (incluso desde BD o memoria). |
| **Side-effects** | Archivos auxiliares deben ser hechos **atómicos e idempotentes** por la aplicación (escribir temporal + rename atómico). MapReduce no soporta *two-phase commits* sobre múltiples archivos. |
| **Skipping Bad Records** | Modo opcional ante *crashes* deterministas en registros corruptos o bugs de bibliotecas sin código fuente. Un *signal handler* atrapa `SIGSEGV`/bus errors y envía un paquete UDP *"last gasp"* con el número de secuencia al Master; tras >1 fallo en el mismo registro, el Master indica saltarlo en la siguiente re-ejecución. |
| **Local Execution** | Implementación secuencial local (limitable a tareas map específicas) para depurar y perfilar con herramientas estándar como `gdb`. |
| **Status Information** | Servidor HTTP interno en el Master con progreso, bytes procesados, tasas, enlaces a `stdout`/`stderr` y workers/tareas fallidas. |
| **Counters** | Contadores globales propagados en respuestas de *ping* al Master, que **elimina duplicados** de re-ejecuciones y backup tasks para evitar doble conteo. Útiles para *sanity checks*. |

---

## 5. Evaluación de rendimiento y experiencia en producción

### 5.1 Benchmarks (clúster de ~1,800 máquinas: dual 2 GHz Xeon, 4 GB RAM, 2×160 GB IDE, 1 Gbps, 100–200 Gbps root)
- **Grep (1 TB = $10^{10}$ registros de 100 B, patrón raro en 92,337 registros; $M=15,000$, $R=1$):**
  - Pico de escaneo **>30 GB/s** con 1,764 workers; escaneo termina en ~80 s; tiempo total **~150 s** (incluye ~1 minuto de startup por propagación del binario y apertura de 1,000 archivos en GFS para localidad).
- **Sort (1 TB TeraSort, <50 líneas de código, $M=15,000$, $R=4,000$, salida con replicación 2x en GFS = 2 TB):**

| Escenario de `Sort` | Tiempo total | Observaciones clave |
|---|---:|---|
| **Ejecución normal** | **891 s** | Input pico ~13 GB/s (menor que grep por escritura de intermedios a disco local); output 2–4 GB/s (menor que shuffle por escribir 2 réplicas en GFS). Comparable al mejor TeraSort reportado (1,057 s). |
| **Sin backup tasks** | **1,283 s** (+44%) | A los 960 s faltaban 5 reducers *stragglers* que tardaron 300 s adicionales. |
| **200 de 1,746 workers matados** | **933 s** (+5%) | Los maps completados en workers caídos se re-ejecutan rápidamente; impacto mínimo en el tiempo total. |

### 5.2 Uso en Google (agosto 2004) y reescritura de indexación
- **Métricas mensuales (agosto 2004):** 29,423 jobs, 634 s de duración promedio, 3,288 TB de entrada leídos, 758 TB intermedios, 193 TB de salida, promedio de 157 workers/job, **1.2 muertes de worker/job**, 3,351 map tasks y 55 reduce tasks promedio.
- **Reescritura del sistema de indexación web (>20 TB en GFS, 5–10 jobs MapReduce encadenados):**
  - Una fase bajó de **~3,800 líneas de C++ a ~700 líneas**.
  - Cambios que tomaban meses pasaron a tomar días (permitió separar etapas conceptualmente distintas).
  - Operación mucho más simple (fallos y máquinas lentas gestionados sin intervención humana) y escalado directo agregando máquinas.

---

## Puntos clave y trampas frecuentes

- **Asimetría en recuperación ante fallos de workers:** los **maps completados SÍ se re-ejecutan** (sus salidas intermedias viven en disco local del worker caído); los **reduces completados NO se re-ejecutan** (sus salidas ya están replicadas en GFS).
- **Condición obligatoria del `Combiner`:** solo es válido cuando la función de reducción es **conmutativa y asociativa** (p. ej. suma o conteo; no aplicable directamente a operaciones como promedio sin cambiar la representación intermedia).
- **Semántica con operadores no deterministas:** la equivalencia exacta con una ejecución secuencial solo está garantizada para `Map` y `Reduce` **deterministas**; con operadores no deterministas distintos reducers pueden observar ejecuciones diferentes de un mismo map.
- **El cuello de botella es el ancho de banda de red:** gran parte del diseño (localidad en GFS, escritura de una sola copia intermedia en disco local, `Combiner`) existe específicamente para minimizar tráfico de red.
- **Por qué no usar `R` arbitrariamente grande:** cada reduce produce un archivo de salida independiente y el Master mantiene estado $O(M \times R)$ en memoria.
- **Tres lecciones centrales de los autores:** (1) restringir el modelo de programación facilita paralelización y tolerancia a fallos automáticas; (2) el ancho de banda de red es un recurso escaso; (3) la ejecución redundante (`backup tasks` y re-ejecución) mitiga tanto máquinas lentas (*stragglers*) como fallos y pérdida de datos.
