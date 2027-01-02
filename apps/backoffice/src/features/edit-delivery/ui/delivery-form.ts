import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  output,
  signal,
} from '@angular/core';
import {
  form,
  FormField,
  max,
  maxLength,
  min,
  required,
  submit,
  validate,
} from '@angular/forms/signals';
import { type Delivery, type DeliveryIssue, type DeliveryStage, entriesOf } from '@sog/domain';
import {
  CITIES,
  cityOf,
  DELIVERY_ISSUE_LABEL,
  DELIVERY_ISSUES,
  DELIVERY_STAGE_LABEL,
  DELIVERY_STAGES,
  OVERSEAS_STAGES,
} from '@sog/domain/deliveries';
import { idempotencyKey, isVersionConflict, SubmitLock, toApiError } from '@/shared/api';
import { FieldErrors, Toaster } from '@/shared/ui';
import { DeliveryApi } from '@/entities/delivery';

const KST = 9 * 3_600_000;
/** 시각 입력칸은 시간대를 모르므로 늘 한국 시간으로 적고 읽습니다. */
const toLocal = (iso: string) => new Date(Date.parse(iso) + KST).toISOString().slice(0, 16);
const fromLocal = (value: string) => `${value}:00+09:00`;

const OPTIONS = entriesOf(CITIES).map(([id, city]) => ({
  id,
  name: city.name,
  domestic: 'domestic' in city,
}));

/** 입력칸의 값. 비어 있는 문제는 '없음'입니다. */
interface DeliveryModel {
  recipient: string;
  carrier: string;
  destination: string;
  via1: string;
  via2: string;
  contents: string;
  boxes: number;
  weightKg: number;
  eta: string;
  stage: DeliveryStage;
  issue: DeliveryIssue | '';
  hop: string;
  note: string;
}

function modelOf(delivery: Delivery | undefined): DeliveryModel {
  return {
    recipient: delivery?.recipient ?? '',
    carrier: delivery?.carrier ?? '',
    destination: delivery?.destination ?? '',
    via1: delivery?.via[0] ?? '',
    via2: delivery?.via[1] ?? '',
    contents: delivery?.contents ?? '',
    boxes: delivery?.boxes ?? 1,
    weightKg: delivery?.weightKg ?? 1,
    // 새 배송의 도착 예정은 사흘 뒤 저녁 6시로 채워 둡니다.
    eta: delivery
      ? toLocal(delivery.eta)
      : `${new Date(Date.now() + KST + 3 * 86_400_000).toISOString().slice(0, 10)}T18:00`,
    stage: delivery?.stage ?? 'ready',
    issue: delivery?.issue ?? '',
    hop: String(Math.max(1, delivery?.hop ?? 1)),
    note: '',
  };
}

/**
 * 배송 등록과 수정. 수정할 때는 단계와 문제를 함께 바꾸고, 바뀐 내용은 지나온 길에 남습니다.
 * 그사이 다른 사람이 먼저 고쳤으면(412) 최신 내용을 다시 받되 적던 글은 그대로 둡니다.
 */
@Component({
  selector: 'sog-delivery-form',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormField, FieldErrors],
  templateUrl: './delivery-form.html',
  styleUrl: './delivery-form.css',
})
export class DeliveryForm {
  /** 고칠 배송. 없으면 새로 등록합니다. */
  readonly delivery = input<Delivery>();
  /** 이 출고로 등록할 때. 받는 곳과 물건을 채우고, 집은 물건은 서버가 상자로 나눕니다. */
  readonly order = input<{ id: string; customer: string; contents: string }>();
  readonly saved = output<Delivery>();
  readonly conflicted = output<void>();
  private readonly api = inject(DeliveryApi);
  private readonly toaster = inject(Toaster);
  private readonly key = idempotencyKey();
  protected readonly lock = new SubmitLock({ keepLockedOnSuccess: true });
  protected readonly serverError = signal<string | null>(null);

  protected readonly overseas = OPTIONS.filter((option) => !option.domestic);
  protected readonly domestic = OPTIONS.filter((option) => option.domestic);

