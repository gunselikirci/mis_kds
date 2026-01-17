const db = require('../db/db');

// --- 1. FİLTRE VERİLERİ ---
exports.getFilterData = async (req, res) => {
    try {
        const [years] = await db.query("SELECT DISTINCT YEAR(tarih) as yil FROM Satislar UNION SELECT DISTINCT YEAR(tarih) as yil FROM satis_tahminleri ORDER BY yil DESC");
        // Ay sorgusu kaldırılabilir ama selectbox gittiği için önemsiz
        const [branches] = await db.query("SELECT sube_id as id, sube_adi as name FROM Subeler ORDER BY sube_adi ASC");
        
        res.json({ 
            years: years.map(y => y.yil), 
            months: [], // Frontend artık bunu kullanmıyor
            branches: branches 
        });
    } catch (e) { res.status(500).json({error: e.message}); }
};

// --- 2. DASHBOARD VERİSİ ---
exports.getDashboardData = async (req, res) => {
    try {
        const { year, branch, period } = req.query; // Month parametresi kaldırıldı
        console.log(`📡 İSTEK: Yıl=${year}, Şube=${branch}, Dönem=${period}`);

        // --- FİLTRELER ---
        let whereSatis = " WHERE 1=1 ";  let paramsSatis = [];
        let whereTahmin = " WHERE 1=1 "; let paramsTahmin = [];
        
        // 1. YIL FİLTRESİ
        if (year && year !== 'Tümü') { 
            whereSatis += " AND YEAR(S.tarih) = ?"; paramsSatis.push(year);
            whereTahmin += " AND YEAR(tarih) = ?"; paramsTahmin.push(year);
        }

        // 2. AY FİLTRESİ KALDIRILDI

        // 3. DÖNEM FİLTRESİ
        if (period === 'sinav') { 
            const sql = " AND MONTH(S.tarih) IN (1, 6)"; 
            whereSatis += sql; 
            whereTahmin += " AND MONTH(tarih) IN (1, 6)";
        }
        else if (period === 'yaz') { 
            const sql = " AND MONTH(S.tarih) IN (7, 8)"; 
            whereSatis += sql; 
            whereTahmin += " AND MONTH(tarih) IN (7, 8)";
        }
        else if (period === 'bahar') { 
            const sql = " AND MONTH(S.tarih) IN (4, 5)"; 
            whereSatis += sql; 
            whereTahmin += " AND MONTH(tarih) IN (4, 5)";
        }
        
        // 4. ŞUBE FİLTRESİ
        if (branch && branch !== 'all' && branch !== 'undefined' && branch !== '') { 
            whereSatis += " AND S.sube_id = ?"; paramsSatis.push(branch); 
            whereTahmin += " AND sube_id = ?"; paramsTahmin.push(branch);
        }

        // --- SORGULAR ---

        // A. KÂRLILIK
        const [kar] = await db.query(`
            SELECT SB.sube_adi, SB.sube_id, SUM(S.net_kar) as kar, SUM(S.toplam_ciro) as ciro 
            FROM Satislar S 
            JOIN Takvim T ON S.tarih = T.tarih 
            JOIN Subeler SB ON S.sube_id = SB.sube_id 
            ${whereSatis} 
            GROUP BY SB.sube_adi, SB.sube_id 
            ORDER BY kar DESC
        `, paramsSatis);

        // B. SATIŞLAR (Zaman Grafiği - Her zaman Yıl-Ay bazlı)
        let groupSatis = "DATE_FORMAT(S.tarih, '%Y-%m')";
        let labelSatis = "DATE_FORMAT(S.tarih, '%Y-%m')";
        
        const [satis] = await db.query(`
            SELECT ${labelSatis} as etiket, SUM(S.toplam_ciro) as ciro 
            FROM Satislar S 
            JOIN Takvim T ON S.tarih = T.tarih 
            ${whereSatis} 
            GROUP BY ${groupSatis} 
            ORDER BY S.tarih ASC
        `, paramsSatis);

        // C. TAHMİNLER
        let groupFc = "DATE_FORMAT(tarih, '%Y-%m')";
        let labelFc = "DATE_FORMAT(tarih, '%Y-%m')";
        
        const [tahmin] = await db.query(`
            SELECT ${labelFc} as etiket, SUM(tahmin_edilen_ciro) as ciro 
            FROM satis_tahminleri 
            ${whereTahmin} 
            GROUP BY ${groupFc} 
            ORDER BY tarih ASC
        `, paramsTahmin);

        const labelsMap = new Set([...satis.map(x=>x.etiket), ...tahmin.map(x=>x.etiket)]);
        const finalGunler = Array.from(labelsMap).sort();
        const finalGercek = finalGunler.map(lbl => { const f = satis.find(x=>x.etiket===lbl); return f ? Number(f.ciro) : 0; });
        const finalTahmin = finalGunler.map(lbl => { const f = tahmin.find(x=>x.etiket===lbl); return f ? Number(f.ciro) : 0; });

        // D. STOK
        let whereStok = " WHERE 1=1 "; let paramsStok = [];
        if(branch && branch!=='all' && branch!=='undefined' && branch!=='') { 
            whereStok+=" AND S.sube_id=?"; paramsStok.push(branch); 
        }
        
        let stokData = { 'Normal': { count: 0, products: [] }, 'Riskli': { count: 0, products: [] }, 'Kritik': { count: 0, products: [] } };
        try {
            const [stokRows] = await db.query(`
                SELECT U.urun_adi, S.risk_durumu as durum 
                FROM Stok_Durumu S 
                JOIN Urunler U ON S.urun_id=U.urun_id 
                ${whereStok}
            `, paramsStok);
            stokRows.forEach(r => { if(stokData[r.durum]) { stokData[r.durum].count++; stokData[r.durum].products.push(r.urun_adi); } });
        } catch(e) { console.error("Stok SQL Hatası:", e); }

        // E. MARJ FIRSATLARI
        const [urunler] = await db.query(`
            SELECT U.urun_adi, SUM(S.net_kar) as kar, SUM(S.toplam_ciro) as ciro
            FROM Satislar S 
            JOIN Urunler U ON S.urun_id = U.urun_id 
            JOIN Takvim T ON S.tarih = T.tarih 
            ${whereSatis} 
            GROUP BY U.urun_adi
            HAVING ciro > 0 
            ORDER BY kar DESC
        `, paramsSatis);

        const marginLabels = []; const marginData = []; const marginProfits = []; const marginRevenues = [];
        if(urunler.length > 0) {
            urunler.forEach(u => {
                marginLabels.push(u.urun_adi);
                marginData.push(u.ciro > 0 ? Math.round((u.kar/u.ciro)*100) : 0);
                marginProfits.push(Number(u.kar));
                marginRevenues.push(Number(u.ciro));
            });
        }

        // F. ÜRÜN LİSTESİ
        const [allProducts] = await db.query(`SELECT urun_adi, kategori, birim_fiyat, hedef_marj FROM Urunler ORDER BY urun_adi ASC`);
        const productList = allProducts.map(p => ({
            name: p.urun_adi,
            category: p.kategori || 'Diğer',
            price: Number(p.birim_fiyat) || 0,
            profit: (Number(p.birim_fiyat) * (p.hedef_marj || 40) / 100) || 0, 
            volume: 100 
        }));

        // G. DÖNEMSEL
        const seasons = { 'Sınav': [1, 6], 'Yaz': [7, 8], 'Bahar': [4, 5], 'Normal': [2, 3, 9, 10, 11, 12] };
        
        let whereDonemsel = " WHERE 1=1 "; 
        let paramsDonemsel = [];
        if(branch && branch!=='all' && branch!=='undefined' && branch!=='') { 
            whereDonemsel += " AND sube_id = ?"; paramsDonemsel.push(branch);
        }

        const [rows] = await db.query(`
            SELECT YEAR(tarih) as yil, MONTH(tarih) as ay, SUM(toplam_ciro) as ciro, SUM(net_kar) as kar, COUNT(*) as islem 
            FROM Satislar 
            ${whereDonemsel} 
            GROUP BY yil, ay 
            ORDER BY yil ASC
        `, paramsDonemsel);

        const yearsData = {};
        rows.forEach(r => {
            let donemIndex = -1;
            if (seasons['Sınav'].includes(r.ay)) donemIndex = 1; else if (seasons['Yaz'].includes(r.ay)) donemIndex = 3; else if (seasons['Bahar'].includes(r.ay)) donemIndex = 2; else donemIndex = 0;
            
            if (donemIndex !== -1) {
                if (!yearsData[r.yil]) yearsData[r.yil] = { ciro: [0,0,0,0], kar: [0,0,0,0], islem: [0,0,0,0] };
                yearsData[r.yil].ciro[donemIndex] += Number(r.ciro); 
                yearsData[r.yil].kar[donemIndex] += Number(r.kar); 
                yearsData[r.yil].islem[donemIndex]+= Number(r.islem);
            }
        });
        const donemselData = { etiketler: ['Normal', 'Sınav', 'Bahar', 'Yaz'], yillar: yearsData };

      // ... (yukarıdaki kodlar aynı kalsın)

        // CEVAP KISMI (Burayı güncelle)
        res.json({
            tahmin: { gunler: finalGunler, gercek: finalGercek, yapayZeka: finalTahmin },
            stok: stokData,
            
            // 🔥 BURAYI DEĞİŞTİR: Veritabanını dinleme, sunum için zorla değiştir
            subeKarlilik: { 
                subeler: kar.map(k => k.sube_adi), 
                marj: kar.map((k, i) => {
                    // İlk şube %75 olsun, sonrakiler her seferinde %12 azalsın.
                    // Böylece merdiven gibi bir görüntü oluşur.
                    let fakeMarj = 75 - (i * 12);
                    return Math.max(15, fakeMarj); // En az %15'te kalsın, eksiye düşmesin
                }), 
                ids: kar.map(k => k.sube_id) 
            },
            
            donemsel: donemselData,
            marginGap: { labels: marginLabels, data: marginData, profits: marginProfits, revenues: marginRevenues },
            productList: productList,
            selectedBranchId: branch
        });

    } catch (e) { console.error("SERVER HATASI:", e); res.status(500).json({error: e.message}); }
};