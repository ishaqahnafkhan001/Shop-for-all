const mongoose = require('mongoose');
const {Schema} = mongoose;

const inventoryLogSchema = new Schema({

    shop_id: {
        immutable: true,
        type: Schema.Types.ObjectId,
        ref: 'Shop',
        required: true,
        index: true
    },

    productId: {
        type: Schema.Types.ObjectId,
        ref: 'Product',
        required: true
    },

    variantId: {
        type: Schema.Types.ObjectId,
        required: true
    },

    /**
     * 🔄 Change Info
     */
    change: {
        type: Number, // +10, -5
        required: true
    },

    type: {
        type: String,
        // FIX: Added 'RESTOCK'
        enum: ['ORDER', 'CANCEL', 'MANUAL', 'RETURN', 'RESTOCK'],
        required: true
    },

    referenceId: {
        type: Schema.Types.ObjectId // orderId, etc
    },

    /**
     * 📊 Snapshot
     */
    beforeStock: Number,
    afterStock: Number,

    /**
     * 👤 Actor
     */
    user: {
        type: Schema.Types.ObjectId,
        ref: 'User'
    },

    note: String,

    reason: {
        type: String,
        trim: true,
        default: ''
    },

    idempotencyKey: {
        type: String,
        trim: true
    }

}, {timestamps: true});


// 🔥 Indexes
inventoryLogSchema.index({productId: 1, createdAt: -1});
inventoryLogSchema.index({shop_id: 1, createdAt: -1});
inventoryLogSchema.index(
    { shop_id: 1, idempotencyKey: 1 },
    {
        unique: true,
        partialFilterExpression: { idempotencyKey: { $exists: true, $type: 'string' } }
    }
);

module.exports = mongoose.model('InventoryLog', inventoryLogSchema);
