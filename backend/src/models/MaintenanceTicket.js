import { Schema, model } from 'mongoose';

const user = { type: Schema.Types.ObjectId, ref: 'User' };
const schema = new Schema({
  device: { type: Schema.Types.ObjectId, ref: 'Device', required: true },
  quantity: { type: Number, required: true, min: 1, max: 1000000 },
  source: { type: String, enum: ['stock', 'quarantine'], required: true },
  damage: { type: String, required: true, maxlength: 1000 },
  reportedBy: { ...user, required: true },
  assignedTo: user,
  assignedAt: Date,
  status: { type: String, enum: ['open', 'in_progress', 'completed'], default: 'open' },
  work: { type: String, maxlength: 2000 },
  cost: { type: Number, min: 0, validate: Number.isSafeInteger },
  restoredQuantity: { type: Number, min: 0 },
  conditionAfter: { type: String, maxlength: 500 },
  completedBy: user,
  completedAt: Date,
}, { timestamps: true });

schema.index({ device: 1, status: 1, createdAt: -1 });
schema.index({ createdAt: -1, _id: -1 });

export default model('MaintenanceTicket', schema);
