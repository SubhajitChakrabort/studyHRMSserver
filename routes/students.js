const express = require('express');
const router = express.Router();
const multer = require('multer');
const auth = require('../middleware/auth');
const studentController = require('../controllers/studentController');

// Configure multer for file uploads
const storage = multer.diskStorage({
    destination: function(req, file, cb) {
        cb(null, 'uploads/');
    },
    filename: function(req, file, cb) {
        cb(null, Date.now() + '-' + file.originalname);
    }
});

const upload = multer({ storage: storage });

// @route   GET api/students
// @desc    Get all students
// @access  Private (Admin)
router.get('/', auth, (req, res, next) => {
    // Check if user is admin
    if (req.user.role !== 'admin') {
        return res.status(403).json({ success: false, message: 'Not authorized' });
    }
    next();
}, studentController.getAllStudents);

// @route   GET api/students/:userId
// @desc    Get student profile
// @access  Private
router.get('/:userId', auth, studentController.getStudentProfile);

// @route   PUT api/students/:userId
// @desc    Update student profile
// @access  Private
router.put(
    '/:userId',
    auth,
    upload.single('document'),
    studentController.updateStudentProfile
);

module.exports = router;
