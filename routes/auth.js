const express = require('express');
const router = express.Router();
const { check } = require('express-validator');
const multer = require('multer');
const auth = require('../middleware/auth');
const authController = require('../controllers/authController');
const { body } = require('express-validator');

// Use memory storage to parse form data first, then upload to Cloudinary in controller
const memoryStorage = multer.memoryStorage();
const upload = multer({ storage: memoryStorage });

// @route   POST api/auth/register
// @desc    Register user
// @access  Public
router.post(
    '/register',
    upload.single('document'),
    [
        check('userId', 'User ID is required').not().isEmpty(),
        check('password', 'Please enter a password with 6 or more characters').isLength({ min: 6 }),
        check('name', 'Name is required').not().isEmpty(),
        check('department', 'Department is required').not().isEmpty(),
        check('universityRollNo', 'University Roll No is required').not().isEmpty(),
        check('batchYear', 'Batch year is required').isNumeric()
    ],
    authController.register
);

// @route   POST api/auth/login
// @desc    Authenticate user & get token
// @access  Public
router.post(
    '/login',
    [
        check('userId', 'Please include a valid user ID').exists(),
        check('password', 'Password is required').exists()
    ],
    authController.login
);

// @route   GET api/auth
// @desc    Get user by token
// @access  Private
router.get('/', auth, authController.getUser);

// @route   POST api/auth/admin/login
// @desc    Authenticate admin & get token
// @access  Public
router.post(
  '/admin/login',
  [
    body('userId', 'User ID is required').not().isEmpty(),
    body('password', 'Password is required').exists()
  ],
  authController.adminLogin
);

module.exports = router;
