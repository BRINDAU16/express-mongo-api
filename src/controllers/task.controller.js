
const Task = require('../models/Task');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');

// Only these fields may be set from the request body
const ALLOWED = ['title', 'description', 'status', 'priority', 'dueDate', 'tags'];

const pick = (obj, keys) =>
  Object.fromEntries(
    keys.filter((k) => obj[k] !== undefined).map((k) => [k, obj[k]])
  );

const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const SORTABLE = ['createdAt', 'dueDate', 'priority', 'title', 'status'];

// CREATE
exports.createTask = asyncHandler(async (req, res) => {
  const task = await Task.create({
    ...pick(req.body, ALLOWED),
    user: req.user._id
  });

  res.status(201).json({ success: true, task });
});

// READ ALL

exports.getTasks = asyncHandler(async (req, res) => {
  const { status, priority, search, tag, sort = '-createdAt' } = req.query;

  // 1. FILTER
  const filter = { user: req.user._id };

  if (typeof status === 'string') filter.status = status;
  if (typeof priority === 'string') filter.priority = priority;
  if (typeof tag === 'string') filter.tags = tag;

  if (typeof search === 'string' && search.trim()) {
    const rx = new RegExp(escapeRegex(search.trim()), 'i');
    filter.$or = [{ title: rx }, { description: rx }];
  }

  // 2. SORT
  const sortField = typeof sort === 'string' ? sort.replace(/^-/, '') : '';
  const sortBy = SORTABLE.includes(sortField) ? sort : '-createdAt';

  // 3. PAGINATION
  const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
  const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 10, 1), 100);
  const skip = (page - 1) * limit;

  // Run both queries at the same time
  const [tasks, total] = await Promise.all([
        Task.find(filter).sort(sortBy).skip(skip).limit(limit),
        Task.countDocuments(filter),
    ]);

    res.json({
        success: true,
        count: tasks.length,
        pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
        hasNext: page * limit < total,
        hasPrev: page > 1,
        },
        tasks,
    });
    });


// READ ONE

// READ ONE
exports.getTask = asyncHandler(async (req, res) => {
  const task = await Task.findOne({
    _id: req.params.id,
    user: req.user._id
  }).populate('user', 'name email');

  if (!task) throw new AppError('Task not found', 404);

  res.json({ success: true, task });
});


// UPDATE
exports.updateTask = asyncHandler(async (req, res) => {
  const task = await Task.findOneAndUpdate(
    { _id: req.params.id, user: req.user._id },
    { $set: pick(req.body, ALLOWED) },
    { new: true, runValidators: true }
  );

  if (!task) throw new AppError('Task not found', 404);

  res.json({ success: true, task });
});

// DELETE

// DELETE
exports.deleteTask = asyncHandler(async (req, res) => {
  const task = await Task.findOneAndDelete({
    _id: req.params.id,
    user: req.user._id
  });

  if (!task) throw new AppError('Task not found', 404);

  res.status(204).send();
});

// STATISTICS
exports.getStats = asyncHandler(async (req, res) => {
  const [byStatus, byPriority, overdue] = await Promise.all([
    Task.aggregate([
      { $match: { user: req.user._id } },
      { $group: { _id: '$status', count: { $sum: 1 } } },
      { $sort: { _id: 1 } },
    ]),
    Task.aggregate([
      { $match: { user: req.user._id } },
      { $group: { _id: '$priority', count: { $sum: 1 } } },
    ]),
    Task.countDocuments({
      user: req.user._id,
      status: { $ne: 'done' },
      dueDate: { $lt: new Date() },
    }),
  ]);

  res.json({
    success: true,
    stats: { byStatus, byPriority, overdue },
  });
});
