# Finanzas

Microfrontend Angular 22 con Native Federation, integrado por el shell en
`/finanzas`. Ejecutar `npm ci` y `npm start` desde esta carpeta para servirlo
en el puerto 4203; el shell y el backend se ejecutan por separado. El cliente
HTTP, autenticación e interceptores los proporciona el shell. El proyecto
aislado no incluye login.

## GitHub Actions y despliegue

Al igual que los otros microfrontends, CI y despliegue se ejecutan manualmente
con `workflow_dispatch`. El despliegue usa Azure Static Web Apps y requiere los
secretos `SWA_TOKEN_MFE_FINANZAS` y `DISCORD_WEBHOOK` en el repositorio.
En el repositorio del shell, configura `MFE_FINANZAS_URL` con la URL base
publicada del microfrontend, sin `/remoteEntry.json`.

El resumen, reportes mensuales y reportes por fechas usan ingresos y gastos
reales del usuario. Los ingresos están en PEN; los gastos en USD se convierten
a PEN para el balance, los totales y el tope de ahorro. Los gastos en otras
monedas se excluyen y se indican explícitamente. Para calcular los
reportes se cargan todas las páginas, por lo que un historial grande necesitará
agregados del servidor. Importancia histórica ausente se muestra sin clasificar.
Los niveles de importancia van de 1 (menor) a 5 (mayor). Los gastos nuevos e
importados usan el nivel 1 por defecto; los gastos históricos sin clasificar se conservan.
En `/finanzas/gastos` se trabaja con el mes seleccionado: se pueden registrar
hasta 500 gastos juntos, editarlos en la tabla o eliminarlos, ver totales separados de PEN
y USD y recorrer el listado paginado. Los gastos vinculados a cashback no se
pueden modificar ni eliminar. El mes actual se abre por defecto; los meses
anteriores se cierran automáticamente en hora de Lima, aunque pueden reabrirse
manualmente para revisarlos y volverlos a cerrar. Un mes cerrado no admite
creación, edición ni eliminación de gastos. El historial sigue en reportes.
Los selectores de categorías permiten buscar con autocompletado. Las categorías de gastos se ordenan por el número de gastos
vigentes asociados en todo el historial, con orden alfabético en caso de empate.
Eliminar una categoría asociada a un mes cerrado exige reabrir ese mes.
En `/finanzas/categorias` se crean y editan las categorías de ingresos y gastos
en un diálogo compartido.

El tipo de cambio es un valor mensual en soles por dólar. En Gastos se puede
guardar o modificar mientras el mes esté abierto; al cerrar manualmente se
guarda el valor indicado. Al reabrir se conserva y solo cambia si se edita.
Los meses sin tasa guardada (incluidos los que se cerraron automáticamente sin
una tasa) usan la tasa actual como estimación y se identifican en los reportes.
La tasa estimada proviene de ExchangeRate-API, se consulta sin enviar movimientos
ni credenciales y se cachea una hora en memoria. Si no está disponible y no hay
tasa guardada, no se muestran importes combinados incompletos; puede introducirse
una tasa manual. Los importes convertidos se redondean a centavos por gasto.
El backend requiere la migración V16 además de V15.

La importación admite archivos `.xlsx` y PDF con texto seleccionable de hasta
10 MB. Los archivos se leen localmente en el navegador; solo se envían los
movimientos seleccionados. Se elige una hoja de Excel o una página del PDF por
vez, se asignan las columnas pulsando sus celdas, y se eligen el formato de
fecha y el separador decimal. En PDF, la
interpretación por posición es aproximada y debe verificarse; los PDF escaneados,
archivos `.xls` y tablas complejas no se importan automáticamente. En la vista
previa se pueden seleccionar todas las filas desde la cabecera, corregir valores y
se asignan categoría e importancia; las filas no deseadas pueden quitarse de
la vista previa. Cada fila usa PEN por defecto y permite elegir USD. No se
detecta la moneda automáticamente; los gastos en USD se guardan en su moneda
original y se convierten únicamente para los reportes. Los negativos se convierten en positivos;
hay que excluir ingresos manualmente. Se señalan posibles duplicados con la misma
fecha, moneda, monto y descripción, pero se permite importarlos. Un bloque admite hasta
500 gastos y se guarda en una transacción: si falla uno, no se guarda ninguno.
La opción de importar se muestra solo cuando el mes de trabajo está abierto.
Todas las filas seleccionadas deben pertenecer al mes de trabajo abierto.
Las fechas con hora se importan usando la fecha escrita, sin conversión de zona
horaria. Las categorías iniciales se incorporan mediante la migración V14 y el
estado de cierre mediante la migración V15 del backend. Ambos componentes
deben actualizarse juntos.

La primera meta se establece para el mes actual en hora de Lima. Cambios
posteriores se programan para el mes siguiente; los porcentajes anteriores se
conservan. Tope = ingresos recibidos × (1 − porcentaje de ahorro / 100);
al 80 % se marca próximo y por encima del tope se marca en rojo. Los ingresos y
gastos del mes pueden cambiar si se corrigen registros, sin alterar el porcentaje.

Cashback pendiente no es ingreso. Al recibir dinero se crea un ingreso; al
gastarlo se crea un gasto neto (compra menos cashback). Los movimientos vinculados
no se pueden editar ni eliminar para conservar el saldo y la trazabilidad; aún
no hay una operación de reversión. No se han implementado notificaciones móviles.

Prueba de cálculos:

```powershell
.\node_modules\.bin\esbuild.cmd tests\finance-data.test.ts --bundle --platform=node --format=esm --outfile=.finance-test.mjs
node --test .finance-test.mjs
Remove-Item .finance-test.mjs
```

Las migraciones V11–V14 y los modelos Hibernate se verifican con
`FinancePersistenceIntegrationTest` usando las variables `GYM_PERSISTENCE_TEST`,
`GYM_TEST_DATABASE_URL`, `GYM_TEST_DATABASE_USER` y `GYM_TEST_DATABASE_PASSWORD`;
la prueba crea un esquema transaccional y lo revierte.
