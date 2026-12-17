import { Component, inject } from '@angular/core';
import { ModalService } from '../../../core/services/modal.service';
import { IconComponent } from '../icon/icon.component';
import { StatusBadgeComponent } from '../status-badge/status-badge.component';

@Component({
  selector: 'app-confirm-dialog',
  standalone: true,
  imports: [IconComponent, StatusBadgeComponent],
  templateUrl: './confirm-dialog.component.html',
  styleUrl: './confirm-dialog.component.scss',
})
export class ConfirmDialogComponent {
  readonly modalService = inject(ModalService);
}

