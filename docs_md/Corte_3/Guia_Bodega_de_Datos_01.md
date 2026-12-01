# Guía de Aprendizaje: Bodegas de Datos (Metodologías, Arquitecturas, Diseño y Construcción)

> **Fuente original:** `Corte 3/Guia_Bodega_de_Datos 01.txt` (Guía de Aprendizaje · Bodegas de Datos — Bases de Datos Avanzadas, Caso TiendaXpress).

---

## 1. Fundamentos de una bodega de datos

### 1.1 Operar vs. analizar: OLTP frente a OLAP

Las bases de datos transaccionales que sostienen la operación diaria (registrar pedidos, actualizar inventario, procesar pagos) no están diseñadas para responder preguntas analíticas complejas sobre grandes periodos de tiempo. Esta separación se formaliza en **OLTP** (*Online Transaction Processing*) y **OLAP** (*Online Analytical Processing*):

| Criterio | OLTP (operacional) | OLAP (analítico / bodega de datos) |
| :--- | :--- | :--- |
| **Propósito** | Registrar transacciones del día a día | Analizar tendencias e histórico |
| **Tipo de consulta** | Simples, muy frecuentes (insertar, actualizar) | Complejas, agregadas, poco frecuentes |
| **Horizonte temporal** | Datos actuales, del momento | Datos históricos, de varios años |
| **Modelo de datos** | Normalizado (evita redundancia) | Desnormalizado, orientado a consultas (dimensional) |
| **Usuarios típicos** | Cajeros, sistemas, aplicaciones | Gerentes, analistas, áreas de negocio |
| **Ejemplo** | Registrar un pedido en TiendaXpress | Analizar ventas de los últimos 5 años por región |

### 1.2 Definición técnica de bodega de datos (Bill Inmon)

Una **bodega de datos** (*data warehouse*) es un repositorio centralizado de datos diseñado específicamente para el análisis y la toma de decisiones, que integra información proveniente de distintas fuentes operacionales. Según **Bill Inmon**, es una colección de datos con cuatro propiedades técnicas precisas:

- **Orientada por temas:** se organiza alrededor de los grandes procesos del negocio (ventas, inventario, clientes), no alrededor de las aplicaciones que generan los datos.
- **Integrada:** combina datos de múltiples sistemas de origen, resolviendo inconsistencias de formato, nombres y unidades.
- **Variable en el tiempo:** conserva el histórico; permite comparar el mismo dato en distintos momentos.
- **No volátil:** una vez cargado, el dato no se modifica ni se borra como en un sistema operacional; solo se agrega nueva información.

### 1.3 Beneficios técnicos y de negocio

- **Única fuente de verdad** para indicadores de negocio, evitando discrepancias entre áreas (p. ej., sistemas de pedidos, contable y hojas de cálculo de mercadeo con cifras distintas).
- **Consultas analíticas rápidas** sobre años de historia gracias a un modelo optimizado para lectura.
- **Aislamiento de cargas:** separa los sistemas operacionales (evitando saturarlos con consultas analíticas pesadas) de los sistemas de análisis.
- Base para tableros de control, reportes ejecutivos y modelos de aprendizaje automático.

---

## 2. Metodologías de diseño: Inmon frente a Kimball

### 2.1 Enfoque de Bill Inmon: arriba hacia abajo (*top-down*)

Propone construir primero una **bodega de datos corporativa**, única, integrada y altamente normalizada (**tercera forma normal — 3FN**) que abarque toda la organización. Posteriormente, a partir de esa bodega central se derivan **data marts departamentales** (ventas, finanzas, logística) para cada área.

- **Características:**
  - Visión corporativa desde el inicio (toda la empresa, no un solo departamento).
  - Mayor consistencia e integridad de los datos al evitar duplicidad de definiciones entre áreas.
  - Proyecto más largo y costoso al principio, pues exige modelar toda la organización antes de mostrar resultados.

### 2.2 Enfoque de Ralph Kimball: abajo hacia arriba (*bottom-up*)

Propone construir primero **data marts dimensionales**, pequeños y enfocados en un proceso de negocio específico (p. ej., ventas), que entreguen valor rápido. Estos data marts comparten dimensiones comunes llamadas **dimensiones conformadas** para integrarse con el tiempo en un **bus arquitectónico** coherente.

- **Características:**
  - Resultados visibles en semanas o pocos meses, no en años.
  - Modelo dimensional (esquemas de estrella) desde el inicio, optimizado para consultas de negocio.
  - Riesgo de descoordinación entre data marts si no se gestionan bien las dimensiones conformadas.

### 2.3 Comparación Inmon vs. Kimball

