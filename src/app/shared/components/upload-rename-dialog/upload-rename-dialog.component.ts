import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  input,
  output,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '@ngx-translate/core';

import { Button } from 'primeng/button';
import { Dialog } from 'primeng/dialog';
import { InputText } from 'primeng/inputtext';

/** Un archivo elegido, con el nombre que el usuario quiere darle. */
export interface PendingUpload {
  file: File;
  /** Nombre editable, sin extensión. */
  name: string;
}

/** Extensión con punto, tal como venía el archivo (`'foto.png'` → `'.png'`). */
export function fileExtension(fileName: string): string {
  const dot = fileName.lastIndexOf('.');
  return dot > 0 ? fileName.slice(dot) : '';
}

/** Nombre sin extensión, tal como viene del disco. */
export function fileBaseName(fileName: string): string {
  const dot = fileName.lastIndexOf('.');
  return dot > 0 ? fileName.slice(0, dot) : fileName;
}

/**
 * Diálogo de nombrado previo a la subida.
 *
 * Por qué existe: los recursos se guardaban con el nombre que traía el archivo
 * (`hf_20261126_051731_8fe75d0b-1a48-4b43-a6d8-db1c7d9e7fef.png`), que no dice
 * nada y después no se puede encontrar. Aquí el usuario nombra antes de guardar.
 */
@Component({
  selector: 'app-upload-rename-dialog',
  imports: [FormsModule, TranslatePipe, Button, Dialog, InputText],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <p-dialog
      [visible]="visible()"
      (visibleChange)="onVisibleChange($event)"
      [modal]="true"
      [resizable]="true"
      [maximizable]="true"
      [draggable]="true"
      [style]="{ width: 'min(560px, 94vw)' }"
      [header]="'LIBRARY.UPLOAD_RENAME.TITLE' | translate"
      appendTo="body"
      (onHide)="cancelled.emit()"
    >
      <p class="mb-4 text-sm text-ink-muted-on-dark">
        {{ 'LIBRARY.UPLOAD_RENAME.DESC' | translate }}
      </p>

      <ul class="flex flex-col gap-3">
        @for (item of items(); track $index; let i = $index) {
          <li class="flex items-start gap-3">
            @if (isImage(item.file)) {
              <img
                [src]="preview(item.file)"
                [alt]="item.file.name"
                class="size-14 flex-none rounded-lg object-cover"
                loading="lazy"
              />
            } @else {
              <span
                class="flex size-14 flex-none items-center justify-center rounded-lg bg-surface-2 text-ink-muted-on-dark"
                aria-hidden="true"
              >
                <i class="md" [class]="iconFor(item.file)"></i>
              </span>
            }

            <div class="min-w-0 flex-1">
              <input
                pInputText
                class="w-full"
                [id]="'upload-name-' + i"
                [ngModel]="item.name"
                (ngModelChange)="setName(i, $event)"
                [placeholder]="'LIBRARY.UPLOAD_RENAME.NAME_LABEL' | translate"
                [attr.aria-label]="'LIBRARY.UPLOAD_RENAME.NAME_LABEL' | translate"
                (keydown.enter)="confirm()"
              />
              <p class="mt-1 truncate text-xs text-ink-muted-on-dark" [title]="item.file.name">
                {{ 'LIBRARY.UPLOAD_RENAME.ORIGINAL' | translate }}: {{ item.file.name }}
              </p>
            </div>
          </li>
        }
      </ul>

      <ng-template pTemplate="footer">
        <p-button
          [label]="'LIBRARY.UPLOAD_RENAME.CANCEL' | translate"
          severity="secondary"
          text
          (onClick)="cancelled.emit()"
        />
        <p-button
          [label]="'LIBRARY.UPLOAD_RENAME.CONFIRM' | translate: { count: items().length }"
          icon="md md-upload"
          [disabled]="!allNamed()"
          (onClick)="confirm()"
        />
      </ng-template>
    </p-dialog>
  `,
})
export class UploadRenameDialogComponent {
  readonly visible = input(false);
  readonly files = input<PendingUpload[]>([]);

  readonly confirmed = output<PendingUpload[]>();
  readonly cancelled = output<void>();

  /** Copia editable: el input del padre no se muta. */
  protected readonly items = signal<PendingUpload[]>([]);

  private readonly seenKey = signal('');

  protected readonly allNamed = computed(() =>
    this.items().every((i) => i.name.trim().length > 0),
  );

  constructor() {
    // Re-siembra la copia editable cada vez que el padre entrega archivos
    // distintos (identificados por nombre + tamaño), sin pisar lo que el
    // usuario ya escribió mientras el diálogo sigue abierto.
    effect(() => {
      const incoming = this.files();
      const key = incoming.map((f) => f.file.name + f.file.size).join('|');
      if (key === this.seenKey()) {
        return;
      }
      this.seenKey.set(key);
      this.items.set(incoming.map((f) => ({ ...f })));
    });
  }

  protected setName(index: number, value: string): void {
    this.items.update((list) =>
      list.map((item, i) => (i === index ? { ...item, name: value } : item)),
    );
  }

  protected confirm(): void {
    if (!this.allNamed()) {
      return;
    }
    this.confirmed.emit(
      this.items().map((item) => ({
        file: item.file,
        name: item.name.trim(),
      })),
    );
  }

  protected onVisibleChange(next: boolean): void {
    if (!next) {
      this.cancelled.emit();
    }
  }

  protected isImage(file: File): boolean {
    return file.type.startsWith('image/');
  }

  protected iconFor(file: File): string {
    if (file.type.startsWith('video/')) {
      return 'md-movie';
    }
    if (file.type.startsWith('audio/')) {
      return 'md-music_note';
    }
    return 'md-description';
  }

  /** Object URL para la miniatura. Se genera on-demand y vive lo que el diálogo. */
  private readonly urls = new Map<File, string>();

  protected preview(file: File): string {
    const cached = this.urls.get(file);
    if (cached) {
      return cached;
    }
    const url = URL.createObjectURL(file);
    this.urls.set(file, url);
    return url;
  }
}
