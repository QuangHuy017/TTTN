import { Types, isObjectIdOrHexString } from 'mongoose';
import Device from '../models/Device.js';
import DeviceReview from '../models/DeviceReview.js';
import { fail } from '../validators/auth.js';

const pageSize = 10;

async function publicDeviceId(id) {
  if (!isObjectIdOrHexString(id)) fail(400, 'Mã thiết bị không hợp lệ.');
  const device = await Device.exists({ _id: id, isPublished: { $ne: false }, deletedAt: null });
  if (!device) fail(404, 'Không tìm thấy thiết bị.');
  return device._id;
}

export async function getDeviceReviews(req, res) {
  const rawPage = req.query.page ?? '1';
  const page = Number(rawPage);
  if (typeof rawPage !== 'string' || !/^\d+$/.test(rawPage) || !Number.isSafeInteger(page) || page < 1 || page > 100000) {
    fail(400, 'Số trang không hợp lệ.');
  }
  const device = await publicDeviceId(req.params.id);
  const [result] = await DeviceReview.aggregate([
    { $match: { device } },
    { $sort: { updatedAt: -1, _id: -1 } },
    { $facet: {
      data: [
        { $skip: (page - 1) * pageSize },
        { $limit: pageSize },
        { $project: { _id: 0, id: '$publicId', authorName: 1, rating: 1, comment: 1, updatedAt: 1 } },
      ],
      summary: [{ $group: { _id: null, total: { $sum: 1 }, average: { $avg: '$rating' } } }],
    } },
  ]);
  const { total = 0, average = null } = result.summary[0] ?? {};
  res.json({ data: result.data, total, average, hasNextPage: page * pageSize < total });
}

export async function saveDeviceReview(req, res) {
  const { rating, comment } = req.body ?? {};
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) fail(400, 'Hãy chọn từ 1 đến 5 sao.');
  if (typeof comment !== 'string' || !comment.trim() || comment.trim().length > 1000) {
    fail(400, 'Bình luận phải có từ 1 đến 1.000 ký tự.');
  }
  const device = await publicDeviceId(req.params.id);
  const criteria = { _id: device + ':' + req.user.id };
  const fields = { authorName: req.user.fullName, rating, comment: comment.trim() };
  const update = { $set: fields, $setOnInsert: { device, publicId: new Types.ObjectId() } };
  try {
    await DeviceReview.updateOne(criteria, update, { upsert: true, runValidators: true });
  } catch (error) {
    if (error.code !== 11000) throw error;
    await DeviceReview.updateOne(criteria, { $set: fields }, { runValidators: true });
  }
  res.json({ message: 'Đã lưu đánh giá.' });
}
