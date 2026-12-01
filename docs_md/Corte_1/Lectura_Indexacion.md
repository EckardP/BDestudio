# Estructuras de Indización en SGBD Relacionales (SGBDR)

> **Fuente original:** `Corte 1/Lecturas/Lectura indexacion.txt`

## Fundamentos y Problema de Acceso a Datos

- Sin índices, una consulta `SELECT` ejecuta un **Full Table Scan** (*Seq Scan*), recorriendo todas las páginas de la tabla con complejidad $O(N)$.
- Un **índice** es una estructura auxiliar que asocia claves de búsqueda con la ubicación física de la fila (**Pointer**, **RowID** o **Tuple ID**: `FileID, Page, Slot`).
- **Balance fundamental (*Trade-off*):**
  - **Beneficio en lecturas:** reduce el acceso de $O(N)$ a $O(\log N)$ o $O(1)$, minimizando lecturas de disco hacia el *Buffer Pool*.
  - **Costo en escrituras:** cada `INSERT`, `UPDATE` o `DELETE` sobre columnas indizadas actualiza sincrónicamente la tabla y sus índices, añadiendo I/O y fragmentación.
  - **Costo de almacenamiento:** ocupa espacio adicional en disco y RAM.

---

## Clasificación según la Organización Física

### 1. Índice Agrupado (*Clustered Index / Index-Organized Table*)
- Determina el **orden físico real** de las filas en disco.
- **Estructura:** el nivel hoja contiene las **filas completas** de la tabla, no punteros.
- **Restricción:** solo puede existir **un índice agrupado por tabla**.
- **Comportamiento por defecto:** en MySQL (InnoDB), la clave primaria define automáticamente el índice agrupado; en SQL Server, la clave primaria crea uno por defecto (reconfigurable).
- **Ventaja:** óptimo para consultas de rango (`WHERE fecha BETWEEN '2026-01-01' AND '2026-01-31'`) y lecturas secuenciales por contigüidad en disco (*prefetching*).

### 2. Índice No Agrupado (*Non-Clustered / Secondary Index*)
- Estructura lógica separada del orden físico de la tabla; una tabla puede tener múltiples índices no agrupados.
- **Estructura del nivel hoja:** clave indizada + puntero de fila:
  - Si la tabla es un **Heap** (sin orden físico): el puntero es un **RID** (`ID_Archivo:Número_Página:Número_Slot`).
  - Si la tabla tiene **índice agrupado**: el puntero suele ser la **Clave del Índice Agrupado**, lo que requiere una segunda búsqueda (*Lookup*) en el índice principal.

---

## Tipos de Índices según la Estructura de Datos Interna

### 1. Árboles Balanceados (B-Tree y B+-Tree)
Estructura estándar por defecto en PostgreSQL, Oracle, MySQL, SQL Server y SQLite.
- **Mecánica de B+-Tree:**
  1. **Nodos internos:** solo almacenan claves de búsqueda y punteros a hijos (sin datos de filas).
  2. **Nodos hoja:** contienen todas las claves junto con datos o punteros finales.
  3. **Lista doblemente enlazada:** conecta los nodos hoja entre sí para recorridos secuenciales eficientes sin volver a subir por el árbol.
- **Complejidad:** búsqueda, inserción y eliminación en $O(\log_f N)$, donde $f$ es el *Fan-out* (usualmente entre 100 y 1000). El autobalanceo ocurre mediante **Page Split** y **Page Merge**.
- **Casos de uso:** igualdad (`WHERE id = 100`), rangos (`WHERE edad >= 18 AND edad <= 65`), `ORDER BY`, `GROUP BY` y prefijos de texto (`WHERE apellido LIKE 'Pérez%'`).

### 2. Índices Hash
Mapean una clave $k$ mediante una función de dispersión $H(k)$ hacia un *Bucket*.
- **Complejidad:** $O(1)$ nominal para búsquedas puntuales; colisiones resueltas mediante listas enlazadas en los buckets.
- **Limitación:** al no conservar el orden relativo ($H(\text{"A"}) \neq H(\text{"B"}) - 1$), no sirven para rangos, ordenamiento ni prefijos.
- **Soporte:** PostgreSQL (persistentes con WAL); MySQL (*Memory Engine* por defecto para tablas en RAM); Oracle y SQL Server (usan *Hash Joins* en memoria, pero no índices Hash generales en disco fuera de *In-Memory OLTP*).

