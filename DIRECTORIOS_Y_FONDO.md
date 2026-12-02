# Importación, exportación y fondo de bloqueo

En **Alumnos y Maestros**, cada directorio ofrece Exportar CSV, Exportar Excel, Importar CSV / Excel y una plantilla Excel vacía con los encabezados correctos.

## Archivos

- Formatos: CSV UTF-8 (coma o punto y coma) y Excel `.xlsx`. Guardar los `.xls` antiguos como `.xlsx` antes de importarlos.
- Máximo 5 MB y 10,000 registros. Se usa la primera hoja de Excel.
- Alumnos: `numero_control`, `nombre`, `carrera`, `semestre`, `activo`.
- Profesores: `clave_empleado`, `nombre`, `correo`, `telefono`, `activo`.
- Identificador y nombre son obligatorios. `activo` admite 0 o 1 y por defecto es 1; semestre por defecto es 1 y admite 1 a 20.
- Guardar números de control y teléfonos como texto en Excel para conservar ceros iniciales. La exportación XLSX ya los escribe como texto.
- No se admiten fórmulas. Usar valores pegados en su lugar.

El panel valida el archivo completo y muestra una vista previa antes de pedir confirmación. Si hay filas inválidas, no guarda ninguna y muestra hasta 100 errores con su número de fila. Identificadores repetidos dentro del archivo se rechazan. Identificadores que ya están en la base se omiten; no sobrescriben los registros existentes. El guardado se realiza dentro de una transacción: ante un error no quedan importaciones parciales.

Los CSV escapan comillas y neutralizan prefijos de fórmula para abrirlos con hojas de cálculo. Para intercambio sin conversiones automáticas de identificadores, preferir XLSX.

## Fondo

La imagen institucional suministrada es el fondo predeterminado del cliente y la vista previa del panel. No se alteró su contenido. El cliente la presenta completa mediante `background-size: contain`; la tarjeta de acceso se superpone.

En **Alumnos y Maestros → Fondo de la pantalla de bloqueo**, seleccionar PNG o JPEG de hasta 5 MB, revisar la vista previa y pulsar **Guardar fondo**.

La imagen se almacena en `app_settings` y se emite un evento Socket.IO. Los clientes descargan el fondo desde su servidor configurado y conservan una copia en el directorio de datos de Electron para usarla sin conexión. Al reconectar vuelven a consultar la imagen vigente. Los clientes de otras PCs necesitan esta versión actualizada del código; una versión anterior no escucha el evento.

## Verificación

`npm test` incluye pruebas de importación CSV y XLSX, exportación reimportable, duplicados, fórmulas, filas inválidas, rollback, límites de imagen y emisión del evento del fondo. `npm run test:integration` conserva las tres suites históricas.

La autorización administrativa general sigue pendiente de la fase 3; estos controles tienen el mismo nivel de acceso que el resto del panel actual. La implementación se verificó con SQLite, sin modificar MySQL del usuario.

## Edición y filtros

Cada alumno, maestro y materia tiene un botón Editar. Los equipos ofrecen Editar equipo para cambiar el nombre/número visible y el laboratorio. La MAC y el número de control del alumno se conservan como identificadores fijos; las claves de maestros y materias sí se pueden cambiar, sin duplicarlas.

Las clases tienen Editar en la matriz. Se pueden modificar laboratorio, día, inicio/fin, docente, materia y grupo. Se valida el horario 08:00–22:00, de lunes a sábado, así como las referencias y los cruces de laboratorio y profesor, excluyendo la propia clase. Las clases parciales también aparecen en las franjas que ocupan.

Las tarjetas Total, En uso, Bloqueadas y Desconectadas filtran la cuadrícula y resaltan el estado seleccionado. Se combinan con laboratorio y texto de búsqueda; Total elimina únicamente el filtro de estado. Los contadores mantienen las cifras globales.

Verificado en el panel: 13 bloqueadas, 3 bloqueadas del laboratorio 2 y 1 al buscar LAB2-PC01, además de los formularios de las cinco entidades y guardado sin cambios de equipo/horario. Las modificaciones de prueba de datos se realizan sobre una base desechable.
