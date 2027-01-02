import type { Meta, StoryObj } from '@storybook/angular-vite';
import { expect, userEvent, within } from 'storybook/test';
import type { ReturnRow } from '@sog/domain';
import { ProcessReturn } from './process-return';

const meta: Meta<ProcessReturn> = {
  title: 'features/ProcessReturn',
  component: ProcessReturn,
};
export default meta;

const item: ReturnRow = {
  id: 'rt-1',
  code: 'RT-2612-0118',
  sender: '광주 전기 재료',
  skuId: 'sku-1',
  skuName: '산업용 USB-C 케이블 1m',
  unit: '개',
  qty: 6,
  reason: 'changed_mind',
  stage: 'waiting',
  place: '광주 물류소',
  expectedAt: '2027-01-02T02:00:00.000Z',
  arrivedAt: '2027-01-02T02:20:00.000Z',
  restocked: 0,
  quarantined: 0,
  discarded: 0,
  locationId: null,
  locationCode: null,
  note: '',
  inspectedAt: null,
  inspectedBy: null,
  createdAt: '2026-12-30T02:00:00.000Z',
  createdBy: 'u-park',
  version: 2,
  updatedAt: '2027-01-02T02:20:00.000Z',
  updatedBy: 'u-park',
};

export const Coming: StoryObj<ProcessReturn> = {
  args: { item: { ...item, stage: 'coming', arrivedAt: null } },
};

/** 나눠 적은 수량이 반품 수량과 얼마나 다른지 바로 알려 줍니다. */
export const Inspect: StoryObj<ProcessReturn> = {
  args: { item },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.clear(canvas.getByLabelText('재입고'));
    await userEvent.type(canvas.getByLabelText('재입고'), '4');
    await expect(canvas.getByText('2개 남았습니다.')).toBeTruthy();
  },
};

export const Done: StoryObj<ProcessReturn> = {
  args: {
    item: {
      ...item,
      stage: 'done',
      restocked: 4,
      discarded: 2,
      locationId: 'loc-1',
      locationCode: 'B-04-2',
      note: '상자가 눌려 둘은 버렸습니다.',
      inspectedAt: '2027-01-02T05:00:00.000Z',
      inspectedBy: 'u-park',
    },
  },
};
