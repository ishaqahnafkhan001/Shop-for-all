const express = require('express');
const router = express.Router();

const { selectAnalyticsTenant, trackAnalyticsEvent } = require('../controllers/analyticsEventController');

router.post('/event', selectAnalyticsTenant, trackAnalyticsEvent);

module.exports = router;
