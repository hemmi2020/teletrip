const express = require('express');
const router = express.Router();
const mongoose = require('mongoose');
const { param, query } = require('express-validator');
const Booking = require('../models/booking.model');
const Payment = require('../models/payment.model');
const { authenticateAdmin } = require('../middlewares/auth.middleware');
const { validateRequest } = require('../middlewares/validation.middleware');

const dateRangeValidation = [
  query('startDate').optional({ checkFalsy: true }).isISO8601().withMessage('Valid startDate is required'),
  query('endDate').optional({ checkFalsy: true }).isISO8601().withMessage('Valid endDate is required')
];

function getBookingAmount(b) {
  return Number(b?.pricing?.totalAmount ?? b?.totalAmount ?? 0) || 0;
}

// Financial overview
router.get('/overview', authenticateAdmin, dateRangeValidation, validateRequest, async (req, res) => {
  try {
    const { startDate, endDate } = req.query;
    const queryFilter = {};
    if (startDate || endDate) {
      queryFilter.createdAt = {};
      if (startDate) queryFilter.createdAt.$gte = new Date(startDate);
      if (endDate) queryFilter.createdAt.$lte = new Date(endDate);
    }

    const [payments, bookings] = await Promise.all([
      Payment.find(queryFilter),
      Booking.find(queryFilter)
    ]);

    const totalRevenue = payments.reduce((sum, p) => sum + (Number(p.amount) || 0), 0);
    const totalCost = bookings.reduce((sum, b) => sum + (Number(b.cost) || getBookingAmount(b) * 0.7), 0);
    const totalCommission = totalRevenue * 0.1;
    const totalRefunds = payments
      .filter(p => p.status === 'refunded')
      .reduce((sum, p) => sum + (Number(p.amount) || 0), 0);
    const netProfit = totalRevenue - totalCost - totalCommission - totalRefunds;

    const revenueByCategory = [
      { category: 'Hotels', amount: totalRevenue * 0.7, percentage: 70 },
      { category: 'Activities', amount: totalRevenue * 0.2, percentage: 20 },
      { category: 'Transfers', amount: totalRevenue * 0.1, percentage: 10 }
    ];

    res.json({
      success: true,
      data: {
        totalRevenue,
        netProfit,
        profitMargin: totalRevenue > 0 ? ((netProfit / totalRevenue) * 100).toFixed(2) : 0,
        totalCommission,
        commissionRate: 10,
        totalRefunds,
        refundCount: payments.filter(p => p.status === 'refunded').length,
        revenueGrowth: 15,
        revenueByCategory,
        taxableAmount: totalRevenue,
        taxRate: 17,
        taxAmount: totalRevenue * 0.17
      }
    });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Failed to retrieve financial overview' });
  }
});

// Get refunds
router.get(
  '/refunds',
  authenticateAdmin,
  [
    query('status').optional({ checkFalsy: true }).isIn(['all', 'pending', 'processed', 'failed', 'cancelled']).withMessage('Invalid refund status')
  ],
  validateRequest,
  async (req, res) => {
    try {
      const { status } = req.query;
      const queryFilter = { status: 'refunded' };
      if (status && status !== 'all') {
        queryFilter['refund.refundStatus'] = status;
      }

      const payments = await Payment.find(queryFilter)
        .populate('userId', 'fullname email')
        .lean();

      const validBookingIds = payments
        .map((p) => p.bookingId)
        .filter((id) => id && mongoose.Types.ObjectId.isValid(String(id)));
      let bookingRefMap = new Map();
      if (validBookingIds.length > 0) {
        const bookings = await Booking.find({ _id: { $in: validBookingIds } })
          .select('bookingReference')
          .lean();
        bookingRefMap = new Map(bookings.map((b) => [String(b._id), b.bookingReference]));
      }

      const refunds = payments.map(p => {
        const userName = p.userId?.fullname
          ? `${p.userId.fullname.firstname || ''} ${p.userId.fullname.lastname || ''}`.trim()
          : 'Unknown';
        const resolvedBookingRef = p.bookingId && typeof p.bookingId === 'object' && p.bookingId.bookingReference
          ? p.bookingId.bookingReference
          : (bookingRefMap.get(String(p.bookingId)) || (typeof p.bookingId === 'string' ? p.bookingId : p._id));
        return {
          id: p._id,
          bookingId: resolvedBookingRef,
          userName,
          amount: p.refund?.amount ?? p.refund?.refundAmount ?? p.amount,
          reason: p.refund?.reason || p.refund?.refundReason || p.refundReason || 'Customer request',
          status: p.refund?.refundStatus || p.refundStatus || 'pending'
        };
      });

      res.json({ success: true, data: refunds });
    } catch (error) {
      res.status(500).json({ success: false, message: 'Failed to retrieve refunds' });
    }
  }
);

