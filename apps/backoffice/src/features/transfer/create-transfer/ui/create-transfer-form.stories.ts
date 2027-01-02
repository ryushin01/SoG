import type { Meta, StoryObj } from '@storybook/angular-vite';
import { expect, userEvent, within } from 'storybook/test';
import { CreateTransferForm } from './create-transfer-form';

const meta: Meta<CreateTransferForm> = {
  title: 'features/CreateTransferForm',
  component: CreateTransferForm,
};
export default meta;

/** 같은 창고를 고르거나 품목을 고르지 않으면 칸마다 알려 줍니다. */
export const Validate: StoryObj<CreateTransferForm> = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.selectOptions(canvas.getByLabelText('받는 창고'), 'pyeongtaek');
    await userEvent.click(canvas.getByRole('button', { name: '보내기' }));
    await expect(canvas.getByText('보내는 창고와 다른 곳을 골라 주세요.')).toBeTruthy();
    await expect(canvas.getByText('품목을 선택해 주세요.')).toBeTruthy();
  },
};
