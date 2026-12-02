// CREATE THIS FILE: services/export.service.js

const ExcelJS = require('exceljs');
const moment = require('moment');
const userModel = require('../models/user.model');
const bookingModel = require('../models/booking.model');
const paymentModel = require('../models/payment.model');
const hotelModel = require('../models/hotel.model');

function escapeCsvCell(val) {
    let str = val === null || val === undefined ? '' : String(val);
    if (/^[=+\-@\t\r]/.test(str)) {
        str = `'${str}`;
    }
    return `"${str.replace(/"/g, '""')}"`;
}

function formatDateSafe(val, fmt = 'YYYY-MM-DD') {
    if (!val) return '';
    const m = moment(val);
    return m.isValid() ? m.format(fmt) : '';
}

function formatGuestsCount(booking) {
    const tg = booking?.guestInfo?.totalGuests;
    if (tg && typeof tg === 'object') {
        const total = (Number(tg.adults) || 0) + (Number(tg.children) || 0) + (Number(tg.infants) || 0);
        return total > 0 ? String(total) : 'N/A';
    }
    return booking?.guests ? String(booking.guests) : 'N/A';
}

class ExportService {
    
    // ========== MAIN EXPORT FUNCTION ==========
    async exportData(type, format, options = {}) {
        const { startDate, endDate } = options;
        
        switch (type) {
            case 'users':
                return await this.exportUsers(format, startDate, endDate);
            case 'bookings':
                return await this.exportBookings(format, startDate, endDate);
            case 'payments':
                return await this.exportPayments(format, startDate, endDate);
            case 'hotels':
                return await this.exportHotels(format, startDate, endDate);
            case 'summary':
                return await this.generateSummaryReport(format, startDate, endDate);
            default:
                throw new Error('Invalid export type');
        }
    }

    // ========== USER EXPORTS ==========
    async exportUsers(format, startDate, endDate) {
        const query = { isDeleted: { $ne: true } };
        if (startDate || endDate) {
            query.createdAt = {};
            if (startDate) query.createdAt.$gte = new Date(startDate);
            if (endDate) query.createdAt.$lte = new Date(endDate);
        }

        const users = await userModel.find(query)
            .select('fullname email phone dateOfBirth gender status createdAt')
            .lean();

        const filename = `users_export_${moment().format('YYYYMMDD_HHmmss')}`;

        switch (format) {
            case 'excel':
                return this.generateUsersExcel(users, filename);
            case 'csv':
            default:
                return this.generateUsersCSV(users, filename);
        }
    }

    generateUsersCSV(users, filename) {
        const headers = ['Name', 'Email', 'Phone', 'Date of Birth', 'Gender', 'Status', 'Registration Date'];
        
        let csv = headers.join(',') + '\n';
        
        users.forEach(user => {
            const statusLabel = user.status === 'active' ? 'Active' : (user.status || 'Inactive');
            const row = [
                escapeCsvCell(`${user.fullname?.firstname || ''} ${user.fullname?.lastname || ''}`.trim()),
                escapeCsvCell(user.email || ''),
                escapeCsvCell(user.phone || ''),
                escapeCsvCell(formatDateSafe(user.dateOfBirth, 'YYYY-MM-DD')),
                escapeCsvCell(user.gender || ''),
                escapeCsvCell(statusLabel),
                escapeCsvCell(formatDateSafe(user.createdAt, 'YYYY-MM-DD HH:mm:ss'))
            ];
            csv += row.join(',') + '\n';
        });

        return {
            data: csv,
            filename: `${filename}.csv`,
            contentType: 'text/csv'
        };
    }

    async generateUsersExcel(users, filename) {
        const workbook = new ExcelJS.Workbook();
        const worksheet = workbook.addWorksheet('Users');

        worksheet.columns = [
            { header: 'Name', key: 'name', width: 30 },
            { header: 'Email', key: 'email', width: 35 },
            { header: 'Phone', key: 'phone', width: 20 },
            { header: 'Date of Birth', key: 'dateOfBirth', width: 15 },
            { header: 'Gender', key: 'gender', width: 15 },
            { header: 'Status', key: 'status', width: 15 },
            { header: 'Registration Date', key: 'registrationDate', width: 20 }
        ];

        worksheet.getRow(1).font = { bold: true };
        worksheet.getRow(1).fill = {
            type: 'pattern',
            pattern: 'solid',
            fgColor: { argb: 'FFE0E0E0' }
        };

        users.forEach(user => {
            const statusLabel = user.status === 'active' ? 'Active' : (user.status || 'Inactive');
            worksheet.addRow({
                name: `${user.fullname?.firstname || ''} ${user.fullname?.lastname || ''}`.trim(),
                email: user.email,
                phone: user.phone || '',
                dateOfBirth: formatDateSafe(user.dateOfBirth, 'YYYY-MM-DD'),
                gender: user.gender || '',
                status: statusLabel,
                registrationDate: formatDateSafe(user.createdAt, 'YYYY-MM-DD HH:mm:ss')
            });
        });

        const buffer = await workbook.xlsx.writeBuffer();

        return {
            data: buffer,
            filename: `${filename}.xlsx`,
            contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
        };
    }

