let charts = {}; 
window.currentSeasonalMetric = 'ciro'; 

document.addEventListener('DOMContentLoaded', () => {
    initFilters();
    const rng = document.getElementById('priceRange');
    if(rng) rng.addEventListener('input', (e) => runSimulation(e.target.value));
});

// --- 1. FİLTRELER ---
async function initFilters() {
    try {
        const res = await fetch('/api/filters');
        const data = await res.json();
        const ySelect = document.getElementById('yearSelect');
        const bSelect = document.getElementById('branchSelect');

        if(ySelect) ySelect.innerHTML = '<option value="Tümü">Tümü</option>' + data.years.map(y => `<option value="${y}">${y}</option>`).join('');
        if(bSelect) bSelect.innerHTML = '<option value="all">Tüm Yerleşkeler</option>' + (data.branches ? data.branches.map(b => `<option value="${b.id}">${b.name}</option>`).join('') : '');

        // Ay Filtresi listener'ı kaldırıldı
        ['yearSelect', 'branchSelect', 'periodSelect'].forEach(id => {
            const el = document.getElementById(id);
            if(el) el.addEventListener('change', window.updateDashboard);
        });
        updateDashboard();
    } catch(e) { console.error("Filtre Hatası:", e); }
}

window.updateDashboard = function() {
    const y = document.getElementById('yearSelect')?.value || 'Tümü';
    // Ay değişkeni kaldırıldı
    let b = document.getElementById('branchSelect')?.value || 'all';
    const p = document.getElementById('periodSelect')?.value || 'all';
    fetchDashboardData(y, b, p);
}

// --- 2. VERİ ÇEKME ---
async function fetchDashboardData(year, branch, period) {
    try {
        // month parametresi URL'den çıkarıldı
        const url = `/api/dashboard?year=${year}&branch=${branch}&period=${period}`;
        const res = await fetch(url);
        const data = await res.json();
        if(data.error) return console.error("API Hatası:", data.error);

        const total = data.tahmin.gercek ? data.tahmin.gercek.reduce((a,b)=>a+b, 0) : 0;
        const kpi = document.getElementById('salesKpi');
        if(kpi) kpi.innerText = `₺${total.toLocaleString('tr-TR')}`;

        renderCharts(data);
        fillRecs(data);
    } catch(e) { console.error("Veri Çekme Hatası:", e); }
}

