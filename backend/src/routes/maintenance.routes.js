import { Router } from 'express';
import MaintenanceTicket from '../models/MaintenanceTicket.js';
import User from '../models/User.js';
import { authorize } from '../middlewares/auth.middleware.js';
import { assignMaintenance, createMaintenance, maintenanceId, maintenanceStatuses, updateMaintenance } from '../services/maintenance.service.js';
import { fail } from '../validators/auth.js';

const router = Router();

router.get('/assignees', authorize('admin'), async (_req, res) => {
  const data = await User.find({ role: 'staff', isActive: true, deletedAt: null }).select('fullName').sort({ fullName: 1, _id: 1 }).lean();
  res.json({ data });
});

router.get('/', async (req, res) => {
  const page = Math.max(1, Math.min(100000, Number.parseInt(req.query.page, 10) || 1));
  const { device, status, mine } = req.query;
  const filter = {};
  if (device) filter.device = maintenanceId(device);
  if (status) {
    if (!maintenanceStatuses.includes(status)) fail(400, 'Trạng thái bảo trì không hợp lệ.');
    filter.status = status;
  }
  if (mine === 'true') filter.assignedTo = req.user._id;
  const [data, total] = await Promise.all([
    MaintenanceTicket.find(filter).populate('device', 'name assetCode').populate('reportedBy assignedTo completedBy', 'fullName')
      .sort({ createdAt: -1, _id: -1 }).skip((page - 1) * 20).limit(20).lean(),
    MaintenanceTicket.countDocuments(filter),
  ]);
  res.json({ data, pagination: { page, total, pages: Math.ceil(total / 20) } });
});

router.post('/', async (req, res) => res.status(201).json({ data: await createMaintenance(req.body, req.user) }));
router.patch('/:id/assignee', authorize('admin'), async (req, res) => res.json({ data: await assignMaintenance(req.params.id, req.body?.assignedTo) }));
router.patch('/:id', async (req, res) => res.json({ data: await updateMaintenance(req.params.id, req.body, req.user) }));

export default router;