### 3. Índices de Mapa de Bits (*Bitmap Indexes*)
- Diseñados para **Data Warehousing / OLAP** y columnas de **baja cardinalidad** ($K$ valores distintos).
- Crean $K$ vectores de bits de longitud igual al número de filas, permitiendo combinar filtros (`AND`, `OR`, `NOT`) con operaciones vectoriales de procesador.
- **Advertencia de concurrencia:** inadecuados para **OLTP**; insertar o actualizar una fila bloquea fragmentos completos del mapa de bits, creando cuellos de botella severos en escrituras concurrentes.

### 4. Estructuras Especializadas
- **BRIN (*Block Range Index*):** para tablas masivas (TB) *Append-Only* con alta correlación física con la clave (ej. `TIMESTAMP` o secuencias). Guarda solo el valor **Mínimo y Máximo** por rango de páginas de disco (ej. 128 KB o 1 MB). Ocupa pocos KB; utilizado en PostgreSQL.
- **GIN (*Generalized Inverted Index*):** mapea elementos individuales dentro de tipos complejos (`JSONB`, Full-Text Search / `tsvector`, `Arrays`) hacia las filas que los contienen.
- **GiST (*Generalized Search Tree*) y R-Trees:** indexación de estructuras no lineales: datos geoespaciales (PostGIS, Oracle Spatial), geometría, intervalos temporales y datos multidimensionales (R-Tree usa rectángulos delimitadores mínimos o *MBRs*).

---

## Tipos de Índices según Cobertura y Funcionalidad Lógica

### Índices Únicos (*Unique Indexes*)
Optimizan búsquedas y actúan como restricción de integridad impidiendo duplicados:
```sql
CREATE UNIQUE INDEX idx_usuarios_email ON usuarios(email);
```

### Índices Compuestos y Regla del Prefijo Izquierdo (*Leftmost Prefix Rule*)
```sql
CREATE INDEX idx_empleado_dept_salario ON empleados(departamento_id, salario);
```
Para un índice compuesto en `(A, B, C)`:
- `WHERE A = 1` → **Usa el índice**.
- `WHERE A = 1 AND B = 2` → **Usa el índice**.
- `WHERE A = 1 AND B = 2 AND C = 3` → **Usa el índice**.
- `WHERE B = 2 AND C = 3` (sin `A`) → **NO usa el índice**.

### Índices Cubrientes (*Covering Indexes*) y Cláusula `INCLUDE`
Una consulta queda cubierta cuando todas las columnas de `SELECT`, `WHERE`, `JOIN` y `ORDER BY` están en el índice, evitando el **Key Lookup / Bookmark Lookup** a la tabla principal.
```sql
-- Sintaxis PostgreSQL / SQL Server
CREATE INDEX idx_pedidos_cliente
ON pedidos(cliente_id)
INCLUDE (fecha_pedido, total_facturado);
```
Las columnas en `INCLUDE` se almacenan **solo en los nodos hoja**, manteniendo livianos los nodos internos del B-Tree.

### Índices Parciales o Filtrados (*Partial / Filtered Indexes*)
Indizan únicamente las filas que cumplen un predicado `WHERE`:
```sql
CREATE INDEX idx_facturas_pendientes
ON facturas(fecha_vencimiento)
WHERE estado = 'PENDIENTE';
```
- Ahorran espacio (si solo el 2% cumple la condición, el índice ocupa ~2%) y evitan mantenimiento al insertar filas que no cumplen el filtro.

### Índices Basados en Funciones o Expresiones (*Function-Based Indexes*)
```sql
CREATE INDEX idx_usuarios_lower_email
ON usuarios (LOWER(email));

-- Consulta que aprovecha el índice:
SELECT * FROM usuarios WHERE LOWER(email) = 'juan@empresa.com';
```

---

## Optimizador de Consultas (CBO) y Mantenimiento de Índices

### Mecanismos de acceso del Optimizador Basado en Costos (CBO)
El CBO usa estadísticas (histogramas, densidad, cardinalidad) para elegir entre:
- **Index Seek / Index Range Scan:** navegación raíz → hoja; complejidad $O(\log N)$, costo muy bajo.
- **Index Scan / Full Index Scan:** recorrido completo de los nodos hoja del índice; complejidad $O(N_{\text{índice}})$, costo medio.
- **Bitmap Index Scan / Recheck (PostgreSQL):** combina múltiples índices B-Tree mediante mapas de bits dinámicos en RAM antes de leer la tabla.