  // 배송이 바뀔 때만 새로 채웁니다. 같은 배송의 새 버전이 와도 적던 글을 지우지 않습니다.
  protected readonly model = linkedSignal({
    source: () => this.delivery()?.id,
    computation: () => {
      const order = this.order();
      const model = modelOf(this.delivery());
      return order ? { ...model, recipient: order.customer, contents: order.contents } : model;
    },
  });
  protected readonly form = form(this.model, (path) => {
    required(path.recipient, { message: '받는 곳을 입력해 주세요.' });
    maxLength(path.recipient, 40, { message: '받는 곳은 40자 이내로 입력해 주세요.' });
    required(path.carrier, { message: '운송사를 입력해 주세요.' });
    maxLength(path.carrier, 30, { message: '운송사는 30자 이내로 입력해 주세요.' });
    required(path.destination, { message: '도착 도시를 선택해 주세요.' });
    required(path.contents, { message: '보내는 물건을 입력해 주세요.' });
    maxLength(path.contents, 80, { message: '보내는 물건은 80자 이내로 입력해 주세요.' });
    min(path.boxes, 1, { message: '상자 수는 1 이상이어야 합니다.' });
    max(path.boxes, 1_000_000, { message: '상자 수가 너무 큽니다.' });
    min(path.weightKg, 1, { message: '무게는 1kg 이상이어야 합니다.' });
    max(path.weightKg, 1_000_000, { message: '무게가 너무 큽니다.' });
    required(path.eta, { message: '도착 예정을 입력해 주세요.' });
    maxLength(path.note, 120, { message: '메모는 120자 이내로 입력해 주세요.' });
    validate(path.stage, ({ value }) =>
      value().startsWith('hub_') && !this.model().via1 && !this.model().via2
        ? { kind: 'hub', message: '경유지를 먼저 골라 주세요.' }
        : undefined,
    );
  });

  private readonly isDomestic = computed(() => cityOf(this.model().destination)?.domestic === true);
  /** 국내 배송에는 통관 단계가 없어 고를 수 없게 합니다. */
  protected readonly stages = computed(() =>
    DELIVERY_STAGES.map((id) => ({
      id,
      label: DELIVERY_STAGE_LABEL[id],
      disabled: this.isDomestic() && OVERSEAS_STAGES.includes(id),
    })),
  );
  protected readonly issues = computed(() =>
    DELIVERY_ISSUES.map((id) => ({
      id,
      label: DELIVERY_ISSUE_LABEL[id],
      disabled: this.isDomestic() && id === 'customs_hold',
    })),
  );
  /** 경유지가 두 곳이고 경유지 단계일 때만 어느 곳인지 묻습니다. */
  protected readonly hops = computed(() => {
    const { via1, via2, stage } = this.model();
    if (!via1 || !via2 || !stage.startsWith('hub_')) return [];
    return [via1, via2].map((id, i) => ({ value: String(i + 1), name: cityOf(id)?.name ?? id }));
  });

  protected onSubmit(event: Event): void {
    event.preventDefault();
    void this.lock.run(async () => {
      let ok = false;
      await submit(this.form, async () => {
        this.serverError.set(null);
        const current = this.delivery();
        const value = this.model();
        const fields = {
          recipient: value.recipient,
          carrier: value.carrier,
          destination: value.destination,
          via: [value.via1, value.via2].filter(Boolean),
          contents: value.contents,
          boxes: Number(value.boxes),
          weightKg: Number(value.weightKg),
          eta: fromLocal(value.eta),
        };
        try {
          const saved = current
            ? await this.api.update(current.id, current.version, {
                ...fields,
                stage: value.stage,
                issue: value.issue || null,
                ...(value.stage.startsWith('hub_') ? { hop: Number(value.hop) } : {}),
                note: value.note,
              })
            : await this.api.create({ ...fields, orderId: this.order()?.id }, this.key);
          ok = true;
          this.toaster.show(
            `${saved.code}을(를) ${current ? '고쳤습니다' : '등록했습니다'}.`,
            'success',
          );
          this.saved.emit(saved);
        } catch (error) {
          const apiError = toApiError(error);
          if (isVersionConflict(apiError)) {
            this.serverError.set(
              '그사이 다른 사람이 이 배송을 고쳤습니다. 뒤쪽 화면을 최신 내용으로 바꿨으니 확인한 뒤 다시 저장해 주세요.',
            );
            this.conflicted.emit();
          } else this.serverError.set(apiError.message);
        }
        return undefined;
      });
      if (!ok) this.lock.release();
    });
  }
}
