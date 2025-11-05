const User = require('../models/User');
const Student = require('../models/Student');
const jwt = require('jsonwebtoken');
const { cloudinary } = require('../config/cloudinary');
const streamifier = require('streamifier');

// Admin credentials
const ADMIN_CREDENTIALS = {
  userId: 'admin@123',
  password: 'admin123'
};

exports.register = async (req, res) => {
    try {
        const { userId, password, name, department, universityRollNo, batchYear } = req.body;

        // Check if user already exists
        let user = await User.findOne({ userId });
        if (user) {
            return res.status(400).json({ success: false, message: 'User already exists' });
        }

        // Create user
        user = new User({
            userId,
            password,
            role: 'student'
        });

        await user.save();

        if (!req.file) {
            return res.status(400).json({ success: false, message: 'Document file is required' });
        }

        // Sanitize folder name: remove special characters and spaces
        const folderName = name.replace(/[^a-zA-Z0-9]/g, '_').toLowerCase();
        const folder = `users/${folderName}`;

        // Upload file to Cloudinary
        let cloudinaryResult;
        try {
            // Determine resource type based on file extension
            const fileExtension = req.file.originalname.split('.').pop().toLowerCase();
            const isImage = ['jpg', 'jpeg', 'png', 'gif', 'webp'].includes(fileExtension);
            const isVideo = ['mp4', 'mov', 'avi'].includes(fileExtension);
            
            let resourceType = 'raw'; // Default for PDFs and documents
            if (isImage) resourceType = 'image';
            else if (isVideo) resourceType = 'video';
            
            // Upload options
            const uploadOptions = {
                folder: folder,
                resource_type: resourceType,
                public_id: `${Date.now()}-${req.file.originalname.replace(/[^a-zA-Z0-9.]/g, '_')}`,
            };
            
            // Add transformations only for images
            if (isImage) {
                uploadOptions.transformation = [
                    { width: 1000, height: 1000, crop: 'limit' },
                    { quality: 'auto:good' }
                ];
            }
            
            // Convert buffer to stream and upload to Cloudinary
            cloudinaryResult = await new Promise((resolve, reject) => {
                const uploadStream = cloudinary.uploader.upload_stream(
                    uploadOptions,
                    (error, result) => {
                        if (error) reject(error);
                        else resolve(result);
                    }
                );
                streamifier.createReadStream(req.file.buffer).pipe(uploadStream);
            });
        } catch (uploadError) {
            console.error('Cloudinary upload error:', uploadError);
            return res.status(500).json({ success: false, message: 'Failed to upload document to cloud storage' });
        }

        // Create student profile with the Cloudinary URL
        const studentData = {
            userId,
            name,
            department,
            universityRollNo,
            batchYear,
            document: cloudinaryResult.secure_url // Store the Cloudinary URL
        };
        
        // Only add retinaData if it exists in the request
        if (req.body.retinaData) {
            studentData.retinaData = req.body.retinaData;
        }
        
        const student = new Student(studentData);

        await student.save();

        // Create token
        const payload = {
            user: {
                id: user.id,
                role: user.role
            }
        };

        jwt.sign(
            payload,
            process.env.JWT_SECRET || 'CITMCA2026MINORPROJECT',
            { expiresIn: '5h' },
            (err, token) => {
                if (err) throw err;
                res.json({ token });
            }
        );
    } catch (err) {
        console.error(err.message);
        res.status(500).send('Server error');
    }
};

exports.login = async (req, res) => {
    try {
        const { userId, password, retinaData } = req.body;

        // Check if user exists
        const user = await User.findOne({ userId });
        if (!user) {
            return res.status(400).json({ success: false, message: 'Invalid credentials' });
        }

        // Check if user is blocked
        if (user.blocked) {
            return res.status(403).json({ success: false, message: 'Your account has been blocked. Please contact administrator.' });
        }

        // Check password
        const isMatch = await user.matchPassword(password);
        if (!isMatch) {
            return res.status(400).json({ success: false, message: 'Invalid credentials' });
        }

        // Verify retina scan (in a real app, you'd have proper retina verification)
        const student = await Student.findOne({ userId });
        if (!student) {
            return res.status(400).json({ success: false, message: 'Student profile not found' });
        }

        // In a real app, you'd verify the retina scan data here
        const isRetinaVerified = true; // This would be replaced with actual retina verification

        if (!isRetinaVerified) {
            return res.status(400).json({ 
                success: false, 
                message: 'Retina verification failed',
                requiresRetry: true
            });
        }

        // Create token
        const payload = {
            user: {
                id: user.id,
                role: user.role
            }
        };

        jwt.sign(
            payload,
            process.env.JWT_SECRET || 'CITMCA2026MINORPROJECT',
            { expiresIn: '5h' },
            (err, token) => {
                if (err) throw err;
                res.json({ 
                    success: true,
                    token,
                    user: {
                        id: user._id,
                        userId: user.userId,
                        role: user.role,
                        name: student.name,
                        universityRollNo: student.universityRollNo
                    }
                });
            }
        );
    } catch (err) {
        console.error(err.message);
        res.status(500).send('Server error');
    }
};

exports.getUser = async (req, res) => {
    try {
        const user = await User.findById(req.user.id).select('-password');
        if (!user) {
            return res.status(404).json({ success: false, message: 'User not found' });
        }
        
        // If user is a student, get student profile
        if (user.role === 'student') {
            const student = await Student.findOne({ userId: user.userId });
            if (!student) {
                return res.status(404).json({ success: false, message: 'Student profile not found' });
            }
            return res.json({ 
                success: true, 
                user: {
                    id: user._id,
                    userId: user.userId,
                    role: user.role,
                    name: student.name,
                    universityRollNo: student.universityRollNo,
                    department: student.department,
                    batchYear: student.batchYear,
                    profile: student
                }
            });
        }
        
        // For admin users
        res.json({ 
            success: true, 
            user: {
                id: user._id,
                userId: user.userId,
                role: user.role
            }
        });
    } catch (err) {
        console.error(err.message);
        res.status(500).send('Server error');
    }
};

// @desc    Admin login
// @route   POST /api/auth/admin/login
// @access  Public
exports.adminLogin = async (req, res) => {
    const { userId, password } = req.body;

    try {
        // Check if admin credentials match
        if (userId !== ADMIN_CREDENTIALS.userId || password !== ADMIN_CREDENTIALS.password) {
            return res.status(400).json({ 
                success: false, 
                message: 'Invalid credentials' 
            });
        }

        // Check if admin user exists in database, if not create one
        let adminUser = await User.findOne({ userId: ADMIN_CREDENTIALS.userId });
        if (!adminUser) {
            adminUser = new User({
                userId: ADMIN_CREDENTIALS.userId,
                password: ADMIN_CREDENTIALS.password,
                role: 'admin'
            });
            await adminUser.save();
        }

        // Create JWT payload
        const payload = {
            user: {
                id: adminUser._id,
                role: 'admin'
            }
        };

        // Sign token
        jwt.sign(
            payload,
            process.env.JWT_SECRET || 'CITMCA2026MINORPROJECT',
            { expiresIn: '8h' },
            (err, token) => {
                if (err) throw err;
                res.json({ 
                    success: true, 
                    token,
                    user: {
                        id: adminUser._id,
                        userId: ADMIN_CREDENTIALS.userId,
                        role: 'admin'
                    }
                });
            }
        );
    } catch (err) {
        console.error(err.message);
        res.status(500).send('Server error');
    }
};