| Criterio | Inmon (*top-down*) | Kimball (*bottom-up*) |
| :--- | :--- | :--- |
| **Punto de partida** | Bodega corporativa normalizada | Data marts dimensionales por proceso |
| **Velocidad de entrega de valor** | Lenta al inicio | Rápida, iterativa |
| **Modelo de datos** | Normalizado (3FN) en el núcleo | Dimensional (esquema de estrella) desde el inicio |
| **Riesgo principal** | Proyecto largo, alto costo inicial | Descoordinación entre data marts |
| **Ideal para** | Organizaciones grandes con muchos sistemas fuente (p. ej., bancos con altos requisitos regulatorios) | Proyectos que requieren resultados rápidos por área (p. ej., empresa mediana con presión por resultados rápidos) |

### 2.4 Arquitectura híbrida

Inmon y Kimball no son irreconciliables. En la práctica actual muchas organizaciones aplican una **arquitectura híbrida**: construyen un área de preparación/núcleo centralizado e integrado (espíritu Inmon) y sobre ella exponen data marts dimensionales (estilo Kimball) para consumo de negocio.

- **Aplicación en TiendaXpress:** se adoptó **Kimball** comenzando por un data mart de ventas, pero definiendo desde el inicio dimensiones conformadas (`cliente`, `producto`, `tiempo`, `geografía`) reutilizables en futuros data marts (inventario, logística, mercadeo).

---

## 3. Arquitecturas de una bodega de datos

### 3.1 Arquitectura de tres capas

| Capa | Nombre | Función principal |
| :--- | :--- | :--- |
| **1** | **Área de preparación (*Staging Area*)** | Recibe los datos crudos de los sistemas fuente, sin transformar. |
| **2** | **Bodega de datos / ODS** | Almacena los datos integrados, limpios e históricos. |
| **3** | **Data marts / capa de presentación** | Expone los datos organizados por proceso de negocio, listos para consulta. |

### 3.2 Componentes arquitectónicos

- **Área de preparación (*Staging Area*):** zona intermedia, generalmente invisible para usuarios de negocio, donde llegan los datos tal como los entregan las fuentes (con errores, duplicados o formatos inconsistentes). Allí se hacen las primeras validaciones antes de la limpieza y transformación.
- **Almacén de Datos Operacional (ODS — *Operational Data Store*):** capa intermedia **opcional** que integra datos casi en tiempo real desde varios sistemas operacionales, con un nivel de detalle similar a las fuentes, pero limpio e integrado. A diferencia de la bodega, conserva **poco historial**: ofrece una "foto reciente e integrada" de la operación.
- **Data marts:** subconjuntos de la bodega enfocados en un área o proceso de negocio específico (ventas, inventario, recursos humanos), modelados de forma dimensional para consulta directa por analistas y herramientas de BI.

### 3.3 Procesamiento por lotes (*batch*) vs. tiempo casi real (*streaming*)

- **Por lotes (*batch*):** cargas periódicas tradicionales (generalmente una vez al día, en horarios de baja actividad), adecuadas para análisis históricos y tendencias trimestrales.
- **Tiempo casi real (*streaming*):** flujos continuos combinados con el batch para indicadores críticos (p. ej., inventario disponible), apoyados en tecnologías de Big Data.

---

## 4. Modelado dimensional: hechos y dimensiones

Propuesto por Ralph Kimball para que los datos sean intuitivos para el negocio y eficientes para consultas analíticas. A diferencia de OLTP, **acepta cierta redundancia a cambio de simplicidad y velocidad de consulta**.

### 4.1 Tablas de hechos y tablas de dimensiones

- **Tabla de hechos (*fact table*):** almacena las medidas numéricas de un proceso de negocio (cantidades a sumar, promediar o comparar). Cada fila representa un evento medible (una venta, un envío, una transacción). Contiene dos tipos de columnas:
  1. **Llaves foráneas** hacia las tablas de dimensiones (contexto).
  2. **Medidas numéricas** (valores a analizar).
- **Tabla de dimensión:** almacena atributos descriptivos que dan contexto a los hechos (*quién, qué, dónde, cuándo*).
  - Ejemplo TiendaXpress:
    - Hecho `VENTAS`: `cantidad vendida`, `valor bruto`, `descuento aplicado`, `valor neto` (una fila = venta de un producto específico, en un pedido específico, en un momento específico).
    - Dimensiones: `DIM_PRODUCTO` (categoría, marca, proveedor), `DIM_CLIENTE` (segmento, ciudad, tipo de cliente), `DIM_TIEMPO` (día, mes, trimestre, año, día festivo), `DIM_CANAL` (web, app móvil, punto físico).

### 4.2 Granularidad

