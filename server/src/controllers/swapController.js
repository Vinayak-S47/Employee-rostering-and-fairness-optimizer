// src/controllers/swapController.js
const mongoose = require('mongoose');
const ShiftSwapRequest = require('../models/ShiftSwapRequest');
const Assignment = require('../models/Assignment');
const EmployeeProfile = require('../models/EmployeeProfile');
const Notification = require('../models/Notification');
const User = require('../models/User');
const {
  sendSuccess,
  sendCreated,
  sendError,
  sendNotFound,
  sendForbidden,
  sendPaginated,
} = require('../utils/apiResponse');
const { paginate, buildPaginationMeta } = require('../utils/pagination');

const getSwaps = async (req, res, next) => {
  try {
    const { page = 1, limit = 20, status } = req.query;
    const { skip, limit: lim, page: pg } = paginate(page, limit);

    const filter = {};
    if (req.user.role === 'employee') {
      filter.$or = [{ requester: req.user._id }, { targetEmployee: req.user._id }];
    } else if (req.query.scope === 'pending_manager' || status === 'pending_manager') {
      filter.status = 'pending_manager';
    }

    if (status && status !== 'all') {
      filter.status = status;
    }

    const [swaps, total] = await Promise.all([
      ShiftSwapRequest.find(filter)
        .populate('requester', 'firstName lastName email employeeId')
        .populate('targetEmployee', 'firstName lastName email employeeId')
        .populate({
          path: 'requesterAssignment',
          populate: [
            { path: 'department', select: 'name code color' },
            { path: 'shiftTemplate', select: 'name startTime endTime shiftType durationHours' },
          ],
        })
        .populate({
          path: 'targetAssignment',
          populate: [
            { path: 'department', select: 'name code color' },
            { path: 'shiftTemplate', select: 'name startTime endTime shiftType durationHours' },
          ],
        })
        .populate('reviewedBy', 'firstName lastName')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(lim),
      ShiftSwapRequest.countDocuments(filter),
    ]);

    return sendPaginated(res, swaps, buildPaginationMeta(total, pg, lim));
  } catch (error) {
    next(error);
  }
};

