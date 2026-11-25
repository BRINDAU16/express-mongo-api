
const router = require('express').Router();

const {
  createTask,
  getTasks,
  getTask,
  updateTask,
  deleteTask,
  getStats,
} = require('../controllers/task.controller');

const { protect } = require('../middleware/auth');
const validate = require('../middleware/validate');

const {
  createTaskSchema,
  updateTaskSchema,
} = require('../validators/schemas');

router.use(protect);

router.route('/')
  .get(getTasks)
  .post(validate(createTaskSchema), createTask);

router.get('/stats', getStats);

router.route('/:id')
  .get(getTask)
  .patch(validate(updateTaskSchema), updateTask)
  .delete(deleteTask);

module.exports = router;
