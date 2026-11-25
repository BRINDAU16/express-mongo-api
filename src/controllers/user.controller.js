
const User = require('../models/User');
const Task = require('../models/Task');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');

// GET ALL USERS
exports.getUsers = asyncHandler(async (req, res) => {
  const users = await User.find().sort('-createdAt');

  res.json({
    success: true,
    count: users.length,
    users,
  });
});

// DELETE USER
exports.deleteUser = asyncHandler(async (req, res) => {
  const user = await User.findById(req.params.id);

  if (!user) throw new AppError('User not found', 404);

  if (user._id.equals(req.user._id)) {
    throw new AppError('You cannot delete yourself', 400);
  }

  await Task.deleteMany({ user: user._id });
  await user.deleteOne();

  res.status(204).send();
});
