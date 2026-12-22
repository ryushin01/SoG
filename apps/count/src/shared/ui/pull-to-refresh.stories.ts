import type { Meta, StoryObj } from '@storybook/angular-vite';
import { PullToRefresh } from './pull-to-refresh';

const meta: Meta<PullToRefresh> = {
  title: 'shared/PullToRefresh',
  component: PullToRefresh,
  args: { refresh: () => Promise.resolve(undefined) },
};
export default meta;

export const Default: StoryObj<PullToRefresh> = {};