// --- 3. GRAFİKLER ---
function renderCharts(data) {
    Object.keys(charts).forEach(k => { if(charts[k]) charts[k].destroy(); });

    const neonGreen = '#2fe12f';
    const neonRed = '#ff4646';
    const neonYellow = '#facc15';

    // 1. SATIŞ TAHMİNİ
    const ctx1 = document.getElementById('forecastChart')?.getContext('2d');
    if (ctx1) {
        const gradient = ctx1.createLinearGradient(0, 0, 0, 400);
        gradient.addColorStop(0, 'rgba(47, 225, 47, 0.2)');
        gradient.addColorStop(1, 'rgba(47, 225, 47, 0)');
        charts['forecastChart'] = new Chart(ctx1, {
            type: 'line',
            data: {
                labels: data.tahmin.gunler,
                datasets: [
                    { label: 'Gerçek', data: data.tahmin.gercek, borderColor: neonGreen, backgroundColor: gradient, fill: true, tension: 0.4, pointRadius: 0 },
                    { label: 'AI Tahmin', data: data.tahmin.yapayZeka, borderColor: '#fff', borderDash: [5,5], tension: 0.4, pointRadius: 0 }
                ]
            },
            options: commonOptions(true)
        });
    }

    // 2. STOK DURUMU
    const ctxStok = document.getElementById('stockPieChart')?.getContext('2d');
    const legendEl = document.getElementById('stockLegend');
    const stockContainer = document.querySelector('.stock-container');
    
    if (ctxStok && legendEl && stockContainer) {
        stockContainer.style.justifyContent = 'flex-start';
        stockContainer.style.gap = '20px';
        stockContainer.style.paddingLeft = '10px';
        
        const nData = data.stok['Normal'] || { count: 0, products: [] };
        const rData = data.stok['Riskli'] || { count: 0, products: [] };
        const kData = data.stok['Kritik'] || { count: 0, products: [] };
        const formatList = (prods) => (prods && prods.length > 0) ? prods.join(', ') : '-';

        legendEl.innerHTML = `
            <div style="display:flex; flex-direction:column; gap:8px; width:100%;">
                <div style="margin-bottom:6px;">
                    <div style="display:flex; justify-content:space-between; font-size:12px; margin-bottom:2px;">
                        <div style="display:flex; align-items:center;"><span style="width:8px; height:8px; border-radius:50%; background:${neonRed}; margin-right:6px;"></span><span style="color:#fff;">Kritik</span></div>
                        <span style="font-weight:bold; color:${neonRed};">${kData.count}</span>
                    </div>
                    <div style="font-size:10px; color:rgba(255,255,255,0.6); padding-left:14px; line-height:1.3;">${formatList(kData.products)}</div>
                </div>
                <div style="margin-bottom:6px;">
                    <div style="display:flex; justify-content:space-between; font-size:12px; margin-bottom:2px;">
                        <div style="display:flex; align-items:center;"><span style="width:8px; height:8px; border-radius:50%; background:${neonYellow}; margin-right:6px;"></span><span style="color:#fff;">Riskli</span></div>
                        <span style="font-weight:bold; color:${neonYellow};">${rData.count}</span>
                    </div>
                    <div style="font-size:10px; color:rgba(255,255,255,0.6); padding-left:14px; line-height:1.3;">${formatList(rData.products)}</div>
                </div>
                <div style="margin-bottom:6px;">
                    <div style="display:flex; justify-content:space-between; font-size:12px; margin-bottom:2px;">
                        <div style="display:flex; align-items:center;"><span style="width:8px; height:8px; border-radius:50%; background:${neonGreen}; margin-right:6px;"></span><span style="color:#fff;">Normal</span></div>
                        <span style="font-weight:bold; color:${neonGreen};">${nData.count}</span>
                    </div>
                    <div style="font-size:10px; color:rgba(255,255,255,0.4); padding-left:14px; line-height:1.3;">${formatList(nData.products)}</div>
                </div>
            </div>
        `;

        charts['stockPieChart'] = new Chart(ctxStok, {
            type: 'doughnut',
            data: {
                labels: ['Kritik', 'Riskli', 'Normal'],
                datasets: [
                    { data: [kData.count, 0], backgroundColor: [neonRed, 'transparent'], borderWidth: 0, borderRadius: 20, cutout: '85%' },
                    { data: [rData.count, 0], backgroundColor: [neonYellow, 'transparent'], borderWidth: 0, borderRadius: 20, cutout: '72%', weight: 0.8 },
                    { data: [nData.count, 0], backgroundColor: [neonGreen, 'transparent'], borderWidth: 0, borderRadius: 20, cutout: '58%', weight: 0.6 }
                ]
            },
            options: { responsive: true, maintainAspectRatio: false, rotation: -90, circumference: 360, plugins: { legend: { display: false } } }
        });
    }

    // 3. DÖNEMSEL PERFORMANS
    const ctxSeasonal = document.getElementById('seasonalChart')?.getContext('2d');
    if (ctxSeasonal && data.donemsel && data.donemsel.yillar) {
        const activeMetric = window.currentSeasonalMetric || 'ciro';
        const years = Object.keys(data.donemsel.yillar);
        const colors = [
            { border: '#2fe12f', bg: 'rgba(47, 225, 47, 0.4)' },
            { border: '#facc15', bg: 'rgba(250, 204, 21, 0.4)' },
            { border: '#3b82f6', bg: 'rgba(59, 130, 246, 0.4)' },
            { border: '#a855f7', bg: 'rgba(168, 85, 247, 0.4)' },
            { border: '#ff4646', bg: 'rgba(255, 70, 70, 0.4)' }
        ];

        const datasets = years.map((yil, index) => {
            const colorIndex = (years.length - 1 - index) % colors.length;
            const theme = colors[colorIndex];
            return {
                label: yil,
                data: data.donemsel.yillar[yil][activeMetric],
                borderColor: theme.border,
                backgroundColor: theme.bg,
                borderWidth: 2,
                tension: 0.4,
                fill: true,
                pointRadius: 3,
                pointBackgroundColor: '#141327',
                pointBorderColor: theme.border,
                pointHoverRadius: 6
            };
        });

        charts['seasonalChart'] = new Chart(ctxSeasonal, {
            type: 'line',
            data: { labels: data.donemsel.etiketler, datasets: datasets },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                layout: { padding: { left: 0, right: 20, top: 10, bottom: 0 } },
                scales: {
                    x: { grid: { display: false }, ticks: { color: '#ccc', font: { size: 12 } } },
                    y: { beginAtZero: true, grid: { color: 'rgba(255,255,255,0.05)', borderDash: [5, 5] }, ticks: { color: '#888', font: { size: 10 } } }
                },
                plugins: {
                    legend: { display: true, position: 'right', align: 'start', labels: { color: '#ccc', boxWidth: 12, padding: 15, font: { size: 11 } } },
                    tooltip: {
                        mode: 'index', intersect: false, backgroundColor: 'rgba(20, 19, 39, 0.9)',
                        callbacks: { label: function(context) { return ` ${context.dataset.label}: ${Number(context.raw).toLocaleString()} ₺`; } }
                    }
                },
                interaction: { mode: 'nearest', axis: 'x', intersect: false }
            }
        });
    }

    // 4. KAMPANYA SİMÜLATÖRÜ
    const selA = document.getElementById('prodA');
    const selB = document.getElementById('prodB');
    const rngDisc = document.getElementById('discountRange');
    const rngVol = document.getElementById('volumeRange');
    const lblDisc = document.getElementById('discVal');
    const lblVol = document.getElementById('volVal');
    const resDiv = document.getElementById('campaignResult');
    const resPrice = document.getElementById('resPrice');
    const resProfit = document.getElementById('resProfit');

    if (selA && selB && data.productList) {
        selA.innerHTML = '<option value="">1. Ürünü Seç</option>';
        selB.innerHTML = '<option value="">2. Ürünü Seç</option>';
        data.productList.forEach((p, index) => {
            const txt = `${p.name} (${Math.round(p.price)}₺)`;
            selA.appendChild(new Option(txt, index));
            selB.appendChild(new Option(txt, index));
        });

        const calculateCampaign = () => {
            if (selA.value === "" || selB.value === "") return;
            const pA = data.productList[selA.value];
            const pB = data.productList[selB.value];
            const discRate = parseInt(rngDisc.value);
            const volRate = parseInt(rngVol.value);

            if(lblDisc) lblDisc.innerText = `%${discRate}`;
            if(lblVol) lblVol.innerText = `%${volRate}`;

            const oldPrice = pA.price + pB.price;
            const newPrice = oldPrice * ((100 - discRate) / 100);
            const baseVolume = 100;
            const oldTotalProfit = baseVolume * (pA.profit + pB.profit);
            const discountAmount = oldPrice - newPrice;
            const newUnitProfit = (pA.profit + pB.profit) - discountAmount;
            const newTotalProfit = (baseVolume * (1 + volRate/100)) * newUnitProfit;
            const diff = newTotalProfit - oldTotalProfit;

            resDiv.style.display = 'flex';
            resPrice.innerHTML = `<span style="text-decoration:line-through; color:#666; font-size:10px;">${Math.round(oldPrice)}₺</span> ${Math.round(newPrice)}₺`;
            const sign = diff > 0 ? '+' : '';
            resProfit.innerText = `${sign}${Math.round(diff).toLocaleString()} ₺`;
            resProfit.style.color = diff > 0 ? neonGreen : neonRed;
        };

        selA.onchange = calculateCampaign;
        selB.onchange = calculateCampaign;
        rngDisc.oninput = calculateCampaign;
        rngVol.oninput = calculateCampaign;
    }

    // 5. MARJ SİMÜLASYONU
    const ctxGap = document.getElementById('marginGapChart')?.getContext('2d');
    const simToggle = document.getElementById('simModeToggle');
    const simBox = document.getElementById('simResultBox');
    const simVal = document.getElementById('simImpactValue');
    
    if (ctxGap && data.marginGap && data.marginGap.labels && data.marginGap.labels.length > 0) {
        
        const maxRev = Math.max(...data.marginGap.revenues);
        
        let bubbleData = data.marginGap.labels.map((l, i) => ({
            x: i, 
            y: data.marginGap.data[i], 
            r: Math.max(8, (data.marginGap.revenues[i] / maxRev) * 35), 
            profit: data.marginGap.profits[i], 
            revenue: data.marginGap.revenues[i],
            product: l, 
            selected: false
        }));

        charts['marginGapChart'] = new Chart(ctxGap, {
            type: 'bubble',
            data: {
                labels: data.marginGap.labels,
                datasets: [{
                    label: 'Ürün Performansı',
                    data: bubbleData,
                    backgroundColor: (ctx) => {
                        const v = ctx.raw; if(!v) return '#666';
                        if(simToggle && simToggle.checked) { 
                            return v.selected ? (v.y<0 ? neonRed : neonGreen) : 'rgba(255,255,255,0.05)'; 
                        }
                        return v.y < 0 ? 'rgba(255, 70, 70, 0.7)' : 'rgba(47, 225, 47, 0.7)';
                    },
                    borderColor: (ctx) => {
                         const v = ctx.raw; if(!v) return '#666';
                         if(simToggle && simToggle.checked && v.selected) return '#fff';
                         return v.y < 0 ? neonRed : neonGreen;
                    },
                    borderWidth: (ctx) => (ctx.raw && ctx.raw.selected && simToggle && simToggle.checked) ? 2 : 1
                }]
            },
            options: {
                responsive: true, 
                maintainAspectRatio: false,
                layout: { padding: { top: 20, bottom: 10, left: 30, right: 30 } }, 
                plugins: { 
                    legend: { display: false },
                    tooltip: { 
                        backgroundColor: 'rgba(20, 19, 39, 0.95)',
                        padding: 12,
                        callbacks: { 
                            label: (ctx) => [
                                `📦 ${ctx.raw.product}`,
                                `📊 Marj: %${ctx.raw.y}`,
                                `💰 Ciro: ₺${ctx.raw.revenue.toLocaleString()}`
                            ]
                        } 
                    } 
                },
                scales: { 
                    y: { 
                        title: { display: true, text: 'Kâr Marjı (%)', color: '#666', font: {size: 10} },
                        grid: { color: 'rgba(255,255,255,0.1)', borderDash: [5,5] }, 
                        ticks: { color: '#aaa', callback: (v) => `%${v}` },
                        grace: '20%', 
                        beginAtZero: false 
                    }, 
                    x: { 
                        type: 'category', 
                        labels: data.marginGap.labels, 
                        offset: true, 
                        grid: { display: false }, 
                        ticks: { color: '#ccc', font: { size: 11 }, autoSkip: true, maxTicksLimit: 15 } 
                    } 
                },
                onClick: (evt, elements) => {
                    if(!simToggle || !simToggle.checked || !elements.length) return;
                    const idx = elements[0].index;
                    const chart = charts['marginGapChart'];
                    chart.data.datasets[0].data[idx].selected = !chart.data.datasets[0].data[idx].selected;
                    chart.update();
                    let gain = 0;
                    chart.data.datasets[0].data.forEach(d => {
                        if(d.selected) gain += d.y < 0 ? d.revenue * 0.15 : d.revenue * 0.05;
                    });
                    if(simVal) {
                        simVal.innerText = `+${Math.round(gain).toLocaleString()} ₺`;
                        simVal.style.color = neonGreen;
                    }
                }
            }
        });

        if (simToggle) {
            simToggle.onchange = (e) => {
                const on = e.target.checked;
                if(simBox) simBox.style.display = on ? 'flex' : 'none';
                if(charts['marginGapChart']) {
                    charts['marginGapChart'].data.datasets[0].data.forEach(d => d.selected = false);
                    charts['marginGapChart'].update();
                }
                if(simVal) simVal.innerText = "0 ₺";
            };
        }
    } else {
        if(charts['marginGapChart']) charts['marginGapChart'].destroy();
    }

    // 6. KÂRLILIK ANALİZİ
    const ctxProfit = document.getElementById('profitChart')?.getContext('2d');
    if (ctxProfit) {
        const bColors = (data.subeKarlilik.ids || []).map(id => (String(id) === String(data.selectedBranchId)) ? neonGreen : neonYellow);
        charts['profitChart'] = new Chart(ctxProfit, {
            type: 'bar',
            data: {
                labels: data.subeKarlilik.subeler,
                datasets: [{ 
                    data: data.subeKarlilik.marj, 
                    backgroundColor: bColors, 
                    borderRadius: 4, 
                    barThickness: 25 
                }]
            },
            options: {
                indexAxis: 'y',
                responsive: true, maintainAspectRatio: false,
                plugins: { legend: { display: false } },
                scales: { 
                    x: { grid: { color: 'rgba(255,255,255,0.05)' }, ticks: { color: '#888' } }, 
                    y: { grid: { display: false }, ticks: { color: '#fff' } } 
                },
                onClick: (evt, elements) => {
                    if (elements.length > 0) {
                        const idx = elements[0].index;
                        const selectedId = data.subeKarlilik.ids[idx];
                        const branchSelect = document.getElementById('branchSelect');
                        if(branchSelect) {
                            branchSelect.value = (String(branchSelect.value) === String(selectedId)) ? 'all' : selectedId;
                            branchSelect.dispatchEvent(new Event('change'));
                        }
                    }
                }
            }
        });
    }
}

window.setSeasonalMetric = function(metric, btn) {
    window.currentSeasonalMetric = metric;
    document.querySelectorAll('.tgl-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    window.updateDashboard(); 
}

function commonOptions(grid=false) { return { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { x: { display: !grid }, y: { display: grid, grid: { color: 'rgba(255,255,255,0.05)' } } } }; }
function fillRecs(d) { const l=document.getElementById('aiRecommendations'); if(l) l.innerHTML=`<li>🚀 Fırsat: ${d.subeKarlilik.subeler[0]} verimli.</li><li>⚠️ Risk: ${d.stok['Kritik']?.count||0} ürün kritik.</li>`; }
function runSimulation(v) { document.getElementById('rangeValue').innerText=`%${v}`; document.querySelector('.sim-val').innerText=`₺${(15400+(v*320)).toLocaleString()}`; }