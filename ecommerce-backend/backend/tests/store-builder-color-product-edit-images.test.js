const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const test = require('node:test');
const { ensureStorefrontThemeDependency } = require('./helpers/ensureStorefrontThemeDependency');

const backendRoot = path.resolve(__dirname, '..');
const repoRoot = path.resolve(backendRoot, '../..');
const readBackend = (file) => fs.readFileSync(path.join(backendRoot, file), 'utf8');
const readRepo = (file) => fs.readFileSync(path.join(repoRoot, file), 'utf8');
const importStorefrontTheme = () => {
    ensureStorefrontThemeDependency(repoRoot);
    return import(pathToFileURL(path.join(repoRoot, 'ecommerce-storefront/src/lib/theme.js')).href);
};

test('store builder color controls are centralized in the Colors panel', () => {
    const storeBuilderPage = readRepo('ecommerce-admin/src/pages/dashboard/StoreBuilder/StoreBuilderPage.jsx');
    const colorConfig = readRepo('ecommerce-admin/src/pages/dashboard/StoreBuilder/storeBuilderColorConfig.js');
    const colorState = readRepo('ecommerce-admin/src/pages/dashboard/StoreBuilder/storeBuilderColorState.js');
    const colorEditor = readRepo('ecommerce-admin/src/pages/dashboard/StoreBuilder/editors/ColorEditor.jsx');
    const productPanel = readRepo('ecommerce-admin/src/pages/dashboard/StoreBuilder/editors/ProductCardsEditor.jsx');

    assert.match(colorEditor, /Quick Setup/);
    assert.match(colorEditor, /Section Colors/);
    assert.match(colorEditor, /Advanced Colors/);
    assert.match(colorConfig, /Product Cards/);
    assert.match(colorConfig, /productCard\.addToCartBackground/);
    assert.match(colorConfig, /productCard\.buyNowBackground/);
    assert.match(colorConfig, /productCard\.stockBackground/);
    assert.match(colorConfig, /productCard\.stockText/);
    assert.match(colorConfig, /productCard\.variantChipSelectedText/);
    assert.match(colorState, /footerBackground:\s*\['footer\.background'\]/);
    assert.match(colorState, /navbarBackground:\s*\['header\.background'\]/);
    assert.match(colorState, /priceColor:\s*\['productCard\.price'\]/);
    assert.match(colorState, /applyCompatibleColorUpdates/);
    assert.match(storeBuilderPage, /applyCompatibleColorUpdates\(prev\.colors \|\| \{\}, \{ \[key\]: value \}\)/);

    assert.doesNotMatch(productPanel, /type="color"/);
    assert.doesNotMatch(productPanel, /setThemeGroup\('productCard', 'priceColor'/);
    assert.doesNotMatch(productPanel, /setThemeGroup\('productCard', 'buttonColor'/);
    assert.match(productPanel, /Store Layout → Colors → Product Cards/);
    assert.match(storeBuilderPage, /ProductCardsEditor/);
});

test('product card renderer lets Color section values override legacy product card colors', async () => {
    const productCard = readRepo('packages/storefront-renderer/reference/StorefrontProductCard.jsx');
    const { normalizeTheme } = await importStorefrontTheme();

    assert.doesNotMatch(productCard, /productCard\?\.priceColor/);
    assert.doesNotMatch(productCard, /productCard\?\.buttonColor/);

    const oldTheme = normalizeTheme({
        productCard: {
            priceColor: '#123456',
            buttonColor: '#654321'
        }
    });
    assert.equal(oldTheme.colors.productCard.price, '#123456');
    assert.equal(oldTheme.colors.productCard.addToCartBackground, '#654321');

    const authoritativeColorTheme = normalizeTheme({
        colors: {
            productCard: {
                price: '#abcdef',
                addToCartBackground: '#fedcba'
            }
        },
        productCard: {
            priceColor: '#123456',
            buttonColor: '#654321'
        }
    });
    assert.equal(authoritativeColorTheme.colors.productCard.price, '#abcdef');
    assert.equal(authoritativeColorTheme.colors.productCard.addToCartBackground, '#fedcba');
});

test('advanced legacy color edits are mirrored to authoritative storefront color groups', async () => {
    const colorState = await import(pathToFileURL(path.join(
        repoRoot,
        'ecommerce-admin/src/pages/dashboard/StoreBuilder/storeBuilderColorState.js'
    )).href);
    const { normalizeTheme } = await importStorefrontTheme();
    const updates = {
        footerBackground: '#102030',
        footerText: '#d8e1ea',
        footerLink: '#56aabb',
        navbarBackground: '#112233',
        navbarText: '#f8fafc',
        cardBackground: '#fffaf0',
        cardBorder: '#cbd5e1',
        priceColor: '#7c2d12',
        saleBadgeBg: '#dc2626',
        saleBadgeText: '#ffffff',
        ratingColor: '#f59e0b',
        primaryButtonBg: '#0f766e',
        primaryButtonText: '#ffffff'
    };
    const colors = colorState.applyCompatibleColorUpdates(normalizeTheme({}).colors, updates);
    const normalized = normalizeTheme({ colors });

    assert.equal(normalized.colors.footer.background, updates.footerBackground);
    assert.equal(normalized.colors.footer.text, updates.footerText);
    assert.equal(normalized.colors.footer.heading, updates.footerLink);
    assert.equal(normalized.colors.footer.link, updates.footerLink);
    assert.equal(normalized.colors.header.background, updates.navbarBackground);
    assert.equal(normalized.colors.header.text, updates.navbarText);
    assert.equal(normalized.colors.header.icon, updates.navbarText);
    assert.equal(normalized.colors.productCard.background, updates.cardBackground);
    assert.equal(normalized.colors.productCard.border, updates.cardBorder);
    assert.equal(normalized.colors.productCard.price, updates.priceColor);
    assert.equal(normalized.colors.productCard.saleBadgeBackground, updates.saleBadgeBg);
    assert.equal(normalized.colors.productCard.saleBadgeText, updates.saleBadgeText);
    assert.equal(normalized.colors.productCard.ratingStar, updates.ratingColor);
    assert.equal(normalized.colors.productCard.addToCartBackground, updates.primaryButtonBg);
    assert.equal(normalized.colors.productCard.addToCartText, updates.primaryButtonText);
    assert.equal(normalized.colors.checkout.buttonBackground, updates.primaryButtonBg);
    assert.equal(normalized.colors.checkout.buttonText, updates.primaryButtonText);
});

test('storefront color groups persist and apply across all storefront page wrappers', () => {
    const shopModel = readBackend('models/Shop.js');
    const themeProvider = readRepo('ecommerce-storefront/src/components/storefront/StorefrontThemeProvider.jsx');
    const referenceCore = readRepo('packages/storefront-renderer/reference/referenceCore.jsx');
    const footer = readRepo('packages/storefront-renderer/reference/StorefrontFooter.jsx');
    const storefrontCss = readRepo('packages/storefront-renderer/styles.css');

    assert.match(shopModel, /themeColorGroups/);
    assert.match(shopModel, /productCard:\s*\{[\s\S]*addToCartBackground/);
    assert.match(shopModel, /allProducts:\s*\{[\s\S]*paginationActiveBackground/);
    assert.match(shopModel, /checkout:\s*\{[\s\S]*buttonBackground/);
    assert.match(shopModel, /\.\.\.themeColorGroups/);

    assert.match(themeProvider, /getReferenceThemeStyle\(theme\)/);
    assert.match(referenceCore, /'--sf-surface'/);
    assert.match(referenceCore, /'--sf-border'/);
    assert.match(referenceCore, /'--sf-success'/);
    assert.match(referenceCore, /'--sf-danger'/);
    assert.match(referenceCore, /brand\.secondary \|\| cssTheme\.foreground/);
    assert.match(referenceCore, /['"]--sf-foreground['"]: storefrontForeground/);
    assert.match(footer, /text-\[var\(--sf-footer-link\)\]/);

    assert.match(storefrontCss, /var\(--sf-background/);
    assert.match(storefrontCss, /var\(--sf-surface-subtle/);
    assert.match(storefrontCss, /var\(--sf-surface/);
});

test('product edits preserve kept images and submit confirmed photo IDs instead of re-uploading files', () => {
    const addProduct = readRepo('ecommerce-admin/src/pages/dashboard/products/AddProduct.jsx');
    const editProduct = readRepo('ecommerce-admin/src/pages/dashboard/products/EditProduct.jsx');
    const adminRoutes = readBackend('routes/adminRoutes.js');
    const productController = readBackend('controllers/productController.js');
    const productMediaService = readBackend('services/products/productMediaService.js');

    assert.match(addProduct, /imagePreviews/);
    assert.match(addProduct, /coverImageIndex/);
    assert.match(addProduct, /Make cover/);
    assert.match(addProduct, /moveImageFile/);
    assert.match(addProduct, /data\.append\('coverImageIndex'/);
    assert.match(editProduct, /newImageFiles/);
    assert.match(editProduct, /newImagePreviews/);
    assert.match(editProduct, /removedImages/);
    assert.match(editProduct, /Product images/);
    assert.match(editProduct, /Make cover/);
    assert.match(editProduct, /body = new FormData\(\)/);
    assert.match(editProduct, /body\.append\('existingImages'/);
    assert.match(editProduct, /body\.append\('removedImages'/);
    assert.match(editProduct, /body\.append\('coverImageIndex'/);
    assert.match(editProduct, /await photoQueue\.finish\(newImageFiles\)/);
    assert.match(editProduct, /body\.append\('draftPhotoIds', JSON\.stringify\(draftPhotoIds\)\)/);
    assert.doesNotMatch(editProduct, /body\.append\('images',/);
    assert.match(editProduct, /photoQueue\.add\([^,]+, true\)/);
    assert.match(editProduct, /const images = \[\.\.\.\(formData\.images \|\| \[\]\), \.\.\.newImageFiles\]/);
    assert.match(editProduct, /const cover = images\[coverImageIndex\]/);

    assert.match(adminRoutes, /router\.patch\([\s\S]*'\/products\/:id'[\s\S]*productMediaUpload[\s\S]*updateProduct/);
    assert.match(productMediaService, /'existingImages'/);
    assert.match(productMediaService, /'removedImages'/);
    assert.match(productMediaService, /'coverImageIndex'/);
    assert.match(productController, /hasImageUpdateIntent/);
    assert.match(productController, /currentImages\.includes\(imageUrl\)/);
    assert.match(productController, /parsedBody\.images = finalImages/);
    assert.match(productController, /const coverImageIndexInput = parsedBody\.coverImageIndex/);
    assert.match(productController, /resolveCoverMediaId/);
    assert.match(productController, /coverMediaBelongsToProduct/);
    assert.doesNotMatch(productController, /imageUrls\.splice\(coverImageIndex, 1\)/);
    assert.doesNotMatch(productController, /finalImages\.splice\(coverImageIndex, 1\)/);
});
