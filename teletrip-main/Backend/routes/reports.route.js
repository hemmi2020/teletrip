const express = require('express');
const router = express.Router();
const { body, param, query } = require('express-validator');
const Booking = require('../models/booking.model');
const User = require('../models/user.model');
const ScheduledReport = require('../models/scheduledReport.model');
const { authenticateAdmin } = require('../middlewares/auth.middleware');
const { validateRequest } = require('../middlewares/validation.middleware');
const { pickAllowedFields } = require('../utils/querySanitizer.util');
const {
  computeNextRun,
  executeScheduledReport,
  renderReportEmailHtml,
  sendReportEmails
} = require('../services/scheduledReportRunner.service');

const SCHEDULED_REPORT_FIELDS = [
  'name',
  'reportType',
  'frequency',
  'time',
  'recipients',
  'format',
  'enabled'
];

const dateRangeValidation = [
  query('startDate').optional({ checkFalsy: true }).isISO8601().withMessage('Valid startDate is required'),
  query('endDate').optional({ checkFalsy: true }).isISO8601().withMessage('Valid endDate is required')
];

function parseDateRange(startDate, endDate) {
  const end = endDate ? new Date(endDate) : new Date();
  const start = startDate ? new Date(startDate) : new Date(end.getTime() - 30 * 24 * 60 * 60 * 1000);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
    return null;
  }
  return { start, end };
}

function getBookingAmount(b) {
  return Number(b?.pricing?.totalAmount ?? b?.totalAmount ?? 0) || 0;
}

// Generate revenue report
router.get('/revenue', authenticateAdmin, dateRangeValidation, validateRequest, async (req, res) => {
  try {
    const range = parseDateRange(req.query.startDate, req.query.endDate);
    if (!range) {
      return res.status(400).json({ success: false, message: 'Invalid date range' });
    }

    const bookings = await Booking.find({
      createdAt: { $gte: range.start, $lte: range.end },
      status: { $in: ['confirmed', 'completed'] }
    });

    const totalRevenue = bookings.reduce((sum, b) => sum + getBookingAmount(b), 0);
    const totalBookings = bookings.length;
    const avgOrderValue = totalBookings > 0 ? totalRevenue / totalBookings : 0;

    const byType = bookings.reduce((acc, b) => {
      const type = b.bookingType || b.type || 'hotel';
      if (!acc[type]) acc[type] = { type, count: 0, revenue: 0 };
      acc[type].count++;
      acc[type].revenue += getBookingAmount(b);
      return acc;
    }, {});

    res.json({
      success: true,
      data: {
        totalRevenue,
        totalBookings,
        avgOrderValue,
        byType: Object.values(byType)
      }
    });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Failed to generate revenue report' });
  }
});

// Generate user activity report
router.get('/user-activity', authenticateAdmin, dateRangeValidation, validateRequest, async (req, res) => {
  try {
    const range = parseDateRange(req.query.startDate, req.query.endDate);
    if (!range) {
      return res.status(400).json({ success: false, message: 'Invalid date range' });
    }

    const totalUsers = await User.countDocuments({ isDeleted: { $ne: true } });
    const activeUsers = await User.countDocuments({ status: 'active', isDeleted: { $ne: true } });
    const newUsers = await User.countDocuments({
      createdAt: { $gte: range.start, $lte: range.end },
      isDeleted: { $ne: true }
    });

    const activities = await Booking.find({
      createdAt: { $gte: range.start, $lte: range.end }
    })
      .populate('user', 'email fullname')
      .limit(100)
      .sort({ createdAt: -1 });

    res.json({
      success: true,
      data: {
        totalUsers,
        activeUsers,
        newUsers,
        activities: activities.map(a => ({
          userName: a.user?.email || 'Unknown',
          action: 'Booking Created',
          date: a.createdAt
        }))
      }
    });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Failed to generate user activity report' });
  }
});

// Generate booking analytics report
router.get('/booking-analytics', authenticateAdmin, dateRangeValidation, validateRequest, async (req, res) => {
  try {
    const range = parseDateRange(req.query.startDate, req.query.endDate);
    if (!range) {
      return res.status(400).json({ success: false, message: 'Invalid date range' });
    }

    const bookings = await Booking.find({
      createdAt: { $gte: range.start, $lte: range.end }
    });

    const totalBookings = bookings.length;
    const confirmed = bookings.filter(b => b.status === 'confirmed').length;
    const pending = bookings.filter(b => b.status === 'pending').length;
    const cancelled = bookings.filter(b => b.status === 'cancelled').length;

    const destinations = bookings.reduce((acc, b) => {
      const dest = b.hotelBooking?.hotelAddress?.city || 'Unknown';
      if (!acc[dest]) acc[dest] = { name: dest, count: 0, revenue: 0 };
      acc[dest].count++;
      acc[dest].revenue += getBookingAmount(b);
      return acc;
    }, {});

    const topDestinations = Object.values(destinations)
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 10);

    res.json({
      success: true,
      data: {
        totalBookings,
        confirmed,
        pending,
        cancelled,
        topDestinations
      }
    });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Failed to generate booking analytics report' });
  }
});

// Get scheduled reports
router.get('/scheduled', authenticateAdmin, async (req, res) => {
  try {
    const schedules = await ScheduledReport.find().sort({ createdAt: -1 });
    res.json({
      success: true,
      data: schedules
    });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Failed to fetch scheduled reports' });
  }
});

