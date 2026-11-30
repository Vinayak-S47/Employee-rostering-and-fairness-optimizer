// src/controllers/availabilityController.js
const Availability = require('../models/Availability');
const EmployeeProfile = require('../models/EmployeeProfile');
const { sendSuccess, sendCreated, sendError, sendNotFound } = require('../utils/apiResponse');

const getMyAvailability = async (req, res, next) => {
  try {
    const { weekStartDate } = req.query;
    const filter = { employee: req.user._id };
    if (weekStartDate) {
      filter.weekStartDate = new Date(weekStartDate);
    }

    const records = await Availability.find(filter).sort({ weekStartDate: -1 }).limit(10);
    return sendSuccess(res, records);
  } catch (error) {
    next(error);
  }
};

const submitAvailability = async (req, res, next) => {
  try {
    const { weekStartDate, unavailableDates = [], slots = [], status = 'submitted' } = req.body;
    if (!weekStartDate) {
      return sendError(res, 'Week start date is required.', 400);
    }

    const start = new Date(weekStartDate);

    const record = await Availability.findOneAndUpdate(
      { employee: req.user._id, weekStartDate: start },
      {
        employee: req.user._id,
        weekStartDate: start,
        slots,
        unavailableDates: unavailableDates.map((d) => new Date(d)),
        submittedAt: new Date(),
        status,
      },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );

    return sendSuccess(res, record, 'Availability updated successfully.');
  } catch (error) {
    next(error);
  }
};

const getDepartmentAvailability = async (req, res, next) => {
  try {
    const { departmentId, weekStartDate } = req.query;
    if (!weekStartDate) {
      return sendError(res, 'Week start date is required.', 400);
    }

    let userIds = [];
    if (departmentId) {
      const profiles = await EmployeeProfile.find({
        $or: [{ department: departmentId }, { eligibleDepartments: departmentId }],
      }).select('user');
      userIds = profiles.map((p) => p.user);
    }

    const filter = { weekStartDate: new Date(weekStartDate) };
    if (userIds.length > 0) {
      filter.employee = { $in: userIds };
    }

    const availabilityList = await Availability.find(filter).populate('employee', 'firstName lastName email employeeId');
    return sendSuccess(res, availabilityList);
  } catch (error) {
    next(error);
  }
};

module.exports = {
  getMyAvailability,
  submitAvailability,
  getDepartmentAvailability,
};