    // ========== BOOKING EXPORTS ==========
    async exportBookings(format, startDate, endDate) {
        const query = {};
        if (startDate || endDate) {
            query.createdAt = {};
            if (startDate) query.createdAt.$gte = new Date(startDate);
            if (endDate) query.createdAt.$lte = new Date(endDate);
        }

        const bookings = await bookingModel.find(query)
            .populate('user', 'fullname email')
            .lean();

        const filename = `bookings_export_${moment().format('YYYYMMDD_HHmmss')}`;

        switch (format) {
            case 'excel':
                return this.generateBookingsExcel(bookings, filename);
            case 'csv':
            default:
                return this.generateBookingsCSV(bookings, filename);
        }
    }

    generateBookingsCSV(bookings, filename) {
        const headers = [
            'Booking ID', 'Guest Name', 'Email', 'Hotel', 'Location',
            'Check-in', 'Check-out', 'Guests', 'Status', 'Total Amount', 'Booking Date'
        ];
        
        let csv = headers.join(',') + '\n';
        
        bookings.forEach(booking => {
            const owner = booking.user || booking.userId;
            const guestName = owner?.fullname
                ? `${owner.fullname.firstname || ''} ${owner.fullname.lastname || ''}`.trim()
                : (booking.guestInfo?.primaryGuest
                    ? `${booking.guestInfo.primaryGuest.firstName || ''} ${booking.guestInfo.primaryGuest.lastName || ''}`.trim()
                    : 'N/A');
            const email = owner?.email || booking.guestInfo?.primaryGuest?.email || 'N/A';
            const hotelName = booking.hotelBooking?.hotelName || booking.hotelName || 'N/A';
            const location = booking.hotelBooking?.hotelAddress?.city || booking.location || 'N/A';
            const checkIn = booking.hotelBooking?.checkIn || booking.checkIn;
            const checkOut = booking.hotelBooking?.checkOut || booking.checkOut;
            const totalAmount = booking.pricing?.totalAmount ?? booking.totalAmount ?? 0;

            const row = [
                escapeCsvCell(booking.bookingId || booking.bookingReference || booking._id),
                escapeCsvCell(guestName || 'N/A'),
                escapeCsvCell(email),
                escapeCsvCell(hotelName),
                escapeCsvCell(location),
                escapeCsvCell(formatDateSafe(checkIn, 'YYYY-MM-DD')),
                escapeCsvCell(formatDateSafe(checkOut, 'YYYY-MM-DD')),
                escapeCsvCell(formatGuestsCount(booking)),
                escapeCsvCell(booking.status || 'N/A'),
                escapeCsvCell(`PKR ${totalAmount}`),
                escapeCsvCell(formatDateSafe(booking.createdAt, 'YYYY-MM-DD HH:mm:ss'))
            ];
            csv += row.join(',') + '\n';
        });

        return {
            data: csv,
            filename: `${filename}.csv`,
            contentType: 'text/csv'
        };
    }

