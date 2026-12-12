const User = require('../models/User');
const ShopMembership = require('../models/ShopMembership');
const CustomerProfile = require('../models/CustomerProfile');
const StaffPermission = require('../models/StaffPermission');

const DEFAULT_PERMISSIONS = {
    overview: false,
    products: true,
    catalogTools: false,
    orders: true,
    returns: false,
    customers: false,
    privacyRequests: false,
    promotions: false,
    notifications: false,
    shipping: false,
    analytics: false,
    growthCenter: false,
    storeBuilder: false,
    settings: false,
    activityLogs: false,
    collectionsAi: false,
    productsSchedule: false,
    salesManage: false,
    bannersManage: false,
    inventoryAlertsManage: false,
    inventoryRead: false,
    inventoryManage: false,
    growthRead: false,
    purchaseOrdersRead: false,
    purchaseOrdersManage: false,
    purchaseOrdersReceive: false
};

const normalizeEmail = (email) => String(email || '').trim().toLowerCase();

const createMembershipArtifacts = async ({
                                             account,
                                             shopId,
                                             role,
                                             fullName,
                                             phone = '',
                                             staffTitle = '',
                                             staffNote = '',
                                             passwordHash,
                                             permissions,
                                             phoneVerified = false,
                                             phoneVerifiedAt = null,
                                             emailVerified = false,
                                             emailVerifiedAt = null,
                                             session
                                         }) => {
    const existingMembership = await ShopMembership.findOne({
        account_id: account._id,
        shop_id: shopId
    }).session(session || null);

    if (existingMembership) {
        throw new Error('This account is already registered in this shop.');
    }

    const [legacyUser] = await User.create([{
        account_id: account._id,
        fullName,
        email: account.email,
        phone,
        phoneVerified,
        phoneVerifiedAt,
        emailVerified,
        emailVerifiedAt,
        staffTitle,
        staffNote,
        password: passwordHash,
        role,
        shop_id: shopId,
        permissions: permissions || DEFAULT_PERMISSIONS
    }], { session });

    const [membership] = await ShopMembership.create([{
        account_id: account._id,
        shop_id: shopId,
        role,
        legacyUser_id: legacyUser._id
    }], { session });

    legacyUser.membership_id = membership._id;
    await legacyUser.save({ session });

    if (role === 'Customer') {
        await CustomerProfile.create([{
            account_id: account._id,
            membership_id: membership._id,
            shop_id: shopId,
            legacyUser_id: legacyUser._id,
            fullName,
            phone
        }], { session });
    }

    if (role === 'VendorStaff') {
        await StaffPermission.create([{
            account_id: account._id,
            membership_id: membership._id,
            shop_id: shopId,
            legacyUser_id: legacyUser._id,
            permissions: permissions || DEFAULT_PERMISSIONS
        }], { session });
    }

    return { legacyUser, membership };
};

module.exports = { DEFAULT_PERMISSIONS, normalizeEmail, createMembershipArtifacts };
