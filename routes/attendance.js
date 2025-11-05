const express = require('express');
const router = express.Router();
const { check } = require('express-validator');
const auth = require('../middleware/auth');
const attendanceController = require('../controllers/attendanceController');

// @route   POST api/attendance
// @desc    Mark attendance
// @access  Private
router.post(
    '/',
    auth,
    [
        check('checkIn', 'Check-in time is required').not().isEmpty()
    ],
    attendanceController.markAttendance
);

// @route   GET api/attendance
// @desc    Get attendance for a student
// @access  Private
router.get(
    '/',
    auth,
    attendanceController.getAttendance
);

// @route   GET api/attendance/all
// @desc    Get all attendance (for admin)
// @access  Private (Admin only)
router.get(
    '/all',
    auth,
    (req, res, next) => {
        // Check if user is admin
        if (req.user.role !== 'admin') {
            return res.status(403).json({ success: false, message: 'Not authorized' });
        }
        next();
    },
    attendanceController.getAllAttendance
);

module.exports = router;
