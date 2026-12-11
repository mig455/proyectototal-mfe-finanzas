import { Component, DestroyRef, ElementRef, ViewChild, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { RouterLink } from '@angular/router';
import { Observable } from 'rxjs';
import { apiErrorMessage } from './api-error';
import { FinanceApi, Space } from './finance-api';
import { SpaceContext } from './space-context';

@Component({
  selector: 'app-finance-spaces',
  imports: [FormsModule, MatIconModule, MatTooltipModule, RouterLink],
  providers: [FinanceApi],
  templateUrl: './spaces.component.html',
  styleUrls: ['./finance.component.css', './spaces.component.css'],
})
export class SpacesComponent {
  private readonly api = inject(FinanceApi);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly context = inject(SpaceContext);
  @ViewChild('spaceDialog') private spaceDialog?: ElementRef<HTMLDialogElement>;

  protected readonly spaces = signal<Space[]>([]);
  protected readonly loaded = signal(false);
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly notice = signal<string | null>(null);
  protected readonly activeSpaces = computed(() => this.spaces().filter(space => space.status === 'ACTIVE'));
  protected readonly invitations = computed(() => this.spaces().filter(space => space.status === 'PENDING'));
  protected readonly current = computed(() => this.activeSpaces().find(space => space.id === this.context.id()) ?? null);

  protected dialogMode: 'create' | 'invite' = 'create';
  protected dialogSpace: Space | null = null;
  protected dialogValue = '';
  protected dialogError = '';

  constructor() { this.load(); }

  protected load(): void {
    this.api.spaces().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: spaces => {
        this.spaces.set(spaces); this.loaded.set(true);
        const active = this.context.id();
        if (active && !spaces.some(space => space.id === active && space.status === 'ACTIVE')) this.context.select(null);
      },
      error: error => { this.loaded.set(true); this.error.set(apiErrorMessage(error, 'No se pudieron cargar los espacios.')); },
    });
  }

  protected use(space: Space | null): void {
    this.context.select(space?.id ?? null);
    this.notice.set(space ? `Ahora trabajas en el espacio "${space.name}".` : 'Ahora trabajas en tu cuenta personal.');
  }

  protected openCreate(): void { this.openDialog('create', null); }
  protected openInvite(space: Space): void { this.openDialog('invite', space); }
  private openDialog(mode: 'create' | 'invite', space: Space | null): void {
    this.dialogMode = mode; this.dialogSpace = space; this.dialogValue = ''; this.dialogError = '';
    this.spaceDialog?.nativeElement.showModal();
  }
  protected closeDialog(): void {
    if (this.busy()) return;
    if (this.spaceDialog?.nativeElement.open) this.spaceDialog.nativeElement.close();
  }

  protected submitDialog(): void {
    const value = this.dialogValue.trim();
    if (!value) { this.dialogError = this.dialogMode === 'create' ? 'Escribe el nombre del espacio.' : 'Escribe el correo del usuario.'; return; }
    const space = this.dialogSpace;
    this.busy.set(true); this.dialogError = '';
    const request: Observable<unknown> = this.dialogMode === 'create' || !space ? this.api.createSpace(value) : this.api.inviteToSpace(space.id, value);
    const message = this.dialogMode === 'create' ? `Espacio "${value}" creado.` : `Invitación enviada a ${value}. Debe aceptarla para unirse.`;
    request.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => { this.busy.set(false); this.closeDialog(); this.notice.set(message); this.error.set(null); this.load(); },
      error: error => { this.busy.set(false); this.dialogError = apiErrorMessage(error, 'No se pudo completar la operación.'); },
    });
  }

  protected accept(space: Space): void { this.run(this.api.acceptSpace(space.id), `Te uniste a "${space.name}".`); }
  protected leave(space: Space): void {
    if (this.context.id() === space.id) this.context.select(null);
    this.run(this.api.leaveSpace(space.id), space.status === 'PENDING' ? 'Invitación rechazada.' : `Saliste de "${space.name}".`);
  }
  protected remove(space: Space, userId: string): void { this.run(this.api.removeSpaceMember(space.id, userId), 'Miembro eliminado.'); }

  private run(request: Observable<unknown>, message: string): void {
    this.busy.set(true); this.error.set(null); this.notice.set(null);
    request.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => { this.busy.set(false); this.notice.set(message); this.load(); },
      error: error => { this.busy.set(false); this.error.set(apiErrorMessage(error, 'No se pudo completar la operación.')); },
    });
  }
}
