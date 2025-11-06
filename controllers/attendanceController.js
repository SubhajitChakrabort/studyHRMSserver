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
        const decoded = jwt.verify(token, process.env.JWT_SECRET || 'CITMCA2026MINORPROJECT');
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
                
                // Update student's attendance stats
                await updateStudentAttendanceStats(student._id);
                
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
            
            // Update student's attendance stats
            const updatedStats = await updateStudentAttendanceStats(student._id);
            
            // Update last activity timestamp in the token
            const newToken = jwt.sign(
                { 
                    user: {
                        id: user._id,
                        role: user.role,
                        lastActivity: Date.now(),
                        attendancePercentage: updatedStats.attendancePercentage,
                        presentDays: updatedStats.presentDays,
                        totalDays: updatedStats.totalDays
                    }
                },
                process.env.JWT_SECRET || 'CITMCA2026MINORPROJECT',
                { expiresIn: '8h' }
            );
            
            res.header('x-auth-token', newToken).json({ 
                success: true, 
                attendance,
                stats: updatedStats,
                token: newToken
            });
        }
    } catch (err) {
        console.error(err.message);
        res.status(500).send('Server Error');
    }
};

// Helper function to update student attendance stats
const updateStudentAttendanceStats = async (studentId) => {
    try {
        // Calculate attendance statistics from Attendance collection
        const stats = await Attendance.aggregate([
            {
                $match: { student: studentId }
            },
            {
                $group: {
                    _id: null,
                    totalDays: { $sum: 1 },
                    presentDays: {
                        $sum: {
                            $cond: [{ $in: ['$status', ['present', 'late']] }, 1, 0]
                        }
                    },
                    lateDays: {
                        $sum: {
                            $cond: [{ $eq: ['$status', 'late'] }, 1, 0]
                        }
                    },
                    halfDays: {
                        $sum: {
                            $cond: [{ $eq: ['$status', 'half-day'] }, 1, 0]
                        }
                    }
                }
            }
        ]);

        const statsData = stats[0] || { 
            totalDays: 0, 
            presentDays: 0, 
            lateDays: 0, 
            halfDays: 0 
        };

        // Calculate attendance percentage
        // Count half-days as 0.5 and present/late as 1
        const totalPresentDays = statsData.presentDays + (statsData.halfDays * 0.5);
        const attendancePercentage = statsData.totalDays > 0 
            ? Math.round((totalPresentDays / statsData.totalDays) * 100) 
            : 0;

        // Update the Student model with calculated stats
        await Student.findByIdAndUpdate(studentId, {
            presentDays: Math.round(totalPresentDays), // Round to nearest whole number
            totalDays: statsData.totalDays,
            attendancePercentage: attendancePercentage
        });

        return {
            totalDays: statsData.totalDays,
            presentDays: Math.round(totalPresentDays),
            lateDays: statsData.lateDays,
            halfDays: statsData.halfDays,
            attendancePercentage: attendancePercentage
        };
    } catch (error) {
        console.error('Error updating student attendance stats:', error);
        throw error;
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

        // Build date range query
        const dateQuery = {};
        if (startDate) {
            dateQuery.$gte = new Date(startDate);
        }
        if (endDate) {
            const end = new Date(endDate);
            end.setHours(23, 59, 59, 999);
            dateQuery.$lte = end;
        }

        // Get all attendance records for the student
        const attendance = await Attendance.aggregate([
            {
                $match: {
                    student: student._id,
                    ...(Object.keys(dateQuery).length > 0 && { date: dateQuery })
                }
            },
            {
                $lookup: {
                    from: 'students',
                    localField: 'student',
                    foreignField: '_id',
                    as: 'studentInfo'
                }
            },
            { $unwind: '$studentInfo' },
            {
                $project: {
                    _id: 1,
                    date: 1,
                    checkIn: 1,
                    checkOut: 1,
                    status: 1,
                    retinaVerified: 1,
                    studentName: '$studentInfo.name',
                    universityRollNo: '$studentInfo.universityRollNo',
                    department: '$studentInfo.department',
                    batchYear: '$studentInfo.batchYear'
                }
            },
            { $sort: { date: -1 } }
        ]);

        // Calculate attendance statistics
        const stats = await Attendance.aggregate([
            {
                $match: { student: student._id }
            },
            {
                $group: {
                    _id: null,
                    totalDays: { $sum: 1 },
                    presentDays: {
                        $sum: {
                            $cond: [{ $in: ['$status', ['present', 'late']] }, 1, 0]
                        }
                    },
                    lateDays: {
                        $sum: {
                            $cond: [{ $eq: ['$status', 'late'] }, 1, 0]
                        }
                    },
                    halfDays: {
                        $sum: {
                            $cond: [{ $eq: ['$status', 'half-day'] }, 1, 0]
                        }
                    }
                }
            }
        ]);

        const statsData = stats[0] || { 
            totalDays: 0, 
            presentDays: 0, 
            lateDays: 0, 
            halfDays: 0 
        };

        // Calculate attendance percentage
        const totalPresent = statsData.presentDays + (statsData.halfDays * 0.5);
        const attendancePercentage = statsData.totalDays > 0 
            ? Math.round((totalPresent / statsData.totalDays) * 100) 
            : 0;

        res.json({ 
            success: true, 
            attendance,
            stats: {
                totalDays: statsData.totalDays,
                presentDays: Math.round(totalPresent),
                lateDays: statsData.lateDays,
                halfDays: statsData.halfDays,
                attendancePercentage
            }
        });
    } catch (err) {
        console.error('Error in getAttendance:', err);
        res.status(500).json({ 
            success: false, 
            message: 'Server Error',
            error: process.env.NODE_ENV === 'development' ? err.message : undefined
        });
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

        const decoded = jwt.verify(token, process.env.JWT_SECRET || 'CITMCA2026MINORPROJECT');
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
            .populate('student', ['name', 'universityRollNo', 'department', 'batchYear', 'presentDays', 'totalDays', 'attendancePercentage'])
            .sort({ date: -1 });

        res.json({ success: true, attendance });
    } catch (err) {
        console.error(err.message);
        res.status(500).send('Server Error');
    }
};

// New function to sync all student attendance stats (useful for migration)
exports.syncAllStudentStats = async (req, res) => {
    try {
        // Verify admin role
        const token = req.header('x-auth-token');
        if (!token) {
            return res.status(401).json({ success: false, message: 'No token, authorization denied' });
        }

        const decoded = jwt.verify(token, process.env.JWT_SECRET || 'CITMCA2026MINORPROJECT');
        if (decoded.user.role !== 'admin') {
            return res.status(403).json({ success: false, message: 'Not authorized' });
        }

        const students = await Student.find({});
        let updatedCount = 0;

        for (const student of students) {
            try {
                await updateStudentAttendanceStats(student._id);
                updatedCount++;
            } catch (error) {
                console.error(`Error updating stats for student ${student.userId}:`, error);
            }
        }

        res.json({ 
            success: true, 
            message: `Successfully updated attendance stats for ${updatedCount} students` 
        });
    } catch (err) {
        console.error('Error in syncAllStudentStats:', err);
        res.status(500).json({ 
            success: false, 
            message: 'Server Error' 
        });
    }
};