const createSwapRequest = async (req, res, next) => {
  try {
    const { requesterAssignmentId, targetAssignmentId, reason } = req.body;
    const requesterId = req.user._id;

    if (!requesterAssignmentId || !targetAssignmentId) {
      return sendError(res, 'Both your shift and the target shift must be specified.', 400);
    }

    // Verify requester assignment
    const reqAssign = await Assignment.findById(requesterAssignmentId).populate('department shiftTemplate');
    if (!reqAssign) return sendNotFound(res, 'Your shift assignment');
    if (reqAssign.employee.toString() !== requesterId.toString()) {
      return sendForbidden(res, 'You can only request swaps for shifts assigned to you.');
    }

    // Verify target assignment
    const tgtAssign = await Assignment.findById(targetAssignmentId).populate('department shiftTemplate');
    if (!tgtAssign) return sendNotFound(res, 'Target shift assignment');
    if (tgtAssign.employee.toString() === requesterId.toString()) {
      return sendError(res, 'You cannot swap shifts with yourself.', 400);
    }

    const targetEmployeeId = tgtAssign.employee;

    // Check for existing pending swap involving either assignment
    const existing = await ShiftSwapRequest.findOne({
      $or: [
        { requesterAssignment: { $in: [requesterAssignmentId, targetAssignmentId] } },
        { targetAssignment: { $in: [requesterAssignmentId, targetAssignmentId] } },
      ],
      status: { $in: ['pending_target', 'pending_manager'] },
    });
    if (existing) {
      return sendError(res, 'A pending swap request already exists for one of these shifts.', 409);
    }

    // Pre-validation constraint checks:
    const violations = [];

    // 1. Check qualification & department eligibility
    const [reqProfile, tgtProfile] = await Promise.all([
      EmployeeProfile.findOne({ user: requesterId }),
      EmployeeProfile.findOne({ user: targetEmployeeId }),
    ]);

    if (reqProfile && tgtProfile) {
      // Check clinical role compatibility (e.g. Doctor cannot swap with Nurse)
      if (reqProfile.jobCategory !== tgtProfile.jobCategory) {
        violations.push(
          `Clinical Role Incompatibility: You are registered as a ${reqProfile.jobCategory} (${reqProfile.jobTitle || ''}), but the selected colleague is a ${tgtProfile.jobCategory} (${tgtProfile.jobTitle || ''}). Shift swaps are strictly restricted to staff with the same clinical role to ensure statutory hospital department coverage.`
        );
      }

      // Check target can work requester's shift
      const tgtEligibleDepts = [tgtProfile.department.toString(), ...(tgtProfile.eligibleDepartments || []).map((d) => d.toString())];
      if (!tgtEligibleDepts.includes(reqAssign.department._id.toString())) {
        violations.push(`${tgtProfile.jobTitle || 'Target staff'} is not eligible for ${reqAssign.department.name}.`);
      }
      // Check requester can work target's shift
      const reqEligibleDepts = [reqProfile.department.toString(), ...(reqProfile.eligibleDepartments || []).map((d) => d.toString())];
      if (!reqEligibleDepts.includes(tgtAssign.department._id.toString())) {
        violations.push(`You are not authorized for assignments in ${tgtAssign.department.name}.`);
      }
    }

    // 2. Check overlap: Does requester have another shift overlapping target shift?
    const reqOverlap = await Assignment.findOne({
      employee: requesterId,
      _id: { $ne: reqAssign._id },
      startDatetime: { $lt: tgtAssign.endDatetime },
      endDatetime: { $gt: tgtAssign.startDatetime },
    });
    if (reqOverlap) {
      violations.push('The target shift overlaps with another shift on your schedule.');
    }

    // Does target have another shift overlapping requester shift?
    const tgtOverlap = await Assignment.findOne({
      employee: targetEmployeeId,
      _id: { $ne: tgtAssign._id },
      startDatetime: { $lt: reqAssign.endDatetime },
      endDatetime: { $gt: reqAssign.startDatetime },
    });
    if (tgtOverlap) {
      violations.push('Your shift overlaps with a duty on the colleague’s schedule.');
    }

    const isValid = violations.length === 0;
    if (!isValid) {
      return sendError(res, `Shift swap constraint violation: ${violations.join('; ')}`, 422, { violations });
    }

    const swap = await ShiftSwapRequest.create({
      requester: requesterId,
      requesterAssignment: reqAssign._id,
      targetEmployee: targetEmployeeId,
      targetAssignment: tgtAssign._id,
      reason,
      status: 'pending_target',
      validationResult: {
        isValid: true,
        violations: [],
        checkedAt: new Date(),
      },
    });

    // Notify target employee
    await Notification.create({
      recipient: targetEmployeeId,
      type: 'swap_requested',
      title: 'Shift Swap Requested',
      message: `${req.user.firstName} ${req.user.lastName} requested to swap shifts with you for ${new Date(reqAssign.date).toDateString()}.`,
      relatedEntity: {
        entityType: 'ShiftSwapRequest',
        entityId: swap._id,
      },
      priority: 'medium',
    });

    const populated = await ShiftSwapRequest.findById(swap._id)
      .populate('requester', 'firstName lastName email')
      .populate('targetEmployee', 'firstName lastName email')
      .populate('requesterAssignment')
      .populate('targetAssignment');

    return sendCreated(res, populated, 'Shift swap request sent to peer.');
  } catch (error) {
    next(error);
  }
};

