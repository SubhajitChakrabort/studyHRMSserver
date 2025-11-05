const Attendance = require('../models/Attendance');
const Student = require('../models/Student');
const User = require('../models/User');
const jwt = require('jsonwebtoken');

exports.markAttendance = async (req, res) => {
    try {
        const { checkIn, checkOut, status, retinaData } = req.body;
        
        // Get student ID from token
        const token = req.header('x-auth-token');
        if (!token) {
            return res.status(401).json({ success: false, message: 'No token, authorization denied' });
        }

        // Verify token and get user ID
        const decoded = jwt.verify(token, process.env.JWT_SECRET || 'your_jwt_secret');
        const userId = decoded.user.id;
        
        // Find user first, then find student by userId
        const user = await User.findById(userId);
        if (!user) {
            return res.status(404).json({ success: false, message: 'User not found' });
        }
        
        const student = await Student.findOne({ userId: user.userId });
        if (!student) {
            return res.status(404).json({ success: false, message: 'Student not found' });
        }

        // Check if attendance already marked for today
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        
        let attendance = await Attendance.findOne({
            student: student._id,
            date: { $gte: today }
        });

        const now = new Date();
        const checkInTime = new Date(checkIn || now);
        
        if (attendance) {
            // Update existing attendance (for check-out)
            if (checkOut) {
                attendance.checkOut = checkOut;
                // Calculate total hours worked
                const checkOutTime = new Date(checkOut);
                const hoursWorked = (checkOutTime - checkInTime) / (1000 * 60 * 60);
                
                // Update status based on hours worked
                if (hoursWorked < 4) {
                    attendance.status = 'half-day';
                } else if (checkInTime.getHours() > 9 || (checkInTime.getHours() === 9 && checkInTime.getMinutes() > 30)) {
                    attendance.status = 'late';
                } else {
                    attendance.status = 'present';
                }
                
                await attendance.save();
                return res.json({ success: true, attendance });
            }
            return res.status(400).json({ success: false, message: 'Attendance already marked for today' });
        } else {
            // Verify retina data if provided
            if (retinaData) {
                // In a real app, you would verify the retina scan data here
                // For demo purposes, we'll just check if the field exists
                if (!student.retinaData) {
                    return res.status(400).json({ 
                        success: false, 
                        message: 'No retina data registered for this student' 
                    });
                }
                // Here you would compare the retina scan with the stored one
                // const isMatch = await compareRetinaScans(student.retinaData, retinaData);
                // if (!isMatch) {
                //     return res.status(400).json({ success: false, message: 'Retina verification failed' });
                // }
            }
            
            // Determine status based on check-in time
            let attendanceStatus = 'present';
            if (checkInTime.getHours() > 9 || (checkInTime.getHours() === 9 && checkInTime.getMinutes() > 30)) {
                attendanceStatus = 'late';
            }

            // Create new attendance record
            attendance = new Attendance({
                student: student._id,
                date: today,
                checkIn: checkInTime,
                status: status || attendanceStatus,
                retinaVerified: !!retinaData
            });

            await attendance.save();
            
            // Update last activity timestamp in the token
            const newToken = jwt.sign(
                { 
                    user: {
                        id: user._id,
                        role: user.role,
                        lastActivity: Date.now()
                    }
                },
                process.env.JWT_SECRET || 'your_jwt_secret',
                { expiresIn: '8h' }
            );
            
            res.header('x-auth-token', newToken).json({ 
                success: true, 
                attendance,
                token: newToken
            });
        }
    } catch (err) {
        console.error(err.message);
        res.status(500).send('Server Error');
    }
};

exports.getAttendance = async (req, res) => {
    try {
        const { startDate, endDate } = req.query;
        
        // Get student ID from token
        const token = req.header('x-auth-token');
        if (!token) {
            return res.status(401).json({ success: false, message: 'No token, authorization denied' });
        }

        // Verify token and get user ID
        const decoded = jwt.verify(token, process.env.JWT_SECRET || 'your_jwt_secret');
        const userId = decoded.user.id;
        
        // Find user first, then find student by userId
        const user = await User.findById(userId);
        if (!user) {
            return res.status(404).json({ success: false, message: 'User not found' });
        }
        
        const student = await Student.findOne({ userId: user.userId });
        if (!student) {
            return res.status(404).json({ success: false, message: 'Student not found' });
        }

        // Build query
        const query = { student: student._id };
        
        if (startDate && endDate) {
            const start = new Date(startDate);
            const end = new Date(endDate);
            end.setHours(23, 59, 59, 999); // End of the day
            
            query.date = {
                $gte: start,
                $lte: end
            };
        }

        const attendance = await Attendance.find(query)
            .sort({ date: -1 })
            .populate('student', ['name', 'universityRollNo']);

        res.json({ success: true, attendance });
    } catch (err) {
        console.error(err.message);
        res.status(500).send('Server Error');
    }
};

exports.getAllAttendance = async (req, res) => {
    try {
        const { startDate, endDate, department, batchYear } = req.query;
        
        // Verify admin role
        const token = req.header('x-auth-token');
        if (!token) {
            return res.status(401).json({ success: false, message: 'No token, authorization denied' });
        }

        const decoded = jwt.verify(token, process.env.JWT_SECRET || 'your_jwt_secret');
        if (decoded.user.role !== 'admin') {
            return res.status(403).json({ success: false, message: 'Not authorized' });
        }
        
        // Build query
        const query = {};
        
        if (startDate && endDate) {
            const start = new Date(startDate);
            const end = new Date(endDate);
            end.setHours(23, 59, 59, 999); // End of the day
            
            query.date = {
                $gte: start,
                $lte: end
            };
        }

        // If department or batchYear is provided, find matching students first
        let studentQuery = {};
        if (department) studentQuery.department = department;
        if (batchYear) studentQuery.batchYear = batchYear;

        let attendance;
        
        if (Object.keys(studentQuery).length > 0) {
            const students = await Student.find(studentQuery).select('_id');
            const studentIds = students.map(s => s._id);
            query.student = { $in: studentIds };
        }
        
        attendance = await Attendance.find(query)
            .populate('student', ['name', 'universityRollNo', 'department', 'batchYear'])
            .sort({ date: -1 });

        res.json({ success: true, attendance });
    } catch (err) {
        console.error(err.message);
        res.status(500).send('Server Error');
    }
};
