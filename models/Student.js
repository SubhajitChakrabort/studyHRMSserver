const mongoose = require('mongoose');

const studentSchema = new mongoose.Schema({
    userId: {
        type: String,
        required: true,
        unique: true,
        trim: true
    },
    name: {
        type: String,
        required: true,
        trim: true
    },
    department: {
        type: String,
        required: true,
        trim: true
    },
    universityRollNo: {
        type: String,
        required: true,
        unique: true,
        trim: true
    },
    batchYear: {
        type: Number,
        required: true
    },
    document: {
        type: String, // Path to the uploaded PDF
        required: true
    },
    retinaData: {
        type: String // This will store the retina scan data (optional)
    },
    createdAt: {
        type: Date,
        default: Date.now
    }
});

module.exports = mongoose.model('Student', studentSchema);
