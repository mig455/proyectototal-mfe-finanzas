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
reales del usuario. Trabajan en PEN: los gastos anteriores en otras monedas se
excluyen y se indican explícitamente; no hay conversión. Para calcular los
reportes se cargan todas las páginas, por lo que un historial grande necesitará
agregados del servidor. Importancia histórica ausente se muestra sin clasificar.
Los niveles de importancia van de 1 (menor) a 5 (mayor).
En `/finanzas/gastos` se registran gastos en PEN con fecha, categoría,
descripción e importancia opcionales, y se consultan los gastos existentes.

La importación admite archivos `.xlsx` y PDF con texto seleccionable de hasta
10 MB. Los archivos se leen localmente en el navegador; solo se envían los
movimientos seleccionados. Se elige una hoja de Excel o una página del PDF por
vez, se asignan las columnas pulsando sus celdas, y se eligen el formato de
fecha y el separador decimal. En PDF, la
interpretación por posición es aproximada y debe verificarse; los PDF escaneados,
archivos `.xls`, tablas complejas y monedas distintas de PEN no se importan
automáticamente. En la vista previa se seleccionan filas, se corrigen valores y
se asignan categoría e importancia; las filas no deseadas pueden quitarse de
la vista previa. Los negativos se convierten en positivos;
hay que excluir ingresos manualmente. Se señalan posibles duplicados con la misma
fecha, monto y descripción, pero se permite importarlos. Un bloque admite hasta
500 gastos y se guarda en una transacción: si falla uno, no se guarda ninguno.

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

Las migraciones V11–V13 y los modelos Hibernate se verifican con
`FinancePersistenceIntegrationTest` usando las variables `GYM_PERSISTENCE_TEST`,
`GYM_TEST_DATABASE_URL`, `GYM_TEST_DATABASE_USER` y `GYM_TEST_DATABASE_PASSWORD`;
la prueba crea un esquema transaccional y lo revierte.
