import { Component, input } from '@angular/core';

export type IconName =
  | 'dashboard'
  | 'users'
  | 'map-pin'
  | 'git-branch'
  | 'network'
  | 'target'
  | 'shield-check'
  | 'book-open'
  | 'bell'
  | 'search'
  | 'plus'
  | 'edit'
  | 'power'
  | 'eye'
  | 'eye-off'
  | 'lock'
  | 'log-out'
  | 'menu'
  | 'x'
  | 'check'
  | 'check-circle'
  | 'alert-triangle'
  | 'info'
  | 'chevron-down'
  | 'chevron-right'
  | 'chevron-left'
  | 'building'
  | 'refresh'
  | 'sparkles'
  | 'filter'
  | 'clock'
  | 'sun'
  | 'moon'
  | 'arrow-up';

@Component({
  selector: 'app-icon',
  standalone: true,
  templateUrl: './icon.component.html',
  styleUrl: './icon.component.scss',
})
export class IconComponent {
  readonly name = input.required<IconName>();
  readonly size = input<number>(18);
}

