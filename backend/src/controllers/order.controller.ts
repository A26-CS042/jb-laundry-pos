import { Request, Response } from 'express';
import * as orderService from '../services/order.service';
import requireUserId from '../utils/requestUser';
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
