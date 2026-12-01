import { User } from '../models/User.js';
import { signToken } from '../middleware/auth.js';
import { HttpError } from '../utils/httpError.js';

export async function register(req, res) {
  const { name, email, password } = req.body;
  if (await User.exists({ email })) throw new HttpError(409, 'Cet email est déjà utilisé');
  const user = await User.create({ name, email, password });
  res.status(201).json({ token: signToken(user.id), user });
}

export async function login(req, res) {
  const { email, password } = req.body;
  const user = await User.findOne({ email }).select('+password');
  // Même message dans les deux cas pour ne pas révéler quels emails existent
  if (!user || !(await user.comparePassword(password))) {
    throw new HttpError(401, 'Email ou mot de passe incorrect');
  }
  res.json({ token: signToken(user.id), user });
}

export function me(req, res) {
  res.json({ user: req.user });
}
