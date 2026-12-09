import { withNativeFederation, fromPackageJson } from '@angular-architects/native-federation/config';

export default withNativeFederation({
  name: 'mfe-finanzas',
  exposes: { './Routes': './src/app/app.routes.ts' },
  shared: fromPackageJson({ singleton: true, strictVersion: true, requiredVersion: 'auto', build: 'package' })
    .patch(['@angular/*'], { includeSecondaries: { keepAll: true } }).get(),
  skip: ['exceljs', 'pdfjs-dist', 'rxjs/ajax', 'rxjs/fetch', 'rxjs/testing', 'rxjs/webSocket',
    /^@angular\/(cdk|material)\/schematics/, '@angular/cdk/testing', /^@angular\/(cdk|material)\/.*testing/],
  features: { denseChunking: true, denseExternals: true, strictImports: false },
});