La **granularidad** es el nivel de detalle que representa cada fila de la tabla de hechos. Es probablemente la decisión de diseño más importante del modelado dimensional:
- Granularidad demasiado alta (poco detalle): impide análisis específicos.
- Granularidad demasiado baja (mucho detalle): genera tablas enormes e innecesarias.
- **Regla de oro (Kimball):** definir la granularidad al **nivel más bajo posible que sea razonable para el negocio** ("un producto, en un pedido, en un momento"), porque siempre es posible agregar datos detallados hacia niveles superiores (total del mes), pero es **imposible desagregar** datos guardados de forma resumida.

### 4.3 Esquemas dimensionales: estrella, copo de nieve y constelación

- **Esquema de estrella (*Star Schema*):** una tabla de hechos central conectada directamente a tablas de dimensiones desnormalizadas (planas), sin subniveles de normalización.
- **Esquema de copo de nieve (*Snowflake Schema*):** variación en la que las tablas de dimensiones se normalizan parcialmente en subtablas relacionadas (p. ej., `producto` -> `categoría` y `proveedor`).
- **Esquema de constelación de hechos (o galaxia):** varias tablas de hechos comparten tablas de dimensiones conformadas (p. ej., `VENTAS` y `DEVOLUCIONES` compartiendo `DIM_PRODUCTO`, `DIM_TIEMPO` y `DIM_CLIENTE`).

| Criterio | Esquema de estrella | Esquema de copo de nieve |
| :--- | :--- | :--- |
| **Estructura de dimensiones** | Desnormalizadas, planas | Parcialmente normalizadas, en subtablas |
| **Complejidad de consultas** | Menor (menos uniones) | Mayor (más uniones entre tablas) |
| **Velocidad de consulta** | Generalmente más rápida | Puede ser más lenta por las uniones adicionales |
| **Espacio de almacenamiento** | Mayor (por la redundancia) | Menor (menos redundancia) |
| **Uso recomendado** | La mayoría de los data marts orientados a negocio | Dimensiones muy grandes o con jerarquías complejas |

---

## 5. Dimensiones de cambio lento (SCD — *Slowly Changing Dimensions*)

Los atributos de las dimensiones cambian con el tiempo (un cliente cambia de ciudad, un producto cambia de categoría, un vendedor cambia de zona). Las estrategias SCD definen cómo gestionar esos cambios:

| Tipo SCD | Estrategia | Conserva historial | Ejemplo típico |
| :--- | :--- | :--- | :--- |
| **Tipo 1** | Sobrescribir el valor anterior | No | Corregir un error de digitación en el nombre de un cliente |
| **Tipo 2** | Insertar nueva fila con fechas de vigencia (`fecha_inicio`, `fecha_fin`) o indicador de versión vigente | Sí, completo | Un cliente cambia de ciudad o de segmento de forma permanente |
| **Tipo 3** | Agregar columna adicional para conservar el valor anterior (`categoría_actual`, `categoría_anterior`) | Parcial (solo el último cambio) | Comparar la región de venta anterior con la actual |

- **Combinación por atributo (caso TiendaXpress):** dentro de la misma dimensión `DIM_CLIENTE` se puede usar **SCD Tipo 2** para `ciudad de residencia` (para no reescribir la historia de compras) y **SCD Tipo 1** para `nombre completo` (para corregir errores de digitación sin valor analítico histórico).

---

## 6. El proceso ETL y la variante ELT

### 6.1 Etapas del proceso ETL (*Extract, Transform, Load*)

1. **Extracción (*Extract*):** obtener datos desde sistemas fuente (bases transaccionales, archivos planos, hojas de cálculo, servicios web). Se decide entre:
   - **Carga completa:** extraer todos los datos en cada ejecución.
   - **Carga incremental:** extraer solo datos nuevos o modificados desde la última ejecución.
2. **Transformación (*Transform*):** etapa con mayor carga técnica:
   - Limpieza de datos (corrección de errores, eliminación de duplicados).
   - Estandarización de formatos (fechas, monedas, unidades, nombres de ciudades).
   - Integración de múltiples fuentes.
   - Cálculo de medidas derivadas (p. ej., valor neto).
   - Aplicación de reglas de negocio y estrategias **SCD**.
3. **Carga (*Load*):** inserción de los datos transformados en las tablas de hechos y dimensiones (carga completa o incremental según volumen y estrategia).

### 6.2 ELT (*Extract, Load, Transform*)

Variante impulsada por las bodegas de datos en la nube con alta capacidad de cómputo: los datos se extraen y se cargan primero **sin transformar** directamente en la bodega, y las transformaciones se ejecutan después aprovechando el motor de la propia bodega.

---

## 7. Construcción de una bodega de datos: etapas, negocio y herramientas

### 7.1 Etapas de un proyecto real

