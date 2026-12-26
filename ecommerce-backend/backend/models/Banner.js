const mongoose = require('mongoose');
const { Schema } = mongoose;

const bannerSchema = new Schema({
    // ✅ Ties the banner to a specific shop
    shop_id: {
        immutable: true,
        type: Schema.Types.ObjectId,
        ref: 'Shop',
        required: [true, 'A banner must belong to a shop'],
        index: true
    },
    title: {
        type: String,
        required: [true, 'Banner title is required'],
        trim: true
    },
    subtitle: {
        type: String,
        trim: true,
        maxlength: 240,
        default: ''
    },
    type: {
        type: String,
        enum: ['standard', 'scheduled_product'],
        default: 'standard',
        index: true
    },
    scheduledProduct: {
        type: Schema.Types.ObjectId,
        ref: 'Product',
        default: null,
        index: true
    },
    countdownEnabled: {
        type: Boolean,
        default: false
    },
    postLaunchBehavior: {
        type: String,
        enum: ['convert_to_product', 'hide_on_publish', 'keep_until_end'],
        default: 'convert_to_product'
    },
    postLaunchCtaText: {
        type: String,
        trim: true,
        maxlength: 60,
        default: 'View product'
    },
    // Changed from 'image' to 'images' as an Array of Strings
    images: {
        type: [String],
        validate: [v => v.length > 0, 'At least one banner image is required']
    },
    desktopImages: {
        type: [String],
        default: []
    },
    mobileImages: {
        type: [String],
        default: []
    },
    link: {
        type: String,
        default: '' // Optional: Redirect users to a specific product/category
    },
    startsAt: {
        type: Date,
        default: null,
        index: true
    },
    endsAt: {
        type: Date,
        default: null,
        index: true
    },
    isActive: {
        type: Boolean,
        default: true
    },
    planInactiveAt: {
        type: Date,
        default: null
    },
    planInactiveFor: {
        type: String,
        trim: true,
        lowercase: true,
        default: ''
    },
    planPreviousActive: {
        type: Boolean,
        default: false
    }
}, { timestamps: true });

bannerSchema.index({ shop_id: 1, isActive: 1, startsAt: 1, endsAt: 1, createdAt: -1 });
bannerSchema.index({ shop_id: 1, type: 1, scheduledProduct: 1 });

module.exports = mongoose.model('Banner', bannerSchema);
