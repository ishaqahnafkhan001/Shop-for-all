const Joi = require('joi');

/**
 * Reusable MongoDB ObjectId validator
 */
const objectId = Joi.string().hex().length(24);

/**
 * Single order item
 */
const orderItemSchema = Joi.object({
    // Group membership, eligible options and fees are checked against the shop in priceLines.
    selection: Joi.object().unknown(true).optional(),
    productId: objectId.required().messages({
        'any.required': 'Product ID is required',
        'string.length': 'Product ID must be a valid ObjectId'
    }),
    variantId: objectId.required().messages({
        'any.required': 'Variant ID is required',
        'string.length': 'Variant ID must be a valid ObjectId'
    }),
    quantity: Joi.number().integer().min(1).required().messages({
        'any.required': 'Quantity is required',
        'number.min': 'Quantity must be at least 1',
        'number.integer': 'Quantity must be a whole number'
    })
});

/**
 * Shipping info
 */
const shippingSchema = Joi.object({
    method: Joi.string().valid('delivery').optional(),
    zone: Joi.string().trim().max(120).optional(),
    quoteToken: Joi.string().max(3000).optional(),
    address: Joi.object({
        fullName:    Joi.string().trim().min(2).required(),
        phone:       Joi.string().trim().min(11).required(),
        addressLine: Joi.string().trim().min(10).required(),
        city:        Joi.string().trim().required()
    }).required()
});

/**
 * Payment info
 */
const method = Joi.string().valid('COD').messages({ 'any.only': 'Only cash on delivery (COD) is supported.' });
const paymentSchema = Joi.object({ method: method.required() });
// The guest storefront historically omitted payment or used paymentMethod.
// Validate both aliases independently, even if another alias is present.
const guestPaymentSchema = Joi.object({ payment: paymentSchema, paymentMethod: method }).unknown(true);

const consentSchema = Joi.object({
    checkoutPolicyAccepted: Joi.boolean().valid(true).required(),
    marketingEmailOptIn: Joi.boolean().optional(),
    version: Joi.string().trim().max(80).allow('').optional()
}).required().messages({
    'any.required': 'Policy consent is required before checkout'
});

/**
 * Full create order schema (used in POST /api/orders)
 */
const createOrderSchema = Joi.object({
    items: Joi.array()
        .items(orderItemSchema)
        .min(1)
        .required()
        .messages({
            'array.min': 'Order must contain at least one item',
            'any.required': 'Items are required'
    }),
    shipping: shippingSchema.required(),
    checkoutQuote: Joi.string().max(1024).optional(),
    payment:  paymentSchema.required(),
    consent: consentSchema,
    checkoutSessionId: Joi.string().trim().min(12).max(120).required().messages({
        'any.required': 'Checkout phone verification is required'
    }),
    phoneVerificationToken: Joi.string().trim().min(20).max(200).required().messages({
        'any.required': 'Please verify your phone number before placing the order'
    }),
    promotionCode: Joi.string().trim().max(40).allow('').optional(),
    source: Joi.string().trim().max(80).allow('').optional(),
    idempotencyKey: Joi.string().trim().max(120).allow('').optional()
});

/**
 * Update order status schema (used in PATCH /api/admin/orders/:id/status)
 */
const updateOrderStatusSchema = Joi.object({
    expectedStatus: Joi.string().valid('Pending', 'Confirmed', 'Processing', 'Shipped', 'Delivered').optional(),
    status: Joi.string()
        .valid('Pending', 'Confirmed', 'Processing', 'Shipped', 'Delivered', 'Cancelled', 'Returned')
        .required()
        .messages({
            'any.required': 'Status is required',
            'any.only': 'Invalid status value'
        }),
    notifyCustomer: Joi.boolean().optional(),
    emailSubject: Joi.string().trim().max(160).allow('').optional(),
    emailMessage: Joi.string().trim().max(2000).allow('').optional()
});

module.exports = { createOrderSchema, guestPaymentSchema, updateOrderStatusSchema };
