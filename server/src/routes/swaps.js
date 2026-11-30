// src/routes/swaps.js
const express = require('express');
const { body } = require('express-validator');
const router = express.Router();
const ctrl = require('../controllers/swapController');
const { authenticate, authorize } = require('../middleware/auth');
const validate = require('../middleware/validate');

router.use(authenticate);

// Get swaps (for current employee, or pending for manager)
router.get('/', ctrl.getSwaps);

// Create a shift swap request
router.post(
  '/',
  [
    body('requesterAssignmentId').notEmpty().withMessage('Your assignment ID is required'),
    body('targetAssignmentId').notEmpty().withMessage('Target assignment ID is required'),
  ],
  validate,
  ctrl.createSwapRequest
);

// Peer response (accept / reject)
router.patch(
  '/:id/respond',
  [
    body('response').isIn(['accept', 'reject']).withMessage('Response must be accept or reject'),
  ],
  validate,
  ctrl.respondToSwap
);

// Manager review (approve / reject)
router.patch(
  '/:id/review',
  authorize('admin', 'manager'),
  [
    body('action').isIn(['approve', 'reject']).withMessage('Action must be approve or reject'),
  ],
  validate,
  ctrl.reviewSwap
);

module.exports = router;
