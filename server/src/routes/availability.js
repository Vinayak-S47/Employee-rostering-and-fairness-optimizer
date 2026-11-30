// src/routes/availability.js
const express = require('express');
const { body } = require('express-validator');
const router = express.Router();
const ctrl = require('../controllers/availabilityController');
const { authenticate, authorize } = require('../middleware/auth');
const validate = require('../middleware/validate');

router.use(authenticate);

// Get employee's own availability
router.get('/my', ctrl.getMyAvailability);

// Submit or update availability
router.post(
  '/',
  [
    body('weekStartDate').isISO8601().withMessage('Valid week start date required'),
  ],
  validate,
  ctrl.submitAvailability
);

// Department-level availability (managers/admins)
router.get(
  '/department',
  authorize('admin', 'manager'),
  ctrl.getDepartmentAvailability
);

module.exports = router;
