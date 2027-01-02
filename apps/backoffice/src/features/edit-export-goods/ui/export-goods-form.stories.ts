import type { Meta, StoryObj } from '@storybook/angular-vite';
import { expect, userEvent, within } from 'storybook/test';
import type { ExportView } from '@sog/domain';
import { ExportGoodsForm } from './export-goods-form';

const meta: Meta<ExportGoodsForm> = {
  title: 'features/ExportGoodsForm',
  component: ExportGoodsForm,
};
export default meta;

const file: ExportView = {
  id: 'ex-sh-1',
  deliveryId: 'sh-1',
  code: 'SH-2701-0043',
  recipient: '로스앤젤레스 공구점',
  city: '로스앤젤레스',
  state: 'preparing',
  boxCount: 2,
  weightKg: 36,
  boxes: [],
  packing: false,
  goods: [
    {
      name: '산업용 USB-C 케이블 1m',
      hs: '8544.42',
      origin: '대한민국',
      qty: 12,
      unitPrice: 8900,
    },
  ],
  docs: { invoice: null, packing: null, origin: null },
  declarationNo: null,
  declaredAt: null,
  acceptedAt: null,
  log: [],
  version: 1,
  updatedAt: '2027-01-02T05:00:00.000Z',
  updatedBy: 'u-kim',
};

/** 분류 번호의 모양이 다르면 어떻게 적는지 알려 줍니다. */
export const Validate: StoryObj<ExportGoodsForm> = {
  args: { file },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.clear(canvas.getByLabelText('품목 분류(HS)'));
    await userEvent.type(canvas.getByLabelText('품목 분류(HS)'), '85');
    await userEvent.click(canvas.getByRole('button', { name: '저장' }));
    await expect(canvas.getByText('8544.42처럼 여섯 자리로 적어 주세요.')).toBeTruthy();
  },
};
