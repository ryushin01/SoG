import type { Meta, StoryObj } from '@storybook/angular-vite';
import { expect, userEvent, within } from 'storybook/test';
import { CreateTripForm } from './create-trip-form';

const meta: Meta<CreateTripForm> = {
  title: 'features/CreateTripForm',
  component: CreateTripForm,
};
export default meta;

/** 빈 채로 누르면 칸과 배송 목록마다 무엇이 빠졌는지 알려 줍니다. */
export const Validate: StoryObj<CreateTripForm> = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: '운송편 만들기' }));
    await expect(canvas.getByText('가는 곳을 입력해 주세요.')).toBeTruthy();
    await expect(canvas.getByText('실을 배송을 골라 주세요.')).toBeTruthy();
  },
};