const createScheduledValidation = [
  body('name').isString().trim().isLength({ min: 1, max: 120 }).withMessage('Report name is required'),
  body('reportType').isIn(['revenue', 'user-activity', 'booking-analytics', 'custom']).withMessage('Invalid report type'),
  body('frequency').isIn(['daily', 'weekly', 'monthly']).withMessage('Invalid frequency'),
  body('time').isString().trim().notEmpty().withMessage('Schedule time is required'),
  body('recipients').isString().trim().notEmpty().withMessage('Recipients are required'),
  body('format').optional().isIn(['pdf', 'csv', 'excel']).withMessage('Invalid format'),
  body('enabled').optional().isBoolean()
];

const updateScheduledValidation = [
  param('id').isMongoId().withMessage('Valid schedule ID is required'),
  body('name').optional().isString().trim().isLength({ min: 1, max: 120 }),
  body('reportType').optional().isIn(['revenue', 'user-activity', 'booking-analytics', 'custom']),
  body('frequency').optional().isIn(['daily', 'weekly', 'monthly']),
  body('time').optional().isString().trim().notEmpty(),
  body('recipients').optional().isString().trim().notEmpty(),
  body('format').optional().isIn(['pdf', 'csv', 'excel']),
  body('enabled').optional().isBoolean()
];

// Create scheduled report
router.post('/scheduled', authenticateAdmin, createScheduledValidation, validateRequest, async (req, res) => {
  try {
    const payload = pickAllowedFields(req.body, SCHEDULED_REPORT_FIELDS);
    const schedule = new ScheduledReport({
      ...payload,
      createdBy: req.user._id || req.user.id,
      nextRun: computeNextRun(payload)
    });
    await schedule.save();
    res.status(201).json({
      success: true,
      data: schedule
    });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Failed to create scheduled report' });
  }
});

// Update scheduled report
router.put('/scheduled/:id', authenticateAdmin, updateScheduledValidation, validateRequest, async (req, res) => {
  try {
    const { id } = req.params;
    const updates = pickAllowedFields(req.body, SCHEDULED_REPORT_FIELDS);
    if (updates.time || updates.frequency || updates.enabled !== undefined) {
      const existing = await ScheduledReport.findById(id).lean();
      if (existing) {
        updates.nextRun = computeNextRun({
          time: updates.time || existing.time,
          frequency: updates.frequency || existing.frequency
        });
      }
    }
    const schedule = await ScheduledReport.findByIdAndUpdate(
      id,
      updates,
      { new: true, runValidators: true }
    );
    if (!schedule) {
      return res.status(404).json({ success: false, message: 'Schedule not found' });
    }
    res.json({
      success: true,
      data: schedule
    });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Failed to update scheduled report' });
  }
});

// Delete scheduled report
router.delete(
  '/scheduled/:id',
  authenticateAdmin,
  [param('id').isMongoId().withMessage('Valid schedule ID is required')],
  validateRequest,
  async (req, res) => {
    try {
      const { id } = req.params;
      const schedule = await ScheduledReport.findByIdAndDelete(id);
      if (!schedule) {
        return res.status(404).json({ success: false, message: 'Schedule not found' });
      }
      res.json({
        success: true,
        message: 'Schedule deleted'
      });
    } catch (error) {
      res.status(500).json({ success: false, message: 'Failed to delete scheduled report' });
    }
  }
);

// Manually trigger a scheduled report immediately
router.post(
  '/scheduled/:id/run-now',
  authenticateAdmin,
  [param('id').isMongoId().withMessage('Valid schedule ID is required')],
  validateRequest,
  async (req, res) => {
    try {
      const schedule = await ScheduledReport.findById(req.params.id).lean();
      if (!schedule) {
        return res.status(404).json({ success: false, message: 'Schedule not found' });
      }
      const result = await executeScheduledReport(schedule);
      res.json({
        success: true,
        message: `Report "${schedule.name}" sent to ${schedule.recipients}`,
        data: result
      });
    } catch (error) {
      res.status(500).json({ success: false, message: error.message || 'Failed to run scheduled report' });
    }
  }
);

// Email report
router.post(
  '/email',
  authenticateAdmin,
  [
    body('recipients').notEmpty().withMessage('Recipients are required')
  ],
  validateRequest,
  async (req, res) => {
    try {
      const { reportData, recipients } = req.body;
      const innerData = reportData?.data || reportData || {};
      const periodLabel = new Date().toISOString().split('T')[0];
      const html = renderReportEmailHtml('On-Demand Report', innerData.reportType || 'report', innerData, periodLabel);
      await sendReportEmails(recipients, `[Telitrip Report] On-Demand Summary (${periodLabel})`, html);
      res.json({
        success: true,
        message: 'Report sent successfully'
      });
    } catch (error) {
      res.status(500).json({ success: false, message: error.message || 'Failed to email report' });
    }
  }
);

// Generate invoice
router.get(
  '/invoice/:bookingId',
  authenticateAdmin,
  [param('bookingId').isMongoId().withMessage('Valid booking ID is required')],
  validateRequest,
  async (req, res) => {
    try {
      const { bookingId } = req.params;
      const booking = await Booking.findById(bookingId).populate('user');

      if (!booking) {
        return res.status(404).json({ success: false, message: 'Booking not found' });
      }

      const fullName = booking.user?.fullname
        ? `${booking.user.fullname.firstname || ''} ${booking.user.fullname.lastname || ''}`.trim()
        : 'Guest';

      res.json({
        success: true,
        data: {
          id: booking._id,
          bookingReference: booking.bookingReference,
          userName: fullName,
          userEmail: booking.user?.email,
          amount: getBookingAmount(booking),
          type: booking.bookingType || booking.type || 'Hotel Booking',
          createdAt: booking.createdAt
        }
      });
    } catch (error) {
      res.status(500).json({ success: false, message: 'Failed to generate invoice' });
    }
  }
);

module.exports = router;
