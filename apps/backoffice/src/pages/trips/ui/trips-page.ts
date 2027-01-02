import { httpResource } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  linkedSignal,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import type { TripView } from '@sog/domain';
import { tripProgress, tripTitle } from '@sog/domain/shipping';
import { WmsHost } from '@/shared/api';
import { DateTimePipe } from '@/shared/lib';
import { Dialog, PageHeader, StateMessage } from '@/shared/ui';
import { CountProgress } from '@/entities/count';
import { CreateTripForm } from '@/features/trip/create-trip';
import { DeleteTrip } from '@/features/trip/delete-trip';

/** 운송편: 포장을 마친 배송을 차에 배정하고, 현장에서 싣는 만큼 진행을 봅니다. */
@Component({
  selector: 'sog-trips-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    RouterLink,
    DateTimePipe,
    Dialog,
    PageHeader,
    StateMessage,
    CountProgress,
    CreateTripForm,
    DeleteTrip,
  ],
  templateUrl: './trips-page.html',
  styleUrl: './trips-page.css',
})
export class TripsPage {
  protected readonly createOpen = signal(false);
  protected readonly list = httpResource<{ items: TripView[] }>(() => '/api/trips');
  // 다시 받는 동안에도 앞의 목록을 보여 줍니다.
  private readonly items = linkedSignal<TripView[] | undefined, TripView[] | undefined>({
    source: () => (this.list.hasValue() ? this.list.value().items : undefined),
    computation: (value, previous) => value ?? previous?.value,
  });
  protected readonly trips = computed(() =>
    this.items()?.map((trip) => ({ trip, title: tripTitle(trip), ...tripProgress(trip) })),
  );

  constructor() {
    inject(WmsHost).onChange(['*', 'trips'], () => this.list.reload());
  }
}