    async generateBookingsExcel(bookings, filename) {
        const workbook = new ExcelJS.Workbook();
        const worksheet = workbook.addWorksheet('Bookings');

        worksheet.columns = [
            { header: 'Booking ID', key: 'bookingId', width: 20 },
            { header: 'Guest Name', key: 'guestName', width: 25 },
            { header: 'Email', key: 'email', width: 30 },
            { header: 'Hotel', key: 'hotel', width: 30 },
            { header: 'Location', key: 'location', width: 20 },
            { header: 'Check-in', key: 'checkin', width: 15 },
            { header: 'Check-out', key: 'checkout', width: 15 },
            { header: 'Guests', key: 'guests', width: 10 },
            { header: 'Status', key: 'status', width: 15 },
            { header: 'Total Amount', key: 'amount', width: 15 },
            { header: 'Booking Date', key: 'bookingDate', width: 20 }
        ];

        worksheet.getRow(1).font = { bold: true };
        worksheet.getRow(1).fill = {
            type: 'pattern',
            pattern: 'solid',
            fgColor: { argb: 'FFE0E0E0' }
        };

        bookings.forEach(booking => {
            const owner = booking.user || booking.userId;
            const guestName = owner?.fullname
                ? `${owner.fullname.firstname || ''} ${owner.fullname.lastname || ''}`.trim()
                : (booking.guestInfo?.primaryGuest
                    ? `${booking.guestInfo.primaryGuest.firstName || ''} ${booking.guestInfo.primaryGuest.lastName || ''}`.trim()
                    : 'N/A');
            const email = owner?.email || booking.guestInfo?.primaryGuest?.email || 'N/A';
            const hotelName = booking.hotelBooking?.hotelName || booking.hotelName || 'N/A';
            const location = booking.hotelBooking?.hotelAddress?.city || booking.location || 'N/A';
            const checkIn = booking.hotelBooking?.checkIn || booking.checkIn;
            const checkOut = booking.hotelBooking?.checkOut || booking.checkOut;
            const totalAmount = booking.pricing?.totalAmount ?? booking.totalAmount ?? 0;

            worksheet.addRow({
                bookingId: booking.bookingId || booking.bookingReference || booking._id,
                guestName: guestName || 'N/A',
                email,
                hotel: hotelName,
                location,
                checkin: formatDateSafe(checkIn, 'YYYY-MM-DD'),
                checkout: formatDateSafe(checkOut, 'YYYY-MM-DD'),
                guests: formatGuestsCount(booking),
                status: booking.status || 'N/A',
                amount: `PKR ${totalAmount}`,
                bookingDate: formatDateSafe(booking.createdAt, 'YYYY-MM-DD HH:mm:ss')
            });
        });

        const buffer = await workbook.xlsx.writeBuffer();

        return {
            data: buffer,
            filename: `${filename}.xlsx`,
            contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
        };
    }

    // ========== PAYMENT EXPORTS ==========
    async exportPayments(format, startDate, endDate) {
        const query = {};
        if (startDate || endDate) {
            query.createdAt = {};
            if (startDate) query.createdAt.$gte = new Date(startDate);
            if (endDate) query.createdAt.$lte = new Date(endDate);
        }

        const payments = await paymentModel.find(query)
            .populate('userId', 'fullname email')
            .lean();

        const filename = `payments_export_${moment().format('YYYYMMDD_HHmmss')}`;

        switch (format) {
            case 'excel':
                return this.generatePaymentsExcel(payments, filename);
            case 'csv':
            default:
                return this.generatePaymentsCSV(payments, filename);
        }
    }

    generatePaymentsCSV(payments, filename) {
        const headers = [
            'Transaction ID', 'User Name', 'Email', 'Booking ID',
            'Amount', 'Payment Method', 'Status', 'Payment Date'
        ];
        
        let csv = headers.join(',') + '\n';
        
        payments.forEach(payment => {
            const userName = payment.userId?.fullname 
                ? `${payment.userId.fullname.firstname || ''} ${payment.userId.fullname.lastname || ''}`.trim()
                : 'N/A';
                
            const row = [
                escapeCsvCell(payment.transactionId || payment.paymentId || payment._id),
                escapeCsvCell(userName || 'N/A'),
                escapeCsvCell(payment.userId?.email || 'N/A'),
                escapeCsvCell(payment.bookingId?.bookingId || payment.bookingId || 'N/A'),
                escapeCsvCell(`PKR ${payment.amount || 0}`),
                escapeCsvCell(payment.paymentMethod || 'N/A'),
                escapeCsvCell(payment.status || 'N/A'),
                escapeCsvCell(formatDateSafe(payment.createdAt, 'YYYY-MM-DD HH:mm:ss'))
            ];
            csv += row.join(',') + '\n';
        });

        return {
            data: csv,
            filename: `${filename}.csv`,
            contentType: 'text/csv'
        };
    }

