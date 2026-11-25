
const router = require('express').Router();

const { getUsers, deleteUser } = require('../controllers/user.controller');
const { protect, restrictTo } = require('../middleware/auth');

router.use(protect, restrictTo('admin'));

router.get('/', getUsers);
router.delete('/:id', deleteUser);

module.exports = router;
