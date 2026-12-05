import { isObjectIdOrHexString, Types } from 'mongoose';
import RentalRequest from '../models/RentalRequest.js';
import { fail } from '../validators/auth.js';

export function returnInspection(body) {
  const { goodQuantity, damagedQuantity, notes = '' } = body ?? {};
  if (![goodQuantity, damagedQuantity].every(value => Number.isInteger(value) && value >= 0 && value <= 100) || goodQuantity + damagedQuantity === 0) {
    fail(400, 'Nhập số lượng nguyên từ 0 đến 100 và ít nhất một thiết bị được trả.');
  }
  if (typeof notes !== 'string' || notes.length > 1000) fail(400, 'Ghi chú tối đa 1000 ký tự.');
  return { goodQuantity, damagedQuantity, notes: notes.trim() };
}

export async function saveReturnDraft(id, body, userId) {
  if (!isObjectIdOrHexString(id)) fail(400, 'Mã yêu cầu không hợp lệ.');
  const inspection = returnInspection(body);
  const previousDraft = body.previousDraft ?? null;
  if (previousDraft !== null && !isObjectIdOrHexString(previousDraft)) fail(400, 'Mã phiếu không hợp lệ.');
  const request = await RentalRequest.findById(id).select('status quantity returnedQuantity returnDraft').lean();
  if (!request) fail(404, 'Không tìm thấy yêu cầu thuê.');
  if (request.status !== 'borrowed') fail(409, 'Chỉ lập phiếu trả cho đơn đang thuê.');
  const expectedQuantity = request.quantity - (request.returnedQuantity ?? 0);
  const received = inspection.goodQuantity + inspection.damagedQuantity;
  if (received > expectedQuantity) fail(400, 'Số lượng nhận vượt quá số lượng còn phải trả.');
  if ((received < expectedQuantity || inspection.damagedQuantity > 0) && !inspection.notes) {
    fail(400, 'Ghi rõ thiết bị còn thiếu hoặc tình trạng sai lệch.');
  }
  const draft = { _id: new Types.ObjectId(), ...inspection, expectedQuantity, preparedBy: userId, preparedAt: new Date() };
  const filter = { _id: id, status: 'borrowed', 'returnDraft._id': previousDraft };
  filter.$expr = { $eq: [{ $ifNull: ['$returnedQuantity', 0] }, request.returnedQuantity ?? 0] };
  const updated = await RentalRequest.findOneAndUpdate(filter, { $set: { returnDraft: draft } }, { new: true, runValidators: true }).select('returnDraft');
  if (!updated) fail(409, 'Phiếu hoặc số lượng đã thay đổi. Vui lòng mở lại đơn.');
  return updated.returnDraft;
}