    async generatePaymentsExcel(payments, filename) {
        const workbook = new ExcelJS.Workbook();
        const worksheet = workbook.addWorksheet('Payments');

        worksheet.columns = [
            { header: 'Transaction ID', key: 'transactionId', width: 25 },
            { header: 'User Name', key: 'userName', width: 25 },
            { header: 'Email', key: 'email', width: 30 },
            { header: 'Booking ID', key: 'bookingId', width: 20 },
            { header: 'Amount', key: 'amount', width: 15 },
            { header: 'Payment Method', key: 'method', width: 20 },
            { header: 'Status', key: 'status', width: 15 },
            { header: 'Payment Date', key: 'paymentDate', width: 20 }
        ];

        worksheet.getRow(1).font = { bold: true };
        worksheet.getRow(1).fill = {
            type: 'pattern',
            pattern: 'solid',
            fgColor: { argb: 'FFE0E0E0' }
        };

        payments.forEach(payment => {
            const userName = payment.userId?.fullname 
                ? `${payment.userId.fullname.firstname || ''} ${payment.userId.fullname.lastname || ''}`.trim()
                : 'N/A';
                
            worksheet.addRow({
                transactionId: payment.transactionId || payment.paymentId || payment._id,
                userName: userName || 'N/A',
                email: payment.userId?.email || 'N/A',
                bookingId: payment.bookingId?.bookingId || payment.bookingId || 'N/A',
                amount: `PKR ${payment.amount || 0}`,
                method: payment.paymentMethod || 'N/A',
                status: payment.status || 'N/A',
                paymentDate: formatDateSafe(payment.createdAt, 'YYYY-MM-DD HH:mm:ss')
            });
        });

        const buffer = await workbook.xlsx.writeBuffer();

        return {
            data: buffer,
            filename: `${filename}.xlsx`,
            contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
        };
    }

    // ========== HOTEL EXPORTS ==========
    async exportHotels(format, startDate, endDate) {
        const query = { isDeleted: { $ne: true } };
        if (startDate || endDate) {
            query.createdAt = {};
            if (startDate) query.createdAt.$gte = new Date(startDate);
            if (endDate) query.createdAt.$lte = new Date(endDate);
        }

        const hotels = await hotelModel.find(query)
            .select('name location contactInfo rating isActive isFeatured createdAt')
            .lean();

        const filename = `hotels_export_${moment().format('YYYYMMDD_HHmmss')}`;

        switch (format) {
            case 'excel':
                return this.generateHotelsExcel(hotels, filename);
            case 'csv':
            default:
                return this.generateHotelsCSV(hotels, filename);
        }
    }

    generateHotelsCSV(hotels, filename) {
        const headers = ['Hotel Name', 'City', 'Country', 'Email', 'Phone', 'Rating', 'Status', 'Featured', 'Created Date'];
        let csv = headers.join(',') + '\n';

        hotels.forEach(hotel => {
            const row = [
                escapeCsvCell(hotel.name || ''),
                escapeCsvCell(hotel.location?.city || ''),
                escapeCsvCell(hotel.location?.country || ''),
                escapeCsvCell(hotel.contactInfo?.email || ''),
                escapeCsvCell(hotel.contactInfo?.phone || ''),
                escapeCsvCell(hotel.rating ?? 0),
                escapeCsvCell(hotel.isActive ? 'Active' : 'Inactive'),
                escapeCsvCell(hotel.isFeatured ? 'Yes' : 'No'),
                escapeCsvCell(formatDateSafe(hotel.createdAt, 'YYYY-MM-DD HH:mm:ss'))
            ];
            csv += row.join(',') + '\n';
        });

        return {
            data: csv,
            filename: `${filename}.csv`,
            contentType: 'text/csv'
        };
    }

    async generateHotelsExcel(hotels, filename) {
        const workbook = new ExcelJS.Workbook();
        const worksheet = workbook.addWorksheet('Hotels');

        worksheet.columns = [
            { header: 'Hotel Name', key: 'name', width: 30 },
            { header: 'City', key: 'city', width: 20 },
            { header: 'Country', key: 'country', width: 20 },
            { header: 'Email', key: 'email', width: 30 },
            { header: 'Phone', key: 'phone', width: 20 },
            { header: 'Rating', key: 'rating', width: 10 },
            { header: 'Status', key: 'status', width: 15 },
            { header: 'Featured', key: 'featured', width: 12 },
            { header: 'Created Date', key: 'createdDate', width: 20 }
        ];

        worksheet.getRow(1).font = { bold: true };
        worksheet.getRow(1).fill = {
            type: 'pattern',
            pattern: 'solid',
            fgColor: { argb: 'FFE0E0E0' }
        };

        hotels.forEach(hotel => {
            worksheet.addRow({
                name: hotel.name || '',
                city: hotel.location?.city || '',
                country: hotel.location?.country || '',
                email: hotel.contactInfo?.email || '',
                phone: hotel.contactInfo?.phone || '',
                rating: hotel.rating ?? 0,
                status: hotel.isActive ? 'Active' : 'Inactive',
                featured: hotel.isFeatured ? 'Yes' : 'No',
                createdDate: formatDateSafe(hotel.createdAt, 'YYYY-MM-DD HH:mm:ss')
            });
        });

        const buffer = await workbook.xlsx.writeBuffer();

        return {
            data: buffer,
            filename: `${filename}.xlsx`,
            contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
        };
    }

