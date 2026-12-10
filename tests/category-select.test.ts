import '@angular/compiler';
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { CategorySelectComponent } from '../src/app/category-select.component';

class Picker extends CategorySelectComponent {
  search(value: string) { this.query = value; }
  get results() { return this.visible; }
  get shown() { return this.text; }
  reset() { this.resetText(); }
}

test('filters ranked categories in usage order', () => {
  const picker = new Picker();
  picker.categories = [{ id: 'taxi', name: 'Taxis', color: null }, { id: 'market', name: 'Mercado', color: null }];
  picker.value = 'taxi';
  picker.search('mer');
  assert.deepEqual(picker.results.map(item => item.id), ['market']);
  picker.value = '';
  assert.deepEqual(picker.results.map(item => item.id), ['market']);
  picker.search('');
  assert.deepEqual(picker.results.map(item => item.id), ['taxi', 'market']);
  assert.equal(picker.shown, '');
  picker.value = 'taxi';
  picker.reset();
  assert.equal(picker.shown, 'Taxis');
});
