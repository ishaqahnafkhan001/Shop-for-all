'use strict';

const multer = require('multer');
const images = ['image/jpeg', 'image/png', 'image/webp'];
const documentTypes = [...images, 'application/pdf'];

const inMemory = (files, fileSize, allow) => multer({
    storage: multer.memoryStorage(),
    limits: { files, fileSize: fileSize * 1024 * 1024, fields: 24, fieldSize: 64 * 1024, parts: 32 },
    fileFilter(req, file, done) {
        if (!allow(file)) return done(new Error('Unsupported private evidence format'));
        done(null, true);
    }
});

const parse = middleware => (req, res, next) => middleware(req, res, error => {
    if (error) return res.status(400).json({ success: false, error: 'Invalid evidence format or upload size.' });
    next();
});
const supportUpload = inMemory(6, 5, file => documentTypes.includes(file.mimetype));
const paymentUpload = parse(inMemory(1, 5, file => documentTypes.includes(file.mimetype)).single('screenshot'));
const returnProofUpload = parse(inMemory(4, 15, file => file.fieldname === 'proofVideo'
    ? file.mimetype === 'video/mp4' : images.includes(file.mimetype)).fields([
    { name: 'proofImages', maxCount: 3 }, { name: 'proofVideo', maxCount: 1 }
]));
const vendorNidUpload = parse(inMemory(2, 5, file => images.includes(file.mimetype)).fields([
    { name: 'nidFront', maxCount: 1 }, { name: 'nidBack', maxCount: 1 }
]));

module.exports = { supportUpload, paymentUpload, returnProofUpload, vendorNidUpload };
