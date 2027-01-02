import type { Routes } from '@angular/router';
import { managerGuard } from './auth.guard';

export const routes: Routes = [
  {
    path: 'login',
    title: '로그인',
    loadComponent: () => import('@/pages/login').then((m) => m.LoginPage),
  },
  {
    path: '',
    canActivate: [managerGuard],
    children: [
      {
        path: '',
        title: '운영 현황',
        loadComponent: () => import('@/pages/dashboard').then((m) => m.DashboardPage),
      },
      {
        path: 'inventory',
        title: '재고',
        loadComponent: () => import('@/pages/inventory').then((m) => m.InventoryPage),
      },
      {
        path: 'inventory/:skuId',
        title: '품목 상세',
        loadComponent: () => import('@/pages/sku-detail').then((m) => m.SkuDetailPage),
      },
      {
        path: 'labels',
        title: '바코드 라벨',
        loadComponent: () => import('@/pages/labels').then((m) => m.LabelsPage),
      },
      {
        path: 'counts',
        title: '재고 실사',
        loadComponent: () => import('@/pages/counts').then((m) => m.CountsPage),
      },
      {
        path: 'counts/:taskId',
        title: '실사 작업',
        loadComponent: () => import('@/pages/count-detail').then((m) => m.CountDetailPage),
      },
      {
        path: 'orders',
        title: '출고 지시',
        loadComponent: () => import('@/pages/orders').then((m) => m.OrdersPage),
      },
      {
        path: 'orders/:orderId',
        title: '출고 지시',
        loadComponent: () => import('@/pages/order-detail').then((m) => m.OrderDetailPage),
      },
      {
        path: 'deliveries',
        title: '배송',
        loadComponent: () => import('@/pages/deliveries').then((m) => m.DeliveriesPage),
      },
      {
        path: 'deliveries/customs',
        title: '통관',
        loadComponent: () => import('@/pages/customs').then((m) => m.CustomsPage),
      },
      {
        path: 'deliveries/trips',
        title: '운송편',
        loadComponent: () => import('@/pages/trips').then((m) => m.TripsPage),
      },
      {
        path: 'deliveries/:deliveryId/export',
        title: '수출 서류',
        loadComponent: () => import('@/pages/export-docs').then((m) => m.ExportDocsPage),
      },
      {
        path: 'deliveries/:deliveryId/labels',
        title: '상자 송장',
        loadComponent: () => import('@/pages/box-labels').then((m) => m.BoxLabelsPage),
      },
      {
        path: 'deliveries/:deliveryId',
        title: '배송',
        loadComponent: () => import('@/pages/delivery-detail').then((m) => m.DeliveryDetailPage),
      },
      {
        path: 'returns',
        title: '반품',
        loadComponent: () => import('@/pages/returns').then((m) => m.ReturnsPage),
      },
      {
        path: 'transfers',
        title: '창고 이동',
        loadComponent: () => import('@/pages/transfers').then((m) => m.TransfersPage),
      },
      {
        path: 'map',
        title: '창고 도면',
        loadComponent: () => import('@/pages/warehouse-map').then((m) => m.WarehouseMapPage),
      },
      {
        path: 'activity',
        title: '활동 기록',
        loadComponent: () => import('@/pages/activity').then((m) => m.ActivityPage),
      },
    ],
  },
  {
    path: '**',
    title: '페이지를 찾을 수 없음',
    loadComponent: () => import('@/pages/not-found').then((m) => m.NotFoundPage),
  },
];
