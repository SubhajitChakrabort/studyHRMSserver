const cloudinary = require('cloudinary').v2;
const { CloudinaryStorage } = require('multer-storage-cloudinary');

// Configure Cloudinary
cloudinary.config({
  cloud_name: 'dqchvzeso',
  api_key: '798244387539599',
  api_secret: '0yfAu5oDhhuZQ7rAnXIRRCqfjFU'
});

// Create storage for different types of uploads
const createStorage = (folder) => {
  return new CloudinaryStorage({
    cloudinary: cloudinary,
    params: {
      folder: folder,
      allowed_formats: ['jpg', 'jpeg', 'png', 'gif', 'webp', 'mp4', 'mov', 'avi', 'pdf', 'doc', 'docx', 'txt', 'apk'],
      transformation: [
        { width: 1000, height: 1000, crop: 'limit' }, // Limit size for images
        { quality: 'auto:good' } // Optimize quality
      ]
    }
  });
};

module.exports = { cloudinary, createStorage };

