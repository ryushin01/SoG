import { ChangeDetectionStrategy, Component, computed, inject, resource } from '@angular/core';
import { RouterLink } from '@angular/router';
import { type CountTaskSummary, ZONE_LABEL } from '@sog/domain';
import { WmsHost } from '@/shared/api';
import { AgoPipe, DayPipe } from '@/shared/lib';
import { offlineNote, PullToRefresh, StateMessage } from '@/shared/ui';
import { Progress, TaskRepository, TaskStatusPill } from '@/entities/count-task';
import { OperatorSession } from '@/entities/operator';
import { Outbox } from '@/entities/outbox';

@Component({
  selector: 'cnt-tasks-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, AgoPipe, DayPipe, StateMessage, PullToRefresh, Progress, TaskStatusPill],
  templateUrl: './tasks-page.html',
  styleUrl: './tasks-page.css',
})
export class TasksPage {
  protected readonly session = inject(OperatorSession);
  private readonly repo = inject(TaskRepository);
  private readonly outbox = inject(Outbox);
  protected readonly zoneLabel = ZONE_LABEL;

  protected readonly tasks = resource({
    params: () => this.session.operatorId() ?? undefined,
    // 기기 사본을 먼저 보여 주고 새로 받습니다.
    stream: ({ params }) => this.repo.watchList(params),
  });
  protected readonly active = computed(() =>
    ((this.tasks.hasValue() ? this.tasks.value() : undefined)?.data ?? []).filter(
      (task) => task.status === 'open' || task.status === 'in_progress',
    ),
  );
  protected readonly done = computed(() =>
    ((this.tasks.hasValue() ? this.tasks.value() : undefined)?.data ?? []).filter(
      (task) => task.status === 'submitted' || task.status === 'approved',
    ),
  );

  constructor() {
    inject(WmsHost).onChange(['*', 'counts'], () => this.tasks.reload());
  }

  /** 당겨서 새로 고침·"다시 불러오기": 목록을 새로 받아 올 때까지 기다립니다. */
  protected readonly refresh = async (): Promise<string | undefined> => {
    const id = this.session.operatorId();
    if (!id) return undefined;
    // 보낼함에 남은 실사를 먼저 보내 새로 받은 내용에 반영되게 합니다. 오프라인이면 보내지 않고 기기에 그대로 둡니다.
    await this.outbox.flush();
    const result = await this.repo.list(id);
    this.tasks.set(result);
    return offlineNote(result);
  };

  protected overdue(task: CountTaskSummary): boolean {
    return new Date(task.dueAt).getTime() < Date.now();
  }
}