### Fragmentación y mantenimiento
- **División de páginas (*Page Split*):** insertar en una página llena obliga a asignar una nueva página y dividir datos al 50%, generando fragmentación física.
- **Fragmentación interna:** páginas semivacías por `DELETE`, reduciendo densidad y aumentando lecturas de bloques.
- **Estrategias:**
  - **Reorganización (`REORGANIZE` / `VACUUM`):** ordena/desfragmenta el nivel hoja en línea, ligera y concurrente.
  - **Reconstrucción (`REBUILD` / `REINDEX`):** recrea el índice desde cero eliminando toda fragmentación interna.
  - **Recomendación operativa:** ejecutar en ventanas de bajo tráfico usando opciones no bloqueantes (`CONCURRENTLY` o `ONLINE = ON`).

---

## Matriz Comparativa de Tipos de Índices

| Tipo de Índice | Estructura Base | Complejidad Búsqueda | Soporte Consultas Rango | Complejidad de Escritura | Escenario Ideal |
| --- | --- | --- | --- | --- | --- |
| **B+Tree / B-Tree** | Árbol balanceado $m$-vías | $O(\log N)$ | Excelente (`<`, `>`, `BETWEEN`) | $O(\log N)$ (división de páginas) | Cargas generales OLTP, claves primarias/foráneas |
| **Hash** | Tabla de dispersión | $O(1)$ nominal | No soportado | $O(1)$ (salvo rehash) | Búsqueda por igualdad exacta (`=`) |
| **Bitmap** | Vectores binarios | Operación vectorial | Deficiente | Muy alto (bloqueo de bloques) | Baja cardinalidad, Data Warehouse / OLAP |
| **BRIN** | Rangos de bloques (Min/Max) | $O(N_{\text{bloques}})$ | Bueno (para datos ordenados) | Despreciable ($O(1)$) | Tablas históricas masivas (*Append-Only*), *Time-Series* |
| **GIN** | Índice invertido | $O(\log N)$ por elemento | N/A | Alto (múltiples entradas) | Full-Text Search, `JSONB`, `Arrays` |

---

## Buenas Prácticas y Patrones de Diseño

1. **Regla de Seleccionabilidad (Cardinalidad):** indizar columnas con **alta cardinalidad**. Un B-Tree en una columna de baja cardinalidad (ej. `Estado` con `'0'`/`'1'`) suele ser ignorado por el optimizador a favor de un *Full Table Scan*.
2. **Eliminar índices redundantes:** si ya existe un índice en `(A, B)`, crear otro en `(A)` es redundante por la regla del prefijo izquierdo y desperdicia I/O.
3. **Evitar la sobre-indización (*Over-indexing*):** en OLTP con alta escritura, limitar índices solo a las rutas críticas.
4. **Mantener la invariabilidad de la clave:** no aplicar funciones sobre la columna indizada en el `WHERE`, pues invalida el índice:
   ```sql
   -- INCORRECTO (invalida el índice B-Tree en fecha_creacion):
   SELECT * FROM ventas WHERE YEAR(fecha_creacion) = 2026;

   -- CORRECTO (permite Index Seek / Range Scan):
   SELECT * FROM ventas
   WHERE fecha_creacion >= '2026-01-01' AND fecha_creacion < '2027-01-01';
   ```

---

## Puntos clave y trampas frecuentes

- **Solo un Clustered Index por tabla:** porque define el orden físico real en disco; el resto son *Non-Clustered*.
- **Invalidez por funciones en `WHERE`:** aplicar `YEAR(col)` o transformaciones similares impide usar un B-Tree normal (salvo que exista un índice basado en esa expresión exacta o se reescriba como rango).
- **Prefijo izquierdo obligatorio:** un índice en `(A, B, C)` no acelera filtros que solo usen `B` o `C`, y hace redundante un índice separado en `(A)`.
- **Bitmap en OLTP es un antipatrón:** genera bloqueos severos en escrituras concurrentes; reservarlo para OLAP/baja cardinalidad.
- **BRIN exige correlación física:** solo funciona eficazmente si los datos están ordenados físicamente en disco según la clave (ej. tablas *Append-Only* por fecha).
- **Mantenimiento sin bloqueo:** usar `CONCURRENTLY` u `ONLINE = ON` en ventanas de bajo tráfico al reconstruir índices.
