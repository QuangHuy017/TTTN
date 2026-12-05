import { Schema, model } from 'mongoose';

const schema = new Schema({
  _id: String,
  publicId: { type: Schema.Types.ObjectId, required: true },
  device: { type: Schema.Types.ObjectId, ref: 'Device', required: true },
  authorName: { type: String, required: true },
  rating: { type: Number, required: true, min: 1, max: 5, validate: Number.isInteger },
  comment: { type: String, required: true, trim: true, maxlength: 1000 },
}, { timestamps: true });

schema.index({ device: 1, updatedAt: -1, _id: -1 });

export default model('DeviceReview', schema);
