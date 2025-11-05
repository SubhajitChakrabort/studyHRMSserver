const Student = require('../models/Student');
const User = require('../models/User');

exports.getStudentProfile = async (req, res) => {
    try {
        const student = await Student.findOne({ userId: req.params.userId });
        if (!student) {
            return res.status(404).json({ success: false, message: 'Student not found' });
        }
        res.json({ success: true, student });
    } catch (err) {
        console.error(err.message);
        res.status(500).send('Server Error');
    }
};

exports.updateStudentProfile = async (req, res) => {
    try {
        const { name, department, universityRollNo, batchYear } = req.body;
        
        let student = await Student.findOne({ userId: req.params.userId });
        if (!student) {
            return res.status(404).json({ success: false, message: 'Student not found' });
        }

        // Update fields
        if (name) student.name = name;
        if (department) student.department = department;
        if (universityRollNo) student.universityRollNo = universityRollNo;
        if (batchYear) student.batchYear = batchYear;
        
        if (req.file) {
            student.document = req.file.path;
        }

        await student.save();
        res.json({ success: true, student });
    } catch (err) {
        console.error(err.message);
        res.status(500).send('Server Error');
    }
};

exports.getAllStudents = async (req, res) => {
    try {
        const { department, batchYear } = req.query;
        
        // Build query
        const query = {};
        if (department) query.department = department;
        if (batchYear) query.batchYear = batchYear;
        
        const students = await Student.find(query)
            .select('-retinaData -document') // Exclude sensitive data
            .sort({ name: 1 });
            
        res.json({ success: true, students });
    } catch (err) {
        console.error(err.message);
        res.status(500).send('Server Error');
    }
};
