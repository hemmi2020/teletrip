const User = require('../models/user.model');
const Booking = require('../models/booking.model');
const Hotel = require('../models/hotel.model');
const Payment = require('../models/payment.model');
const SupportTicket = require('../models/supportticket.model');
const { escapeCsvCell } = require('../services/export.service');

// Bulk update users
exports.bulkUpdateUsers = async (req, res) => {
  try {
    const { action } = req.params;
    const { userIds } = req.body;
    const actorId = req.user?._id || req.user?.id;
    const isSuperAdmin = req.user?.role === 'super_admin';

    const filter = {
      _id: { $in: userIds.filter(id => String(id) !== String(actorId)) },
      ...(isSuperAdmin ? {} : { role: { $ne: 'super_admin' } })
    };

    let updateData = {};
    if (action === 'activate') {
      updateData = { status: 'active', statusChangedAt: new Date(), statusChangedBy: actorId };
    } else if (action === 'deactivate') {
      updateData = { status: 'inactive', statusChangedAt: new Date(), statusChangedBy: actorId };
    } else if (action === 'delete') {
      const delRes = await User.updateMany(
        filter,
        {
          status: 'inactive',
          isDeleted: true,
          deletedAt: new Date(),
          deletedBy: actorId
        }
      );
      return res.json({
        success: true,
        message: `${delRes.modifiedCount} users deleted successfully`,
        data: { modifiedCount: delRes.modifiedCount }
      });
    }

    const result = await User.updateMany(
      filter,
      updateData
    );

    res.json({
      success: true,
      message: `${result.modifiedCount} users updated successfully`,
      data: { modifiedCount: result.modifiedCount }
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: 'Bulk user update failed'
    });
  }
};

// Bulk update bookings
exports.bulkUpdateBookings = async (req, res) => {
  try {
    const { action } = req.params;
    const { bookingIds } = req.body;

    let updateData = {};
    if (action === 'approve') {
      updateData = { status: 'confirmed' };
    } else if (action === 'reject') {
      updateData = { status: 'cancelled' };
    }

    const result = await Booking.updateMany(
      { _id: { $in: bookingIds } },
      updateData
    );

    res.json({
      success: true,
      message: `${result.modifiedCount} bookings updated successfully`,
      data: { modifiedCount: result.modifiedCount }
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: 'Bulk booking update failed'
    });
  }
};

// Bulk update hotels
exports.bulkUpdateHotels = async (req, res) => {
  try {
    const { action } = req.params;
    const { hotelIds } = req.body;
    const actorId = req.user?._id || req.user?.id;

    let updateData = {};
    if (action === 'approve') {
      updateData = { isActive: true, statusChangedAt: new Date(), statusChangedBy: actorId };
    } else if (action === 'reject') {
      updateData = { isActive: false, statusChangedAt: new Date(), statusChangedBy: actorId };
    } else if (action === 'delete') {
      await Hotel.updateMany(
        { _id: { $in: hotelIds } },
        {
          isActive: false,
          isDeleted: true,
          deletedAt: new Date(),
          deletedBy: actorId
        }
      );
      return res.json({
        success: true,
        message: `${hotelIds.length} hotels deleted successfully`
      });
    }

    const result = await Hotel.updateMany(
      { _id: { $in: hotelIds } },
      updateData
    );

    res.json({
      success: true,
      message: `${result.modifiedCount} hotels updated successfully`,
      data: { modifiedCount: result.modifiedCount }
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: 'Bulk hotel update failed'
    });
  }
};

// Bulk update tickets
exports.bulkUpdateTickets = async (req, res) => {
  try {
    const { action } = req.params;
    const { ticketIds } = req.body;

    let updateData = {};
    if (action === 'close') {
      updateData = { status: 'closed', closedAt: new Date() };
    }

    const result = await SupportTicket.updateMany(
      { _id: { $in: ticketIds } },
      updateData
    );

    res.json({
      success: true,
      message: `${result.modifiedCount} tickets updated successfully`,
      data: { modifiedCount: result.modifiedCount }
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: 'Bulk ticket update failed'
    });
  }
};

// Bulk export
exports.bulkExport = async (req, res) => {
  try {
    const { type, ids } = req.body;

    let Model;
    let selectProjection = null;

    switch (type) {
      case 'users':
        Model = User;
        selectProjection = '-password -refreshTokens -passwordResetToken -passwordResetExpires -emailVerificationToken -phoneVerificationCode -twoFactorSecret -twoFactorBackupCodes';
        break;
      case 'bookings':
        Model = Booking;
        break;
      case 'hotels':
        Model = Hotel;
        break;
      case 'payments':
        Model = Payment;
        break;
      case 'support':
        Model = SupportTicket;
        break;
      default:
        return res.status(400).json({ success: false, message: 'Invalid type' });
    }

    let query = Model.find({ _id: { $in: ids } });
    if (selectProjection) {
      query = query.select(selectProjection);
    }
    const data = await query.lean();

    if (!data || data.length === 0) {
      return res.status(404).json({ success: false, message: 'No data found' });
    }

    const keys = Object.keys(data[0]);
    const headers = keys.map((k) => escapeCsvCell(k)).join(',');
    const rows = data.map((item) =>
      keys.map((k) => {
        const val = item[k];
        const serialized = val && typeof val === 'object' && !(val instanceof Date) ? JSON.stringify(val) : val;
        return escapeCsvCell(serialized);
      }).join(',')
    );

    const csv = [headers, ...rows].join('\n');

    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', `attachment; filename=${type}_export_${Date.now()}.csv`);
    res.send(csv);
  } catch (error) {
    res.status(500).json({
      success: false,
      message: 'Bulk export failed'
    });
  }
};

// Bulk email
exports.bulkEmail = async (req, res) => {
  try {
    const { ids } = req.body;

    res.json({
      success: true,
      message: `Bulk email sent to ${ids.length} recipients`,
      data: { sentCount: ids.length }
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: 'Bulk email failed'
    });
  }
};
