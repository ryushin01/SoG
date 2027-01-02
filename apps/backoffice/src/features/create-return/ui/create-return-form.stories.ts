import type { Meta, StoryObj } from '@storybook/angular-vite';
import { expect, userEvent, within } from 'storybook/test';
import { CreateReturnForm } from './create-return-form';

const meta: Meta<CreateReturnForm> = {
  title: 'features/CreateReturnForm',
  component: CreateReturnForm,
};
export default meta;

/** 빈 채로 누르면 칸마다 무엇을 적을지 알려 줍니다. */
export const Validate: StoryObj<CreateReturnForm> = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: '반품 등록' }));
    await expect(canvas.getByText('보낸 곳을 입력해 주세요.')).toBeTruthy();
    await expect(canvas.getByText('품목을 선택해 주세요.')).toBeTruthy();
    await expect(canvas.getByText('까닭을 선택해 주세요.')).toBeTruthy();
  },
};
