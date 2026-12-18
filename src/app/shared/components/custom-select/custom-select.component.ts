import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  HostListener,
  OnDestroy,
  computed,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { NgStyle } from '@angular/common';
import { IconComponent } from '../icon/icon.component';

export interface CustomSelectOption {
  label: string;
  value: string | number | null;
  disabled?: boolean;
}

@Component({
  selector: 'app-custom-select',
  standalone: true,
  imports: [NgStyle, IconComponent],
  templateUrl: './custom-select.component.html',
  styleUrl: './custom-select.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CustomSelectComponent implements OnDestroy {
  private static activeInstance: CustomSelectComponent | null = null;
  private readonly hostEl = inject(ElementRef<HTMLElement>);

  readonly options = input<CustomSelectOption[]>([]);
  readonly value = input<string | number | null>('');
  readonly placeholder = input<string>('Select...');
  readonly disabled = input<boolean>(false);
  readonly ariaLabel = input<string>('');

  readonly valueChange = output<any>();

  readonly triggerBtn = viewChild<ElementRef<HTMLButtonElement>>('triggerBtn');
  readonly menuEl = viewChild<ElementRef<HTMLDivElement>>('menuEl');

  readonly open = signal(false);
  readonly menuStyle = signal<Record<string, string>>({});

  readonly selectedLabel = computed(() => {
    const cur = this.value();
    const match = this.options().find((o) => String(o.value ?? '') === String(cur ?? ''));
    return match ? match.label : this.placeholder();
  });

  readonly isPlaceholder = computed(() => {
    const cur = this.value();
    return cur === '' || cur === null || cur === undefined;
  });

  toggle(event: Event): void {
    if (this.disabled()) return;
    if (this.open()) {
      this.close();
      return;
    }
    if (CustomSelectComponent.activeInstance && CustomSelectComponent.activeInstance !== this) {
      CustomSelectComponent.activeInstance.close();
    }
    this.positionMenu();
    this.open.set(true);
    CustomSelectComponent.activeInstance = this;
  }

  select(opt: CustomSelectOption): void {
    if (opt.disabled) return;
    this.valueChange.emit(opt.value);
    this.close();
  }

  isSelected(opt: CustomSelectOption): boolean {
    return String(opt.value ?? '') === String(this.value() ?? '');
  }

  ngOnDestroy(): void {
    if (CustomSelectComponent.activeInstance === this) {
      CustomSelectComponent.activeInstance = null;
    }
  }

  private close(): void {
    if (this.open()) {
      this.open.set(false);
    }
    if (CustomSelectComponent.activeInstance === this) {
      CustomSelectComponent.activeInstance = null;
    }
  }

  @HostListener('document:click', ['$event'])
  onDocumentClick(event: Event): void {
    if (!this.open()) return;
    if (event.target instanceof Node && this.hostEl.nativeElement.contains(event.target)) {
      return;
    }
    this.close();
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    this.close();
  }

  @HostListener('window:resize')
  onWindowResize(): void {
    if (this.open()) {
      this.positionMenu();
    }
  }

  @HostListener('window:scroll', ['$event'])
  onWindowScroll(event: Event): void {
    if (!this.open()) return;
    const menu = this.menuEl()?.nativeElement;
    if (menu && event.target instanceof Node && menu.contains(event.target)) {
      return;
    }
    this.close();
  }

  private positionMenu(): void {
    const btn = this.triggerBtn()?.nativeElement;
    if (!btn) return;
    const rect = btn.getBoundingClientRect();
    const maxMenuH = 220;
    const spaceBelow = window.innerHeight - rect.bottom - 8;
    const spaceAbove = rect.top - 8;
    const openUp = spaceBelow < Math.min(maxMenuH, 160) && spaceAbove > spaceBelow;
    const width = Math.min(rect.width, window.innerWidth - 24);
    const left = Math.max(12, Math.min(rect.left, window.innerWidth - width - 12));

    const style: Record<string, string> = {
      left: `${left}px`,
      width: `${width}px`,
      maxHeight: `${Math.min(maxMenuH, openUp ? Math.max(120, spaceAbove) : Math.max(120, spaceBelow))}px`,
    };

    if (openUp) {
      style['bottom'] = `${window.innerHeight - rect.top + 4}px`;
      style['top'] = 'auto';
    } else {
      style['top'] = `${rect.bottom + 4}px`;
      style['bottom'] = 'auto';
    }

    this.menuStyle.set(style);
  }
}
