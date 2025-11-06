const express = require('express');
const router = express.Router();
const Student = require('../models/Student');
const User = require('../models/User');
const Attendance = require('../models/Attendance');
const path = require('path');
const fs = require('fs');
const http = require('http');
const https = require('https');
const adminAuth = require('../middleware/adminAuth');

// Get students with attendance
router.get('/students', adminAuth, async (req, res) => {
  try {
    const { department, batchYear } = req.query;
    
    // Build query
    const query = {};
    if (department) query.department = department;
    if (batchYear) query.batchYear = batchYear;
    
    // Get students with attendance stats and blocked status
    const students = await Student.aggregate([
      { $match: query },
      {
        $lookup: {
          from: 'attendances',
          localField: 'userId',
          foreignField: 'student',
          as: 'attendance'
        }
      },
      {
        $lookup: {
          from: 'users',
          localField: 'userId',
          foreignField: 'userId',
          as: 'user'
        }
      },
      {
        $project: {
          _id: 1,
          userId: 1,
          name: 1,
          universityRollNo: 1,
          department: 1,
          batchYear: 1,
          document: 1,
          totalDays: { $size: '$attendance' },
          presentDays: {
            $size: {
              $filter: {
                input: '$attendance',
                as: 'att',
                cond: { $eq: ['$$att.status', 'present'] }
              }
            }
          },
          blocked: {
            $ifNull: [{ $arrayElemAt: ['$user.blocked', 0] }, false]
          }
        }
      },
      {
        $project: {
          _id: 1,
          userId: 1,
          name: 1,
          universityRollNo: 1,
          department: 1,
          batchYear: 1,
          document: 1,
          blocked: 1,
          totalDays: 1,
          presentDays: 1,
          attendancePercentage: {
            $round: [
              {
                $cond: [
                  { $eq: ['$totalDays', 0] },
                  0,
                  { $multiply: [{ $divide: ['$presentDays', '$totalDays'] }, 100] }
                ]
              },
              2
            ]
          }
        }
      },
      { $sort: { name: 1 } }
    ]);

    res.json({ success: true, students });
  } catch (err) {
    console.error(err.message);
    res.status(500).json({ success: false, message: 'Server Error' });
  }
});

// Get filter options
router.get('/filters', adminAuth, async (req, res) => {
  try {
    const departments = await Student.distinct('department');
    const batchYears = await Student.distinct('batchYear');
    
    res.json({ 
      success: true,
      departments: departments.filter(Boolean).sort(),
      batchYears: batchYears.filter(Boolean).sort()
    });
  } catch (err) {
    console.error(err.message);
    res.status(500).json({ success: false, message: 'Server Error' });
  }
});

// Block user
router.post('/block/:userId', adminAuth, async (req, res) => {
  try {
    const { userId } = req.params;
    
    const user = await User.findOne({ userId });
    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found' });
    }

    if (user.role === 'admin') {
      return res.status(403).json({ success: false, message: 'Cannot block admin user' });
    }

    user.blocked = true;
    await user.save();

    res.json({ success: true, message: 'User blocked successfully' });
  } catch (err) {
    console.error(err.message);
    res.status(500).json({ success: false, message: 'Server Error' });
  }
});

// Unblock user
router.post('/unblock/:userId', adminAuth, async (req, res) => {
  try {
    const { userId } = req.params;
    
    const user = await User.findOne({ userId });
    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found' });
    }

    user.blocked = false;
    await user.save();

    res.json({ success: true, message: 'User unblocked successfully' });
  } catch (err) {
    console.error(err.message);
    res.status(500).json({ success: false, message: 'Server Error' });
  }
});

// Get user document
router.get('/document/:userId', adminAuth, async (req, res) => {
  try {
    const { userId } = req.params;
    console.log('Fetching document for userId:', userId);
    
    const student = await Student.findOne({ userId: decodeURIComponent(userId) });
    if (!student) {
      console.log('Student not found for userId:', userId);
      return res.status(404).json({ success: false, message: 'Student not found' });
    }

    if (!student.document) {
      console.log('Document not found for student:', student.name);
      return res.status(404).json({ success: false, message: 'Document not found for this student' });
    }

    // Normalize to absolute URL if stored as local uploads path
    const isAbsolute = /^https?:\/\//i.test(student.document);
    const normalizedUrl = isAbsolute 
      ? student.document 
      : `${req.protocol}://${req.get('host')}/${student.document.replace(/^\/?/, '')}`;

    console.log('Document URL found:', normalizedUrl);
    res.json({ 
      success: true, 
      documentUrl: normalizedUrl,
      fileName: student.name.replace(/\s+/g, '_') + '_document'
    });
  } catch (err) {
    console.error('Error in document route:', err.message);
    console.error('Stack:', err.stack);
    res.status(500).json({ success: false, message: 'Server Error: ' + err.message });
  }
});


// Stream user document with proper headers for inline PDF viewing
router.get('/document/stream/:userId', adminAuth, async (req, res) => {
  try {
    const { userId } = req.params;
    const student = await Student.findOne({ userId: decodeURIComponent(userId) });
    if (!student) {
      return res.status(404).json({ success: false, message: 'Student not found' });
    }

    if (!student.document) {
      return res.status(404).json({ success: false, message: 'Document not found for this student' });
    }

    // Set headers for inline viewing; determine mime type dynamically
    const originalExt = path.extname(student.document || '').toLowerCase();
    const ext = originalExt.replace('.', '') || 'pdf';
    const mimeByExt = {
      pdf: 'application/pdf',
      png: 'image/png',
      jpg: 'image/jpeg',
      jpeg: 'image/jpeg',
      webp: 'image/webp'
    };
    const fallbackMime = 'application/octet-stream';
    const fileName = (student.name || 'document').replace(/\s+/g, '_') + `_document.${ext}`;
    res.setHeader('Content-Disposition', `inline; filename="${fileName}"`);

    const isRemote = /^https?:\/\//i.test(student.document);
    if (isRemote) {
      const client = student.document.startsWith('https') ? https : http;
      client.get(student.document, (fileRes) => {
        if (fileRes.statusCode && fileRes.statusCode >= 400) {
          res.status(fileRes.statusCode).end();
          return;
        }
        // Prefer upstream content-type; else use guess from extension
        res.setHeader('Content-Type', fileRes.headers['content-type'] || mimeByExt[ext] || fallbackMime);
        fileRes.pipe(res);
      }).on('error', (err) => {
        console.error('Error streaming remote document:', err.message);
        res.status(500).end('Failed to stream remote document');
      });
      return;
    }

    // Local file path
    const absolutePath = path.resolve(path.join(__dirname, '..', student.document.replace(/^\/?/, '')));
    if (!fs.existsSync(absolutePath)) {
      return res.status(404).end('Local document not found');
    }
    res.setHeader('Content-Type', mimeByExt[ext] || fallbackMime);
    const stream = fs.createReadStream(absolutePath);
    stream.on('error', (err) => {
      console.error('Error reading local document:', err.message);
      res.status(500).end('Failed to read local document');
    });
    stream.pipe(res);
  } catch (err) {
    console.error('Error in document stream route:', err.message);
    res.status(500).json({ success: false, message: 'Server Error: ' + err.message });
  }
});

module.exports = router;
