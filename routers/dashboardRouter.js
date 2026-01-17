const express = require('express');
const router = express.Router();
const dashboardController = require('../controllers/dashboardController');

// Ana veri verisi
router.get('/dashboard', dashboardController.getDashboardData);

// Filtre seçeneklerini (Yıllar ve Aylar) getiren yeni rota
router.get('/filters', dashboardController.getFilterData);

module.exports = router;