    // ========== SUMMARY REPORTS ==========
    async generateSummaryReport(format, startDate, endDate) {
        const dateFilter = {};
        if (startDate || endDate) {
            dateFilter.createdAt = {};
            if (startDate) dateFilter.createdAt.$gte = new Date(startDate);
            if (endDate) dateFilter.createdAt.$lte = new Date(endDate);
        }

        const [userStats, bookingStats, paymentStats] = await Promise.all([
            userModel.aggregate([
                { $match: dateFilter },
                {
                    $group: {
                        _id: null,
                        totalUsers: { $sum: 1 },
                        activeUsers: { $sum: { $cond: [{ $eq: ['$status', 'active'] }, 1, 0] } }
                    }
                }
            ]),
            bookingModel.aggregate([
                { $match: dateFilter },
                {
                    $group: {
                        _id: null,
                        totalBookings: { $sum: 1 },
                        totalRevenue: {
                            $sum: {
                                $ifNull: [
                                    '$pricing.totalAmount',
                                    { $ifNull: ['$totalAmount', 0] }
                                ]
                            }
                        }
                    }
                }
            ]),
            paymentModel.aggregate([
                { $match: dateFilter },
                {
                    $group: {
                        _id: null,
                        totalPayments: { $sum: 1 },
                        totalPaid: { $sum: '$amount' }
                    }
                }
            ])
        ]);

        const summary = {
            totalUsers: userStats[0]?.totalUsers || 0,
            activeUsers: userStats[0]?.activeUsers || 0,
            totalBookings: bookingStats[0]?.totalBookings || 0,
            totalRevenue: bookingStats[0]?.totalRevenue || 0,
            totalPayments: paymentStats[0]?.totalPayments || 0,
            totalPaid: paymentStats[0]?.totalPaid || 0
        };

        const filename = `summary_report_${moment().format('YYYYMMDD_HHmmss')}`;

        if (format === 'excel') {
            const workbook = new ExcelJS.Workbook();
            const worksheet = workbook.addWorksheet('Summary');

            worksheet.columns = [
                { header: 'Metric', key: 'metric', width: 30 },
                { header: 'Value', key: 'value', width: 20 }
            ];

            worksheet.getRow(1).font = { bold: true };
            worksheet.getRow(1).fill = {
                type: 'pattern',
                pattern: 'solid',
                fgColor: { argb: 'FFE0E0E0' }
            };

            worksheet.addRow({ metric: 'Total Users', value: summary.totalUsers });
            worksheet.addRow({ metric: 'Active Users', value: summary.activeUsers });
            worksheet.addRow({ metric: 'Total Bookings', value: summary.totalBookings });
            worksheet.addRow({ metric: 'Total Revenue', value: `PKR ${summary.totalRevenue}` });
            worksheet.addRow({ metric: 'Total Payments', value: summary.totalPayments });
            worksheet.addRow({ metric: 'Total Paid', value: `PKR ${summary.totalPaid}` });

            const buffer = await workbook.xlsx.writeBuffer();

            return {
                data: buffer,
                filename: `${filename}.xlsx`,
                contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
            };
        } else {
            // CSV
            const headers = ['Metric', 'Value'];
            let csv = headers.join(',') + '\n';
            csv += `${escapeCsvCell('Total Users')},${escapeCsvCell(summary.totalUsers)}\n`;
            csv += `${escapeCsvCell('Active Users')},${escapeCsvCell(summary.activeUsers)}\n`;
            csv += `${escapeCsvCell('Total Bookings')},${escapeCsvCell(summary.totalBookings)}\n`;
            csv += `${escapeCsvCell('Total Revenue')},${escapeCsvCell(`PKR ${summary.totalRevenue}`)}\n`;
            csv += `${escapeCsvCell('Total Payments')},${escapeCsvCell(summary.totalPayments)}\n`;
            csv += `${escapeCsvCell('Total Paid')},${escapeCsvCell(`PKR ${summary.totalPaid}`)}\n`;

            return {
                data: csv,
                filename: `${filename}.csv`,
                contentType: 'text/csv'
            };
        }
    }
}

module.exports = new ExportService();
module.exports.escapeCsvCell = escapeCsvCell;
