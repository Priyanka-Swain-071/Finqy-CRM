import { Component, inject } from '@angular/core';
import { Location } from '@angular/common';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../../core/services/auth.service';
import { IconComponent } from '../../shared/components/icon/icon.component';

@Component({
  selector: 'app-not-found',
  standalone: true,
  imports: [RouterLink, IconComponent],
  templateUrl: './not-found.component.html',
  styleUrl: './not-found.component.scss',
})
export class NotFoundComponent {
  readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly location = inject(Location);

  get attemptedPath(): string {
    return this.router.url || '/';
  }

  goBack(): void {
    this.location.back();
  }
}
