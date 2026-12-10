import { Component, EventEmitter, Input, Output } from '@angular/core';
import { MatAutocompleteModule, MatAutocompleteSelectedEvent } from '@angular/material/autocomplete';
import { Category } from './finance-data';

@Component({
  selector: 'app-category-select',
  imports: [MatAutocompleteModule],
  template: `
    <div class="category-picker">
      <input type="text" [value]="text" [disabled]="disabled" [attr.aria-label]="label"
        placeholder="Buscar categoría" [matAutocomplete]="auto"
        (focus)="query = ''" (input)="search($event)" (keydown.enter)="$event.preventDefault()">
      <span aria-hidden="true">▾</span>
      <mat-autocomplete #auto="matAutocomplete" [displayWith]="displayCategory" (optionSelected)="select($event)" (closed)="resetText()">
        <mat-option value="">Sin categoría</mat-option>
        @for (category of visible; track category.id) { <mat-option [value]="category.id">{{ category.name }}</mat-option> }
      </mat-autocomplete>
    </div>
  `,
  styles: [`
    :host { display: block; min-width: 0; width: 100%; }
    .category-picker { box-sizing: border-box; display: flex; align-items: center; width: 100%; height: 100%; min-height: 42px; }
    input { box-sizing: border-box; flex: 1; width: 0; height: 100%; min-width: 0; min-height: 42px; padding: 8px 9px; font: inherit; color: #193c2d; background: transparent; border: 0; }
    input:focus-visible { outline: 2px solid #13744f; outline-offset: -2px; background: #fff; }
    span { padding: 0 9px 0 0; color: #52665f; pointer-events: none; }
  `],
})
export class CategorySelectComponent {
  @Input() categories: readonly Category[] = [];
  @Input() value = '';
  @Input() disabled = false;
  @Input() label = 'Categoría';
  @Output() valueChange = new EventEmitter<string>();
  protected query = '';
  private editing = false;
  protected get text(): string {
    if (this.editing) return this.query;
    return this.categories.find(item => item.id === this.value)?.name ?? (this.value ? 'Categoría eliminada' : '');
  }
  protected get visible(): readonly Category[] {
    const query = this.query.trim().toLocaleLowerCase();
    return this.categories.filter(item => item.name.toLocaleLowerCase().includes(query));
  }
  protected readonly displayCategory = (id: string): string =>
    this.categories.find(item => item.id === id)?.name ?? (id ? 'Categoría eliminada' : '');
  protected search(event: Event): void {
    this.editing = true;
    this.query = (event.target as HTMLInputElement).value;
  }
  protected select(event: MatAutocompleteSelectedEvent): void {
    this.valueChange.emit(event.option.value);
    this.editing = false;
    this.query = '';
  }
  protected resetText(): void { this.editing = false; this.query = ''; }
}