// Process refund
router.post(
  '/refunds/:refundId/:action',
  authenticateAdmin,
  [
    param('refundId').isMongoId().withMessage('Valid refund payment ID is required'),
    param('action').isIn(['approve', 'reject']).withMessage('Action must be approve or reject')
  ],
  validateRequest,
  async (req, res) => {
    try {
      const { refundId, action } = req.params;
      const nextRefundStatus = action === 'approve' ? 'processed' : 'cancelled';
      const updated = await Payment.findByIdAndUpdate(
        refundId,
        {
          $set: {
            'refund.refundStatus': nextRefundStatus,
            'refund.refundedAt': action === 'approve' ? new Date() : undefined,
            'refund.refundedBy': req.user._id || req.user.id
          }
        },
        { new: true }
      );

      if (!updated) {
        return res.status(404).json({ success: false, message: 'Refund record not found' });
      }

      res.json({
        success: true,
        message: `Refund ${action}d`,
        data: { id: updated._id, refundStatus: updated.refund?.refundStatus || nextRefundStatus }
      });
    } catch (error) {
      res.status(500).json({ success: false, message: 'Failed to process refund' });
    }
  }
);

// Get commissions
router.get('/commissions', authenticateAdmin, async (req, res) => {
  try {
    const bookings = await Booking.find({ status: { $in: ['confirmed', 'completed'] } });

    const commissions = bookings.map(b => {
      const amount = getBookingAmount(b);
      return {
        id: b._id,
        bookingId: b.bookingReference || b._id,
        amount,
        rate: 10,
        commission: amount * 0.1,
        status: b.commissionPaid ? 'paid' : 'pending'
      };
    });

    const summary = {
      total: commissions.reduce((sum, c) => sum + c.commission, 0),
      paid: commissions.filter(c => c.status === 'paid').reduce((sum, c) => sum + c.commission, 0),
      pending: commissions.filter(c => c.status === 'pending').reduce((sum, c) => sum + c.commission, 0)
    };

    res.json({ success: true, data: { commissions, summary } });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Failed to retrieve commissions' });
  }
});

// Reconcile payments
router.post('/reconcile', authenticateAdmin, async (req, res) => {
  try {
    const payments = await Payment.find();

    const matched = payments.filter(p => p.status === 'completed').length;
    const unmatched = payments.filter(p => p.status === 'failed').length;
    const pending = payments.filter(p => p.status === 'pending').length;

    res.json({
      success: true,
      data: {
        matched,
        matchedAmount: payments.filter(p => p.status === 'completed').reduce((sum, p) => sum + (Number(p.amount) || 0), 0),
        unmatched,
        unmatchedAmount: payments.filter(p => p.status === 'failed').reduce((sum, p) => sum + (Number(p.amount) || 0), 0),
        pending,
        pendingAmount: payments.filter(p => p.status === 'pending').reduce((sum, p) => sum + (Number(p.amount) || 0), 0),
        discrepancies: []
      }
    });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Failed to reconcile payments' });
  }
});

// Financial forecast
router.get(
  '/forecast',
  authenticateAdmin,
  [
    query('period').optional({ checkFalsy: true }).isIn(['1month', '3months', '6months', '12months']).withMessage('Invalid period')
  ],
  validateRequest,
  async (req, res) => {
    try {
      const { period } = req.query;
      const months = period === '1month' ? 1 : period === '3months' ? 3 : period === '6months' ? 6 : 12;

      const chartData = Array.from({ length: months }, (_, i) => ({
        month: `Month ${i + 1}`,
        actual: Math.floor(Math.random() * 100000) + 50000,
        forecast: Math.floor(Math.random() * 120000) + 60000
      }));

      res.json({
        success: true,
        data: {
          projectedRevenue: 500000,
          revenueGrowth: 15,
          projectedProfit: 150000,
          profitGrowth: 12,
          confidence: 85,
          chartData
        }
      });
    } catch (error) {
      res.status(500).json({ success: false, message: 'Failed to generate forecast' });
    }
  }
);

module.exports = router;
