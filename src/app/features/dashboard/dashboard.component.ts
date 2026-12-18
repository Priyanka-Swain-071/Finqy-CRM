import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../core/services/auth.service';
import { ApiService } from '../../core/services/api.service';
import { DashboardCharts, DashboardSummary } from '../../core/models/types';
import { IconComponent } from '../../shared/components/icon/icon.component';
import { StatusBadgeComponent } from '../../shared/components/status-badge/status-badge.component';

interface PieSlice {
  label: string;
  count: number;
  pct: number;
  color: string;
  dashArray: string;
  dashOffset: number;
}

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [CommonModule, RouterLink, IconComponent, StatusBadgeComponent],
  templateUrl: './dashboard.component.html',
  styleUrl: './dashboard.component.scss',
})
export class DashboardComponent implements OnInit {
  readonly auth = inject(AuthService);
  private readonly api = inject(ApiService);
  readonly loading = signal(true);
  readonly stats = signal<DashboardSummary | null>(null);
  readonly charts = signal<DashboardCharts | null>(null);
  readonly pieMode = signal<'team' | 'status'>('team');
  readonly graph2Mode = signal<'department' | 'leads30d'>('department');
  readonly skeletonBarHeights = [24, 48, 36, 62, 30, 74, 52, 42, 86, 58, 68, 92];

  readonly isOrgScope = computed(() => {
    const u = this.auth.currentUser();
    return Boolean(u && (u.isAdmin || u.isHr || u.roleName.trim().toUpperCase() === 'BH'));
  });

  readonly hasTeamScope = computed(() => !this.isOrgScope() && this.auth.canViewTeam());

  readonly isLeafRole = computed(() => !this.isOrgScope() && !this.auth.canViewTeam());

  readonly maxLeadsByStatus = computed(() => {
    const statuses = this.charts()?.leadsByOpsStatus || [];
    return Math.max(1, ...statuses.map((s) => s.count));
  });

  readonly maxUsers30d = computed(() => {
    const days = this.charts()?.last30Days || [];
    return Math.max(1, ...days.map((d) => d.newUsers));
  });

  readonly maxLeads30d = computed(() => {
    const days = this.charts()?.last30Days || [];
    return Math.max(1, ...days.map((d) => d.newLeads));
  });

  readonly maxTeamTotal = computed(() => {
    const teams = this.charts()?.usersByTeam || [];
    return Math.max(1, ...teams.map((t) => t.total));
  });

  readonly pieSlices = computed<PieSlice[]>(() => {
    const ch = this.charts();
    const s = this.stats();
    if (!s) return [];

    let raw: Array<{ label: string; count: number; color: string }> = [];
    if (this.pieMode() === 'team' && ch) {
      const palette: Record<string, string> = {
        Sales: '#2563eb',
        Operation: '#0ea5e9',
        System: '#10b981',
      };
      raw = ch.usersByTeam.map((t) => ({
        label: t.team,
        count: t.total,
        color: palette[t.team] || '#64748b',
      }));
    } else {
      raw = [
        { label: 'Active Users', count: s.activeUsers, color: '#10b981' },
        { label: 'Inactive Users', count: s.inactiveUsers, color: '#ef4444' },
      ];
    }

    const total = raw.reduce((sum, item) => sum + item.count, 0);
    if (total === 0) return [];

    const circumference = 2 * Math.PI * 52;
    let cumulative = 0;

    return raw
      .filter((item) => item.count > 0)
      .map((item) => {
        const fraction = item.count / total;
        const length = fraction * circumference;
        const slice: PieSlice = {
          label: item.label,
          count: item.count,
          pct: Math.round(fraction * 100),
          color: item.color,
          dashArray: `${length.toFixed(2)} ${circumference.toFixed(2)}`,
          dashOffset: -cumulative,
        };
        cumulative += length;
        return slice;
      });
  });

  readonly pieTotal = computed(() =>
    this.pieSlices().reduce((sum, sl) => sum + sl.count, 0)
  );

  async ngOnInit(): Promise<void> {
    this.loading.set(true);
    try {
      const res = await this.api.getDashboardSummary();
      this.stats.set(res.stats);
      if (res.charts) {
        this.charts.set(res.charts);
      }
    } catch {
    } finally {
      this.loading.set(false);
    }
  }

  barHeightPct(val: number, max: number): number {
    if (val <= 0) return 0;
    return Math.max(8, Math.round((val / max) * 100));
  }
}
