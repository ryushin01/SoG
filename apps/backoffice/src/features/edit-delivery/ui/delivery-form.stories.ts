import type { Meta, StoryObj } from '@storybook/angular-vite';
import { expect, userEvent, within } from 'storybook/test';
import type { Delivery } from '@sog/domain';
import { DeliveryForm } from './delivery-form';

const meta: Meta<DeliveryForm> = {
  title: 'features/DeliveryForm',
  component: DeliveryForm,
};
export default meta;

const delivery: Delivery = {
  id: 'sh-1',
  code: 'SH-2701-0001',
  recipient: '네덜란드 유통 허브',
  carrier: '푸른하늘항공',
  destination: 'rotterdam',
  via: ['dubai', 'istanbul'],
  stage: 'hub_arrived',
  issue: 'delayed',
  hop: 1,
  contents: '산업용 USB-C 케이블 1m',
  boxes: 48,
  weightKg: 612,
  eta: '2027-01-03T04:00:00.000Z',
  firstEta: '2027-01-02T09:00:00.000Z',
  createdAt: '2026-12-30T08:45:00.000Z',
  createdBy: 'u-park',
  events: [],
  version: 3,
  updatedAt: '2027-01-01T12:10:00.000Z',
  updatedBy: 'u-park',
};

/** 빈 채로 누르면 칸마다 무엇을 적을지 알려 줍니다. */
export const Create: StoryObj<DeliveryForm> = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: '배송 등록' }));
    await expect(canvas.getByText('받는 곳을 입력해 주세요.')).toBeTruthy();
    await expect(canvas.getByText('도착 도시를 선택해 주세요.')).toBeTruthy();
    await expect(canvas.queryByLabelText('단계')).toBeNull();
  },
};

/** 경유지가 두 곳이고 경유지 단계면 어느 곳인지 고릅니다. 국내로 바꾸면 통관 단계를 고를 수 없습니다. */
export const Edit: StoryObj<DeliveryForm> = {
  args: { delivery },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByLabelText('어느 경유지')).toBeTruthy();
    await userEvent.selectOptions(canvas.getByLabelText('도착 도시'), 'busan');
    await expect(
      within(canvas.getByLabelText('단계')).getByRole('option', { name: '통관 중' }),
    ).toHaveProperty('disabled', true);
  },
};
