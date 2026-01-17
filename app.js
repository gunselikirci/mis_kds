const express = require('express');
const cors = require('cors');
const path = require('path');
const dashboardRouter = require('./routers/dashboardRouter');

const app = express();
const PORT = 3000;

app.use(cors());
app.use(express.json());

// 1. Frontend dosyalarını (HTML/CSS) 'public' klasöründen sun
app.use(express.static(path.join(__dirname, 'public')));

// 2. API rotası: /api denince router'a git
app.use('/api', dashboardRouter);

app.listen(PORT, () => {
    console.log(`✅ Sunucu çalışıyor: http://localhost:${PORT}`);
});