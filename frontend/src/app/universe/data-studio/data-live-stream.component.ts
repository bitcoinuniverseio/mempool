import { ChangeDetectionStrategy, Component, OnInit, OnDestroy, Inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { BehaviorSubject, Subscription } from 'rxjs';
import { SeoService } from '@app/services/seo.service';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';
import { DataStudioApiService } from './data-studio-api.service';
@Component({
  selector: 'app-data-live-stream',
  templateUrl: './data-live-stream.component.html',
  styleUrls: ['../product-page.scss', './data-studio.component.scss'],
  standalone: true,
  imports: [RelativeUrlPipe, CommonModule, RouterModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DataLiveStreamComponent implements OnInit, OnDestroy {
  readonly words = { waiting: $localize`:@@mempool.data.waiting:Waiting for the next snapshot`, paused: $localize`:@@mempool.data.paused:Paused` };
  private state = new BehaviorSubject<any>({ kind: 'loading', events: [], connection: 'disconnected' });
  readonly vm$ = this.state.asObservable();
  private read?: Subscription;
  private stream?: Subscription;
  constructor(
    @Inject(DataStudioApiService) private api: DataStudioApiService,
    @Inject(SeoService) private seo: SeoService
  ) {
    seo.setTitle('Live data');
  }
  ngOnInit() {
    this.load();
  }
  load() {
    this.read?.unsubscribe();
    this.read = this.api.watchCatalog$().subscribe((catalog) => {
      this.disconnect();
      this.state.next({ ...catalog, events: [], connection: 'disconnected' });
      // Live means live: connect as soon as the source is known.
      if (catalog?.kind === 'ready' && typeof window !== 'undefined' && typeof EventSource !== 'undefined') this.connect();
    });
  }
  connect() {
    this.disconnect();
    this.state.next({ ...this.state.value, connection: 'connecting', streamError: null });
    this.stream = this.api.stream$().subscribe({
      next: (row) => {
        const current = this.state.value;
        if (row.kind === 'event') {
          const events = [...current.events.filter((e) => e.id !== row.event.id), row.event].slice(-20);
          this.state.next({ ...current, events, connection: 'connected' });
        } else this.state.next({ ...current, connection: row.kind, streamError: row.message ? $localize`:@@mempool.data.reconnecting:Reconnecting…` : null });
      },
      error: (e) =>
        this.state.next({
          ...this.state.value,
          connection: 'disconnected',
          streamError: $localize`:@@mempool.data.live-off:Live data is not available right now.`,
        }),
    });
  }
  disconnect() {
    this.stream?.unsubscribe();
    this.stream = undefined;
    this.state.next({ ...this.state.value, connection: 'disconnected' });
  }
  connectionLabel(connection: string): string {
    return ({ connected: $localize`:@@mempool.data.live:Live`, connecting: $localize`:@@mempool.data.connecting:Connecting`, disconnected: this.words.paused } as Record<string, string>)[connection] ?? connection;
  }
  eventLabel(kind: string): string {
    const k = String(kind ?? '').replace(/_/g, ' ');
    return k === 'snapshot' ? $localize`:@@mempool.data.snapshot:New snapshot` : k.charAt(0).toUpperCase() + k.slice(1);
  }
  short(id: string): string {
    const s = String(id ?? '');
    return s.length > 20 ? s.slice(0, 8) + '…' + s.slice(-6) : s;
  }
  ngOnDestroy() {
    this.disconnect();
    this.read?.unsubscribe();
  }
}