1. **Levantamiento de requerimientos de negocio:** definir qué preguntas responderá la bodega y qué procesos se modelarán primero.
2. **Identificación de fuentes de datos:** mapear sistemas operacionales de origen.
3. **Diseño del modelo dimensional:** definir hechos, dimensiones, granularidad y estrategias SCD.
4. **Diseño y desarrollo del proceso ETL:** construir flujos de extracción, transformación y carga.
5. **Pruebas de calidad de datos:** verificar que totales y detalles de la bodega coincidan con los sistemas fuente.
6. **Despliegue y conexión con herramientas de consumo:** tableros de control, reportes y herramientas de análisis.
7. **Mantenimiento y evolución:** incorporar nuevos data marts, ajustar el modelo y monitorear desempeño.

### 7.2 El papel del área de negocio

Definir qué es una "venta" (al confirmar pedido, al despachar o al pagar) o un "cliente activo" (compró en el último mes o trimestre) requiere acuerdos formales entre áreas (comercial, financiera, logística) **antes** de modelar. Sin definiciones comunes documentadas, cada área seguirá interpretando los indicadores de forma distinta aunque exista la bodega.

### 7.3 Ecosistema de herramientas y nube

| Categoría | Función | Ejemplos |
| :--- | :--- | :--- |
| **Motores de bodega de datos** | Almacenar y consultar grandes volúmenes de datos analíticos | Amazon Redshift, Google BigQuery, Snowflake, Azure Synapse |
| **Herramientas ETL/ELT** | Extraer, transformar y cargar datos | SSIS, Talend, Apache NiFi, dbt, Informatica |
| **Visualización y BI** | Construir tableros y reportes para usuarios de negocio | Power BI, Tableau, Looker, Qlik |
| **Orquestadores de procesos** | Programar y monitorear la ejecución de flujos ETL | Apache Airflow, Azure Data Factory |

- **Bodegas en la nube:** ofrecen escalabilidad casi ilimitada, **separación entre almacenamiento y procesamiento** (pago por uso), motores analíticos columnares administrados e integración directa con herramientas de Big Data.

---

## 8. Glosario técnico

- **Bodega de datos (*Data Warehouse*):** repositorio centralizado orientado al análisis y la toma de decisiones, integrado, histórico y no volátil.
- **Data mart:** subconjunto de la bodega de datos enfocado en un proceso o área de negocio específica.
- **Dimensión:** tabla que describe el contexto de un hecho (quién, qué, dónde, cuándo).
- **Dimensión conformada:** dimensión compartida y consistente entre varios data marts o procesos de negocio.
- **ETL:** *Extract, Transform, Load*; proceso de extracción, transformación y carga hacia la bodega.
- **Granularidad:** nivel de detalle representado por cada fila de una tabla de hechos.
- **Modelo dimensional:** técnica de diseño basada en tablas de hechos y dimensiones, optimizada para análisis.
- **ODS (*Operational Data Store*):** almacén de datos operacionales integrados, con poco historial.
- **OLAP:** *Online Analytical Processing*; procesamiento orientado al análisis histórico y agregado.
- **OLTP:** *Online Transaction Processing*; procesamiento orientado a transacciones operativas diarias.
- **SCD (*Slowly Changing Dimension*):** estrategia para manejar cambios en atributos de una dimensión a lo largo del tiempo.
- **Staging area:** área de preparación donde llegan los datos crudos antes de ser transformados.
- **Tabla de hechos:** tabla central del modelo dimensional que almacena las medidas numéricas de un proceso de negocio.

---

## Puntos clave y trampas frecuentes

- **Una bodega de datos no es "una base de datos más grande":** responde a un propósito distinto al OLTP (integrar, conservar historial y analizar sin degradar la operación).
- **Inmon y Kimball no son mutuamente excluyentes:** en la práctica se combinan en arquitecturas híbridas (núcleo integrado + data marts dimensionales). La elección depende del contexto, tamaño, urgencia y regulación.
- **No confundir ODS con bodega de datos:** el ODS conserva poco historial y sirve para una foto reciente e integrada de la operación; la bodega conserva años de historia.
- **Error crítico en granularidad:** guardar hechos pre-resumidos impide desagregarlos después. Siempre declarar la granularidad al nivel más bajo razonable para el negocio.
- **Riesgo de Kimball sin gobierno:** construir data marts sin gestionar rigurosamente las **dimensiones conformadas** provoca descoordinación entre áreas.
- **Subestimar la etapa de Transformación (ETL):** en proyectos reales, la limpieza e integración de datos consume la mayor parte del tiempo, mucho más que el diseño del modelo dimensional en sí.
- **Tratar la bodega como un proyecto puramente técnico:** omitir el acuerdo formal de definiciones de negocio (comité de definiciones) garantiza discrepancias en los reportes aun con la bodega construida.
