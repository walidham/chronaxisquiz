import { User } from '../models/User.js';
import { assignPlanByAdmin, getSubscriptionSummary, listTeacherBilling } from '../services/subscriptionService.js';
import { HttpError } from '../utils/httpError.js';

export async function listTeachers(_req, res) {
  res.json({ teachers: await listTeacherBilling() });
}

export async function updateTeacherPlan(req, res) {
  const teacher = await User.findOne({ _id: req.params.id, role: 'teacher' }).select('_id');
  if (!teacher) throw new HttpError(404, 'Enseignant introuvable.');
  await assignPlanByAdmin(teacher._id, req.body.plan, req.user.id);
  res.json({ subscription: await getSubscriptionSummary(teacher._id) });
}
