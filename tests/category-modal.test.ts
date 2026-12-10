import '@angular/compiler';
import { Injector, createEnvironmentInjector, runInInjectionContext } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { Subject, of } from 'rxjs';
import { FinanceApi } from '../src/app/finance-api';
import { Category } from '../src/app/finance-data';
import { FinanceComponent } from '../src/app/finance.component';

class CategoryEditor extends FinanceComponent {
  open(category?: Category) { this.openCategory(category); }
  cancel() { this.cancelCategory(); }
  save() { this.saveCategory(); }
  setName(name: string) { this.categoryName = name; }
  setKind(kind: 'expenses' | 'incomes') { this.categoryKind = kind; }
  get name() { return this.categoryName; }
  get message() { return this.categoryError; }
  get isBusy() { return this.busy(); }
}

test('uses one dialog for creation and editing, retaining inputs on failure and closing only on success', () => {
  const requests: unknown[][] = [];
  let response = new Subject<Category>();
  const api = {
    expenses: () => of([]), incomes: () => of([]), categories: () => of([]), goals: () => of([]), cashbacks: () => of([]),
    saveCategory: (...args: unknown[]) => { requests.push(args); return response; },
  };
  const injector = createEnvironmentInjector([
    { provide: ActivatedRoute, useValue: { snapshot: { data: { page: 'categorias' } } } },
    { provide: FinanceApi, useValue: api },
  ], Injector.NULL);
  const editor = runInInjectionContext(injector, () => new CategoryEditor());
  const dialog = { open: false, showModal() { this.open = true; }, close() { this.open = false; } };
  Object.assign(editor, { categoryDialog: { nativeElement: dialog } });
  editor.setKind('incomes');
  editor.open();
  editor.setName('   ');
  editor.save();
  assert.match(editor.message, /nombre/);
  assert.equal(requests.length, 0);
  editor.setName('  Sueldo  ');
  editor.save();
  assert.deepEqual(requests[0], ['incomes', null, 'Sueldo', null]);
  editor.cancel();
  assert.equal(dialog.open, true);
  response.error(new Error('No disponible'));
  assert.equal(editor.message, 'No disponible');
  assert.equal(editor.name, '  Sueldo  ');
  assert.equal(editor.isBusy, false);
  editor.cancel();
  assert.equal(dialog.open, false);
  const category = { id: 'one', name: 'Sueldo', color: '#123456' };
  editor.open(category);
  assert.equal(editor.name, 'Sueldo');
  editor.setName('Salario');
  response = new Subject<Category>();
  editor.save();
  assert.deepEqual(requests[1], ['incomes', 'one', 'Salario', '#123456']);
  response.next(category);
  assert.equal(dialog.open, false);
  assert.equal(editor.name, '');
  injector.destroy();
});
