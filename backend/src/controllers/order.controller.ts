import { Request, Response } from 'express';
import * as orderService from '../services/order.service';
import * as orderStatusService from '../services/orderStatus.service';
import requireUserId, { requireUser } from '../utils/requestUser';
import { success } from '../utils/response';

export const create = async (req: Request, res: Response): Promise<void> => {
  const order = await orderService.createOrder(req.body as orderService.CreateOrderInput, requireUserId(req));
  success(res, {
    statusCode: 201,
    message: `Pesanan ${order.order_code} berhasil dibuat.`,
    data: order,
  });
};

export const list = async (req: Request, res: Response): Promise<void> => {
  const { items, meta } = await orderService.listOrders(req.query as unknown as orderService.ListOrdersQuery);
  success(res, {
    statusCode: 200,
    message: items.length ? 'Riwayat pesanan berhasil dimuat.' : 'Belum ada pesanan untuk filter ini.',
    data: items,
    meta,
  });
};

export const detail = async (req: Request, res: Response): Promise<void> => {
  const order = await orderService.getOrderById(req.params.id);
  success(res, {
    statusCode: 200,
    message: 'Rincian pesanan berhasil dimuat.',
    data: order,
  });
};

export const updateStatus = async (req: Request, res: Response): Promise<void> => {
  const { role } = requireUser(req);
  const { changed, previous_status, order } = await orderStatusService.updateOrderStatus(
    req.params.id,
    req.body as orderStatusService.UpdateOrderStatusInput,
    role
  );
  success(res, {
    statusCode: 200,
    message: changed
      ? `Status pesanan ${order.order_code} diperbarui dari ${previous_status} ke ${order.order_status}.`
      : `Status pesanan ${order.order_code} sudah ${order.order_status}; tidak ada perubahan.`,
    data: order,
    meta: { changed, previous_status },
  });
};
