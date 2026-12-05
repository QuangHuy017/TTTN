import mongoose from 'mongoose';
import Device from '../models/Device.js';
import MaintenanceTicket from '../models/MaintenanceTicket.js';
import User from '../models/User.js';
import { inventoryOf } from './inventory.service.js';
import { fail } from '../validators/auth.js';

export const maintenanceStatuses = ['open', 'in_progress', 'completed'];

export function maintenanceId(value) {
  if (typeof value !== 'string' || !mongoose.isObjectIdOrHexString(value)) fail(400, 'Mã không hợp lệ.');
  return value;
}

function text(value, max, message, required = false) {
  if (typeof value !== 'string' || value.length > max || required && !value.trim()) fail(400, message);
  return value.trim();
}

function stockStatus(device, stock, rented, quarantined) {
  if (['lost', 'retired'].includes(device.status)) return device.status;
  if (stock > 0) return 'available';
  if (rented > 0) return 'borrowed';
  return quarantined > 0 ? 'maintenance' : 'out_of_stock';
}

async function lockDevice(id, session) {
  const device = await Device.findOneAndUpdate({ _id: id, deletedAt: null }, { $inc: { bookingVersion: 1 } }, { new: true, session });
  if (!device) fail(409, 'Thiết bị không còn trong kho.');
  return device;
}

async function updateStock(device, stockQuantity, maintenanceQuantity, session) {
  const { rentedQuantity } = inventoryOf(device);
  const status = stockStatus(device, stockQuantity, rentedQuantity, maintenanceQuantity);
  await Device.updateOne({ _id: device._id }, { $set: { status, stockQuantity, rentedQuantity, maintenanceQuantity } }, { session, runValidators: true });
}

export async function createMaintenance(body, actor) {
  const { device: id, quantity, source } = body ?? {};
  maintenanceId(id);
  const damage = text(body.damage, 1000, 'Nhập mô tả hư hỏng, tối đa 1000 ký tự.', true);
  if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > 1000000 || !['stock', 'quarantine'].includes(source)) {
    fail(400, 'Nguồn thiết bị hoặc số lượng bảo trì không hợp lệ.');
  }
  return mongoose.connection.transaction(async session => {
    const device = await lockDevice(id, session);
    const { stockQuantity } = inventoryOf(device);
    const quarantined = device.maintenanceQuantity ?? 0;
    if (source === 'stock') {
      if (!['available', 'maintenance'].includes(device.status) || stockQuantity < quantity) {
        fail(409, 'Không đủ thiết bị trong kho để ghi nhận hư hỏng.');
      }
      await updateStock(device, stockQuantity - quantity, quarantined + quantity, session);
    } else {
      const active = await MaintenanceTicket.find({ device: device._id, status: { $in: ['open', 'in_progress'] } })
        .select('quantity').session(session).lean();
      const registered = active.reduce((total, ticket) => total + ticket.quantity, 0);
      if (quantity > quarantined - registered) fail(409, 'Không đủ thiết bị đã cách ly mà chưa có phiếu bảo trì.');
    }
    const [ticket] = await MaintenanceTicket.create([{ device: device._id, source, quantity, damage, reportedBy: actor._id }], { session });
    return ticket;
  });
}

export async function assignMaintenance(id, assignedTo) {
  maintenanceId(id);
  maintenanceId(assignedTo);
  const staff = await User.exists({ _id: assignedTo, role: 'staff', isActive: true, deletedAt: null });
  if (!staff) fail(400, 'Hãy chọn nhân viên đang hoạt động.');
  const ticket = await MaintenanceTicket.findOneAndUpdate(
    { _id: id, status: { $in: ['open', 'in_progress'] } },
    { $set: { assignedTo, assignedAt: new Date() }, $inc: { __v: 1 } },
    { new: true, runValidators: true },
  );
  if (!ticket) fail(409, 'Phiếu không còn mở để phân công.');
  return ticket;
}

export async function updateMaintenance(id, body, actor) {
  maintenanceId(id);
  const { status, cost, restoredQuantity } = body ?? {};
  if (!['in_progress', 'completed'].includes(status)) fail(400, 'Trạng thái bảo trì không hợp lệ.');
  const work = text(body.work ?? '', 2000, 'Nội dung sửa chữa tối đa 2000 ký tự và bắt buộc khi hoàn thành.', status === 'completed');
  if (cost !== undefined && (!Number.isSafeInteger(cost) || cost < 0)) fail(400, 'Chi phí phải là số tiền nguyên không âm.');
  const completing = status === 'completed';
  const conditionAfter = completing ? text(body.conditionAfter, 500, 'Nhập tình trạng sau sửa chữa, tối đa 500 ký tự.', true) : undefined;
  return mongoose.connection.transaction(async session => {
    const ticket = await MaintenanceTicket.findById(id).session(session);
    if (!ticket) fail(404, 'Không tìm thấy phiếu bảo trì.');
    if (actor.role !== 'admin' && String(ticket.assignedTo) !== String(actor._id)) fail(403, 'Bạn chưa được phân công phiếu này.');
    if (!ticket.assignedTo || ticket.status === 'completed' || completing && ticket.status !== 'in_progress') fail(409, 'Phiếu phải được phân công và chuyển sang Đang xử lý trước khi hoàn thành.');
    const changes = { status, work, ...(cost !== undefined ? { cost } : {}) };
    if (completing) {
      if (!Number.isSafeInteger(restoredQuantity) || restoredQuantity < 0 || restoredQuantity > ticket.quantity) fail(400, 'Số lượng nhập lại kho không hợp lệ.');
      const device = await lockDevice(ticket.device, session);
      const quarantined = device.maintenanceQuantity ?? 0;
      if (quarantined < ticket.quantity) fail(409, 'Số lượng đang bảo trì trong kho không khớp với phiếu.');
      if (restoredQuantity && ['lost', 'retired'].includes(device.status)) fail(409, 'Thiết bị đã ngừng sử dụng hoặc thất lạc. Vui lòng kiểm tra hồ sơ trước khi nhập lại kho.');
      await updateStock(device, inventoryOf(device).stockQuantity + restoredQuantity, quarantined - ticket.quantity, session);
      Object.assign(changes, { restoredQuantity, conditionAfter, completedBy: actor._id, completedAt: new Date() });
    }
    const updated = await MaintenanceTicket.findOneAndUpdate(
      { _id: id, __v: ticket.__v, status: ticket.status },
      { $set: changes, $inc: { __v: 1 } },
      { new: true, runValidators: true, session },
    );
    if (!updated) fail(409, 'Phiếu vừa được cập nhật. Vui lòng tải lại.');
    return updated;
  });
}