const respondToSwap = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { response, comment } = req.body; // 'accept' or 'reject'

    if (!['accept', 'reject'].includes(response)) {
      return sendError(res, 'Response must be "accept" or "reject".', 400);
    }

    const swap = await ShiftSwapRequest.findById(id).populate('requester', 'firstName lastName email');
    if (!swap) return sendNotFound(res, 'Shift swap request');

    if (swap.targetEmployee.toString() !== req.user._id.toString()) {
      return sendForbidden(res, 'Only the target employee can respond to this swap request.');
    }

    if (swap.status !== 'pending_target') {
      return sendError(res, `Cannot respond to a swap with status ${swap.status}.`, 400);
    }

    if (response === 'reject') {
      swap.status = 'rejected';
      swap.targetResponse = 'rejected';
      swap.targetRespondedAt = new Date();
      await swap.save();

      // Notify requester
      await Notification.create({
        recipient: swap.requester._id,
        type: 'swap_rejected',
        title: 'Shift Swap Declined',
        message: `${req.user.firstName} ${req.user.lastName} declined your shift swap request.`,
        relatedEntity: { entityType: 'ShiftSwapRequest', entityId: swap._id },
      });

      return sendSuccess(res, swap, 'Shift swap declined.');
    }

    // Accepted by peer -> escalate to manager
    swap.status = 'pending_manager';
    swap.targetResponse = 'accepted';
    swap.targetRespondedAt = new Date();
    await swap.save();

    // Notify requester
    await Notification.create({
      recipient: swap.requester._id,
      type: 'swap_accepted',
      title: 'Peer Accepted Shift Swap',
      message: `${req.user.firstName} ${req.user.lastName} accepted the shift swap. It is now pending manager approval.`,
      relatedEntity: { entityType: 'ShiftSwapRequest', entityId: swap._id },
    });

    // Notify managers
    const managers = await User.find({ role: { $in: ['admin', 'manager'] }, isActive: true });
    for (const m of managers) {
      await Notification.create({
        recipient: m._id,
        type: 'swap_requested',
        title: 'Shift Swap Awaiting Sign-off',
        message: `Shift swap between ${swap.requester.firstName} and ${req.user.firstName} accepted by both peers. Approval needed.`,
        relatedEntity: { entityType: 'ShiftSwapRequest', entityId: swap._id },
      });
    }

    return sendSuccess(res, swap, 'Shift swap accepted and forwarded to department manager.');
  } catch (error) {
    next(error);
  }
};

const reviewSwap = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { action, reviewComment } = req.body; // 'approve' or 'reject'

    if (!['approve', 'reject'].includes(action)) {
      return sendError(res, 'Action must be "approve" or "reject".', 400);
    }

    const swap = await ShiftSwapRequest.findById(id);
    if (!swap) return sendNotFound(res, 'Shift swap request');

    if (swap.status !== 'pending_manager') {
      return sendError(res, `Cannot review a swap with status ${swap.status}.`, 400);
    }

    if (action === 'reject') {
      swap.status = 'rejected';
      swap.reviewedBy = req.user._id;
      swap.reviewedAt = new Date();
      swap.reviewComment = reviewComment;
      await swap.save();

      // Notify both parties
      for (const uid of [swap.requester, swap.targetEmployee]) {
        await Notification.create({
          recipient: uid,
          type: 'swap_rejected',
          title: 'Shift Swap Rejected by Manager',
          message: `Your shift swap was rejected. Reason: ${reviewComment || 'Operational staffing needs'}.`,
          relatedEntity: { entityType: 'ShiftSwapRequest', entityId: swap._id },
        });
      }

      return sendSuccess(res, swap, 'Shift swap rejected by manager.');
    }

    // APPROVE: Atomically swap the two assignments
    const [reqAssign, tgtAssign] = await Promise.all([
      Assignment.findById(swap.requesterAssignment),
      Assignment.findById(swap.targetAssignment),
    ]);

    if (!reqAssign || !tgtAssign) {
      return sendError(res, 'One of the shift assignments no longer exists.', 404);
    }

    reqAssign.employee = swap.targetEmployee;
    reqAssign.status = 'swapped';
    reqAssign.isManuallyEdited = true;
    reqAssign.editedBy = req.user._id;
    reqAssign.editedAt = new Date();
    await reqAssign.save();

    tgtAssign.employee = swap.requester;
    tgtAssign.status = 'swapped';
    tgtAssign.isManuallyEdited = true;
    tgtAssign.editedBy = req.user._id;
    tgtAssign.editedAt = new Date();
    await tgtAssign.save();

    swap.status = 'approved';
    swap.reviewedBy = req.user._id;
    swap.reviewedAt = new Date();
    swap.reviewComment = reviewComment;
    await swap.save();

    // Notify both parties
    for (const uid of [swap.requester, swap.targetEmployee]) {
      await Notification.create({
        recipient: uid,
        type: 'swap_approved',
        title: 'Shift Swap Approved',
        message: 'Your shift swap request has been approved by the manager. Your updated schedule is now active.',
        relatedEntity: { entityType: 'ShiftSwapRequest', entityId: swap._id },
        priority: 'high',
      });
    }

    return sendSuccess(res, swap, 'Shift swap approved and schedule updated.');
  } catch (error) {
    next(error);
  }
};

module.exports = {
  getSwaps,
  createSwapRequest,
  respondToSwap,
  reviewSwap,
};
